'use strict';
// Suporte (tickets) e salário. Montado pelo server.js antes do 404.

module.exports = function suporte(app, deps) {
  const c = require('./common')(deps);
  c.uuid = (v) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '')) ? String(v).toLowerCase() : c.fail(400, 'Identificador inválido.'));
  const t = require('./tickets')(app, c);
  require('./salario')(app, c);

  app.get(['/ticket', '/ticket/novo', '/ticket/:tipo/:discord/:token', '/equipe/tickets', '/equipe/logs', '/salario', '/pagar-funcionario', '/pagar-salario/:code', '/salario/configurar'], deps.page);

  return { limpar: t.limpar };
};
