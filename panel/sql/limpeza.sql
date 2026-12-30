-- FRIO · Limpeza do banco. Rode no SQL Editor do Supabase. APAGA DADOS: não tem como desfazer.
begin;

-- 1) Registros repetidos do bot consultando o painel (quase todo o peso do histórico)
delete from public.site_audit_log where action = 'POST_/api/bot-jobs' and success;

-- 2) Tabelas vazias, nunca gravadas e sem uso no código analisado.
--    Se alguma tiver ganho dados desde a análise, ela é mantida.
do $$
declare t text; tem boolean;
begin
  foreach t in array array[
    'affiliates',
    'authorized_users',
    'autoresponses',
    'behavior_profiles',
    'cart_items',
    'carts',
    'change_windows',
    'commissions',
    'config_versions',
    'coupon_uses',
    'dev_global_settings',
    'ff_events',
    'ff_prefs',
    'ff_streamer_mediations',
    'ff_streamer_mediator_queue',
    'guild_audit_logs',
    'guild_security_config',
    'guild_security_whitelist',
    'incident_events',
    'mind_knowledge',
    'mind_sessions_audit',
    'order_deliveries',
    'payments',
    'premium_coupons',
    'protected_assets',
    'recovery_jobs',
    'reviews',
    'sale_logs',
    'shadow_state',
    'suggestions',
    'transactions',
    'trust_capabilities',
    'trust_rules',
    'verified_members',
    'vocabulary'
  ] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('select exists(select 1 from public.%I)', t) into tem;
    if tem then raise notice 'Mantida (tem dados): %', t;
    else execute format('drop table public.%I', t); end if;
  end loop;
end $$;

commit;

-- 3) Depois, rode SOZINHA a linha abaixo para devolver o espaço ao disco:
-- vacuum full public.site_audit_log;
