/**
 * Quando e o que os lembretes dizem. O agendador (pg_cron no Supabase) chama a rota de envio a
 * cada 30 min; é aqui que se decide se aquele horário tem lembrete. Manhã e noite insistem até o
 * ritual ser feito — a rota é que confere isso no banco.
 */
export type MomentoLembrete = 'manha' | 'meio' | 'noite';

export const INTERVALO_MIN = 30;

/** Janelas em minutos do dia, hora do Brasil. `ate` é o último lembrete (inclusive). */
export const JANELAS: { momento: MomentoLembrete; de: number; ate: number }[] = [
  { momento: 'manha', de: 7 * 60, ate: 11 * 60 },
  { momento: 'meio', de: 12 * 60, ate: 12 * 60 },
  { momento: 'noite', de: 21 * 60, ate: 23 * 60 + 30 },
];

export interface Vez { momento: MomentoLembrete; tentativa: number; ultima: boolean; horario: string }

/**
 * Qual lembrete cabe neste minuto do dia, ou null. Arredonda pra baixo no intervalo, então o
 * agendador chegar uns segundos atrasado não muda nada.
 */
export function vezDoLembrete(minutos: number): Vez | null {
  const slot = Math.floor(minutos / INTERVALO_MIN) * INTERVALO_MIN;
  const j = JANELAS.find(j => slot >= j.de && slot <= j.ate);
  if (!j) return null;
  const horario = `${Math.floor(slot / 60)}h${slot % 60 ? String(slot % 60).padStart(2, '0') : ''}`;
  return { momento: j.momento, tentativa: (slot - j.de) / INTERVALO_MIN, ultima: slot === j.ate, horario };
}

/** Texto da manhã e da noite conforme a insistência; o do meio-dia depende das vitórias e fica na rota. */
export function textoInsistente(vez: Vez): { titulo: string; corpo: string } {
  if (vez.momento === 'manha') {
    if (vez.tentativa === 0) return { titulo: 'Bom dia', corpo: 'Abra o dia: como você acordou e as 3 vitórias de hoje.' };
    if (vez.ultima) return { titulo: 'Último lembrete da manhã', corpo: 'Ainda dá: dois minutos e o resto do dia tem direção.' };
    if (vez.tentativa <= 2) return { titulo: 'O dia ainda não foi aberto', corpo: 'Dois minutos agora poupam a manhã inteira no automático.' };
    return { titulo: `${vez.horario} e o dia segue sem rumo`, corpo: 'Abra o Onda e escolha as 3 vitórias de hoje.' };
  }
  if (vez.tentativa === 0) return { titulo: 'Fechar o dia', corpo: 'Dois minutos: como foi e o que fica pra amanhã.' };
  if (vez.ultima) return { titulo: 'Último lembrete da noite', corpo: 'Fecha o dia agora, mesmo que curto.' };
  return { titulo: 'O dia ainda está aberto', corpo: 'Feche antes de deitar e amanhã você já começa sabendo por onde.' };
}

/** Minutos do dia agora, no Brasil — o servidor roda em UTC. */
export function minutosNoBrasil(d = new Date()): number {
  const partes = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d);
  const n = (t: string) => Number(partes.find(p => p.type === t)?.value);
  return n('hour') * 60 + n('minute');
}
