'use strict';
// Pix "copia e cola" (BR Code estático). O site monta o código; a confirmação do pagamento é manual.
const CIDADE = 'SAO PAULO';

const soDigitos = (s) => s.replace(/\D/g, '');
function cpfValido(d) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(d[n])) return false;
  }
  return true;
}
const celular = (d) => /^[1-9]\d9\d{8}$/.test(d);

/** Devolve { tipo, chave } já no formato do Banco Central, { ambigua: true } ou null. */
function normalizar(bruta, escolha) {
  const s = String(bruta || '').trim();
  if (!s || s.length > 77) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return { tipo: 'aleatoria', chave: s.toLowerCase() };
  if (s.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? { tipo: 'email', chave: s.toLowerCase() } : null;
  if (!/^\+?[\d\s().\-/]+$/.test(s)) return null;
  const d = soDigitos(s);
  if (s.startsWith('+')) return /^55[1-9]\d\d{8,9}$/.test(d) ? { tipo: 'celular', chave: `+${d}` } : null;
  if (d.length === 14) return { tipo: 'cnpj', chave: d };
  if (d.length !== 11) return d.length === 10 ? { tipo: 'celular', chave: `+55${d}` } : null;
  if (escolha === 'cpf') return cpfValido(d) ? { tipo: 'cpf', chave: d } : null;
  if (escolha === 'celular') return celular(d) ? { tipo: 'celular', chave: `+55${d}` } : null;
  if (cpfValido(d) && celular(d)) return { ambigua: true };
  if (cpfValido(d)) return { tipo: 'cpf', chave: d };
  return celular(d) ? { tipo: 'celular', chave: `+55${d}` } : null;
}

const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
function crc16(s) {
  let crc = 0xffff;
  for (const ch of Buffer.from(s, 'utf8')) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) crc = ((crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const nomeQr = (nome) => String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 25).trim() || 'RECEBEDOR';

function copiaECola({ chave, nome, centavos, txid }) {
  const base = campo('00', '01')
    + campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave))
    + campo('52', '0000') + campo('53', '986')
    + (centavos > 0 ? campo('54', (centavos / 100).toFixed(2)) : '')
    + campo('58', 'BR') + campo('59', nomeQr(nome)) + campo('60', CIDADE)
    + campo('62', campo('05', String(txid || '***').replace(/[^A-Za-z0-9*]/g, '').slice(0, 25) || '***'))
    + '6304';
  return base + crc16(base);
}

module.exports = { normalizar, copiaECola, crc16, cpfValido, CIDADE };
