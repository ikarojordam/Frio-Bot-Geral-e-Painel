/* Telas "Perfil" e "Configurações" da conta. */
'use strict';
const THEMES = [['frio', 'Azul Frio', '#07090f', '#1b2f57'], ['grafite', 'Grafite', '#101113', '#3b3f46'], ['roxo', 'Meia-noite', '#0b0812', '#3d2a6b'], ['esmeralda', 'Esmeralda', '#06100d', '#14503e'], ['vinho', 'Vinho', '#11070a', '#5c2233'], ['claro', 'Claro', '#f4f6fb', '#27447f']];
const OFFLINE_HINT = 'Ainda não ativado no banco. Falta rodar o SQL academy-perfil.';

/* Reduz a imagem no aparelho antes de enviar. */
async function shrink(file) {
  const img = await createImageBitmap(file);
  const w = Math.min(1600, img.width);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = Math.round(img.height * (w / img.width));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Não deu para ler a imagem.'))), 'image/jpeg', 0.85));
}

ROUTES.perfil = async (view) => {
  const d = await api('/me/profile');
  const p = { ...d.profile, name: ME.name, avatar: ME.avatar, since: d.since };
  const link = p.code ? `${location.origin}/academy/perfil/${p.code}` : '';
  const patch = async (body, msg) => { await api('/me/profile', { method: 'PATCH', body }); toast(msg || 'Perfil salvo.'); await render(); };
  const check = (k, label, on) => `<label class="check"><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''} ${d.ready ? '' : 'disabled'}><span>${label}</span></label>`;
  paint(view, `<div class="stack">${profileView(p, d, `<button class="btn" data-act="edit">${icon('pencil')}Editar</button>`)}
    <section class="card stack"><h3>Perfil público</h3><p class="small soft">${d.ready ? 'Desligado por padrão. Ligado, qualquer pessoa com o link vê nome, foto, bio, capa e o que você marcar. E-mail e Discord nunca aparecem.' : OFFLINE_HINT}</p>
      ${check('public', 'Ligar meu perfil público', p.public)}${check('show_progress', 'Mostrar progresso nos cursos', p.show_progress)}${check('show_achievements', 'Mostrar conquistas', p.show_achievements)}
      ${p.public && link ? `<div class="row"><input class="grow" readonly value="${esc(link)}" aria-label="Link do perfil"><button class="btn" data-act="copy">${icon('copy')}Copiar</button><a class="btn" href="${esc(link)}" target="_blank" rel="noopener">${icon('external-link')}Abrir</a></div>` : ''}</section></div>`);
  $$('[data-k]', view).forEach((box) => { box.onchange = async () => { try { await patch({ [box.dataset.k]: box.checked }, 'Privacidade salva.'); } catch (e) { box.checked = !box.checked; toast(e.message, true); } }; });
  bind(view, {
    copy: async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado.'); } catch { throw new Error('Não deu para copiar. Selecione o link e copie.'); } },
    edit: () => {
      const m = modal({
        title: 'Editar perfil', submit: 'Salvar',
        fields: [
          { name: 'name', label: 'Nome completo', value: ME.name, required: true, max: 120, full: true },
          { name: 'bio', label: 'Bio (até 300 caracteres)', type: 'textarea', value: p.bio, max: 300 },
          { name: 'cover_style', label: 'Estilo da capa', type: 'select', value: p.cover_style, options: Object.entries(COVER_NAMES), full: true },
          { type: 'html', html: `<div class="row"><button type="button" class="btn sm" id="pimg">${icon('image')}Enviar minha capa</button>${p.cover ? '<button type="button" class="btn sm danger" id="pnoimg">Remover imagem</button>' : ''}</div><p class="hint">A foto do perfil vem do Discord. O nome aparece nas próximas conquistas.</p>` },
        ],
        onSubmit: async (v) => {
          if (v.name.trim() !== ME.name) { await api('/me', { method: 'PATCH', body: { name: v.name } }); ME.name = v.name.trim(); }
          if (d.ready) await patch({ bio: v.bio, cover_style: v.cover_style }); else { toast(OFFLINE_HINT, true); await render(); }
        },
      });
      $('#pimg', m.box).onclick = async () => {
        try {
          const [file] = await pickFile('image/png,image/jpeg,image/webp');
          if (!file) return;
          const blob = await shrink(file);
          const r = await api('/me/cover', { method: 'POST', body: { mime: 'image/jpeg', size: blob.size } });
          const up = await fetch(r.url, { method: 'PUT', headers: { 'content-type': r.mime }, body: blob });
          if (!up.ok) throw new Error('O armazenamento recusou a imagem.');
          m.close(); await patch({ cover_path: r.path }, 'Capa atualizada.');
        } catch (e) { toast(e.message, true); }
      };
      if ($('#pnoimg', m.box)) $('#pnoimg', m.box).onclick = async () => { try { m.close(); await patch({ cover_path: '' }, 'Imagem removida.'); } catch (e) { toast(e.message, true); } };
    },
  });
};

ROUTES.configuracoes = async (view) => {
  const [{ sessions }, pr] = await Promise.all([api('/me/sessions'), api('/me/prefs')]);
  if (pr.ready) applyPrefs(pr.prefs);
  const P = PREFS;
  const seg = (k, label, list) => `<div class="setting"><span>${label}</span><div class="chips" role="group" aria-label="${label}">${list.map(([v, t]) => `<button class="chip ${String(P[k]) === String(v) ? 'on' : ''}" data-act="set" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div></div>`;
  const toggle = (k, label, on, extra = '') => `<label class="check"><input type="checkbox" data-k="${k}" ${extra} ${on ? 'checked' : ''}><span>${label}</span></label>`;
  paint(view, `${head('Configurações', pr.ready ? 'Salvas na sua conta.' : 'Valem só neste aparelho por enquanto. Falta rodar o SQL academy-perfil.')}
  <section class="card stack"><h3>Aparência</h3>
    <div class="themes">${THEMES.map(([v, t, bg, ac]) => `<button class="theme t5 ${P.theme === v ? 'on' : ''}" data-act="set" data-k="theme" data-v="${v}"><i style="background:linear-gradient(135deg,${ac},${bg} 70%)"></i><span>${t}</span></button>`).join('')}</div>
    <div class="setting"><span>Cor de destaque</span><div class="row"><input type="color" id="accent" value="${P.accent || '#9db4e0'}" aria-label="Cor de destaque">${P.accent ? '<button class="btn sm" data-act="noaccent">Usar a do tema</button>' : ''}</div></div>
    ${seg('font', 'Tamanho do texto', [['normal', 'Normal'], ['grande', 'Grande'], ['maior', 'Maior']])}${seg('density', 'Espaçamento', [['confortavel', 'Confortável'], ['compacta', 'Compacto']])}</section>
  <section class="card stack"><h3>Animações e efeitos</h3>${seg('motion', 'Animações', [['completas', 'Completas'], ['suaves', 'Suaves'], ['desligadas', 'Desligadas']])}${seg('tilt', 'Inclinação 5D', [['desligado', 'Desligada'], ['leve', 'Leve'], ['forte', 'Forte']])}
    <div class="card t5 sample">${icon('sparkles')}<div><b>Cartão de teste</b><p class="small muted">Passe o mouse ou o dedo aqui.</p></div></div></section>
  <section class="card stack"><h3>Player de vídeo</h3>${seg('speed', 'Velocidade padrão', [0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => [v, v + 'x']))}${toggle('autonext', 'Ir para a próxima aula quando o vídeo terminar', P.autonext)}</section>
  <section class="card stack"><h3>Avisos</h3><p class="small muted">Avisos de segurança e medidas sempre chegam.</p>${[['course', 'Cursos novos e atualizados'], ['lesson', 'Aulas novas'], ['quiz', 'Avaliações novas'], ['announcement', 'Comunicados']].map(([k, t]) => toggle('mute:' + k, t, !P.mute.includes(k), pr.ready ? '' : 'disabled')).join('')}</section>
  <section class="card"><div class="row between"><h3>Aparelhos conectados</h3>${sessions.length > 1 ? '<button class="btn sm danger" data-act="others">Encerrar os outros</button>' : ''}</div><div class="list">${sessions.map((s) => `<div class="item">${icon('monitor-smartphone')}<div class="grow">${esc(s.device || 'Aparelho')}<div class="small muted">Entrou em ${fmtDate(s.created_at, true)}</div></div>${s.current ? badge('Este aparelho', 'ok') : `<button class="btn sm danger" data-act="end" data-id="${esc(s.id)}">Encerrar</button>`}</div>`).join('')}</div></section>
  <section class="card stack"><h3>Conta</h3><p class="small soft">A conta é a mesma do Frio Painel. Para trocar a senha, use “Esqueci a senha” na tela de login.</p><div class="row"><a class="btn sm" href="/terms">Termos de uso</a><a class="btn sm" href="/privacy">Privacidade</a>${META.support ? `<a class="btn sm" href="${esc(META.support)}" target="_blank" rel="noopener noreferrer">Suporte</a>` : ''}<button class="btn sm" data-act="restore">${icon('rotate-ccw')}Restaurar padrão</button></div></section>`);

  const mark = () => {
    $$('[data-act=set]', view).forEach((b) => b.classList.toggle('on', String(PREFS[b.dataset.k]) === b.dataset.v));
  };
  const save = async (change) => {
    applyPrefs({ ...PREFS, ...change });
    mark();
    if (pr.ready) await api('/me/prefs', { method: 'PATCH', body: change });
  };
  const fail = (e) => toast(e.message, true);
  $('#accent', view).onchange = (e) => save({ accent: e.target.value }).then(render).catch(fail);
  $$('input[type=checkbox][data-k]', view).forEach((box) => {
    box.onchange = () => {
      const [k, type] = box.dataset.k.split(':');
      const mute = box.checked ? PREFS.mute.filter((x) => x !== type) : [...PREFS.mute, type];
      save(k === 'mute' ? { mute } : { [k]: box.checked }).catch(fail);
    };
  });
  bind(view, {
    set: (el) => save({ [el.dataset.k]: el.dataset.k === 'speed' ? Number(el.dataset.v) : el.dataset.v }),
    noaccent: async () => { await save({ accent: '' }); await render(); },
    restore: async () => { await save({ ...DEFAULT_PREFS }); await render(); },
    end: async (el) => { await api('/me/sessions/end', { method: 'POST', body: { id: el.dataset.id } }); toast('Sessão encerrada.'); await render(); },
    others: async () => { await api('/me/sessions/end-others', { method: 'POST', body: {} }); toast('Outros aparelhos desconectados.'); await render(); },
  });
};
