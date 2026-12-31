'use strict';
/* Telas de ticket: meus tickets, abertura em passos, conversa, fila da equipe e registro. */
const ticketCard = (t, i, equipe) => `<a class="card ticket rise" style="--i:${i}" href="${esc(t.url)}" data-link>
  <div class="row between"><span class="num">#${t.numero} · ${esc(t.assunto)}</span>${chip(t.status)}</div>
  <p>${esc(t.resumo)}</p>
  <small>${equipe ? `${esc(t.nome)} · ` : ''}${t.atendente ? `com ${esc(t.atendente)} · ` : ''}${when(t.atualizado)}</small></a>`;

route(/^\/ticket$/, async (view) => {
  const { tickets } = await api('/api/suporte/tickets');
  view.innerHTML = `<header class="head"><div><h1>Meus tickets</h1><p class="presence ${TEAM_ONLINE ? 'on' : ''}">${TEAM_ONLINE ? 'Equipe online' : 'Equipe offline'}</p></div>
    <a class="btn" href="/ticket/novo" data-link>${icon('plus')}Novo ticket</a></header>
    ${tickets.length ? `<div class="grid">${tickets.map((t, i) => ticketCard(t, i)).join('')}</div>` : empty('chat', 'Nenhum ticket ainda', 'Quando precisar de ajuda, abra um.', '<a class="btn" href="/ticket/novo" data-link>Abrir ticket</a>')}`;
});

/* ── envio de arquivos direto para o armazenamento privado ── */
const TIPOS_ARQUIVO = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'];
function validarArquivo(f) {
  if (!TIPOS_ARQUIVO.includes(f.type)) return 'Envie foto (JPG, PNG, WebP) ou vídeo (MP4, WebM, MOV).';
  const max = f.type.startsWith('video/') ? 50 : 5;
  return f.size > max * 1024 * 1024 ? `${f.name}: máximo de ${max} MB.` : null;
}
async function subir(file) {
  const r = await api('/api/suporte/arquivos', { method: 'POST', body: { mime: file.type, size: file.size } });
  const up = await fetch(r.url, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
  if (!up.ok) throw new Error('Falha ao enviar o arquivo.');
  return { path: r.path, mime: r.mime };
}

/* ── abrir ticket em passos: o que foi preenchido fica guardado ao voltar ── */
const rascunho = { passo: 0, tipo: '', assunto: '', texto: '', arquivos: [] };
const zerar = () => Object.assign(rascunho, { passo: 0, tipo: '', assunto: '', texto: '', arquivos: [] });
const PASSOS = ['Tipo', 'Assunto', 'Explicação', 'Fotos e vídeo', 'Revisão'];
const NOMES_TIPO = { duvida: ['help', 'Dúvida', 'Quero saber como algo funciona'], problema: ['alert', 'Problema', 'Algo não está funcionando'], outro: ['dots', 'Outro', 'Outro assunto'] };

route(/^\/ticket\/novo$/, async (view) => {
  view.innerHTML = `<header class="head"><h1>Novo ticket</h1></header>
    <ol class="steps">${PASSOS.map((p) => `<li><span>${p}</span></li>`).join('')}</ol>
    <section class="card wizard"><div id="step"></div>
    <div class="row between foot"><button class="btn ghost" id="prev">${icon('back')}Anterior</button><button class="btn ghost" id="cancel">Cancelar</button><button class="btn" id="nextb">Próximo${icon('next')}</button></div></section>`;
  const box = $('#step', view);
  const prev = $('#prev', view);
  const next = $('#nextb', view);
  let urls = [];
  const limpar = () => { urls.forEach(URL.revokeObjectURL); urls = []; };
  onLeave(limpar);
  const thumbs = (remover) => rascunho.arquivos.map((a, i) => {
    const u = URL.createObjectURL(a.file); urls.push(u);
    return `<figure>${a.file.type.startsWith('video/') ? `<video src="${u}" muted></video>` : `<img src="${u}" alt="">`}<figcaption>${esc(a.file.name)}</figcaption>${remover ? `<button type="button" data-rm="${i}" aria-label="Remover">${icon('x')}</button>` : ''}</figure>`;
  }).join('');
  const valido = () => [!!rascunho.tipo, !!rascunho.assunto, rascunho.texto.trim().length >= 20, true, true][rascunho.passo];
  const refresh = () => { next.disabled = !valido(); };

  function draw(dir = 1) {
    limpar();
    const p = rascunho.passo;
    $$('.steps li', view).forEach((li, i) => { li.className = i < p ? 'done' : i === p ? 'on' : ''; });
    prev.style.visibility = p ? '' : 'hidden';
    next.innerHTML = p === 4 ? `${icon('check')}Abrir Ticket` : `Próximo${icon('next')}`;
    box.className = dir > 0 ? 'slide-in' : 'slide-back';
    if (p === 0) box.innerHTML = `<h2>Sobre o que é?</h2><div class="choices">${Object.entries(NOMES_TIPO).map(([k, [ic, n, d]]) => `<button type="button" class="choice ${rascunho.tipo === k ? 'on' : ''}" data-tipo="${k}">${icon(ic)}<b>${n}</b><small>${d}</small></button>`).join('')}</div>`;
    if (p === 1) box.innerHTML = `<h2>Qual o assunto?</h2><div class="pills">${Object.entries(ASSUNTOS).map(([k, n]) => `<button type="button" class="pill ${rascunho.assunto === k ? 'on' : ''}" data-assunto="${esc(k)}">${esc(n)}</button>`).join('')}</div>`;
    if (p === 2) box.innerHTML = `<h2>Explique com detalhes</h2><textarea id="texto" maxlength="1500" rows="8" placeholder="O que aconteceu? Desde quando? O que você já tentou?">${esc(rascunho.texto)}</textarea><div class="row between"><small class="muted">Mínimo de 20 caracteres. Nunca envie senhas.</small><small id="count">${rascunho.texto.length}/1500</small></div>`;
    if (p === 3) box.innerHTML = `<h2>Fotos ou vídeo</h2><p class="muted">Opcional, mas ajuda muito. Até 5 arquivos: fotos de 5 MB e vídeos de 50 MB.</p><label class="drop">${icon('clip')}<span>Escolher ou arrastar arquivos</span><input type="file" id="files" multiple accept="${TIPOS_ARQUIVO.join(',')}" hidden></label><div class="thumbs">${thumbs(true)}</div>`;
    if (p === 4) box.innerHTML = `<h2>Confira antes de abrir</h2><dl class="review"><dt>Tipo</dt><dd>${NOMES_TIPO[rascunho.tipo][1]}</dd><dt>Assunto</dt><dd>${esc(ASSUNTOS[rascunho.assunto])}</dd><dt>Explicação</dt><dd class="pre">${esc(rascunho.texto)}</dd></dl><div class="thumbs">${thumbs(false)}</div>`;
    refresh();
  }

  const avancar = (d) => { rascunho.passo = Math.min(4, Math.max(0, rascunho.passo + d)); draw(d); };
  const somar = (lista) => {
    for (const f of lista) {
      if (rascunho.arquivos.length >= 5) { toast('Máximo de 5 arquivos.', true); break; }
      const erro = validarArquivo(f);
      if (erro) toast(erro, true); else rascunho.arquivos.push({ file: f, enviado: null });
    }
    draw();
  };
  box.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tipo]');
    const a = e.target.closest('[data-assunto]');
    const rm = e.target.closest('[data-rm]');
    if (t) { rascunho.tipo = t.dataset.tipo; avancar(1); }
    if (a) { rascunho.assunto = a.dataset.assunto; avancar(1); }
    if (rm) { rascunho.arquivos.splice(Number(rm.dataset.rm), 1); draw(); }
  });
  box.addEventListener('input', (e) => { if (e.target.id === 'texto') { rascunho.texto = e.target.value; $('#count', box).textContent = `${rascunho.texto.length}/1500`; refresh(); } });
  box.addEventListener('change', (e) => { if (e.target.id === 'files') somar([...e.target.files]); });
  box.addEventListener('dragover', (e) => { if (rascunho.passo === 3) e.preventDefault(); });
  box.addEventListener('drop', (e) => { if (rascunho.passo === 3) { e.preventDefault(); somar([...e.dataTransfer.files]); } });
  prev.onclick = () => avancar(-1);
  $('#cancel', view).onclick = async () => {
    if ((rascunho.texto || rascunho.arquivos.length) && !(await confirmar('Cancelar o ticket?', 'O que você preencheu será apagado.', 'Apagar', true))) return;
    zerar(); go('/ticket');
  };
  next.onclick = () => {
    if (rascunho.passo < 4) return avancar(1);
    return act(next, async () => {
      for (const a of rascunho.arquivos) if (!a.enviado) a.enviado = await subir(a.file); // arquivos só sobem na hora de abrir
      const r = await api('/api/suporte/tickets', { method: 'POST', body: { tipo: rascunho.tipo, assunto: rascunho.assunto, texto: rascunho.texto, anexos: rascunho.arquivos.map((a) => a.enviado) } });
      zerar(); toast('Ticket aberto.'); go(r.url, true);
    });
  };
  draw();
});

/* ── conversa ── */
const midia = (m) => {
  if (!m.url) return '';
  const inner = m.tipo?.startsWith('video/') ? `<video src="${esc(m.url)}" controls preload="metadata" playsinline></video>` : `<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(m.url)}" alt="Imagem enviada" loading="lazy"></a>`;
  return `<div class="media">${inner}<a class="dl" href="${esc(m.baixar || m.url)}" rel="noopener noreferrer">${icon('down')}Baixar</a></div>`;
};
const bolha = (m) => `<div class="msg ${m.meu ? 'mine' : ''} ${m.equipe ? 'team' : ''}" data-id="${m.id}"><small>${esc(m.meu ? 'Você' : m.nome)} · ${when(m.em)}</small>${m.texto ? `<p>${esc(m.texto)}</p>` : ''}${midia(m)}</div>`;

route(/^\/ticket\/(?:duvida|problema|outro)\/\d{15,25}\/([\w-]{20,60})$/, async (view, [token]) => {
  const url = `/api/suporte/tickets/${token}`;
  let data = await api(`${url}?after=0`);
  let last = 0;
  view.innerHTML = `<div class="ticket-page">
    <section class="card chat">
      <header class="chat-head"><a class="iconbtn" href="${data.cliente ? '/equipe/tickets' : '/ticket'}" data-link aria-label="Voltar">${icon('back')}</a><div class="grow"><b id="tt"></b><p class="presence" id="pres"></p></div><span id="st"></span></header>
      <div class="msgs" id="msgs"><div class="msg opening"><small>Abertura · ${when(data.ticket.criado)}</small><p>${esc(data.ticket.texto)}</p></div></div>
      <div id="composer"></div>
    </section>
    <aside class="info" id="info"></aside></div>`;
  const list = $('#msgs', view);
  const composer = $('#composer', view);
  let formState = '';

  function paint() {
    const t = data.ticket;
    const staff = !!data.cliente;
    const novos = data.msgs.filter((m) => m.id > last);
    if (novos.length) {
      const perto = list.scrollHeight - list.scrollTop - list.clientHeight < 120 || !last;
      list.insertAdjacentHTML('beforeend', novos.map(bolha).join(''));
      last = novos[novos.length - 1].id;
      if (perto) list.scrollTop = list.scrollHeight;
    }
    $('#tt', view).textContent = `#${t.numero} · ${t.assunto}`;
    $('#st', view).innerHTML = chip(t.status);
    const who = staff ? 'Cliente' : 'Atendente';
    const pres = $('#pres', view);
    pres.className = `presence ${data.online ? 'on' : ''}`;
    pres.textContent = `${who} ${data.online ? 'Online' : 'Offline'}${!staff && t.atendente ? ` · ${t.atendente}` : ''}`;

    const podeFalar = t.status !== 'fechado' && (t.dono || t.meu_atendimento || (staff && ME.chefe));
    const state = `${t.status}|${podeFalar}|${t.nota}|${t.meu_atendimento}`;
    if (state !== formState) { formState = state; drawComposer(podeFalar); drawActions(); }
    if (staff) drawSide();
  }

  function drawComposer(podeFalar) {
    const t = data.ticket;
    if (podeFalar) {
      composer.innerHTML = `<form class="composer"><label class="iconbtn" aria-label="Anexar foto ou vídeo">${icon('clip')}<input type="file" hidden accept="${TIPOS_ARQUIVO.join(',')}"></label><textarea rows="1" maxlength="2000" placeholder="Escreva sua mensagem" aria-label="Mensagem"></textarea><button class="iconbtn solid" aria-label="Enviar">${icon('send')}</button></form><p class="attach" hidden></p>`;
      const form = $('form', composer), input = $('textarea', form), file = $('input', form), tag = $('.attach', composer);
      file.onchange = () => {
        const f = file.files[0];
        const erro = f && validarArquivo(f);
        if (erro) { toast(erro, true); file.value = ''; }
        tag.hidden = !file.files[0];
        tag.textContent = file.files[0] ? `Anexo: ${file.files[0].name}` : '';
      };
      if (data.cliente) api('/api/sistema/respostas').then(({ respostas }) => {
        if (!respostas.length || !form.isConnected) return;
        const sel = document.createElement('select');
        sel.className = 'canned';
        sel.setAttribute('aria-label', 'Respostas prontas');
        sel.innerHTML = `<option value="">Respostas prontas…</option>${respostas.map((r, i) => `<option value="${i}">${esc(r)}</option>`).join('')}`;
        sel.onchange = () => { if (sel.value !== '') { input.value = respostas[Number(sel.value)]; input.focus(); } sel.value = ''; };
        form.before(sel);
      }).catch(() => {});
      input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); form.requestSubmit(); } };
      form.onsubmit = (e) => {
        e.preventDefault();
        const f = file.files[0];
        if (!input.value.trim() && !f) return;
        act($('button', form), async () => {
          const anexo = f ? await subir(f) : undefined;
          await api(`${url}/mensagens`, { method: 'POST', body: { texto: input.value, anexo } });
          input.value = ''; file.value = ''; tag.hidden = true;
          await reload();
        });
      };
    } else if (t.status === 'fechado' && t.dono && !t.nota) {
      composer.innerHTML = `<div class="rate"><b>Como foi o atendimento?</b><div>${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-nota="${n}" aria-label="${n} de 5">${icon('star')}</button>`).join('')}</div></div>`;
      const stars = $$('[data-nota]', composer);
      stars.forEach((b, i) => {
        b.onpointerenter = () => stars.forEach((s, j) => s.classList.toggle('lit', j <= i));
        b.onclick = () => act(b, async () => { await api(`${url}/acao`, { method: 'POST', body: { acao: 'avaliar', nota: i + 1 } }); toast('Obrigado pela avaliação.'); await reload(); });
      });
    } else {
      composer.innerHTML = `<p class="closed">${t.status === 'fechado' ? `Ticket fechado${t.nota ? ` · Nota ${t.nota}/5` : ''}` : 'Assuma o ticket para responder.'}</p>`;
    }
  }

  function drawActions() {
    const t = data.ticket;
    const staff = !!data.cliente;
    const manda = t.meu_atendimento || ME.chefe;
    const b = [];
    if (staff && t.status === 'aberto') b.push(['assumir', 'Assumir', '']);
    if (staff && manda && t.status === 'atendimento') b.push(['resolver', 'Marcar resolvido', '']);
    if (t.dono && t.status === 'resolvido') b.push(['reabrir', 'Ainda preciso de ajuda', '']);
    if (t.status !== 'fechado' && (t.dono || (staff && manda))) b.push(['fechar', 'Fechar ticket', 'danger']);
    let bar = $('.actions', view);
    if (!bar) { bar = document.createElement('div'); bar.className = 'actions'; composer.before(bar); }
    bar.innerHTML = b.map(([a, n, c]) => `<button class="btn small ${c || (a === 'reabrir' ? 'ghost' : '')}" data-acao="${a}">${n}</button>`).join('')
      + (staff && ME.chefe && t.status !== 'fechado' ? '<button class="btn small ghost" data-transfer>Transferir</button>' : '')
      + `<a class="btn small ghost" href="${url}/historico">${icon('down')}Conversa</a>`;
    $$('[data-acao]', bar).forEach((btn) => btn.onclick = async () => {
      const acao = btn.dataset.acao;
      if (acao === 'fechar' && !(await confirmar('Fechar este ticket?', 'Depois de fechado não dá para escrever nem reabrir.', 'Fechar ticket', true))) return;
      act(btn, async () => { await api(`${url}/acao`, { method: 'POST', body: { acao } }); await reload(); });
    });
    const tr = $('[data-transfer]', bar);
    if (tr) tr.onclick = () => act(tr, async () => {
      const { membros } = await api('/api/suporte/equipe/membros');
      modal(`<h2>Transferir para</h2><select>${membros.map((m) => `<option value="${esc(m.id)}">${esc(m.nome)} (${esc(m.cargo)})</option>`).join('')}</select><div class="row end"><button class="btn ghost" data-close>Cancelar</button><button class="btn" data-ok>Transferir</button></div>`,
        (m, close) => $('[data-ok]', m).onclick = (e) => act(e.currentTarget, async () => { await api(`${url}/acao`, { method: 'POST', body: { acao: 'transferir', para: $('select', m).value } }); close(); await reload(); }));
    });
  }

  let sideKey = '';
  function drawSide() {
    const c = data.cliente;
    const key = `${data.online}|${data.eventos.length}`;
    if (key === sideKey) return;
    sideKey = key;
    $('#info', view).innerHTML = `<section class="card"><div class="person">${avatar(c.avatar, c.nome, 'big')}<div><b>${esc(c.nome)}</b><p class="presence ${data.online ? 'on' : ''}">${data.online ? 'Online' : 'Offline'}</p></div></div>
      <dl class="review"><dt>E-mail</dt><dd>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '—'}</dd></dl>
      <a class="btn small ghost" href="${esc(c.dm)}" target="_blank" rel="noopener noreferrer">Abrir DM no Discord</a></section>
      <section class="card"><h3>Histórico</h3><ul class="timeline">${data.eventos.map((e) => `<li><b>${esc(e.actor_nome)}</b> ${esc(e.acao)}${e.detalhe ? `: ${esc(e.detalhe)}` : ''}<small>${when(e.created_at)}</small></li>`).join('')}</ul></section>`;
  }

  async function reload() {
    const before = data.ticket.anexos_apagados;
    data = await api(`${url}?after=${last}`);
    if (before !== data.ticket.anexos_apagados) return render();
    paint();
  }
  if (!data.cliente) $('.ticket-page', view).classList.add('solo');
  paint();
  every(4000, reload);
});

/* ── fila da equipe ── */
let abaFila = 'novos';
route(/^\/equipe\/tickets$/, async (view) => {
  if (!ME.equipe) throw new Error('Área restrita à equipe.');
  const ABAS = { novos: 'Novos', meus: 'Meus', andamento: 'Em andamento', resolvidos: 'Resolvidos', fechados: 'Fechados' };
  view.innerHTML = `<header class="head"><h1>Fila de atendimento</h1></header><div class="tabs">${Object.entries(ABAS).map(([k, n]) => `<button data-aba="${k}">${n}<em></em></button>`).join('')}</div><div id="list"></div>`;
  let sig = '';
  async function load(animar) {
    const aba = abaFila;
    const r = await api(`/api/suporte/equipe/tickets?aba=${aba}`);
    if (aba !== abaFila) return;
    $$('.tabs button', view).forEach((b) => { b.classList.toggle('on', b.dataset.aba === aba); $('em', b).textContent = r.totais[b.dataset.aba] || ''; });
    const next = aba + r.tickets.map((t) => t.url + t.atualizado + t.status).join();
    if (next === sig) return;
    sig = next;
    const list = $('#list', view);
    list.innerHTML = r.tickets.length ? `<div class="grid ${animar ? '' : 'still'}">${r.tickets.map((t, i) => ticketCard(t, i, true)).join('')}</div>` : empty('inbox', 'Nada por aqui');
  }
  $$('.tabs button', view).forEach((b) => b.onclick = () => { abaFila = b.dataset.aba; act(b, () => load(true)); });
  await load(true);
  every(6000, () => load(false));
});

route(/^\/equipe\/logs$/, async (view) => {
  const { logs } = await api('/api/suporte/equipe/logs');
  view.innerHTML = `<header class="head"><h1>Registro de atendimento</h1></header>${logs.length ? `<section class="card"><ul class="timeline">${logs.map((l, i) => `<li class="rise" style="--i:${Math.min(i, 20)}"><b>${esc(l.quem)}</b> ${esc(l.acao)}${l.detalhe ? `: ${esc(l.detalhe)}` : ''} ${l.url ? `· <a href="${esc(l.url)}" data-link>ticket #${l.numero}</a>` : ''}<small>${when(l.em)}</small></li>`).join('')}</ul></section>` : empty('list', 'Nenhum registro ainda')}`;
});
