'use strict';
const path = require('path');

/* Página das telas internas, com política mais rígida: nenhum script escrito dentro da página. */
module.exports = function pagina(supabaseUrl) {
  let storage = '';
  try { storage = new URL(supabaseUrl).origin; } catch {}
  const CSP = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
    `img-src 'self' data: blob: https://cdn.discordapp.com ${storage}`, `media-src 'self' blob: ${storage}`, `connect-src 'self' ${storage}`,
    "object-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
  return (req, res) => {
    res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(__dirname, '..', 'public', 'suporte.html'));
  };
};
