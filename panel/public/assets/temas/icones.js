/* Temas: ícones SVG desenhados para o site (caixa 24x24). Herdam a cor do tema. */
(function (root) {
  'use strict';
  var P = function (d) { return '<path d="' + d + '"/>'; };
  var L = function (d, w) { return '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round"/>'; };
  var C = function (x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>'; };
  var CORACAO = 'M12 21S2.500 15 2.500 8.500A4.800 4.800 0 0 1 12 6a4.800 4.800 0 0 1 9.500 2.500C21.500 15 12 21 12 21Z';
  var ESTRELA = 'm12 2 3 6.500 7 .8-5.200 4.800 1.400 7L12 17.600 5.800 21.100l1.400-7L2 9.300l7-.8Z';
  var I = {
    brilho: P('M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z'),
    fogos: L('M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.500 3.500M15.500 15.500 19 19M19 5l-3.500 3.500M8.500 15.500 5 19') + C(12, 12, 1.6),
    coracao: P(CORACAO),
    flecha: L('M3 21 20 4M13 4h7v7M3 17v4h4'),
    coracoes: '<g transform="translate(-1 4) scale(.72)">' + P(CORACAO) + '</g><g transform="translate(9 -1) scale(.6)" opacity=".7">' + P(CORACAO) + '</g>',
    mascara: '<path fill-rule="evenodd" d="M2 7c4-2 7-1 10 0 3-1 6-2 10 0 0 7-2 11-6 11-2 0-3-3-4-3s-2 3-4 3c-4 0-6-4-6-11Zm3.500 4c1 2 3 2 4.500 0-1.500-1.500-3-1.500-4.500 0Zm8.500 0c1.500 2 3.500 2 4.500 0-1.500-1.500-3-1.500-4.500 0Z"/>',
    confete: '<rect x="3" y="4" width="6" height="3" rx="1" transform="rotate(30 6 5)"/><rect x="15" y="3" width="3" height="7" rx="1" transform="rotate(25 16 6)"/><rect x="9" y="13" width="7" height="3" rx="1" transform="rotate(-35 12 14)"/>' + C(5, 17, 2) + C(19, 17, 1.6),
    serpentina: L('M4 3c10 1-2 7 8 8s-2 7 8 10', 2.5),
    flor: C(12, 5.5, 3.6) + C(18.2, 10, 3.6) + C(15.8, 17.3, 3.6) + C(8.2, 17.3, 3.6) + C(5.8, 10, 3.6) + '<circle cx="12" cy="12" r="3" fill="#fff"/>',
    petala: P('M12 2c6 5 8 10 5 15a6 6 0 0 1-10 0C4 12 6 7 12 2Z'),
    sacola: P('M4 8h16l-1.200 14H5.200Z') + L('M8.500 10V7a3.500 3.500 0 0 1 7 0v3'),
    etiqueta: '<path fill-rule="evenodd" d="M3 3h9l9 9-9 9-9-9Zm4 2.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600Z"/>',
    trevo: C(12, 6.5, 4) + C(6.5, 12, 4) + C(17.5, 12, 4) + L('M12 11c0 5 1 8 4 11'),
    moeda: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6" fill="none" stroke="#fff" stroke-width="1.5" opacity=".7"/>',
    ovo: '<path d="M12 2c4.500 0 8 7 8 12a8 8 0 0 1-16 0c0-5 3.500-12 8-12Z"/><path d="m5 12 3.500 2.500L12 12l3.500 2.500L19 12" fill="none" stroke="#fff" stroke-width="1.6"/>',
    coelho: '<ellipse cx="8.500" cy="6.500" rx="2.400" ry="6"/><ellipse cx="15.500" cy="6.500" rx="2.400" ry="6"/>' + C(12, 16, 7) + '<circle cx="9.500" cy="15" r="1" fill="#000"/><circle cx="14.500" cy="15" r="1" fill="#000"/>',
    triangulo: P('M12 3 22 21H2Z'),
    estrela: P(ESTRELA),
    engrenagem: '<path fill-rule="evenodd" d="M10 2h4l.6 3 1.700.7 2.600-1.700 2.800 2.800-1.700 2.600.7 1.700 3 .6v4l-3 .6-.7 1.700 1.700 2.600-2.800 2.800-2.600-1.700-1.700.7-.6 3h-4l-.6-3-1.700-.7-2.600 1.700-2.800-2.800 1.700-2.600-.7-1.700-3-.6v-4l3-.6.7-1.700L2.300 6.800 5.100 4l2.600 1.700L9.400 5Zm2 6.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z"/>',
    chave: P('M21 7a6 6 0 0 1-8 7l-6.500 7-3.500-3.500 7-6.500a6 6 0 0 1 7-8l-3.500 3.500 1 3 3 1Z'),
    tulipa: P('M6 3l3.500 3L12 2l2.500 4L18 3v6a6 6 0 0 1-12 0Z') + L('M12 15v7M12 20c-2-3-4-3.500-6-3.500'),
    fogueira: P('M12 2c1 5 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-6 1 1 2 2 2 3 2-2 2-5 2-8Z') + L('M4 20l16 3M20 20 4 23'),
    bandeirinha: P('M4 3h16v18l-8-6-8 6Z'),
    balao_junino: P('M12 1 20 10l-8 9-8-9Z') + '<path d="M12 1v18M4 10h16" stroke="#fff" stroke-width="1.2" opacity=".6"/>' + P('M10 20h4l-.5 3h-3Z'),
    arco_iris: '<g fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M2 18a10 10 0 0 1 20 0" stroke="#ef4444"/><path d="M4.500 18a7.500 7.500 0 0 1 15 0" stroke="#facc15"/><path d="M7 18a5 5 0 0 1 10 0" stroke="#22c55e"/><path d="M9.500 18a2.500 2.500 0 0 1 5 0" stroke="#3b82f6"/></g>',
    gravata: P('M9 2h6l-1.500 4.500L17 17l-5 5-5-5 3.500-10.500Z'),
    losango: '<path d="M12 3 23 12 12 21 1 12Z"/><circle cx="12" cy="12" r="4.500" fill="#1d3fa8"/>',
    presente: P('M3 10h18v12H3Z') + '<path d="M12 10v12M3 14h18" stroke="#fff" stroke-width="1.8" opacity=".75"/>' + L('M12 9C9 2 4 4 7 8M12 9c3-7 8-5 5-1'),
    laco: L('M6.500 22c3-6 11-11 11-15a5.500 5.500 0 0 0-11 0c0 4 8 9 11 15', 3.4),
    balao: '<ellipse cx="12" cy="9" rx="7" ry="8.500"/>' + P('m10 19 2-2.500 2 2.500Z') + L('M12 19c-2 1.500 2 2.500 0 4', 1.2),
    pipa: P('M12 1 20 9l-8 9-8-9Z') + '<path d="M12 1v17M4 9h16" stroke="#fff" stroke-width="1.2" opacity=".7"/>' + L('M12 18c3 2-3 3 0 5', 1.2),
    morcego: P('M12 8l1.500-2 .8 3C16 7 19 6 23 7c-2 1.500-2.500 3-2.500 5-1.500-1-3-1-4 1-1.500-1-2.500 0-3 2l-1.500 3-1.500-3c-.5-2-1.500-3-3-2-1-2-2.500-2-4-1 0-2-.5-3.500-2.500-5 4-1 7 0 8.700 2l.8-3Z'),
    abobora: '<ellipse cx="12" cy="14" rx="10" ry="8.500"/>' + L('M12 6c0-2 1-3.500 3-4') + '<path d="m7 11 2.500 3h-4Zm10 0 1.500 3h-4ZM7 17l2 1 1.500-1 1.500 1 1.500-1 1.500 1 2-1c-1.500 4-8.500 4-10 0Z" fill="#1a0b00"/>',
    fantasma: P('M12 2a8 8 0 0 0-8 8v12l2.700-2 2.600 2 2.700-2 2.700 2 2.600-2 2.700 2V10a8 8 0 0 0-8-8Z') + '<circle cx="9" cy="10" r="1.500" fill="#111"/><circle cx="15" cy="10" r="1.500" fill="#111"/>',
    vela: P('M8 11h8v11H8Z') + P('M12 2c3 3 3.500 6 0 7-3.500-1-3-4 0-7Z'),
    bigode: P('M12 10c2-3 5-2 6.500 0s3 2 4.500 0c0 5-3 7-6 7-2 0-4-1.500-5-3-1 1.500-3 3-5 3-3 0-6-2-6-7 1.500 2 3 2 4.500 0S10 7 12 10Z'),
    coluna: P('M3 3h18v3H3Zm1 16h16v3H4ZM6 7h2.500v11H6Zm4.750 0h2.500v11h-2.500Zm4.750 0H18v11h-2.500Z'),
    punho: P('M7 22v-5l-2-4V7.500a1.500 1.500 0 0 1 3 0V5a1.700 1.700 0 0 1 3.400 0v-.5a1.700 1.700 0 0 1 3.400 0V6a1.600 1.600 0 0 1 3.200 0v8c0 2-1 3.500-2 4.500V22Z'),
    raio: P('M13 1 4 14h6l-1 9 10-14h-6Z'),
    floco: L('M12 2v20M3.300 7l17.400 10M3.300 17 20.700 7M9 3.500l3 2.500 3-2.500M9 20.500l3-2.500 3 2.500M3.500 10.500 7 9.500 6 6M20.500 13.500 17 14.500l1 3.500M3.500 13.500l3.500 1-1 3.500M20.500 10.500 17 9.500 18 6', 1.5),
    arvore: P('m12 1 6 8h-3l5 7h-6v3h-4v-3H4l5-7H6Z') + P('M10 19h4v4h-4Z'),
  };
  /* devolve o SVG pronto; `cor` só é usada quando o SVG vira imagem (máscara/CSS) */
  function svg(nome, classe, cor) {
    var corpo = I[nome] || I.brilho;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="' + (classe || 'tema-ico') + '" fill="currentColor"' + (cor ? ' color="' + cor + '"' : '') + ' aria-hidden="true">' + corpo + '</svg>';
  }
  root.FrioIcones = { svg: svg, nomes: Object.keys(I) };
})(typeof window === 'object' ? window : this);
