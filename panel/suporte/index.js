'use strict';
// Suporte (tickets) e salário. Montado pelo server.js antes do 404.
const path = require('path');

module.exports = function suporte(app, deps) {
  const c = require('./common')(deps);
  c.uuid = (v) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '')) ? String(v).toLowerCase() : c.fail(400, 'Identificador inválido.'));
  const t = require('./tickets')(app, c);
  require('./salario')(app, c);

  let storage = '';
  try { storage = new URL(deps.supabaseUrl).origin; } catch {}
  // Política mais rígida que a do resto do site: nenhum script escrito dentro da página.
  const CSP = [
    "default-src 'self'", "script-src 'self' https://unpkg.com", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
    `img-src 'self' data: blob: https://cdn.discordapp.com ${storage}`, `media-src 'self' blob: ${storage}`, `connect-src 'self' ${storage}`,
    "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
  const page = (req, res) => {
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('Referrer-Policy', 'no-referrer'); // o endereço do ticket não vaza para outros sites
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(__dirname, '..', 'public', 'suporte.html'));
  };
  app.get(['/ticket', '/ticket/novo', '/ticket/:tipo/:discord/:token', '/equipe/tickets', '/equipe/logs', '/salario', '/pagar-funcionario', '/pagar-salario/:code', '/salario/configurar'], page);

  return { limpar: t.limpar };
};
