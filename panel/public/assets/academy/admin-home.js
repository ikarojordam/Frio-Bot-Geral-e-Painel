/* Editor da página inicial (somente DEV), com prévia no computador e no celular. */
'use strict';
const H_TYPE = { hero: 'Destaque (topo)', cards: 'Cartões', custom: 'Bloco livre', about: 'Sobre', courses: 'Cursos' };
const H_LABEL = {
  aurora: 'Aurora', gradiente: 'Gradiente', grade: 'Grade 3D', pontos: 'Pontos', imagem: 'Imagem', liso: 'Liso',
  subir: 'Subir', surgir: 'Surgir', zoom: 'Zoom', virar: 'Virar em 3D', esquerda: 'Da esquerda', direita: 'Da direita', nenhuma: 'Nenhuma', auto: 'Igual à página',
  desligado: 'Desligada', leve: 'Leve', forte: 'Forte', lenta: 'Lenta', normal: 'Normal', rapida: 'Rápida',
  inteiro: 'Largura inteira', metade: 'Metade', terco: 'Um terço', centro: 'Centro', lado: 'Texto e arte lado a lado', invertido: 'Arte à esquerda', deslizar: 'Deslizar para o lado',
};

ROUTES['admin/home'] = async (view) => {
  if (ME.role !== 'dev') { paint(view, empty('lock', 'Só o DEV personaliza a página inicial')); return; }
  const [saved, pub] = await Promise.all([adm('/home'), api('/public/home')]);
  let cfg = saved.home;
  const urls = { ...saved.images };
  const opt = saved.options;
  let mode = window.innerWidth > 820 ? 'pc' : 'cel';
  let tab = 'blocos';
  let open = 'hero';
  let dirty = false;
  const data = { ...pub };
  if (!data.courses.length) data.courses = (await api('/catalog')).courses.slice(0, 6);

  const get = (path) => path.split('.').reduce((o, k) => o[k], cfg);
  const set = (path, v) => { const keys = path.split('.'); const last = keys.pop(); keys.reduce((o, k) => o[k], cfg)[last] = v; };
  const sel = (path, label, list) => `<label class="field">${label}<select data-k="${path}">${list.map((v) => `<option value="${v}" ${get(path) === v ? 'selected' : ''}>${H_LABEL[v] || v}</option>`).join('')}</select></label>`;
  const inp = (path, label, max, area) => `<label class="field full">${label}${area ? `<textarea data-k="${path}" rows="3" maxlength="${max}">${esc(get(path))}</textarea>` : `<input data-k="${path}" value="${esc(get(path))}" maxlength="${max}">`}</label>`;
  const chk = (path, label) => `<label class="check"><input type="checkbox" data-k="${path}" ${get(path) ? 'checked' : ''}><span>${label}</span></label>`;
  const img = (path, label) => `<div class="full row"><span class="small soft grow">${label}${get(path) ? ' · definida' : ''}</span><button class="btn sm" data-act="upload" data-k="${path}">${icon('upload')}Enviar</button>${get(path) ? `<button class="btn sm danger" data-act="noimg" data-k="${path}">Remover</button>` : ''}</div>`;

  const blockForm = (b, i) => {
    const p = `blocks.${i}`;
    return `<div class="grid2">${inp(p + '.title', 'Título', 140)}${inp(p + '.text', b.type === 'about' ? 'Texto (vazio usa o “Sobre a Frio”)' : 'Texto', 1200, true)}
      ${inp(p + '.button', 'Texto do botão', 40)}${b.type === 'about' ? '' : inp(p + '.link', 'Link do botão (https://, /página ou #bloco)', 500)}
      ${['hero', 'custom', 'about'].includes(b.type) ? inp(p + '.button2', 'Segundo botão', 40) + inp(p + '.link2', 'Link do segundo botão', 500) : ''}
      ${img(p + '.image', 'Imagem do bloco')}
      ${sel(p + '.anim', 'Animação de entrada', ['auto', ...opt.entrance])}
      <h4 class="full ah-h4">${icon('monitor')}No computador</h4>
      ${sel(p + '.pc.width', 'Encaixe', opt.width)}${sel(p + '.pc.align', 'Alinhamento', opt.align)}
      ${b.type === 'hero' ? sel(p + '.pc.layout', 'Disposição', opt.layout) : sel(p + '.pc.cols', 'Colunas dos cartões', opt.cols)}
      <h4 class="full ah-h4">${icon('smartphone')}No celular</h4>
      <div class="full">${chk(p + '.cel.on', 'Mostrar este bloco no celular')}</div>
      ${sel(p + '.cel.align', 'Alinhamento no celular', opt.align)}${sel(p + '.cel.cols', 'Colunas no celular', opt.mcols)}
      </div>
      ${['hero', 'cards', 'custom'].includes(b.type) ? `<h4 class="ah-h4">${icon('layout-grid')}Cartões</h4>${b.items.map((x, j) => `<div class="ah-item"><select data-k="${p}.items.${j}.icon" aria-label="Ícone">${saved.icons.map((n) => `<option ${x.icon === n ? 'selected' : ''}>${n}</option>`).join('')}</select><input data-k="${p}.items.${j}.title" value="${esc(x.title)}" maxlength="80" aria-label="Título do cartão" placeholder="Título"><input data-k="${p}.items.${j}.text" value="${esc(x.text)}" maxlength="200" aria-label="Texto do cartão" placeholder="Texto"><button class="btn sm danger" data-act="delitem" data-i="${i}" data-j="${j}" aria-label="Remover cartão">${icon('x')}</button></div>`).join('')}
      ${b.items.length < 8 ? `<button class="btn sm" data-act="additem" data-i="${i}">${icon('plus')}Cartão</button>` : ''}` : ''}
      ${b.id === 'hero' ? '' : `<button class="btn sm danger" data-act="delblock" data-i="${i}">${icon('trash-2')}Excluir bloco</button>`}`;
  };

  const panels = {
    blocos: () => {
      const order = mode === 'pc' ? cfg.blocks.map((b) => b.id) : cfg.mobile_order;
      return `<p class="small muted">Ordem no ${mode === 'pc' ? 'computador' : 'celular'}. Troque o modo na prévia para ordenar o outro.</p>
        ${order.map((id, pos) => {
          const i = cfg.blocks.findIndex((b) => b.id === id);
          const b = cfg.blocks[i];
          return `<div class="ah-row ${open === id ? 'open' : ''}"><div class="ah-head">
            <label class="check" title="Mostrar"><input type="checkbox" data-k="blocks.${i}.on" ${b.on ? 'checked' : ''} aria-label="Mostrar ${esc(b.title || H_TYPE[b.type])}"></label>
            <button class="ah-name" data-act="open" data-id="${b.id}"><b>${esc(b.title || H_TYPE[b.type])}</b><small>${H_TYPE[b.type]}</small></button>
            <button class="btn sm" data-act="up" data-pos="${pos}" ${pos === 0 ? 'disabled' : ''} aria-label="Subir">${icon('arrow-up')}</button>
            <button class="btn sm" data-act="down" data-pos="${pos}" ${pos === order.length - 1 ? 'disabled' : ''} aria-label="Descer">${icon('arrow-down')}</button></div>
            ${open === id ? `<div class="ah-body">${blockForm(b, i)}</div>` : ''}</div>`;
        }).join('')}
        ${cfg.blocks.length < 14 ? `<button class="btn" data-act="addblock">${icon('plus')}Novo bloco</button>` : ''}`;
    },
    visual: () => `<div class="grid2">${[['bg', 'Fundo'], ['surface', 'Cartões'], ['text', 'Texto'], ['accent', 'Destaque'], ['button', 'Botão']].map(([k, l]) => `<label class="field">${l}<input type="color" data-k="theme.${k}" value="${cfg.theme[k]}"></label>`).join('')}
      ${sel('background', 'Estilo do fundo', opt.background)}${img('background_image', 'Imagem de fundo (usada no estilo “Imagem”)')}</div>`,
    animacoes: () => `<div class="grid2">${sel('animation.entrance', 'Entrada dos blocos', opt.entrance)}${sel('animation.speed', 'Velocidade', opt.speed)}${sel('animation.tilt', 'Inclinação 5D', opt.tilt)}<div class="full">${chk('animation.float', 'Cartões do topo flutuando')}</div></div>
      <button class="btn sm" data-act="replay">${icon('rotate-ccw')}Repetir animações</button>`,
    aviso: () => `<div class="grid2"><div class="full">${chk('notice.on', 'Mostrar aviso no topo')}</div>${inp('notice.text', 'Texto do aviso', 200)}${inp('notice.link', 'Link (opcional)', 500)}</div>`,
  };

  paint(view, `${head('Página inicial', 'O que o visitante vê em /academy.', `<a class="btn" href="/academy" target="_blank" rel="noopener">${icon('external-link')}Ver página</a><button class="btn danger" data-act="reset">Padrão</button><button class="btn primary" data-act="save">${icon('save')}Salvar</button>`)}
    <div class="ah-editor"><section class="ah-controls"><div class="hubtabs" id="htabs"></div><div id="hpanel" class="stack"></div></section>
    <section class="ah-preview"><div class="row between"><div class="chips"><button class="chip" data-act="mode" data-v="pc">Computador</button><button class="chip" data-act="mode" data-v="cel">Celular</button></div><span class="small muted" id="hstate"></span></div>
    <div class="ah-frame" id="hframe"><div id="hstage"></div></div></section></div>`);
  const stage = $('#hstage', view);
  const frame = $('#hframe', view);
  const fit = () => {
    const w = mode === 'pc' ? 1100 : 390;
    const z = Math.min(1, frame.clientWidth / w);
    stage.style.width = w + 'px';
    stage.style.zoom = z;
  };
  const preview = () => {
    frame.dataset.mode = mode;
    fit();
    const top = frame.scrollTop;
    renderHome(stage, cfg, data, urls);
    $$('.rv', stage).forEach((x) => requestAnimationFrame(() => requestAnimationFrame(() => x.classList.add('in'))));
    frame.scrollTop = top;
  };
  const panel = () => {
    $('#htabs', view).innerHTML = [['blocos', 'Blocos'], ['visual', 'Visual'], ['animacoes', 'Animações'], ['aviso', 'Aviso']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`).join('');
    $('#hpanel', view).innerHTML = panels[tab]();
    $$('[data-act=mode]', view).forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
    $('#hstate', view).textContent = dirty ? 'Alterações não salvas' : '';
    icons();
  };
  const redraw = () => { panel(); preview(); };
  const touch = () => { dirty = true; $('#hstate', view).textContent = 'Alterações não salvas'; };

  let timer;
  view.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') return;
    set(k, e.target.value); touch();
    clearTimeout(timer); timer = setTimeout(preview, 250);
  });
  view.addEventListener('change', (e) => {
    const k = e.target.dataset.k;
    if (!k || !(e.target.type === 'checkbox' || e.target.tagName === 'SELECT')) return;
    set(k, e.target.type === 'checkbox' ? e.target.checked : e.target.value); touch(); redraw();
  });
  stage.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });

  const move = (pos, step) => {
    const list = mode === 'pc' ? cfg.blocks : cfg.mobile_order;
    [list[pos], list[pos + step]] = [list[pos + step], list[pos]];
    touch(); redraw();
  };
  const store = async (body, msg) => {
    const r = await adm('/home', 'PUT', body);
    cfg = r.home; Object.assign(urls, r.images); dirty = false; redraw(); toast(msg);
  };
  bind(view, {
    tab: (el) => { tab = el.dataset.v; panel(); },
    mode: (el) => { mode = el.dataset.v; redraw(); },
    open: (el) => { open = open === el.dataset.id ? '' : el.dataset.id; panel(); },
    up: (el) => move(Number(el.dataset.pos), -1),
    down: (el) => move(Number(el.dataset.pos), 1),
    replay: preview,
    additem: (el) => { cfg.blocks[el.dataset.i].items.push({ icon: 'star', title: 'Novo cartão', text: '' }); touch(); redraw(); },
    delitem: (el) => { cfg.blocks[el.dataset.i].items.splice(Number(el.dataset.j), 1); touch(); redraw(); },
    addblock: () => {
      const id = 'bloco-' + Date.now().toString(36);
      cfg.blocks.push({ id, type: 'custom', on: true, title: 'Novo bloco', text: '', items: [], image: '', button: '', link: '', button2: '', link2: '', anim: 'auto', pc: { width: 'inteiro', align: 'esquerda', layout: 'lado', cols: '3' }, cel: { on: true, align: 'esquerda', cols: '1' } });
      cfg.mobile_order.push(id); open = id; touch(); redraw();
    },
    delblock: (el) => {
      const [b] = cfg.blocks.splice(Number(el.dataset.i), 1);
      cfg.mobile_order = cfg.mobile_order.filter((x) => x !== b.id); touch(); redraw();
    },
    noimg: (el) => { set(el.dataset.k, ''); touch(); redraw(); },
    upload: async (el) => {
      const [file] = await pick('image/png,image/jpeg,image/webp');
      if (!file) return;
      const r = await upload(file, 'cover');
      urls[r.path] = r.preview; set(el.dataset.k, r.path); touch(); redraw();
    },
    save: () => store({ home: cfg }, 'Página inicial salva.'),
    reset: () => modal({ title: 'Voltar ao padrão?', text: 'A sua personalização da página inicial é substituída.', submit: 'Voltar ao padrão', danger: true, onSubmit: () => store({ reset: true }, 'Padrão restaurado.') }),
  });
  const onResize = () => fit();
  addEventListener('resize', onResize);
  cleanup.push(() => removeEventListener('resize', onResize));
  redraw();
};
