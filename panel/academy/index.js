// Frio Academy — ponto de entrada. Montada pelo server.js antes do 404.
const path = require('path');

module.exports = function academy(app, deps) {
  const c = require('./common')(deps);
  const security = require('./security')(c);
  const progress = require('./progress')(c);
  require('./auth')(app, c, security);
  require('./student')(app, c, security, progress);
  require('./quiz')(app, c, security, progress);
  require('./admin-content')(app, c, progress);
  require('./admin')(app, c, security);
  require('./import')(app, c);
  require('./profile')(app, c, progress);

  // Páginas. Só as da Academy podem falar direto com o armazenamento (envio de arquivos).
  let storage = '';
  try { storage = new URL(deps.supabaseUrl).origin; } catch {}
  const page = (file) => (req, res) => {
    const csp = res.getHeader('Content-Security-Policy');
    if (csp) {
      // envio direto de arquivos, leitura da duração do vídeo (blob:) e imagens do armazenamento
      res.setHeader('Content-Security-Policy', String(csp)
        .replace("connect-src 'self'", `connect-src 'self' ${storage}`)
        .replace("media-src 'self' https:", `media-src 'self' https: blob: ${storage}`)
        .replace("img-src 'self' data: https:", `img-src 'self' data: https: ${storage}`));
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(__dirname, '..', 'public', file));
  };
  app.get('/academy', page('academy-home.html'));
  app.get('/academy/entrar', page('academy-entrar.html'));
  app.get('/academy/app', page('academy-app.html'));
  app.get('/academy/conquista/:code', page('academy-conquista.html'));
  app.get('/academy/perfil/:code', page('academy-perfil.html'));
};
