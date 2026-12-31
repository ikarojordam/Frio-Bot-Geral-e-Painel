-- FRIO · Suporte (tickets) e Salário. Só cria coisas novas; pode rodar mais de uma vez.
create table if not exists site_tickets (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  token text not null unique,
  tipo text not null check (tipo in ('duvida','problema','outro')),
  assunto text not null,
  texto text not null,
  status text not null default 'aberto' check (status in ('aberto','atendimento','resolvido','fechado')),
  user_id uuid not null,
  user_nome text,
  user_avatar text,
  discord_id text not null,
  atendente_id uuid,
  atendente_nome text,
  nota int check (nota between 1 and 5),
  reaberturas int not null default 0,
  transferencias int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  assumido_em timestamptz,
  resolvido_em timestamptz,
  fechado_em timestamptz,
  anexos_apagados boolean not null default false
);
create index if not exists site_tickets_user on site_tickets (user_id, status);
create index if not exists site_tickets_status on site_tickets (status, updated_at);

create table if not exists site_ticket_msgs (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references site_tickets(id) on delete cascade,
  autor_id uuid not null,
  autor_nome text,
  equipe boolean not null default false,
  texto text,
  anexo_path text,
  anexo_tipo text,
  created_at timestamptz not null default now()
);
create index if not exists site_ticket_msgs_ticket on site_ticket_msgs (ticket_id, id);

create table if not exists site_ticket_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references site_tickets(id) on delete cascade,
  actor_id uuid,
  actor_nome text,
  acao text not null,
  detalhe text,
  created_at timestamptz not null default now()
);

create index if not exists site_ticket_events_ticket on site_ticket_events (ticket_id);

create table if not exists site_presence (
  user_id uuid primary key,
  equipe boolean not null default false,
  last_seen timestamptz not null default now()
);

create table if not exists staff_pix (
  user_id uuid primary key,
  chave text not null,
  tipo text not null,
  nome text not null,
  banco text,
  alterado boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists salary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  ticket_id uuid not null unique references site_tickets(id) on delete cascade,
  valor_cents int not null default 0 check (valor_cents >= 0),
  status text not null default 'analise' check (status in ('analise','aprovado','recusado','pago')),
  modo text,
  regras jsonb not null default '[]',
  payment_id uuid,
  decidido_por uuid,
  created_at timestamptz not null default now()
);
create index if not exists salary_entries_user on salary_entries (user_id, status);

create table if not exists salary_payments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  user_id uuid not null,
  valor_cents int not null check (valor_cents > 0),
  txid text not null,
  pix_chave text not null,
  pix_nome text not null,
  status text not null default 'pendente' check (status in ('pendente','pago','cancelado')),
  criado_por uuid,
  pago_por uuid,
  created_at timestamptz not null default now(),
  pago_em timestamptz
);
-- só um pagamento pendente por pessoa: impede gerar duas cobranças do mesmo saldo
create unique index if not exists salary_payments_um_pendente on salary_payments (user_id) where status = 'pendente';

create table if not exists salary_config (
  id int primary key check (id = 1),
  base_cents int not null default 200,
  max_ticket_cents int not null default 500,
  max_mes_cents int not null default 50000,
  modo text not null default 'equilibrada' check (modo in ('rigorosa','equilibrada','generosa')),
  webhook_tickets text,
  webhook_salario text,
  updated_at timestamptz not null default now()
);
insert into salary_config (id) values (1) on conflict (id) do nothing;

do $$
declare t text;
begin
  foreach t in array array['site_tickets','site_ticket_msgs','site_ticket_events','site_presence','staff_pix','salary_entries','salary_payments','salary_config'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on public.%I from anon, authenticated', t);
      execute format('grant all on public.%I to service_role', t);
    end if;
  end loop;
end $$;

-- Arquivos dos tickets: bucket privado, só imagem e vídeo, até 50 MB
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('tickets', 'tickets', false, 52428800, array['image/png','image/jpeg','image/webp','video/mp4','video/webm','video/quicktime'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;
