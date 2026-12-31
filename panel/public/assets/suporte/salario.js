'use strict';
/* Meu salário, pagamentos, página da cobrança e configuração. */
const TIPOS_PIX = { cpf: 'CPF', cnpj: 'CNPJ', celular: 'Celular', email: 'E-mail', aleatoria: 'Chave aleatória' };
const regrasHtml = (r) => `<ul class="rules">${(r || []).map((x) => `<li><span>${esc(x.texto)}</span><b class="${x.pontos === 'zera' || x.pontos < 0 ? 'neg' : 'pos'}">${x.pontos === 'zera' ? 'zera' : `${x.pontos > 0 ? '+' : ''}${x.pontos}%`}</b></li>`).join('')}</ul>`;
const stat = (label, value, i) => `<div class="card stat rise" style="--i:${i}"><span>${label}</span><b>${money(value)}</b></div>`;

/* cartão do Pix: é o que dev e admin enxergam na hora de pagar */
function cartaoPix({ nome, pix, copia, valor, avatarUrl, sub }) {
  return `<div class="pixcard"><div class="person">${avatar(avatarUrl, nome, 'big')}<div><b>${esc(nome)}</b><small>${esc(sub || '')}</small></div></div>
    <dl class="review"><dt>Nome no Pix</dt><dd>${esc(pix.nome)}</dd>${pix.banco ? `<dt>Banco</dt><dd>${esc(pix.banco)}</dd>` : ''}<dt>${TIPOS_PIX[pix.tipo] || 'Chave'}</dt><dd class="key">${esc(pix.chave)}</dd><dt>Valor</dt><dd><b>${valor > 0 ? money(valor) : 'sem saldo agora'}</b></dd></dl>
    ${qrSvg(copia)}<button type="button" class="btn ghost" data-copy="${esc(copia)}">${icon('copy')}Copiar código Pix</button></div>`;
}
const ligarCopia = (el) => $$('[data-copy]', el).forEach((b) => b.onclick = () => copiar(b.dataset.copy));

route(/^\/salario$/, async (view) => {
  if (!ME.equipe) throw new Error('Área restrita à equipe.');
  const d = await api('/api/suporte/salario');
  view.innerHTML = `<header class="head"><h1>Meu salário</h1><div class="row">${d.pix ? '<button class="btn ghost" id="ver">Ver meu Pix</button>' : ''}<button class="btn" id="edit">${d.pix ? 'Editar Pix' : 'Cadastrar Pix'}</button></div></header>
    <div class="stats">${stat('A receber', d.saldo.receber, 0)}${stat('Em análise', d.saldo.analise, 1)}${stat('Total pago', d.saldo.pago, 2)}</div>
    <div class="cols">
      <section class="card"><h3>Pagamentos</h3>${d.pagamentos.length ? `<ul class="list">${d.pagamentos.map((p) => `<li><div><b>${money(p.valor)}</b><small>${esc(p.identificador)} · ${when(p.em)}</small></div>${chip(p.status)}</li>`).join('')}</ul>` : '<p class="muted">Nenhum pagamento ainda.</p>'}</section>
      <section class="card"><h3>Atendimentos</h3>${d.entradas.length ? `<ul class="list">${d.entradas.map((e) => `<li><details><summary><div><b>Ticket #${e.ticket}</b><small>${when(e.em)}</small></div><span>${money(e.valor)}</span>${chip(e.status)}</summary>${regrasHtml(e.regras)}</details></li>`).join('')}</ul>` : '<p class="muted">Os tickets que você encerrar aparecem aqui.</p>'}</section>
    </div>`;
  const ver = $('#ver', view);
  if (ver) ver.onclick = () => modal(`<h2>Assim o admin vê</h2>${cartaoPix({ nome: ME.nome, pix: d.pix, copia: d.pix.previa, valor: d.saldo.receber, sub: 'Equipe' })}<div class="row end"><button class="btn" data-close>Fechar</button></div>`, ligarCopia);
  $('#edit', view).onclick = () => {
    const p = d.pix || {};
    modal(`<h2>${d.pix ? 'Editar' : 'Cadastrar'} Pix</h2><form>
      <label>Nome completo<input name="nome" required maxlength="100" value="${esc(p.nome || '')}" autocomplete="name"></label>
      <label>Chave Pix<input name="chave" required maxlength="77" value="${esc(p.chave || '')}" placeholder="CPF, celular, e-mail ou chave aleatória" autocomplete="off"></label>
      <label class="which" hidden>Esse número é<select name="tipo"><option value="">Escolha</option><option value="cpf">CPF</option><option value="celular">Celular</option></select></label>
      <label>Banco <em>opcional</em><input name="banco" maxlength="60" value="${esc(p.banco || '')}"></label>
      <label>Sua senha<input name="senha" type="password" required maxlength="256" autocomplete="current-password"></label>
      <div class="row end"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">Salvar</button></div></form>`,
    (m, close) => {
      const f = $('form', m);
      f.onsubmit = (e) => {
        e.preventDefault();
        const btn = $('button:not([type])', f);
        btn.disabled = true;
        api('/api/suporte/salario/pix', { method: 'PUT', body: Object.fromEntries(new FormData(f)) })
          .then(() => { close(); toast('Pix salvo.'); render(); })
          .catch((err) => { if (err.code === 'AMBIGUA') $('.which', f).hidden = false; toast(err.message, true); })
          .finally(() => { btn.disabled = false; });
      };
    });
  };
});

route(/^\/pagar-funcionario$/, async (view) => {
  if (!ME.chefe) throw new Error('Área restrita a dev e admin.');
  const d = await api('/api/suporte/pagar');
  const pendentes = d.pessoas.filter((p) => p.pendente);
  view.innerHTML = `<header class="head"><h1>Pagamentos</h1><div class="row"><button class="btn ghost" id="gerar">Gerar cobranças</button><button class="btn ghost" id="marcar" ${pendentes.length ? '' : 'disabled'}>Marcar como pago</button><button class="btn" id="todos" ${pendentes.length ? '' : 'disabled'}>Pagar todos</button></div></header>
    ${d.analise.length ? `<section class="card"><div class="row between"><h3>Aguardando aprovação (${d.analise.length})</h3><button class="btn small" id="aprovarTodos">Aprovar todos</button></div><ul class="list">${d.analise.map((e) => `<li data-id="${esc(e.id)}" data-v="${e.valor}"><details><summary><div><b>${esc(e.nome)}</b><small>${e.url ? `Ticket #${e.ticket}` : ''} · modo ${esc(e.modo)}</small></div><span>${money(e.valor)}</span></summary>${regrasHtml(e.regras)}${e.url ? `<a href="${esc(e.url)}" data-link>Ver conversa</a>` : ''}</details><div class="row"><button class="btn small" data-ok>Aprovar</button><button class="btn small ghost" data-val>Outro valor</button><button class="btn small danger" data-no>Recusar</button></div></li>`).join('')}</ul></section>` : ''}
    <div class="grid">${d.pessoas.map((p, i) => `<article class="card rise" style="--i:${Math.min(i, 12)}">
      <div class="person">${avatar(null, p.nome)}<div><b>${esc(p.nome)}</b><small>${esc(p.cargo)} · ${esc(p.discord_id || 'sem Discord')}</small></div></div>
      ${p.pix ? `<dl class="review"><dt>Pix</dt><dd class="key">${esc(p.pix.chave)}</dd><dt>Nome</dt><dd>${esc(p.pix.nome)}</dd>${p.pix.banco ? `<dt>Banco</dt><dd>${esc(p.pix.banco)}</dd>` : ''}</dl>${p.pix.alterado ? '<p class="warn">Pix alterado: confira antes de pagar.</p>' : ''}` : '<p class="muted">Ainda não cadastrou o Pix.</p>'}
      <div class="row between"><span class="muted">A receber</span><b>${money(p.receber)}</b></div>
      ${p.pendente ? `<a class="btn" href="/pagar-salario/${esc(p.pendente.code)}" data-link>Pagar ${money(p.pendente.valor)}</a>` : ''}</article>`).join('')}</div>`;

  const decidir = (btn, ids, aprovar, valor) => act(btn, async () => {
    const r = await api('/api/suporte/pagar/decidir', { method: 'POST', body: { ids, aprovar, valor } });
    toast(r.pulados ? `${r.feitos} feito(s). ${r.pulados} pulado(s): outra pessoa precisa aprovar o seu.` : 'Feito.');
    render();
  });
  $$('li[data-id]', view).forEach((li) => {
    $('[data-ok]', li).onclick = (e) => decidir(e.currentTarget, [li.dataset.id], true);
    $('[data-no]', li).onclick = async (e) => { const b = e.currentTarget; if (await confirmar('Recusar este valor?', 'O atendimento não será pago.', 'Recusar', true)) decidir(b, [li.dataset.id], false); };
    $('[data-val]', li).onclick = (e) => {
      const b = e.currentTarget;
      modal(`<h2>Aprovar com outro valor</h2><label>Valor em reais<input type="number" min="0" step="0.01" value="${(Number(li.dataset.v) / 100).toFixed(2)}"></label><div class="row end"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Aprovar</button></div>`,
        (m, close) => $('[data-ok]', m).onclick = () => { const v = Math.round(Number($('input', m).value) * 100); close(); decidir(b, [li.dataset.id], true, v); });
    };
  });
  const all = $('#aprovarTodos', view);
  if (all) all.onclick = async () => { if (await confirmar('Aprovar todos?', `${d.analise.length} atendimento(s) com o valor sugerido.`, 'Aprovar')) decidir(all, d.analise.map((e) => e.id), true); };

  const escolher = (titulo, pessoas, extra, acao) => modal(`<h2>${titulo}</h2><div class="checks">${pessoas.map((p) => `<label><input type="checkbox" value="${esc(extra.value(p))}" checked><span>${esc(p.nome)}</span><b>${money(extra.total(p))}</b></label>`).join('')}</div><div class="row end"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Confirmar</button></div>`,
    (m, close) => $('[data-ok]', m).onclick = (e) => act(e.currentTarget, async () => { const v = $$('input:checked', m).map((x) => x.value); if (!v.length) return toast('Escolha pelo menos um.', true); await acao(v); close(); render(); }));

  $('#gerar', view).onclick = () => {
    const aptos = d.pessoas.filter((p) => p.pix && p.receber > 0 && !p.pendente);
    if (!aptos.length) return toast('Ninguém com saldo aprovado e Pix para gerar.', true);
    escolher('Gerar cobranças', aptos, { value: (p) => p.id, total: (p) => p.receber }, async (ids) => { const r = await api('/api/suporte/pagar/gerar', { method: 'POST', body: { ids } }); toast(`${r.geradas.length} cobrança(s) gerada(s).`); });
  };
  $('#marcar', view).onclick = () => escolher('Quem já foi pago?', pendentes, { value: (p) => p.pendente.code, total: (p) => p.pendente.valor }, async (codes) => { const r = await api('/api/suporte/pagar/marcar', { method: 'POST', body: { codes } }); toast(`${r.pagos} marcado(s) como pago.`); });
  $('#todos', view).onclick = async (e) => {
    const b = e.currentTarget;
    const total = pendentes.reduce((n, p) => n + p.pendente.valor, 0);
    if (!(await confirmar('Marcar todos como pagos?', `${pendentes.length} pessoa(s), ${money(total)}. Só confirme depois de fazer os Pix no banco: o site não transfere dinheiro.`, 'Marcar todos'))) return;
    act(b, async () => { const r = await api('/api/suporte/pagar/marcar', { method: 'POST', body: { todos: true } }); toast(`${r.pagos} marcado(s) como pago.`); render(); });
  };
});

route(/^\/pagar-salario\/([\w-]{20,60})$/, async (view, [code]) => {
  if (!ME.chefe) throw new Error('Área restrita a dev e admin.');
  const { pagamento: p } = await api(`/api/suporte/pagar/${code}`);
  const aberta = p.status === 'pendente';
  view.innerHTML = `<header class="head"><a class="btn ghost" href="/pagar-funcionario" data-link>${icon('back')}Pagamentos</a>${chip(p.status)}</header>
    <section class="card paypage rise">
      ${aberta ? `${p.alterado ? '<p class="warn">Esta pessoa trocou o Pix. Confira a chave antes de pagar.</p>' : ''}
        ${cartaoPix({ nome: p.nome, avatarUrl: p.avatar, sub: `${p.cargo} · ${p.discord_id || ''}`, pix: { nome: p.nome_pix, banco: p.banco, tipo: p.tipo, chave: p.chave }, copia: p.copia, valor: p.valor })}
        <p class="muted">Identificador: <b>${esc(p.identificador)}</b></p>
        <button class="btn ghost" id="link">${icon('copy')}Copiar link desta página</button>
        <button class="btn" id="pago">${icon('check')}Marcar como pago</button><button class="btn danger" id="cancelar">Cancelar cobrança</button>
        <p class="muted small">Um código copiado continua pagável no banco. Pague uma vez só e marque como pago.</p>`
    : `<div class="done">${icon(p.status === 'pago' ? 'check' : 'x')}<h2>${p.status === 'pago' ? 'Pago' : 'Cobrança cancelada'}</h2><p>${esc(p.nome)} · ${money(p.valor)}</p><p class="muted">${esc(p.identificador)} · ${when(p.pago_em || p.criado)}</p></div>`}
    </section>`;
  ligarCopia(view);
  if (!aberta) return;
  $('#link', view).onclick = () => copiar(location.href, 'Link copiado. Só dev e admin logados conseguem abrir.');
  $('#pago', view).onclick = async (e) => {
    const b = e.currentTarget;
    if (await confirmar('Já fez o Pix?', `${money(p.valor)} para ${p.nome_pix}.`, 'Sim, está pago')) act(b, async () => { const r = await api('/api/suporte/pagar/marcar', { method: 'POST', body: { codes: [code] } }); if (!r.pagos) throw new Error('Outra pessoa da gestão precisa confirmar este pagamento.'); render(); });
  };
  $('#cancelar', view).onclick = async (e) => {
    const b = e.currentTarget;
    if (await confirmar('Cancelar a cobrança?', 'O saldo volta para "a receber".', 'Cancelar cobrança', true)) act(b, async () => { await api('/api/suporte/pagar/cancelar', { method: 'POST', body: { code } }); render(); });
  };
});

route(/^\/salario\/configurar$/, async (view) => {
  if (!ME.dev) throw new Error('Área restrita ao dev.');
  const { config: c, regras } = await api('/api/suporte/config');
  const real = (v) => (v / 100).toFixed(2);
  const hook = (name, label, atual) => `<label>${label} <em>${atual ? `configurado (${esc(atual)})` : 'não configurado'}</em><input name="${name}" type="url" maxlength="300" placeholder="${atual ? 'Cole outro para trocar, ou - para remover' : 'https://discord.com/api/webhooks/...'}" autocomplete="off"></label>`;
  view.innerHTML = `<header class="head"><h1>Configurar salário</h1></header><div class="cols"><section class="card"><form>
      <label>Valor por ticket (R$)<input name="base" type="number" min="0" step="0.01" value="${real(c.base)}" required></label>
      <label>Máximo por ticket (R$)<input name="max_ticket" type="number" min="0" step="0.01" value="${real(c.max_ticket)}" required></label>
      <label>Máximo por pessoa no mês (R$)<input name="max_mes" type="number" min="0" step="0.01" value="${real(c.max_mes)}" required></label>
      <label>Modo de avaliação<select name="modo">${['rigorosa', 'equilibrada', 'generosa'].map((m) => `<option value="${m}" ${c.modo === m ? 'selected' : ''}>${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>
      ${hook('webhook_tickets', 'Webhook dos tickets', c.webhook_tickets)}${hook('webhook_salario', 'Webhook dos pagamentos', c.webhook_salario)}
      <button class="btn">Salvar</button></form></section>
    <section class="card"><h3>Regras da avaliação (${regras.length})</h3><p class="muted">São regras fixas, não um modelo de IA. O valor sugerido só vale depois que alguém aprova.</p>${regrasHtml(regras)}</section></div>`;
  $('form', view).onsubmit = (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    for (const k of ['base', 'max_ticket', 'max_mes']) b[k] = Math.round(Number(b[k]) * 100);
    act($('button', e.target), async () => { await api('/api/suporte/config', { method: 'PUT', body: b }); toast('Configuração salva.'); render(); });
  };
});
