/* Temas: QUANDO e QUAIS (horário de Brasília). O servidor também lê este arquivo.
   Ícones em icones.js, aparência em temas.css, comportamento em efeitos.js. */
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

  // [id, nome, cor do painel, cor do academy, período(ano), quando, animação, ícones SVG (icones.js)]
  var TEMAS = [
    ['ano_novo', 'Ano Novo', '#E8C15A', '#C4B5FD', fixo(12, 26, 1, 2), '26/12 a 02/01', 'fogos', ['brilho', 'fogos']],
    ['namoro_int', "Valentine's Day", '#FF4D8D', '#F9A8D4', fixo(2, 12, 2, 14), '12 a 14/02', 'subir', ['coracao', 'flecha']],
    ['carnaval', 'Carnaval', '#D946EF', '#F59E0B', function (a) { return [pascoa(a) - 50, pascoa(a) - 46]; }, 'sábado a quarta de cinzas', 'confete', ['mascara', 'confete', 'serpentina']],
    ['mulher', 'Dia da Mulher', '#A855F7', '#E879F9', fixo(3, 6, 3, 8), '06 a 08/03', 'petalas', ['flor', 'petala']],
    ['consumidor', 'Semana do Consumidor', '#0EA5E9', '#2DD4BF', fixo(3, 9, 3, 15), '09 a 15/03', 'balanco', ['sacola', 'etiqueta']],
    ['st_patrick', "St. Patrick's Day", '#22C55E', '#A3E635', fixo(3, 16, 3, 17), '16 e 17/03', 'girar', ['trevo', 'moeda']],
    ['pascoa', 'Páscoa', '#F0ABFC', '#FDE68A', function (a) { return [pascoa(a) - 6, pascoa(a)]; }, 'semana até o domingo de Páscoa', 'quicar', ['ovo', 'coelho']],
    ['tiradentes', 'Tiradentes', '#22A34A', '#CA8A04', fixo(4, 20, 4, 21), '20 e 21/04', 'cintilar', ['triangulo', 'estrela']],
    ['trabalho', 'Dia do Trabalho', '#E0860B', '#FB7185', fixo(4, 30, 5, 1), '30/04 e 01/05', 'girar', ['engrenagem', 'chave']],
    ['maes', 'Dia das Mães', '#EC4899', '#FDA4AF', function (a) { return [enesimo(a, 5, 0, 2) - 6, enesimo(a, 5, 0, 2)]; }, 'semana até o 2º domingo de maio', 'petalas', ['tulipa', 'coracao']],
    ['namorados', 'Dia dos Namorados', '#E11D48', '#FB7185', fixo(6, 8, 6, 12), '08 a 12/06', 'subir', ['coracao', 'coracoes']],
    ['junina', 'Festa Junina', '#EA580C', '#FACC15', fixo(6, 1, 6, 30), '01 a 30/06', 'brasas', ['fogueira', 'bandeirinha', 'balao_junino']],
    ['orgulho', 'Dia do Orgulho', '#8B5CF6', '#22D3EE', fixo(6, 28, 6, 28), '28/06', 'confete', ['arco_iris', 'coracao']],
    ['pais', 'Dia dos Pais', '#3B82F6', '#38BDF8', function (a) { return [enesimo(a, 8, 0, 2) - 6, enesimo(a, 8, 0, 2)]; }, 'semana até o 2º domingo de agosto', 'balanco', ['gravata', 'estrela']],
    ['independencia', 'Independência', '#00B34A', '#FFDF00', fixo(9, 1, 9, 7), '01 a 07/09', 'cintilar', ['losango', 'estrela']],
    ['cliente', 'Dia do Cliente', '#06B6D4', '#818CF8', fixo(9, 14, 9, 15), '14 e 15/09', 'subir', ['presente', 'brilho']],
    ['outubro_rosa', 'Outubro Rosa', '#F472B6', '#F9A8D4', fixo(10, 1, 10, 31), '01 a 31/10', 'suave', ['laco']],
    ['criancas', 'Dia das Crianças', '#22D3EE', '#FB923C', fixo(10, 10, 10, 12), '10 a 12/10', 'baloes', ['balao', 'pipa', 'estrela']],
    ['halloween', 'Halloween', '#F97316', '#A855F7', fixo(10, 25, 10, 31), '25 a 31/10', 'voar', ['morcego', 'abobora', 'fantasma']],
    ['finados', 'Finados', '#94A3B8', '#CBD5E1', fixo(11, 2, 11, 2), '02/11', 'suave', ['vela']],
    ['novembro_azul', 'Novembro Azul', '#3B82F6', '#60A5FA', fixo(11, 1, 11, 30), '01 a 30/11', 'suave', ['laco', 'bigode']],
    ['republica', 'Proclamação da República', '#10B981', '#34D399', fixo(11, 15, 11, 15), '15/11', 'cintilar', ['estrela', 'coluna']],
    ['consciencia', 'Consciência Negra', '#D97706', '#F59E0B', fixo(11, 20, 11, 20), '20/11', 'suave', ['punho', 'losango']],
    ['black_friday', 'Black Friday', '#F5C542', '#E5E7EB', function (a) { return [enesimo(a, 11, 4, 4) - 3, enesimo(a, 11, 4, 4) + 4]; }, 'semana da 4ª quinta de novembro', 'balanco', ['etiqueta', 'raio']],
    ['natal', 'Natal', '#E0283C', '#1FAE6C', fixo(12, 1, 12, 25), '01 a 25/12', 'neve', ['floco', 'presente', 'arvore']],
  ].map(function (t) { return { id: t[0], nome: t[1], cor: t[2], cor2: t[3], periodo: t[4], quando: t[5], anim: t[6], icones: t[7] }; });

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
  if (typeof module === 'object' && module.exports) module.exports = { TEMAS: TEMAS, ativo: ativo };
  else root.FrioDatas = { TEMAS: TEMAS, ativo: ativo };
})(typeof window === 'object' ? window : this);
