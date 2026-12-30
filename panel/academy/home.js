// Página inicial da Academy personalizável pelo DEV: padrão e validação no servidor.
const ICONS = ['layers', 'bookmark', 'shield-check', 'award', 'video', 'book-open', 'list-checks', 'circle-play', 'key-round', 'log-in', 'rocket', 'sparkles', 'star', 'users', 'clock', 'trophy', 'flame', 'heart', 'zap', 'gift'];
const OPT = {
  background: ['aurora', 'gradiente', 'grade', 'pontos', 'imagem', 'liso'],
  entrance: ['subir', 'surgir', 'zoom', 'virar', 'esquerda', 'direita', 'nenhuma'],
  tilt: ['desligado', 'leve', 'forte'],
  speed: ['lenta', 'normal', 'rapida'],
  type: ['hero', 'cards', 'courses', 'about', 'custom'],
  width: ['inteiro', 'metade', 'terco'],
  align: ['esquerda', 'centro'],
  layout: ['lado', 'invertido', 'centro'],
  cols: ['1', '2', '3', '4'],
  mcols: ['1', '2', 'deslizar'],
};
const item = (icon, title, text) => ({ icon, title, text });
const block = (id, type, extra = {}) => ({
  id, type, on: true, title: '', text: '', items: [], image: '', button: '', link: '', button2: '', link2: '', anim: 'auto',
  pc: { width: 'inteiro', align: 'esquerda', layout: 'lado', cols: '4' }, cel: { on: true, align: 'esquerda', cols: '1' }, ...extra,
});

const DEFAULT_HOME = {
  theme: { bg: '#07090f', surface: '#0d121c', text: '#e9edf4', accent: '#9db4e0', button: '#e9edf4' },
  background: 'aurora', background_image: '',
  animation: { entrance: 'subir', tilt: 'leve', speed: 'normal', float: true },
  notice: { on: false, text: '', link: '' },
  mobile_order: ['hero', 'porque', 'como', 'sobre', 'cursos'],
  blocks: [
    block('hero', 'hero', {
      title: 'Aprenda no seu ritmo, do começo à prova final.',
      text: 'A Frio Academy é a plataforma de cursos da empresa Frio: videoaulas, leituras, quizzes e provas organizados em módulos, com o seu progresso salvo.',
      button: 'Entrar na plataforma', link: '/academy/entrar', button2: 'Como funciona', link2: '#como',
      items: [item('circle-play', 'Introdução', 'Comece por aqui'), item('video', 'Videoaulas', 'Retome de onde parou'), item('book-open', 'Leituras', 'Textos e materiais'), item('list-checks', 'Quizzes e provas', 'Correção no servidor'), item('award', 'Conquista digital', 'Com QR Code de consulta')],
    }),
    block('porque', 'cards', {
      title: 'Por que estudar aqui', text: 'Um lugar só para aprender.',
      items: [item('layers', 'Tudo organizado', 'Cada curso é dividido em módulos, na ordem certa.'), item('bookmark', 'Do seu jeito', 'Salve aulas, favorite e faça anotações.'), item('shield-check', 'Avaliações justas', 'Regras claras antes de começar.'), item('award', 'Reconhecimento', 'Cumpriu os requisitos, ganhou a Conquista Digital.')],
    }),
    block('como', 'cards', {
      title: 'Como funciona', text: 'Cada curso é liberado por uma Key da Academy.',
      items: [item('log-in', '1. Entre com o Discord', 'Primeira etapa de segurança.'), item('shield-check', '2. Confirme e-mail e senha', 'Os mesmos da sua conta Frio.'), item('key-round', '3. Resgate sua Key', 'O curso é liberado na hora.'), item('trophy', '4. Estude e conclua', 'Receba sua conquista.')],
    }),
    block('sobre', 'about', { title: 'Sobre a Frio', button: 'Falar com o suporte' }),
    block('cursos', 'courses', { on: false, title: 'Cursos', text: 'Destaques e novidades.' }),
  ],
};

const text = (v, max, dflt = '') => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, max) : dflt);
const pick = (v, list, dflt) => (list.includes(v) ? v : dflt);
const color = (v, dflt) => (/^#[0-9a-f]{6}$/i.test(v) ? v : dflt);
const bool = (v, dflt = false) => (typeof v === 'boolean' ? v : dflt);
const link = (v) => (typeof v === 'string' && v.length <= 500 && /^(https:\/\/[^\s"'<>]+|\/(?!\/)[\w\-./?=&#%]*|#[\w-]*)$/.test(v) ? v : '');
const image = (v) => (typeof v === 'string' && v.length <= 500 && /^(cover\/[\w-]+(\.[a-z0-9]+)?|https:\/\/[^\s"'<>()\\]+)$/i.test(v) ? v : '');

function cleanHome(input) {
  const src = input && typeof input === 'object' ? input : {};
  const d = DEFAULT_HOME;
  const t = src.theme || {}; const a = src.animation || {}; const n = src.notice || {};
  const seen = new Set();
  const blocks = (Array.isArray(src.blocks) ? src.blocks : d.blocks).slice(0, 14).map((b, i) => {
    const pc = b?.pc || {}; const cel = b?.cel || {};
    let id = /^[a-z0-9-]{1,30}$/.test(b?.id) ? b.id : `bloco-${i + 1}`;
    while (seen.has(id)) id = `${id}-x`;
    seen.add(id);
    return {
      id, type: pick(b?.type, OPT.type, 'custom'), on: bool(b?.on, true),
      title: text(b?.title, 140), text: text(b?.text, 1200),
      items: (Array.isArray(b?.items) ? b.items : []).slice(0, 8).map((x) => ({ icon: pick(x?.icon, ICONS, 'star'), title: text(x?.title, 80), text: text(x?.text, 200) })),
      image: image(b?.image), button: text(b?.button, 40), link: link(b?.link), button2: text(b?.button2, 40), link2: link(b?.link2),
      anim: pick(b?.anim, ['auto', ...OPT.entrance], 'auto'),
      pc: { width: pick(pc.width, OPT.width, 'inteiro'), align: pick(pc.align, OPT.align, 'esquerda'), layout: pick(pc.layout, OPT.layout, 'lado'), cols: pick(pc.cols, OPT.cols, '4') },
      cel: { on: bool(cel.on, true), align: pick(cel.align, OPT.align, 'esquerda'), cols: pick(cel.cols, OPT.mcols, '1') },
    };
  });
  const ids = blocks.map((b) => b.id);
  const order = [...new Set((Array.isArray(src.mobile_order) ? src.mobile_order : []).filter((x) => ids.includes(x)))];
  return {
    theme: Object.fromEntries(Object.entries(d.theme).map(([k, v]) => [k, color(t[k], v)])),
    background: pick(src.background, OPT.background, d.background), background_image: image(src.background_image),
    animation: { entrance: pick(a.entrance, OPT.entrance, 'subir'), tilt: pick(a.tilt, OPT.tilt, 'leve'), speed: pick(a.speed, OPT.speed, 'normal'), float: bool(a.float, true) },
    notice: { on: bool(n.on), text: text(n.text, 200), link: link(n.link) },
    mobile_order: [...order, ...ids.filter((x) => !order.includes(x))],
    blocks,
  };
}

/* Endereços públicos das imagens enviadas. */
function imageUrls(home, publicUrl) {
  const list = [home.background_image, ...home.blocks.map((b) => b.image)].filter((p) => p.startsWith('cover/'));
  return Object.fromEntries(list.map((p) => [p, publicUrl(p)]));
}

module.exports = { DEFAULT_HOME, cleanHome, imageUrls, ICONS, OPT };
