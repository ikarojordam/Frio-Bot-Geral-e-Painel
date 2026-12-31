'use strict';
// Salário da equipe: Pix, saldo, aprovação, cobranças com QR Code e configuração.
const pix = require('./pix');

module.exports = function salario(app, c) {
  const { supaAdmin, q, h, fail, str, random, now, guard, rateLimit, STAFF, BOSS, webhook, config, WEBHOOK, newAuthClient, notify, baseUrl } = c;
  const api = '/api/suporte';
  const S = guard(STAFF);
  const B = guard(BOSS);
  const D = guard(['dev']);
  const ehDev = (req) => req.admin.role === 'dev';
  const soma = (rows, status) => rows.filter((r) => r.status === status).reduce((n, r) => n + r.valor_cents, 0);

  const equipe = () => q(supaAdmin.from('panel_admins').select('user_id,nome,role,discord_id').eq('ativo', true).in('role', STAFF).order('nome'));
  const avisarDevs = async (titulo, texto) => {
    const devs = await q(supaAdmin.from('panel_admins').select('user_id').eq('role', 'dev').eq('ativo', true));
    for (const d of devs) await notify(d.user_id, 'system', titulo, texto);
  };
  const codigoPix = (p, centavos, txid) => pix.copiaECola({ chave: p.chave ?? p.pix_chave, nome: p.nome ?? p.pix_nome, centavos, txid });

  // saldo aprovado que ainda não entrou em nenhuma cobrança paga
  async function entradas(userId) {
    return q(supaAdmin.from('salary_entries').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1000));
  }

  app.get(`${api}/salario`, S, h(async (req) => {
    const uid = req.user.id;
    const [p, es, pays] = await Promise.all([
      q(supaAdmin.from('staff_pix').select('*').eq('user_id', uid).maybeSingle()),
      entradas(uid),
      q(supaAdmin.from('salary_payments').select('*').eq('user_id', uid).neq('status', 'cancelado').order('created_at', { ascending: false }).limit(50)),
    ]);
    const ids = es.slice(0, 40).map((e) => e.ticket_id);
    const ts = ids.length ? await q(supaAdmin.from('site_tickets').select('id,numero').in('id', ids)) : [];
    const num = new Map(ts.map((t) => [t.id, Number(t.numero)]));
    const receber = soma(es, 'aprovado');
    return {
      pix: p ? { chave: p.chave, tipo: p.tipo, nome: p.nome, banco: p.banco, previa: codigoPix(p, receber, 'PREVIA') } : null,
      saldo: { analise: soma(es, 'analise'), receber, pago: soma(es, 'pago') },
      entradas: es.slice(0, 40).map((e) => ({ ticket: num.get(e.ticket_id), valor: e.valor_cents, status: e.status, em: e.created_at, regras: e.regras })),
      pagamentos: pays.map((x) => ({ valor: x.valor_cents, identificador: x.txid, status: x.status, em: x.pago_em || x.created_at })),
    };
  }));

  // trocar o Pix pede a senha: uma sessão aberta sozinha não desvia o pagamento
  app.put(`${api}/salario/pix`, S, rateLimit(8, 60 * 60 * 1000), h(async (req) => {
    const nome = str(req.body?.nome, 100, 3, 'Nome completo');
    const n = pix.normalizar(req.body?.chave, req.body?.tipo);
    if (!n) fail(400, 'Chave Pix inválida. Use CPF, CNPJ, celular, e-mail ou chave aleatória.');
    if (n.ambigua) fail(409, 'Esses números servem como CPF e como celular. Escolha qual é.', 'AMBIGUA');
    const senha = req.body?.senha;
    if (typeof senha !== 'string' || !senha || senha.length > 256) fail(400, 'Digite sua senha para salvar o Pix.');
    const { data, error } = await newAuthClient().auth.signInWithPassword({ email: req.user.email, password: senha });
    if (error || data?.user?.id !== req.user.id) fail(403, 'Senha incorreta.');
    if (data.session) await supaAdmin.auth.admin.signOut(data.session.access_token, 'local').catch(() => {});
    const antes = await q(supaAdmin.from('staff_pix').select('chave').eq('user_id', req.user.id).maybeSingle());
    const mudou = !!antes && antes.chave !== n.chave;
    await q(supaAdmin.from('staff_pix').upsert({
      user_id: req.user.id, chave: n.chave, tipo: n.tipo, nome, banco: str(req.body?.banco, 60) || null,
      ...(mudou ? { alterado: true } : {}), updated_at: now(),
    }, { onConflict: 'user_id' }));
    // cobranças pendentes apontam para o Pix antigo: cancela
    await q(supaAdmin.from('salary_payments').update({ status: 'cancelado' }).eq('user_id', req.user.id).eq('status', 'pendente'));
    await q(supaAdmin.from('salary_entries').update({ payment_id: null }).eq('user_id', req.user.id).eq('status', 'aprovado'));
    if (mudou) {
      await avisarDevs('Pix alterado', `${req.admin.nome} trocou a chave Pix. Confira antes de pagar.`);
      await webhook('salario', 'Pix alterado', [`${req.admin.nome} trocou a chave Pix.`]);
    }
    return {};
  }));

  // ── painel de pagamento (dev e admin) ──
  app.get(`${api}/pagar`, B, h(async () => {
    const pessoas = await equipe();
    const [pixes, abertas, pendentes, analise] = await Promise.all([
      q(supaAdmin.from('staff_pix').select('*')),
      q(supaAdmin.from('salary_entries').select('user_id,valor_cents,status').in('status', ['analise', 'aprovado'])),
      q(supaAdmin.from('salary_payments').select('*').eq('status', 'pendente')),
      q(supaAdmin.from('salary_entries').select('*').eq('status', 'analise').order('created_at', { ascending: true }).limit(100)),
    ]);
    const ids = analise.map((e) => e.ticket_id);
    const ts = ids.length ? await q(supaAdmin.from('site_tickets').select('id,numero,tipo,discord_id,token').in('id', ids)) : [];
    const tm = new Map(ts.map((t) => [t.id, t]));
    const nomes = new Map(pessoas.map((p) => [p.user_id, p.nome]));
    return {
      pessoas: pessoas.map((p) => {
        const x = pixes.find((i) => i.user_id === p.user_id);
        const meus = abertas.filter((e) => e.user_id === p.user_id);
        const pend = pendentes.find((i) => i.user_id === p.user_id);
        return {
          id: p.user_id, nome: p.nome, cargo: p.role, discord_id: p.discord_id,
          pix: x ? { chave: x.chave, tipo: x.tipo, nome: x.nome, banco: x.banco, alterado: x.alterado } : null,
          analise: soma(meus, 'analise'), receber: soma(meus, 'aprovado'),
          pendente: pend ? { code: pend.code, valor: pend.valor_cents } : null,
        };
      }),
      analise: analise.map((e) => {
        const t = tm.get(e.ticket_id);
        return { id: e.id, nome: nomes.get(e.user_id) || 'Ex-membro', valor: e.valor_cents, regras: e.regras, modo: e.modo, ticket: t ? Number(t.numero) : null, url: t ? `/ticket/${t.tipo}/${t.discord_id}/${t.token}` : null };
      }),
    };
  }));

  app.post(`${api}/pagar/decidir`, B, h(async (req) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 100).map((x) => c.uuid(x));
    const aprovar = req.body?.aprovar === true;
    if (!ids.length) fail(400, 'Escolha pelo menos um.');
    const cfg = await config();
    let feitos = 0, pulados = 0;
    for (const id of ids) {
      const e = await q(supaAdmin.from('salary_entries').select('*').eq('id', id).eq('status', 'analise').maybeSingle());
      // ninguém além do dev aprova o próprio pagamento
      if (!e || (e.user_id === req.user.id && !ehDev(req))) { pulados++; continue; }
      let valor = e.valor_cents;
      if (ids.length === 1 && req.body.valor !== undefined) {
        valor = Math.round(Number(req.body.valor));
        if (!Number.isInteger(valor) || valor < 0 || valor > cfg.max_ticket_cents) fail(400, 'Valor fora do limite por ticket.');
      }
      if (aprovar) {
        const inicio = new Date(); inicio.setUTCDate(1); inicio.setUTCHours(3, 0, 0, 0); // meia-noite em Brasília
        if (inicio > new Date()) inicio.setUTCMonth(inicio.getUTCMonth() - 1);
        const mes = await q(supaAdmin.from('salary_entries').select('valor_cents,status').eq('user_id', e.user_id).in('status', ['aprovado', 'pago']).gte('created_at', inicio.toISOString()));
        const usado = mes.reduce((n, r) => n + r.valor_cents, 0);
        valor = Math.min(valor, Math.max(0, cfg.max_mes_cents - usado));
      }
      const rows = await q(supaAdmin.from('salary_entries').update({ status: aprovar ? 'aprovado' : 'recusado', valor_cents: valor, decidido_por: req.user.id }).eq('id', id).eq('status', 'analise').select('id'));
      if (rows.length) feitos++; else pulados++;
    }
    return { feitos, pulados };
  }));

  // cria uma cobrança com o saldo aprovado de cada pessoa escolhida
  app.post(`${api}/pagar/gerar`, B, h(async (req) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 100).map((x) => c.uuid(x));
    if (!ids.length) fail(400, 'Escolha pelo menos um.');
    const geradas = [], puladas = [];
    for (const uid of ids) {
      const p = await q(supaAdmin.from('staff_pix').select('*').eq('user_id', uid).maybeSingle());
      if (!p) { puladas.push('sem Pix'); continue; }
      if (await q(supaAdmin.from('salary_payments').select('id').eq('user_id', uid).eq('status', 'pendente').maybeSingle())) { puladas.push('já há cobrança'); continue; }
      const es = await q(supaAdmin.from('salary_entries').select('id,valor_cents').eq('user_id', uid).eq('status', 'aprovado').is('payment_id', null).limit(1000));
      const total = es.reduce((n, e) => n + e.valor_cents, 0);
      if (total <= 0) { puladas.push('sem saldo'); continue; }
      const code = random(18);
      const txid = `EMPRESAFRIO${random(12).replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase()}`;
      let pay;
      try {
        [pay] = await q(supaAdmin.from('salary_payments').insert({ code, user_id: uid, valor_cents: total, txid, pix_chave: p.chave, pix_nome: p.nome, criado_por: req.user.id }).select('*'));
      } catch (e) { if (e.dbCode === '23505') { puladas.push('já há cobrança'); continue; } throw e; }
      await q(supaAdmin.from('salary_entries').update({ payment_id: pay.id }).in('id', es.map((e) => e.id)).eq('status', 'aprovado'));
      geradas.push({ code, valor: total });
    }
    return { geradas, puladas };
  }));

  app.get(`${api}/pagar/:code`, B, h(async (req) => {
    const code = String(req.params.code || '');
    if (!/^[\w-]{20,60}$/.test(code)) fail(404, 'Cobrança não encontrada.');
    const p = await q(supaAdmin.from('salary_payments').select('*').eq('code', code).maybeSingle());
    if (!p) fail(404, 'Cobrança não encontrada.');
    const pessoa = await q(supaAdmin.from('panel_admins').select('nome,role,discord_id').eq('user_id', p.user_id).maybeSingle());
    const x = await q(supaAdmin.from('staff_pix').select('banco,alterado,tipo').eq('user_id', p.user_id).maybeSingle());
    const aluno = await q(supaAdmin.from('academy_students').select('avatar_url').eq('user_id', p.user_id).maybeSingle()).catch(() => null);
    const aberta = p.status === 'pendente';
    return {
      pagamento: {
        id: p.id, status: p.status, valor: p.valor_cents, identificador: p.txid, criado: p.created_at, pago_em: p.pago_em,
        // depois de pago, o código some para ninguém pagar duas vezes
        chave: aberta ? p.pix_chave : null, copia: aberta ? codigoPix(p, p.valor_cents, p.txid) : null,
        nome_pix: p.pix_nome, banco: x?.banco || null, tipo: x?.tipo || null, alterado: !!x?.alterado && aberta,
        nome: pessoa?.nome, cargo: pessoa?.role, discord_id: pessoa?.discord_id, avatar: aluno?.avatar_url || null, saldo: p.valor_cents,
      },
    };
  }));

  app.post(`${api}/pagar/marcar`, B, h(async (req) => {
    let codes = (Array.isArray(req.body?.codes) ? req.body.codes : []).slice(0, 200).filter((x) => typeof x === 'string');
    if (req.body?.todos === true) codes = (await q(supaAdmin.from('salary_payments').select('code').eq('status', 'pendente').limit(200))).map((x) => x.code);
    if (!codes.length) fail(400, 'Nenhuma cobrança escolhida.');
    let pagos = 0, total = 0;
    for (const code of codes) {
      const p = await q(supaAdmin.from('salary_payments').select('*').eq('code', code).eq('status', 'pendente').maybeSingle());
      if (!p || (p.user_id === req.user.id && !ehDev(req))) continue;
      const rows = await q(supaAdmin.from('salary_payments').update({ status: 'pago', pago_em: now(), pago_por: req.user.id }).eq('id', p.id).eq('status', 'pendente').select('id'));
      if (!rows.length) continue;
      await q(supaAdmin.from('salary_entries').update({ status: 'pago' }).eq('payment_id', p.id));
      await q(supaAdmin.from('staff_pix').update({ alterado: false }).eq('user_id', p.user_id));
      await notify(p.user_id, 'system', 'Pagamento enviado', `R$ ${(p.valor_cents / 100).toFixed(2).replace('.', ',')} · ${p.txid}`);
      pagos++; total += p.valor_cents;
    }
    if (pagos) await webhook('salario', 'Pagamentos marcados como pagos', [`${pagos} pessoa(s) · R$ ${(total / 100).toFixed(2).replace('.', ',')}`, `Por ${req.admin.nome}`], `${baseUrl()}/pagar-funcionario`);
    return { pagos };
  }));

  app.post(`${api}/pagar/cancelar`, B, h(async (req) => {
    const rows = await q(supaAdmin.from('salary_payments').update({ status: 'cancelado' }).eq('code', String(req.body?.code || '')).eq('status', 'pendente').select('id'));
    if (!rows.length) fail(409, 'Esta cobrança não está pendente.');
    await q(supaAdmin.from('salary_entries').update({ payment_id: null }).eq('payment_id', rows[0].id).eq('status', 'aprovado'));
    return {};
  }));

  // ── configuração (só dev). O endereço do webhook nunca volta para o navegador ──
  const mascara = (u) => (u ? `…${u.slice(-6)}` : null);
  app.get(`${api}/config`, D, h(async () => {
    const x = await config();
    return { config: { base: x.base_cents, max_ticket: x.max_ticket_cents, max_mes: x.max_mes_cents, modo: x.modo, webhook_tickets: mascara(x.webhook_tickets), webhook_salario: mascara(x.webhook_salario) }, regras: require('./regras').REGRAS.map((r) => ({ texto: r[1], pontos: r[2] })) };
  }));
  app.put(`${api}/config`, D, rateLimit(20, 60 * 60 * 1000), h(async (req) => {
    const b = req.body || {};
    const cents = (v, max, label) => { const n = Math.round(Number(v)); if (!Number.isInteger(n) || n < 0 || n > max) fail(400, `${label} inválido.`); return n; };
    const atual = await config();
    const patch = {
      id: 1, base_cents: cents(b.base, 100000, 'Valor por ticket'), max_ticket_cents: cents(b.max_ticket, 100000, 'Máximo por ticket'), max_mes_cents: cents(b.max_mes, 10000000, 'Máximo por mês'),
      modo: ['rigorosa', 'equilibrada', 'generosa'].includes(b.modo) ? b.modo : fail(400, 'Modo inválido.'),
      webhook_tickets: atual.webhook_tickets || null, webhook_salario: atual.webhook_salario || null, updated_at: now(),
    };
    for (const k of ['webhook_tickets', 'webhook_salario']) {
      if (b[k] === '-') patch[k] = null;
      else if (b[k]) { if (!WEBHOOK.test(String(b[k]))) fail(400, 'Use um endereço de webhook do Discord.'); patch[k] = String(b[k]); }
    }
    await q(supaAdmin.from('salary_config').upsert(patch, { onConflict: 'id' }));
    return {};
  }));
};
