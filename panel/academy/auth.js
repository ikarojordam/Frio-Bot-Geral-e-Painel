// Login da Academy: Discord (etapa 1, já feito pelo /auth/discord) + e-mail e senha (etapa 2).
// Usa as MESMAS contas, a mesma tabela de sessões e os mesmos cookies do painel.
module.exports = function mountAuth(app, c, security) {
  const {
    supaAdmin, q, h, fail, str, audit, notify, guard, rateLimit, hitBucket, bucketCount, newAuthClient,
    createSession, revokeSupabaseToken, setAuthCookies, setCsrfCookie, clearAuthCookies, ttlFor,
    dcRead, DC_REG_COOKIE, isValidEmail, isValidDiscordId, sha256, extractCtx, invalidateAuthCache,
    deleteSessionByToken,
  } = c;

  app.post('/api/academy/auth/login', rateLimit(10, 15 * 60 * 1000), h(async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const password = req.body?.password;
    if (!isValidEmail(email) || typeof password !== 'string' || !password || password.length > 256) fail(400, 'Informe e-mail e senha válidos.');

    const dc = dcRead(req.cookies?.[DC_REG_COOKIE], 20 * 60 * 1000);
    if (!dc || !isValidDiscordId(dc.id)) fail(403, 'Entre com o Discord primeiro.', 'DISCORD_REQUIRED');

    // tentativas erradas contam na memória (igual ao painel) e no banco (vale entre instâncias)
    const bucket = `login-email:${email}`;
    const subject = sha256(email);
    const recent = await q(supaAdmin.from('academy_events').select('id', { count: 'exact', head: true })
      .eq('subject', subject).eq('type', 'login_failed').gt('created_at', new Date(Date.now() - 15 * 60 * 1000).toISOString()));
    if (bucketCount(bucket, 15 * 60 * 1000) >= 8 || recent >= 8) {
      res.setHeader('Retry-After', 900);
      fail(429, 'Muitas tentativas para este e-mail. Aguarde alguns minutos.');
    }

    const { data, error } = await newAuthClient().auth.signInWithPassword({ email, password });
    if (error || !data?.session) {
      hitBucket(bucket, Infinity, 15 * 60 * 1000);
      await security.record(null, 'login_failed', null, subject);
      if (/not confirmed/i.test(error?.message || '')) fail(403, 'Confirme seu e-mail antes de entrar.', 'EMAIL_NOT_CONFIRMED');
      fail(401, 'E-mail ou senha incorretos.');
    }
    const user = data.user;
    const reject = async (status, message, code) => {
      await revokeSupabaseToken(data.session.access_token);
      await audit(req, 'login_recusado', 'autenticacao', { result: 'negado', reason: message, target: user.id, actorName: email });
      fail(status, message, code);
    };

    const admin = await q(supaAdmin.from('panel_admins').select('*').eq('user_id', user.id).maybeSingle());
    if (!admin) await reject(403, 'Esta conta não tem acesso.');
    if (admin.banned) await reject(403, 'Conta banida.');
    if (!admin.ativo) await reject(403, 'Conta desativada.');
    if (admin.discord_id && String(admin.discord_id) !== dc.id) {
      await reject(403, 'Este Discord não é o da conta. Troque de conta no Discord ou fale com o suporte para recuperar o acesso.', 'DISCORD_MISMATCH');
    }
    if (!admin.discord_id) {
      // conta antiga sem Discord: e-mail + senha provam a posse, então vincula agora
      const other = await q(supaAdmin.from('panel_admins').select('user_id').eq('discord_id', dc.id).maybeSingle());
      if (other && other.user_id !== user.id) await reject(403, 'Este Discord já está ligado a outra conta.', 'DISCORD_IN_USE');
      await q(supaAdmin.from('panel_admins').update({ discord_id: dc.id }).eq('user_id', user.id));
      admin.discord_id = dc.id;
    }

    const keep = req.body.remember === true;
    const sessionId = await createSession(user.id, data.session.access_token, req, ttlFor(keep));
    if (!sessionId) await reject(500, 'Não foi possível iniciar a sessão. Tente novamente.');

    const ctx = extractCtx(req);
    const device = `${ctx.browser} em ${ctx.os}`;
    const fingerprint = sha256(`${ctx.browser}|${ctx.os}|${ctx.device_type}|${ctx.country || ''}`).slice(0, 16);
    const avatar = dc.a ? `https://cdn.discordapp.com/avatars/${dc.id}/${dc.a}.png?size=256` : null;
    const current = await q(supaAdmin.from('academy_students').select('known_devices,full_name').eq('user_id', user.id).maybeSingle());
    const known = current?.known_devices || [];
    const isNew = !known.includes(fingerprint);
    await q(supaAdmin.from('academy_students').upsert({
      user_id: user.id, email, discord_id: dc.id, avatar_url: avatar,
      full_name: current?.full_name || str(admin.nome, 120) || dc.u || email.split('@')[0],
      known_devices: isNew ? [...known, fingerprint].slice(-10) : known,
      last_seen: new Date().toISOString(),
    }, { onConflict: 'user_id' }));
    await q(supaAdmin.from('academy_sessions').upsert({
      session_id: String(sessionId), user_id: user.id, discord_id: dc.id, device, ip_hash: sha256(ctx.ip).slice(0, 16),
    }, { onConflict: 'session_id' }));
    if (isNew && known.length) {
      await notify(user.id, 'security', 'Acesso de um dispositivo novo', `${device}. Se não foi você, troque sua senha e encerre a sessão.`, '#configuracoes');
      await security.record(user.id, 'new_device', { device });
    }

    setAuthCookies(res, data.session, keep);
    setCsrfCookie(res, keep);
    res.clearCookie(DC_REG_COOKIE, { path: '/' });
    req.user = user; req.admin = admin; req.academy = await c.roleOf(admin, user.id);
    await audit(req, 'login', 'autenticacao', { context: { device } });
    return {};
  }));

  app.post('/api/academy/auth/logout', guard({ allowRestricted: true }), h(async (req, res) => {
    await q(supaAdmin.from('academy_sessions').delete().eq('session_id', String(req.sessionId)));
    await revokeSupabaseToken(req.token);
    await deleteSessionByToken(req.token);
    invalidateAuthCache(req.user.id);
    clearAuthCookies(res);
    await audit(req, 'logout', 'autenticacao');
    return {};
  }));
};
module.exports.sessionsOf = async (c, userId) => c.q(c.supaAdmin.from('academy_sessions')
  .select('session_id,device,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(20));
