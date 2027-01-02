'use strict';
/* Central do Site (Dono, Dev e Administrador): tudo o que se configura, separado em abas. */
const ABAS_CENTRAL = { visao: 'Visão geral', site: 'Site', aparencia: 'Aparência', atendimento: 'Atendimento', manager: 'Personalizar Manager', seguranca: 'Segurança', logs: 'Logs', academy: 'Academy' };

const chave = (nome, titulo, texto, ligado) => `<label class="card switch"><span><b>${titulo}</b><small>${texto}</small></span><input type="checkbox" name="${nome}" ${ligado ? 'checked' : ''}></label>`;
const numero = (nome, titulo, valor, min, max) => `<label>${titulo}<input type="number" name="${nome}" value="${Number(valor)}" min="${min}" max="${max}" required></label>`;
const atalho = (href, titulo, texto, interno) => `<a class="card ticket" href="${href}"${interno ? ' data-link' : ''}><b>${titulo}</b><small>${texto}</small></a>`;

/* formulário ligado a /api/sistema/site: envia só os campos que estão nele */
function formSite(box, html) {
  box.innerHTML = `<form class="stack">${html}<div class="row end"><button class="btn">Salvar</button></div></form>`;
  const form = $('form', box);
  form.onsubmit = (e) => {
    e.preventDefault();
    const body = {};
    $$('input,textarea', form).forEach((i) => {
      if (!i.name) return;
      body[i.name] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? Number(i.value) : i.name === 'assuntos' ? i.value.split('\n') : i.value;
    });
    act($('button', form), async () => { await api('/api/sistema/site', { method: 'PUT', body }); toast('Salvo.'); });
  };
}

const CENTRAL = {
  visao: (box) => abaVisao(box),
  aparencia: (box) => abaAparencia(box),
  logs: (box) => abaLogs(box),
  manager: (box) => abaManager(box),

  async site(box) {
    const { site: s } = await api('/api/sistema/site');
    box.innerHTML = '<div id="f"></div><h3>Outras ações</h3><div class="grid" id="atalhos"></div>';
    formSite($('#f', box), `${chave('cadastro_aberto', 'Cadastro de novas contas', 'Desligado, ninguém novo consegue se registrar', s.cadastro_aberto)}
      ${chave('aviso_ativo', 'Aviso no site inteiro', 'Faixa com o texto abaixo em todas as telas', s.aviso_ativo)}
      <label class="card">Texto do aviso<input name="aviso_texto" maxlength="200" value="${esc(s.aviso_texto)}" placeholder="Ex.: Manutenção hoje às 23h"></label>`);
    $('#atalhos', box).innerHTML = ME.dev
      ? [['usuarios', 'Usuários', 'Ver, editar e promover'], ['broadcast', 'Broadcast', 'Mensagem para todos'], ['maintenance', 'Manutenção', 'Colocar o bot em manutenção'], ['kill-switch', 'Kill Switch', 'Desligamento de emergência'], ['dev-servers', 'Servidores', 'Gerenciar servidores'], ['backup', 'Backup e Sync', 'Cópia dos dados']]
        .map(([h, t, d]) => atalho(`/app#${h}`, t, d)).join('')
      : atalho('/app#financial', 'Financeiro', 'Vendas e receitas') + atalho('/pagar-funcionario', 'Pagamentos da equipe', 'Aprovar e pagar', true);
  },

  async atendimento(box) {
    const { site: s } = await api('/api/sistema/site');
    box.innerHTML = '<h2>Tickets</h2><div id="f"></div><div id="resp" class="stack"></div><div id="sal" class="stack"></div>';
    formSite($('#f', box), `${chave('tickets_abertos', 'Abertura de tickets', 'Desligado, clientes não abrem novos tickets', s.tickets_abertos)}
      <div class="card cols3">${numero('max_abertos', 'Abertos por pessoa', s.max_abertos, 1, 10)}${numero('dias_reabrir', 'Dias para reabrir', s.dias_reabrir, 1, 30)}${numero('dias_anexos', 'Dias guardando anexos', s.dias_anexos, 7, 365)}</div>
      <label class="card">Assuntos, um por linha<textarea name="assuntos" rows="7" maxlength="700">${esc(Object.values(s.assuntos).join('\n'))}</textarea></label>`);
    await abaRespostas($('#resp', box));
    await abaSalario($('#sal', box));
  },

  async seguranca(box) {
    const { site: s } = await api('/api/sistema/site');
    box.innerHTML = '<div id="f"></div><h3>Proteções sempre ligadas</h3><section class="card"><ul class="list" id="fixas"></ul></section>';
    formSite($('#f', box), `<div class="card cols3">${numero('tentativas_login', 'Senhas erradas até bloquear', s.tentativas_login, 3, 20)}${numero('minutos_bloqueio', 'Minutos de bloqueio', s.minutos_bloqueio, 5, 120)}</div>`);
    $('#fixas', box).innerHTML = ['Login com Discord e senha', 'Proteção contra pedidos de outros sites', 'Limite de pedidos por endereço', 'Bloqueio de caminhos usados por robôs de invasão', 'Banco de dados sem acesso direto pelo navegador', 'Arquivos de ticket privados, com link temporário']
      .map((t) => `<li><span>${t}</span><span class="chip s-pago">Ativa</span></li>`).join('');
  },

  async academy(box) {
    box.innerHTML = `<div class="grid">${[['home', 'Página inicial', 'Textos e seções (dev)'], ['configuracoes', 'Configurações', 'Ajustes da Academy'], ['cursos', 'Cursos e aulas', 'Criar e editar'], ['alunos', 'Alunos', 'Contas e acessos'], ['keys', 'Keys', 'Liberação de cursos'], ['automacoes', 'Automações', 'Ações automáticas'], ['seguranca', 'Frio Security', 'Proteção da Academy'], ['logs', 'Logs da Academy', 'Histórico completo']]
      .filter(([h]) => h !== 'home' || ME.dev).map(([h, t, d]) => atalho(`/academy/app#admin/${h}`, t, d)).join('')}</div>`;
  },
};

route(/^\/central(?:\/([a-z]+))?$/, async (view, [pedida]) => {
  if (!ME.chefe) throw new Error('Área restrita a Dono, Dev e Administrador.');
  const pode = (k) => k !== 'manager' || ME.dev; // perfil do bot: só Dono e Dev
  const aba = Object.hasOwn(CENTRAL, pedida || '') && pode(pedida) ? pedida : 'visao';
  view.innerHTML = `<header class="head"><h1>Central do Site</h1></header>
    <nav class="tabs" aria-label="Seções">${Object.entries(ABAS_CENTRAL).filter(([k]) => pode(k)).map(([k, n]) => `<a href="/central/${k}" data-link class="${k === aba ? 'on' : ''}">${n}</a>`).join('')}</nav>
    <div id="aba" class="stack"><div class="skeleton"><i></i><i></i></div></div>`;
  $('.tabs .on', view)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  await CENTRAL[aba]($('#aba', view));
});
