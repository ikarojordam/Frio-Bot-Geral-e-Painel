'use strict';
/* Central do Site > Personalizar Manager: perfil do bot (só Dono e Dev). */
async function abaManager(view) {
  const { config: c, estado: e } = await api('/api/sistema/manager');
  const opcoes = (lista, atual) => Object.entries(lista).map(([k, n]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${n}</option>`).join('');
  const visto = e.visto_em ? Date.now() - new Date(e.visto_em).getTime() : Infinity;
  const erros = Object.entries(e.feito || {}).filter(([, v]) => v && v.erro);
  const nomes = { nome: 'Nome', avatar_url: 'Foto', banner_url: 'Banner', sobre: 'Sobre mim' };
  view.innerHTML = `<header class="head"><div><h2>Personalizar Manager</h2><p class="muted">O bot lê estas opções a cada minuto.</p></div>
      <span class="chip ${visto < 3 * 60000 ? 's-pago' : 's-pendente'}">${visto < 3 * 60000 ? 'Bot conectado' : e.visto_em ? 'Bot sem resposta' : 'Aguardando o bot'}</span></header>
    ${erros.length ? `<section class="card"><b>O Discord recusou:</b><ul class="list">${erros.map(([k, v]) => `<li><span>${esc(nomes[k] || k)}</span><small>${esc(v.erro)}</small></li>`).join('')}</ul></section>` : ''}
    <form class="stack">
      <label class="card switch"><span><b>Contador de ativo</b><small>Mostra “Transmitindo ${esc(e.contador || 'servidores 0 | usuários 0')}” e se atualiza sozinho</small></span><input type="checkbox" name="contador" ${c.contador ? 'checked' : ''}></label>
      <label class="card" data-contador>Link da transmissão (Twitch ou YouTube)<input name="stream_url" type="url" maxlength="200" value="${esc(c.stream_url)}"></label>
      <div class="card stack" data-manual><label>Atividade<select name="tipo">${opcoes({ jogando: 'Jogando', assistindo: 'Assistindo', ouvindo: 'Ouvindo', competindo: 'Competindo', transmitindo: 'Transmitindo' }, c.tipo)}</select></label>
        <label>Texto da atividade<input name="texto" maxlength="128" value="${esc(c.texto)}" placeholder="Deixe vazio para não mostrar nada"></label></div>
      <label class="card">Presença<select name="status">${opcoes({ online: 'Online', idle: 'Ausente', dnd: 'Não perturbe', invisible: 'Invisível' }, c.status)}</select></label>
      <h3>Perfil</h3><p class="muted">Campo vazio mantém o atual. O Discord limita quantas vezes o nome e a foto podem mudar.</p>
      <label class="card">Nome do bot<input name="nome" maxlength="32" value="${esc(c.nome)}" placeholder="${esc(e.tag || '')}"></label>
      <label class="card">Foto (endereço da imagem)<input name="avatar_url" type="url" maxlength="500" value="${esc(c.avatar_url)}" placeholder="https://"></label>
      <label class="card">Banner (endereço da imagem)<input name="banner_url" type="url" maxlength="500" value="${esc(c.banner_url)}" placeholder="https://"></label>
      <label class="card">Sobre mim<textarea name="sobre" rows="4" maxlength="400">${esc(c.sobre)}</textarea></label>
      <div class="row end"><button class="btn">Salvar</button></div>
    </form>`;
  const form = $('form', view);
  const alternar = () => {
    const ligado = form.contador.checked;
    $('[data-manual]', form).hidden = ligado;
    $('[data-contador]', form).hidden = !ligado && form.tipo.value !== 'transmitindo';
  };
  form.contador.onchange = form.tipo.onchange = alternar;
  alternar();
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const body = {};
    new FormData(form).forEach((v, k) => { body[k] = v; });
    body.contador = form.contador.checked;
    act($('button', form), async () => { await api('/api/sistema/manager', { method: 'PUT', body }); toast('Salvo. O bot aplica em até 1 minuto.'); });
  };
}
