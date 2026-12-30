-- FRIO · Dá DEV total a uma pessoa. Rode SOMENTE no SQL Editor do Supabase.
-- A pessoa precisa ter criado a conta no site antes.
-- Troque o e-mail abaixo e rode.
do $$
declare
  v_email text := lower(trim('TROQUE@AQUI.COM'));
  v_id uuid;
  v_discord text;
begin
  select id into v_id from auth.users where lower(email) = v_email;
  if v_id is null then
    raise exception 'Nenhuma conta com o e-mail %. Crie a conta no site primeiro.', v_email;
  end if;

  insert into public.panel_admins (user_id, email, nome, role, plan, ativo, banned, is_owner,
      pode_gerar_keys, email_confirmed, approved_at, approved_by)
  values (v_id, v_email, split_part(v_email, '@', 1), 'dev', 'unlimited', true, false, true,
      true, true, now(), 'sql')
  on conflict (user_id) do update set role = 'dev', plan = 'unlimited', ativo = true, banned = false,
      is_owner = true, pode_gerar_keys = true, email_confirmed = true,
      approved_at = now(), approved_by = 'sql', updated_at = now();

  -- DEV também na segurança do bot, se a conta tiver Discord vinculado
  select discord_id into v_discord from public.panel_admins where user_id = v_id;
  if v_discord is not null and to_regclass('public.security_v2_devs') is not null then
    insert into public.security_v2_devs (user_id, label, added_by, updated_at)
    select v_discord, v_email, 'sql', now()
    where not exists (select 1 from public.security_v2_devs where user_id = v_discord);
  end if;

  raise notice 'Pronto: % agora é DEV total.', v_email;
end $$;
