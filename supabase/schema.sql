-- Schema do Onda no Supabase (Postgres).
-- Rode isso uma vez no SQL Editor do painel do Supabase.

create table projects (
  id text primary key,
  title text not null,
  description text,
  color text not null,
  area_id text,
  due_date text,
  created_at text not null,
  updated_at text not null
);

create table tasks (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  title text not null,
  description text,
  due_date text,
  priority text not null,
  checklist jsonb not null default '[]',
  valor_alvo double precision,
  valor_atual double precision not null default 0,
  unidade text,
  status text not null,
  sort_order double precision not null,
  created_at text not null,
  updated_at text not null
);

create table habitos (
  id text primary key,
  identidade text not null,
  area_id text not null,
  acao text not null,
  meta_atual text not null,
  meta_original text not null,
  ancora_tipo text not null,
  ancora_habito_id text,
  ancora_texto text,
  dias_semana jsonb not null,
  horario text,
  local text,
  votos jsonb not null default '{}',
  encolhimento_dismissado_em text,
  criado_em text not null,
  atualizado_em text not null
);

create table calendar_events (
  id text primary key,
  title text not null,
  date text not null,
  end_date text,
  type text not null,
  area_id text,
  project_id text,
  description text,
  location text,
  time text,
  end_time text,  -- 'HH:MM', fim no mesmo dia (blocos de foco)
  task_id text,   -- bloco de foco: tarefa planejada
  color text,
  created_at text not null,
  updated_at text not null
);

create table cronometro_presets (
  id text primary key,
  nome text not null,
  fases jsonb not null,
  area_id text,
  habito_id text,
  pronto boolean not null default false,
  criado_em text not null,
  atualizado_em text not null
);

create table objetivos (
  id text primary key,
  titulo text not null,
  descricao text,
  area_id text,
  habito_ids jsonb not null default '[]',
  status text not null default 'ativo',
  criado_em text not null,
  atualizado_em text not null
);

create table metas (
  id text primary key,
  objetivo_id text not null references objetivos(id) on delete cascade,
  titulo text not null,
  unidade text,
  valor_alvo double precision not null,
  rastreio text not null,
  habito_id text,
  valor_manual double precision,
  prazo text,
  criado_em text not null,
  atualizado_em text not null
);

-- Registros do ritual (check-in da manhã / check-out da noite) — 1 linha por dia/tipo.
create table rituais (
  id text primary key,
  data text not null,
  tipo text not null,
  energia integer not null,
  intencao text,
  vitorias jsonb,
  funcionou text,
  carrega text,
  levar jsonb,       -- noite: vitórias levadas pra amanhã (viram sugestão de manhã)
  criado_em text not null,
  atualizado_em text not null
);

-- Organização: um ciclo por período (semana/mês/semestre/ano), id = `${escala}-${inicio}`.
-- Só nasce quando algo é escrito nele. `itens` = metas (sim/não) e indicadores (número x alvo).
create table ciclos (
  id text primary key,
  escala text not null,
  inicio text not null,
  fim text not null,
  foco text,
  itens jsonb not null default '[]',
  meio_nota text,
  meio_em text,
  nota integer,
  funcionou text,
  nao_funcionou text,
  levar text,
  fechado_em text,
  criado_em text not null,
  atualizado_em text not null
);

-- Celulares inscritos pra receber notificações (Web Push). Uma linha por aparelho/navegador.
create table push_inscricoes (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  aparelho text,
  criado_em text not null
);

-- Tempo de foco: uma linha por bloco de foco do cronômetro (descanso não conta).
-- id = `${sessaoId}-${faseIndex}`, gravado com upsert. Título/projeto/área copiados na hora.
create table sessoes_foco (
  id text primary key,
  inicio text not null,
  fim text not null,
  minutos double precision not null,
  task_id text,
  task_titulo text,
  project_id text,
  area_id text,
  rotulo text,
  preset_id text,
  nota text,
  criado_em text not null
);

-- Agendador dos lembretes: o pg_cron chama /api/notificacoes/enviar a cada 30 min e a rota
-- decide, pela hora do Brasil, se tem lembrete (lib/lembretes.ts). A URL e o CRON_SECRET (o
-- mesmo da Vercel) ficam no Vault, fora deste arquivo. Rodar uma vez, trocando os valores:
--
--   create extension if not exists pg_cron;
--   create extension if not exists pg_net;
--   select vault.create_secret('https://<endereço do app>/api/notificacoes/enviar', 'onda_lembretes_url');
--   select vault.create_secret('<CRON_SECRET>', 'onda_cron_secret');
--   -- preview da Vercel é protegida: chave de Settings → Deployment Protection → Bypass for Automation
--   select vault.create_secret('<chave de bypass>', 'onda_vercel_bypass');
--   select cron.schedule('onda-lembretes', '*/30 * * * *', $$
--     select net.http_get(
--       url := (select decrypted_secret from vault.decrypted_secrets where name = 'onda_lembretes_url'),
--       headers := jsonb_build_object(
--         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'onda_cron_secret'),
--         'x-vercel-protection-bypass', (select decrypted_secret from vault.decrypted_secrets where name = 'onda_vercel_bypass'))
--     );
--   $$);
--
-- Trocar o endereço (ex.: quando o celular for pra produção):
--   select vault.update_secret((select id from vault.secrets where name = 'onda_lembretes_url'), '<nova URL>');
-- Ver se está rodando: select * from net._http_response order by created desc limit 10;
