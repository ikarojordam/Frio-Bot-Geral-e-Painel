'use strict';
/* Dev e Dono: logs, temas, saúde do sistema e respostas prontas. */
const soDev = () => { if (!ME.dev) throw new Error('Área restrita ao Dev e Dono.'); };

route(/^\/dev\/logs$/, async (view) => {
  soDev();
  const estado = { cat: '', busca: '' };
  const [w, primeiro] = await Promise.all([api('/api/sistema/webhooks'), api('/api/sistema/logs')]);
  view.innerHTML = `<header class="head"><h1>Logs</h1><button class="btn ghost" id="hooks">${icon('gear')}Webhooks</button></header>
    <div class="tabs">${[['', 'Tudo'], ...Object.entries(primeiro.categorias)].map(([k, n]) => `<button data-cat="${k}" class="${k ? '' : 'on'}">${esc(n)}</button>`).join('')}</div>
    <input type="search" id="busca" placeholder="Filtrar por ação, pessoa ou IP" aria-label="Filtrar">
    <section class="card"><ul class="list" id="logs"></ul><button class="btn ghost" id="mais" hidden>Carregar mais antigos</button></section>`;
  const lista = $('#logs', view);
  const mais = $('#mais', view);
  let proximo = null;
  let pedido = 0;
  const linha = (l) => `<li><div class="grow"><b>${esc(l.acao)}</b><small>${esc(l.quem)}${l.ip ? ` · ${esc(l.ip)}` : ''} · ${when(l.em)}${l.detalhe ? ` · ${esc(l.detalhe)}` : ''}</small></div><span class="chip">${esc(primeiro.categorias[l.cat])}</span>${l.ok ? '' : '<span class="chip s-recusado">Falhou</span>'}</li>`;
  const pintar = (r, somar) => {
    if (somar) lista.insertAdjacentHTML('beforeend', r.logs.map(linha).join(''));
    else lista.innerHTML = r.logs.length ? r.logs.map(linha).join('') : '<li class="muted">Nenhum registro.</li>';
    proximo = r.proximo;
    mais.hidden = !proximo;
  };
  const carregar = async (somar) => {
    const id = ++pedido;
    const p = new URLSearchParams({ cat: estado.cat, busca: estado.busca, ...(somar && proximo ? { antes: proximo } : {}) });
    const r = await api(`/api/sistema/logs?${p}`);
    if (id === pedido) pintar(r, somar);
  };
  pintar(primeiro);
  $$('[data-cat]', view).forEach((b) => b.onclick = () => { estado.cat = b.dataset.cat; $$('[data-cat]', view).forEach((x) => x.classList.toggle('on', x === b)); act(null, () => carregar()); });
  let espera;
  $('#busca', view).oninput = (e) => { clearTimeout(espera); estado.busca = e.target.value; espera = setTimeout(() => act(null, () => carregar()), 350); };
  onLeave(() => clearTimeout(espera));
  mais.onclick = () => act(mais, () => carregar(true));

  $('#hooks', view).onclick = () => act(null, async () => {
    const atual = await api('/api/sistema/webhooks');
    modal(`<h2>Webhooks do Discord</h2><p class="muted">Um por categoria. O endereço salvo nunca é mostrado de novo.</p>
      ${atual.categorias.map((c) => `<form data-c="${c.id}"><label>${esc(c.nome)} <em>${c.final ? `ligado (…${esc(c.final)})` : 'desligado'}</em><input name="url" type="url" maxlength="300" placeholder="https://discord.com/api/webhooks/..." autocomplete="off"></label><div class="row"><button class="btn small">Salvar</button>${c.final ? '<button type="button" class="btn small ghost" data-off>Desligar</button>' : ''}</div></form>`).join('')}
      <div class="row end"><button class="btn" data-close>Fechar</button></div>`, (m) => {
      $$('form', m).forEach((f) => {
        const salvar = (btn, url) => act(btn, async () => {
          await api('/api/sistema/webhooks', { method: 'PUT', body: { categoria: f.dataset.c, url } });
          $('em', f).textContent = url ? `ligado (…${url.slice(-6)})` : 'desligado';
          $('input', f).value = '';
          toast(url ? 'Webhook ligado.' : 'Webhook desligado.');
        });
        f.onsubmit = (e) => { e.preventDefault(); const url = $('input', f).value.trim(); if (url) salvar($('button', f), url); else toast('Cole o endereço do webhook.', true); };
        const off = $('[data-off]', f);
        if (off) off.onclick = () => salvar(off, '');
      });
    });
  });
});

route(/^\/dev\/temas$/, async (view) => {
  soDev();
  const d = await api('/api/sistema/temas');
  const off = new Set(d.temas.filter((t) => !t.ligado).map((t) => t.id));
  let ligado = d.ativo;
  view.innerHTML = `<header class="head"><div><h1>Temas automáticos</h1><p class="muted">Entram e saem sozinhos pela data. Painel e Academy usam cores diferentes.</p></div></header>
    <label class="card switch"><span><b>Temas ligados</b><small>Desligue para voltar ao visual padrão em todas as telas</small></span><input type="checkbox" id="todos" ${ligado ? 'checked' : ''}></label>
    <div class="grid">${d.temas.map((t, i) => `<label class="card switch rise" style="--i:${Math.min(i, 12)}" data-t="${t.id}"><i class="sw"></i><span><b>${t.emoji} ${esc(t.nome)}</b><small>${esc(t.quando)}${d.agora === t.id ? ' · ativo agora' : ''}</small></span><input type="checkbox" ${t.ligado ? 'checked' : ''}></label>`).join('')}</div>`;
  d.temas.forEach((t) => { $(`[data-t="${t.id}"] .sw`, view).style.background = `linear-gradient(135deg, ${t.cor} 50%, ${t.cor2} 50%)`; });
  const salvar = () => act(null, async () => {
    await api('/api/sistema/temas', { method: 'PUT', body: { ativo: ligado, off: [...off] } });
    toast('Salvo. Aparece nas telas em até 1 minuto.');
  });
  view.addEventListener('change', (e) => {
    if (e.target.id === 'todos') ligado = e.target.checked;
    else { const id = e.target.closest('[data-t]').dataset.t; if (e.target.checked) off.delete(id); else off.add(id); }
    salvar();
  });
});

route(/^\/dev\/saude$/, async (view) => {
  soDev();
  const d = await api('/api/sistema/saude');
  view.innerHTML = `<header class="head"><h1>Saúde do sistema</h1><button class="btn ghost" id="de-novo">Atualizar</button></header>
    <div class="stats">${Object.entries(d.numeros).map(([n, v], i) => `<div class="card stat rise" style="--i:${i}"><span>${esc(n)}</span><b>${v === null ? '—' : Number(v).toLocaleString('pt-BR')}</b></div>`).join('')}</div>
    <section class="card"><h3>Configuração</h3><ul class="list">${d.itens.map((x) => `<li><span>${esc(x.nome)}</span><span class="chip ${x.ok ? 's-pago' : 's-recusado'}">${x.ok ? 'OK' : 'Verificar'}</span></li>`).join('')}</ul>
    <p class="muted">Banco respondeu em ${Number(d.banco.ms)} ms · Tema de hoje: ${esc(d.tema || 'padrão')}</p></section>`;
  $('#de-novo', view).onclick = () => render();
});

route(/^\/equipe\/respostas$/, async (view) => {
  if (!ME.chefe) throw new Error('Área restrita a dev e admin.');
  const { respostas } = await api('/api/sistema/respostas');
  view.innerHTML = `<header class="head"><div><h1>Respostas prontas</h1><p class="muted">Aparecem para a equipe dentro da conversa. Uma por linha.</p></div></header>
    <section class="card"><form><textarea rows="12" maxlength="12000" aria-label="Respostas, uma por linha">${esc(respostas.join('\n'))}</textarea><div class="row end"><button class="btn">Salvar</button></div></form></section>`;
  $('form', view).onsubmit = (e) => {
    e.preventDefault();
    act($('button', e.target), async () => { await api('/api/sistema/respostas', { method: 'PUT', body: { respostas: $('textarea', view).value.split('\n') } }); toast('Respostas salvas.'); });
  };
});
