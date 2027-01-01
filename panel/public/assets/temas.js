/* Frio — temas automáticos de datas (horário de Brasília). O Painel e o Academy usam as mesmas
   datas, com cores diferentes. Este arquivo também é lido pelo servidor. */
(function (root) {
  'use strict';
  var DIA = 86400000;
  var d = function (a, m, dia) { return Date.UTC(a, m - 1, dia) / DIA; };
  var semana = function (n) { return new Date(n * DIA).getUTCDay(); };
  var enesimo = function (a, m, ds, n) { return d(a, m, 1) + ((ds - semana(d(a, m, 1)) + 7) % 7) + (n - 1) * 7; };
  function pascoa(ano) {
    var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, e = b % 4, i = c % 4;
    var g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
    var h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
    var l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - i) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var t = h + l - 7 * m + 114;
    return d(ano, Math.floor(t / 31), (t % 31) + 1);
  }
  var fixo = function (m1, d1, m2, d2) { return function (a) { return [d(a, m1, d1), d(m2 < m1 ? a + 1 : a, m2, d2)]; }; };

  // [id, emoji, nome, cor do painel, cor do academy, período(ano), quando, efeito]
  var TEMAS = [
    ['ano_novo', '🎆', 'Ano Novo', '#E8C15A', '#C4B5FD', fixo(12, 26, 1, 2), '26/12 a 02/01', '✦'],
    ['namoro_int', '💘', "Valentine's Day", '#FF4D8D', '#F9A8D4', fixo(2, 12, 2, 14), '12 a 14/02', '♥'],
    ['carnaval', '🎭', 'Carnaval', '#C026D3', '#F59E0B', function (a) { return [pascoa(a) - 50, pascoa(a) - 46]; }, 'sábado a quarta de cinzas', '●'],
    ['mulher', '🌷', 'Dia da Mulher', '#A855F7', '#E879F9', fixo(3, 6, 3, 8), '06 a 08/03', '✿'],
    ['consumidor', '🛍️', 'Semana do Consumidor', '#0EA5E9', '#2DD4BF', fixo(3, 9, 3, 15), '09 a 15/03', '✦'],
    ['st_patrick', '🍀', "St. Patrick's Day", '#22C55E', '#A3E635', fixo(3, 16, 3, 17), '16 e 17/03', '☘'],
    ['pascoa', '🐣', 'Páscoa', '#F0ABFC', '#FDE68A', function (a) { return [pascoa(a) - 6, pascoa(a)]; }, 'semana até o domingo de Páscoa', '●'],
    ['tiradentes', '🗽', 'Tiradentes', '#16A34A', '#CA8A04', fixo(4, 20, 4, 21), '20 e 21/04', ''],
    ['trabalho', '🛠️', 'Dia do Trabalho', '#D97706', '#FB7185', fixo(4, 30, 5, 1), '30/04 e 01/05', ''],
    ['maes', '💐', 'Dia das Mães', '#EC4899', '#FDA4AF', function (a) { return [enesimo(a, 5, 0, 2) - 6, enesimo(a, 5, 0, 2)]; }, 'semana até o 2º domingo de maio', '✿'],
    ['namorados', '❤️', 'Dia dos Namorados', '#E11D48', '#FB7185', fixo(6, 8, 6, 12), '08 a 12/06', '♥'],
    ['junina', '🔥', 'Festa Junina', '#EA580C', '#FACC15', fixo(6, 1, 6, 30), '01 a 30/06', '▲'],
    ['orgulho', '🏳️‍🌈', 'Dia do Orgulho', '#8B5CF6', '#22D3EE', fixo(6, 28, 6, 28), '28/06', '●'],
    ['pais', '👔', 'Dia dos Pais', '#2563EB', '#38BDF8', function (a) { return [enesimo(a, 8, 0, 2) - 6, enesimo(a, 8, 0, 2)]; }, 'semana até o 2º domingo de agosto', ''],
    ['independencia', '🇧🇷', 'Independência', '#00B34A', '#FFDF00', fixo(9, 1, 9, 7), '01 a 07/09', '★'],
    ['cliente', '🤝', 'Dia do Cliente', '#06B6D4', '#818CF8', fixo(9, 14, 9, 15), '14 e 15/09', '✦'],
    ['outubro_rosa', '🎀', 'Outubro Rosa', '#F472B6', '#FBCFE8', fixo(10, 1, 10, 31), '01 a 31/10', ''],
    ['criancas', '🧸', 'Dia das Crianças', '#22D3EE', '#FB923C', fixo(10, 10, 10, 12), '10 a 12/10', '●'],
    ['halloween', '🎃', 'Halloween', '#F97316', '#A855F7', fixo(10, 25, 10, 31), '25 a 31/10', '✦'],
    ['finados', '🕯️', 'Finados', '#94A3B8', '#CBD5E1', fixo(11, 2, 11, 2), '02/11', ''],
    ['novembro_azul', '💙', 'Novembro Azul', '#3B82F6', '#60A5FA', fixo(11, 1, 11, 30), '01 a 30/11', ''],
    ['republica', '🏛️', 'Proclamação da República', '#10B981', '#34D399', fixo(11, 15, 11, 15), '15/11', ''],
    ['consciencia', '✊🏿', 'Consciência Negra', '#D97706', '#F59E0B', fixo(11, 20, 11, 20), '20/11', ''],
    ['black_friday', '🏷️', 'Black Friday', '#F5C542', '#E5E7EB', function (a) { return [enesimo(a, 11, 4, 4) - 3, enesimo(a, 11, 4, 4) + 4]; }, 'semana da 4ª quinta de novembro', ''],
    ['natal', '🎄', 'Natal', '#E0283C', '#1FAE6C', fixo(12, 1, 12, 25), '01 a 25/12', '❄'],
  ].map(function (t) { return { id: t[0], emoji: t[1], nome: t[2], cor: t[3], cor2: t[4], periodo: t[5], quando: t[6], efeito: t[7] }; });

  function hoje(agora) {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(agora || new Date()).forEach(function (x) { p[x.type] = Number(x.value); });
    return { ano: p.year, n: d(p.year, p.month, p.day) };
  }
  /* Se duas datas coincidem, vence a mais curta. */
  function ativo(cfg, agora) {
    cfg = cfg || {};
    if (cfg.ativo === false) return null;
    var off = cfg.off || [], h = hoje(agora), melhor = null, dur = Infinity;
    TEMAS.forEach(function (t) {
      if (off.indexOf(t.id) > -1) return;
      [h.ano - 1, h.ano].forEach(function (a) {
        var p = t.periodo(a);
        if (h.n >= p[0] && h.n <= p[1] && p[1] - p[0] < dur) { melhor = t; dur = p[1] - p[0]; }
      });
    });
    return melhor;
  }
  if (typeof module === 'object' && module.exports) { module.exports = { TEMAS: TEMAS, ativo: ativo }; return; }

  var doc = root.document, html = doc.documentElement;
  /* aviso global definido na Central do Site */
  var aviso = root.FRIO_TEMAS && root.FRIO_TEMAS.aviso;
  function avisar() {
    var chave = 'frio_aviso', el = doc.createElement('div');
    try { if (sessionStorage.getItem(chave) === aviso) return; } catch (e) {}
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:max(84px,env(safe-area-inset-bottom));z-index:1500;display:flex;gap:12px;align-items:center;width:max-content;max-width:calc(100vw - 24px);padding:10px 14px;border-radius:12px;background:#16213a;border:1px solid #3b82f6;color:#eef3ff;font:600 13px/1.4 system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.45)';
    var txt = doc.createElement('span'); txt.textContent = aviso; el.appendChild(txt);
    var x = doc.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Fechar aviso');
    x.style.cssText = 'background:none;border:0;color:inherit;font-size:15px;cursor:pointer';
    x.onclick = function () { try { sessionStorage.setItem(chave, aviso); } catch (e) {} el.remove(); };
    el.appendChild(x); doc.body.appendChild(el);
  }
  if (aviso) { if (doc.body) avisar(); else doc.addEventListener('DOMContentLoaded', avisar); }
  var tema = ativo(root.FRIO_TEMAS);
  root.FrioTema = tema;
  if (!tema) return;
  var academy = location.pathname.indexOf('/academy') === 0;
  var cor = academy ? tema.cor2 : tema.cor;
  html.dataset.tema = tema.id;
  html.style.setProperty('--tema', cor);
  var css = doc.createElement('style');
  css.textContent = '.tema-faixa{position:fixed;left:0;right:0;top:0;height:3px;z-index:2000;pointer-events:none;background:linear-gradient(90deg,transparent,var(--tema),#fff,var(--tema),transparent);background-size:200% 100%;animation:temaFaixa 6s linear infinite}'
    + '.tema-selo{position:fixed;right:14px;bottom:14px;z-index:25;display:flex;gap:7px;align-items:center;padding:6px 12px;border-radius:99px;font:600 12px/1.2 system-ui,sans-serif;color:#fff;background:rgba(9,14,24,.88);border:1px solid var(--tema);box-shadow:0 0 18px -4px var(--tema);pointer-events:none;animation:temaSelo .8s ease 6s forwards reverse}'
    + '.tema-p{position:fixed;top:-24px;z-index:24;pointer-events:none;color:var(--tema);opacity:.55;animation:temaCai linear infinite}'
    + '@keyframes temaFaixa{to{background-position:-200% 0}}@keyframes temaSelo{from{opacity:0;transform:translateY(12px)}}'
    + '@keyframes temaCai{to{transform:translateY(105vh) rotate(360deg)}}'
    + '@media(max-width:900px){.tema-selo{right:auto;bottom:96px;left:50%;transform:translateX(-50%);white-space:nowrap}}'
    + '@media(prefers-reduced-motion:reduce){.tema-p{display:none}.tema-faixa{animation:none}}';
  (doc.head || html).appendChild(css);
  function montar() {
    var faixa = doc.createElement('div'); faixa.className = 'tema-faixa'; faixa.setAttribute('aria-hidden', 'true'); doc.body.appendChild(faixa);
    var selo = doc.createElement('div'); selo.className = 'tema-selo'; selo.textContent = tema.emoji + ' ' + tema.nome; doc.body.appendChild(selo);
    setTimeout(function () { selo.remove(); }, 7000);
    /* o Natal do painel tem neve e enfeites próprios (natal.js) */
    if (!tema.efeito || (tema.id === 'natal' && !academy)) return;
    var n = innerWidth < 900 ? 7 : 14;
    for (var i = 0; i < n; i++) {
      var p = doc.createElement('i'); p.className = 'tema-p'; p.textContent = tema.efeito; p.setAttribute('aria-hidden', 'true');
      p.style.left = (i + Math.random()) * (100 / n) + 'vw';
      p.style.fontSize = 9 + Math.random() * 10 + 'px';
      p.style.animationDuration = 11 + Math.random() * 12 + 's';
      p.style.animationDelay = -Math.random() * 20 + 's';
      doc.body.appendChild(p);
    }
  }
  if (doc.body) montar(); else doc.addEventListener('DOMContentLoaded', montar);
})(typeof window === 'object' ? window : this);
