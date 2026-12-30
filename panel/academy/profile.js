// Perfil do aluno (bio, capa, link público) e preferências da conta.
const COVERS = ['frio', 'aurora', 'noite', 'esmeralda', 'brasa', 'grade'];
const MUTABLE = ['course', 'lesson', 'quiz', 'announcement']; // avisos de segurança e medidas não podem ser silenciados
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const DEFAULT_PREFS = { theme: 'frio', accent: '', motion: 'completas', tilt: 'leve', font: 'normal', density: 'confortavel', speed: 1, autonext: false, mute: [] };
const THEMES = ['frio', 'grafite', 'roxo', 'esmeralda', 'vinho', 'claro'];

const pick = (v, list, dflt) => (list.includes(v) ? v : dflt);
const cleanPrefs = (p) => {
  const s = p && typeof p === 'object' ? p : {};
  const d = DEFAULT_PREFS;
  return {
    theme: pick(s.theme, THEMES, d.theme), accent: /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : '',
    motion: pick(s.motion, ['completas', 'suaves', 'desligadas'], d.motion), tilt: pick(s.tilt, ['desligado', 'leve', 'forte'], d.tilt),
    font: pick(s.font, ['normal', 'grande', 'maior'], d.font), density: pick(s.density, ['confortavel', 'compacta'], d.density),
    speed: pick(Number(s.speed), SPEEDS, 1), autonext: s.autonext === true,
    mute: [...new Set((Array.isArray(s.mute) ? s.mute : []).filter((x) => MUTABLE.includes(x)))],
  };
};

module.exports = function mountProfile(app, c, progress) {
  const {
    supaAdmin, q, h, fail, str, num, oneOf, audit, guard, rateLimit, random, sha256, publicUrl, activeEnrollment, courseLive, PUBLIC_BUCKET,
  } = c;
  const api = '/api/academy';
  const G = guard();
  const R = guard({ allowRestricted: true });
  const now = () => new Date().toISOString();
  const coverPrefix = (uid) => `cover/p-${sha256(String(uid)).slice(0, 16)}-`;
  const blank = (uid) => ({ user_id: uid, code: '', bio: '', cover_path: null, cover_style: 'frio', is_public: false, show_progress: true, show_achievements: true, prefs: {} });
  const read = async (uid) => {
    try { return { row: await q(supaAdmin.from('academy_profiles').select('*').eq('user_id', uid).maybeSingle()), ready: true }; } catch (e) {
      console.error('[ACADEMY PROFILE] rode sql/academy-perfil.sql:', e.message);
      return { row: null, ready: false };
    }
  };
  const save = async (uid, patch) => {
    const { row, ready } = await read(uid);
    if (!ready) fail(503, 'Perfil e preferências ainda não estão ativados no banco (falta o SQL academy-perfil).');
    const next = { ...blank(uid), ...(row || {}), ...patch, code: row?.code || random(12), updated_at: now() };
    await q(supaAdmin.from('academy_profiles').upsert(next, { onConflict: 'user_id' }));
    return next;
  };
  const out = (p) => ({
    code: p.code, bio: p.bio || '', cover: publicUrl(p.cover_path), cover_style: p.cover_style,
    public: p.is_public, show_progress: p.show_progress, show_achievements: p.show_achievements,
  });

  async function learning(uid) {
    const enrollments = (await q(supaAdmin.from('academy_enrollments').select('*').eq('user_id', uid))).filter(activeEnrollment);
    const courses = [];
    let lessons = 0;
    for (const e of enrollments) {
      const course = await q(supaAdmin.from('academy_courses').select('*').eq('id', e.course_id).maybeSingle());
      if (!course || !courseLive(course)) continue;
      const s = await progress.summary(uid, course.id);
      lessons += s.completed;
      courses.push({ title: course.title, percent: s.percent, hours: Number(course.hours) });
    }
    const achievements = await q(supaAdmin.from('academy_achievements').select('code,course_title,issued_at').eq('user_id', uid).eq('status', 'valid').order('issued_at', { ascending: false }).limit(50));
    return {
      stats: { courses: courses.length, done: courses.filter((x) => x.percent === 100).length, lessons, hours: courses.filter((x) => x.percent === 100).reduce((n, x) => n + x.hours, 0) },
      courses: courses.map(({ title, percent }) => ({ title, percent })), achievements,
    };
  }

  app.get(`${api}/me/profile`, G, h(async (req) => {
    const { row, ready } = await read(req.user.id);
    return { ready, profile: out(row || blank(req.user.id)), since: req.student.first_seen, ...(await learning(req.user.id)) };
  }));

  app.patch(`${api}/me/profile`, G, h(async (req) => {
    const b = req.body || {};
    const patch = {};
    if ('bio' in b) patch.bio = str(b.bio, 300, false, 'Bio');
    if ('cover_style' in b) patch.cover_style = oneOf(b.cover_style, COVERS, 'frio');
    for (const [key, col] of [['public', 'is_public'], ['show_progress', 'show_progress'], ['show_achievements', 'show_achievements']]) if (key in b) patch[col] = b[key] === true;
    const before = (await read(req.user.id)).row;
    if ('cover_path' in b) {
      const path = str(b.cover_path, 200);
      // só a própria capa: o nome começa com um código derivado da conta
      if (path && (!path.startsWith(coverPrefix(req.user.id)) || !/^cover\/[\w-]+\.(jpg|png|webp)$/.test(path))) fail(400, 'Imagem inválida.');
      patch.cover_path = path;
    }
    const next = await save(req.user.id, patch);
    if ('cover_path' in patch && before?.cover_path && before.cover_path !== patch.cover_path) await supaAdmin.storage.from(PUBLIC_BUCKET).remove([before.cover_path]).catch?.(() => {});
    await audit(req, 'perfil_atualizado', 'conta');
    return { profile: out(next) };
  }));

  app.post(`${api}/me/cover`, G, rateLimit(10, 60 * 60 * 1000), h(async (req) => {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[req.body?.mime];
    if (!ext) fail(400, 'Use uma imagem JPG, PNG ou WebP.');
    const size = num(req.body?.size, 0, 0, Number.MAX_SAFE_INTEGER);
    if (!size || size > 2 * 1024 * 1024) fail(400, 'Imagem grande demais (máximo 2 MB).');
    const path = `${coverPrefix(req.user.id)}${random(10).replace(/[^\w-]/g, '')}.${ext}`;
    const { data, error } = await supaAdmin.storage.from(PUBLIC_BUCKET).createSignedUploadUrl(path);
    if (error) { console.error('[ACADEMY COVER]', error.message); fail(502, 'O armazenamento não está pronto.'); }
    return { url: data.signedUrl, path, mime: req.body.mime };
  }));

  app.get(`${api}/me/prefs`, R, h(async (req) => {
    const { row, ready } = await read(req.user.id);
    return { ready, prefs: cleanPrefs(row?.prefs) };
  }));
  app.patch(`${api}/me/prefs`, G, h(async (req) => {
    const { row } = await read(req.user.id);
    const prefs = cleanPrefs({ ...(row?.prefs || {}), ...(req.body || {}) });
    await save(req.user.id, { prefs });
    return { prefs };
  }));

  app.post(`${api}/me/sessions/end-others`, G, h(async (req) => {
    await q(supaAdmin.from('academy_sessions').delete().eq('user_id', req.user.id).neq('session_id', String(req.sessionId)));
    await audit(req, 'outras_sessoes_encerradas', 'seguranca');
    return {};
  }));

  // ── público: só quando o aluno ligou o perfil público ──
  app.get(`${api}/public/profile/:code`, rateLimit(30, 60 * 1000), h(async (req) => {
    const code = String(req.params.code || '');
    if (!/^[\w-]{6,40}$/.test(code)) fail(404, 'Perfil não encontrado.');
    const p = await q(supaAdmin.from('academy_profiles').select('*').eq('code', code).maybeSingle());
    const student = p?.is_public ? await q(supaAdmin.from('academy_students').select('full_name,avatar_url,status,first_seen').eq('user_id', p.user_id).maybeSingle()) : null;
    if (!student || student.status !== 'active') fail(404, 'Perfil não encontrado.');
    const l = await learning(p.user_id);
    return {
      profile: { name: student.full_name, avatar: student.avatar_url, since: student.first_seen, bio: p.bio || '', cover: publicUrl(p.cover_path), cover_style: p.cover_style },
      stats: p.show_progress ? l.stats : null, courses: p.show_progress ? l.courses : [], achievements: p.show_achievements ? l.achievements : [],
    };
  }));

  // ── administração: remover conteúdo impróprio de um perfil ──
  app.post(`${api}/admin/students/:id/profile-reset`, guard({ perm: 'students' }), h(async (req) => {
    const uid = c.uuid(req.params.id);
    const { row } = await read(uid);
    if (row) {
      await q(supaAdmin.from('academy_profiles').update({ bio: null, cover_path: null, is_public: false, updated_at: now() }).eq('user_id', uid));
      if (row.cover_path) await supaAdmin.storage.from(PUBLIC_BUCKET).remove([row.cover_path]).catch?.(() => {});
    }
    await audit(req, 'perfil_redefinido', 'disciplina', { target: uid });
    return {};
  }));
};
module.exports.cleanPrefs = cleanPrefs;
