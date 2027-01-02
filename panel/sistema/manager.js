'use strict';
// Personalizar Manager: o site grava o perfil em bot_meta e o bot lê a cada minuto.
const TIPOS = ['jogando', 'assistindo', 'ouvindo', 'competindo', 'transmitindo'];
const STATUS = ['online', 'idle', 'dnd', 'invisible'];
const PADRAO = { contador: true, stream_url: 'https://www.twitch.tv/discord', tipo: 'jogando', texto: '', status: 'online', nome: '', avatar_url: '', banner_url: '', sobre: '', salvo_em: 0 };

const limpo = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

function validar(corpo, atual, fail) {
  const c = { ...atual };
  if (corpo.contador !== undefined) c.contador = corpo.contador === true;
  if (corpo.tipo !== undefined) c.tipo = TIPOS.includes(corpo.tipo) ? corpo.tipo : fail('Tipo de atividade inválido.');
  if (corpo.status !== undefined) c.status = STATUS.includes(corpo.status) ? corpo.status : fail('Status inválido.');
  if (corpo.texto !== undefined) c.texto = limpo(corpo.texto, 128);
  if (corpo.sobre !== undefined) c.sobre = String(corpo.sobre ?? '').replace(/\r/g, '').trim().slice(0, 400);
  if (corpo.nome !== undefined) {
    c.nome = limpo(corpo.nome, 32);
    if (c.nome && (c.nome.length < 2 || /[@#:]|```|discord|clyde/i.test(c.nome))) fail('Nome inválido: use de 2 a 32 caracteres, sem @ # : e sem "discord".');
  }
  for (const [k, nome] of [['avatar_url', 'Foto'], ['banner_url', 'Banner']]) {
    if (corpo[k] === undefined) continue;
    c[k] = limpo(corpo[k], 500);
    if (c[k] && !/^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/i.test(c[k])) fail(`${nome}: cole um endereço que comece com https://`);
  }
  if (corpo.stream_url !== undefined) {
    c.stream_url = limpo(corpo.stream_url, 200) || PADRAO.stream_url;
    if (!/^https:\/\/(www\.)?(twitch\.tv\/\w+|youtube\.com\/watch\?v=[\w-]+)\/?$/i.test(c.stream_url)) fail('Transmissão: use um link da Twitch (twitch.tv/canal) ou do YouTube (youtube.com/watch?v=...).');
  }
  return c;
}

module.exports = { PADRAO, validar };
