-- FRIO · Configurações do sistema (temas, webhooks de log, respostas prontas). Pode rodar mais de uma vez.
create table if not exists site_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table site_settings enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.site_settings from anon, authenticated;
    grant all on public.site_settings to service_role;
  end if;
end $$;
