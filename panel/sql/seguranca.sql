-- FRIO · Reforço de segurança do banco. Cole no SQL Editor do Supabase e rode inteiro.
-- O site e os bots continuam funcionando porque usam a chave service_role (só no servidor).
-- Pode rodar mais de uma vez.
begin;

-- 1) Corrige o cadastro: o site grava o cargo 'membro', que o banco recusava
alter table public.panel_admins drop constraint if exists panel_admins_role_check;
alter table public.panel_admins add constraint panel_admins_role_check
  check (role in ('dev','admin','funcionario','cliente','membro','pending'));

-- 2) RLS ligado em todas as tabelas
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity loop
    execute format('alter table public.%I enable row level security', t.relname);
  end loop;
end $$;

-- 3) Navegador (anon e usuário logado) não lê nem grava tabela nenhuma direto
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- 4) Funções: só o servidor executa, e com search_path fixo
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as assinatura from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.assinatura);
    execute format('grant execute on function %s to service_role', f.assinatura);
    execute format('alter function %s set search_path = public, extensions, pg_temp', f.assinatura);
  end loop;
end $$;

-- 5) O que for criado daqui pra frente já nasce fechado
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;
alter default privileges in schema public grant execute on functions to service_role;

-- 6) Bucket público do Academy aceita só imagem de até 8 MB
update storage.buckets set file_size_limit = 8388608,
  allowed_mime_types = array['image/png','image/jpeg','image/webp']
where id = 'academy-public';

commit;
