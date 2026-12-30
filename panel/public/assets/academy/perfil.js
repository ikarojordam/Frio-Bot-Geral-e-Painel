/* Cartão de perfil (usado no app e na página pública), tela de perfil e configurações. */
'use strict';
const COVER_NAMES = { frio: 'Frio', aurora: 'Aurora', noite: 'Noite', esmeralda: 'Esmeralda', brasa: 'Brasa', grade: 'Grade' };

function profileView(p, d, own) {
  const s = d.stats;
  return `<section class="profile t5">
    <div class="pcover c-${esc(p.cover_style)}" ${p.cover ? `style="background-image:url('${esc(p.cover)}')"` : ''}></div>
    <div class="pinfo">${avatar(p.avatar, p.name)}<div class="grow"><h1>${esc(p.name)}</h1><p class="small muted">Na Academy desde ${fmtDate(p.since)}</p></div>${own || ''}</div>
    <p class="pbio ${p.bio ? '' : 'muted'}">${esc(p.bio || (own ? 'Escreva uma bio para apresentar você.' : ''))}</p></section>
  ${s ? `<div class="stats">${[['Cursos', s.courses], ['Concluídos', s.done], ['Aulas concluídas', s.lessons], ['Horas concluídas', s.hours]].map(([l, n]) => `<div class="card stat"><b>${n}</b><span>${l}</span></div>`).join('')}</div>` : ''}
  ${d.courses.length ? `<section class="card"><h3>Progresso</h3>${d.courses.map((x) => `<div class="pcourse"><div class="row between"><span>${esc(x.title)}</span><span class="small muted">${x.percent}%</span></div>${bar(x.percent)}</div>`).join('')}</section>` : ''}
  ${d.achievements.length ? `<section class="stack"><h2>Conquistas</h2><div class="cards">${d.achievements.map((a) => `<a class="card medal t5" href="/academy/conquista/${encodeURIComponent(a.code)}" target="_blank" rel="noopener">${icon('award')}<b>${esc(a.course_title)}</b><span class="small muted">${fmtDate(a.issued_at)}</span></a>`).join('')}</div></section>` : ''}`;
}

/* Página pública /academy/perfil/:código */
if (location.pathname.startsWith('/academy/perfil/')) {
  (async () => {
    const root = $('#root');
    const nav = `<nav class="pubnav">${brand}<a class="btn" href="/academy">Conhecer a Academy</a></nav>`;
    root.innerHTML = nav + skeleton(2);
    try {
      const d = await api('/public/profile/' + encodeURIComponent(location.pathname.split('/').pop()));
      document.title = `${d.profile.name} — Frio Academy`;
      root.innerHTML = `${nav}<div class="stack pbody">${profileView(d.profile, d)}</div>${footer}`;
    } catch (e) { root.innerHTML = nav + empty('user-x', 'Perfil indisponível', e.status === 404 ? 'Este perfil não existe ou não é público.' : e.message) + footer; }
    icons();
  })();
  window.addEventListener('load', icons);
}
