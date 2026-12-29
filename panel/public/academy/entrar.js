/* Login em duas etapas. */
'use strict';
(async function () {
  const root = $('#root');
  const params = new URLSearchParams(location.search);
  const head = (step, title, text) => `<a class="brand" href="/academy"><img src="/assets/academy/logo.svg" alt="">Frio Academy</a><div class="stepper" aria-label="Etapa ${step} de 2"><i class="on"></i><i class="${step === 2 ? 'on' : ''}"></i></div><div><h1>${title}</h1><p class="soft small" style="margin-top:6px">${text}</p></div>`;
  let pending = null;
  try {
    const me = await api('/me');
    if (me.me) return location.replace('/academy/app');
  } catch {}
  try { pending = (await (await fetch('/api/auth/discord/pending', { credentials: 'include' })).json()).pending; } catch {}

  const errors = {
    negado: 'Você cancelou a autorização no Discord.', estado: 'A sessão expirou. Tente de novo.', indisponivel: 'O login com Discord está indisponível no momento.',
    escopo: 'É preciso aceitar as permissões pedidas pelo Discord.',
  };
  if (!pending) {
    root.innerHTML = `<div class="card">${head(1, 'Entrar', 'Etapa 1 de 2: confirme sua conta do Discord.')}<a class="btn navy" href="/auth/discord?next=academy">${icon('message-circle')}Continuar com Discord</a><p class="small muted">Ainda não tem conta? <a href="/register">Crie sua conta Frio</a> e depois volte aqui.</p></div>`;
  } else {
    root.innerHTML = `<form class="card" novalidate>${head(2, 'Confirme sua conta', 'Etapa 2 de 2: e-mail e senha da mesma conta.')}
      <div class="row">${avatar(pending.avatar_url, pending.username)}<span class="grow">${esc(pending.username || 'Discord confirmado')}</span><button type="button" class="btn ghost sm" id="change">Trocar</button></div>
      ${field({ name: 'email', label: 'E-mail', type: 'email', required: true, auto: 'email' })}
      ${field({ name: 'password', label: 'Senha', type: 'password', required: true, auto: 'current-password' })}
      ${field({ name: 'remember', label: 'Continuar conectado neste aparelho', type: 'checkbox' })}
      <p class="small" id="msg" role="alert" style="color:var(--bad)"></p>
      <button class="btn primary">Entrar</button><a class="small" href="/login">Esqueci a senha</a></form>`;
    const form = $('form');
    $('#change').onclick = async () => {
      try { await fetch('/api/auth/discord/cancel', { method: 'POST', credentials: 'include' }); } catch {}
      location.href = '/auth/discord?next=academy';
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('.btn.primary', form); btn.disabled = true; btn.textContent = 'Entrando…'; $('#msg').textContent = '';
      try {
        await api('/auth/login', { method: 'POST', body: { email: form.email.value.trim(), password: form.password.value, remember: form.remember.checked } });
        location.replace('/academy/app');
      } catch (err) {
        $('#msg').textContent = err.message;
        btn.disabled = false; btn.textContent = 'Entrar';
        if (err.code === 'DISCORD_REQUIRED') setTimeout(() => location.reload(), 1500);
      }
    };
  }
  const code = params.get('discord');
  if (code && code !== 'ok') toast(errors[code] || 'Não foi possível entrar com o Discord. Tente novamente.', true);
  if (code) history.replaceState(null, '', '/academy/entrar');
  icons();
})();
window.addEventListener('load', icons);
