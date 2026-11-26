import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { PrioridadeRitual } from '@/lib/types';
import { enviarParaTodos, hojeNoBrasil, pushConfigurado, Notificacao } from '@/lib/push';
import { vezDoLembrete, textoInsistente, minutosNoBrasil, Vez } from '@/lib/lembretes';

/**
 * Chamada pelo pg_cron do Supabase a cada 30 min (SQL em supabase/schema.sql). `vezDoLembrete`
 * diz se o horário tem lembrete; a mensagem olha o que já aconteceu hoje: manhã e noite insistem
 * até o ritual daquele momento existir, o meio-dia vem uma vez só. Fora do proxy de senha —
 * autentica pelo CRON_SECRET no cabeçalho. `?agora=HH:MM` simula um horário (pra testar).
 */

async function vitoriasFeitas(vitorias: PrioridadeRitual[], hoje: string): Promise<{ feitas: number; total: number }> {
  const preenchidas = vitorias.filter(v =>
    (v.origem === 'manual' && v.texto?.trim()) || v.taskId || v.habitoId || v.eventoId);
  const taskIds = preenchidas.filter(v => v.origem === 'task' && v.taskId).map(v => v.taskId!);
  const habitoIds = preenchidas.filter(v => v.origem === 'habito' && v.habitoId).map(v => v.habitoId!);
  const [tasks, habitos] = await Promise.all([
    taskIds.length ? db.from('tasks').select('id, status').in('id', taskIds) : Promise.resolve({ data: [] }),
    habitoIds.length ? db.from('habitos').select('id, votos').in('id', habitoIds) : Promise.resolve({ data: [] }),
  ]);
  const statusDe = new Map((tasks.data ?? []).map((t: { id: string; status: string }) => [t.id, t.status]));
  const votosDe = new Map((habitos.data ?? []).map((h: { id: string; votos: Record<string, boolean> }) => [h.id, h.votos]));
  const feitas = preenchidas.filter(v => {
    if (v.origem === 'manual') return !!v.done;
    if (v.origem === 'task') return statusDe.get(v.taskId!) === 'concluido';
    if (v.origem === 'habito') return !!votosDe.get(v.habitoId!)?.[hoje];
    return false; // evento ainda não "aconteceu" no meio do dia
  }).length;
  return { feitas, total: preenchidas.length };
}

async function montar(vez: Vez, hoje: string): Promise<Notificacao | null> {
  const { momento } = vez;
  const { data, error } = await db.from('rituais').select('tipo, vitorias').eq('data', hoje);
  if (error) throw new Error(error.message);
  const manha = data?.find(r => r.tipo === 'manha');
  const noite = data?.find(r => r.tipo === 'noite');
  const meio = data?.find(r => r.tipo === 'meio');

  if (momento === 'manha') {
    if (manha) return null;
    return { ...textoInsistente(vez), tag: 'manha' };
  }
  if (momento === 'meio') {
    if (meio) return null;
    if (!manha) return { titulo: 'Meio do dia', corpo: 'O dia ainda não foi aberto. Dá tempo de escolher o que faz ele valer.', tag: 'meio' };
    const { feitas, total } = await vitoriasFeitas((manha.vitorias ?? []) as PrioridadeRitual[], hoje);
    return {
      titulo: 'Meio do dia',
      corpo: total > 0 ? `${feitas} de ${total} vitórias até agora. Ainda faz sentido o que sobrou?` : 'Pausa rápida: o resto do dia ainda faz sentido?',
      tag: 'meio',
    };
  }
  if (noite) return null;
  return { ...textoInsistente(vez), tag: 'noite' };
}

export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get('authorization') !== `Bearer ${segredo}`) {
    return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  }
  const simulado = request.nextUrl.searchParams.get('agora')?.match(/^(\d{1,2}):(\d{2})$/);
  const vez = vezDoLembrete(simulado ? Number(simulado[1]) * 60 + Number(simulado[2]) : minutosNoBrasil());
  if (!vez) return NextResponse.json({ ok: true, pulado: 'sem lembrete neste horário' });

  try {
    const n = await montar(vez, hojeNoBrasil());
    if (!n) return NextResponse.json({ ok: true, ...vez, pulado: 'já feito hoje' });
    if (!pushConfigurado) return NextResponse.json({ error: 'notificações não configuradas', ...vez }, { status: 503 });
    return NextResponse.json({ ok: true, ...vez, ...(await enviarParaTodos(n)) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
