// Control panel sign-in: the Team Portal needs its own username, password and authenticator-app code.
// Customers keep signing in to their cards with an email code; that alone never opens the panel.
const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');
const { db } = require('../db');
const config = require('../config');
const crm = require('../lib/crm');
const totp = require('../lib/totp');
const { hashPassword, checkPassword, cleanUsername } = require('../lib/passwords');

const router = express.Router();
const PANEL_HOURS = 12;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.env === 'test' ? 500 : 15, standardHeaders: true, legacyHeaders: false, skip: (req) => req.method !== 'POST' });
router.use(['/admin/login', '/admin/setup'], limiter);

const sha = (s) => crypto.createHash('sha256').update(String(s).toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
const view = (res, mode, extra = {}) => res.render('portal/gate', { title: 'Control panel', mode, error: null, ...extra });

function panelPasswordProblem(pw, confirm) {
  if (!pw || pw.length < 12) return 'Use at least 12 characters for the control panel password.';
  if (pw.length > 200) return 'That password is too long.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use at least one letter and one number.';
  if (pw !== confirm) return "The two passwords don't match. Type them again.";
  return null;
}

// Is this browser signed in to the control panel right now?
function panelOk(req) {
  const a = req.session && req.session.panel;
  return !!(a && req.user && a.uid === req.user.id && Date.now() - a.at < PANEL_HOURS * 3600e3);
}
router.panelOk = panelOk;

// ---------- sign in ----------
router.get('/admin/login', (req, res) => {
  if (panelOk(req)) return res.redirect('/admin');
  view(res, 'login', { username: '' });
});

router.post('/admin/login', async (req, res) => {
  const username = cleanUsername(req.body.username);
  const fail = async (u) => {
    if (u) {
      const failed = (u.panel_failed || 0) + 1;
      await db('users').where({ id: u.id }).update({ panel_failed: failed >= MAX_FAILS ? 0 : failed, panel_locked_until: failed >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60e3) : u.panel_locked_until });
      await db('audit').insert({ event: failed >= MAX_FAILS ? 'panel_locked' : 'panel_login_failed', user_id: u.id, detail: `ip=${req.ip}` });
    }
    return res.status(401).render('portal/gate', { title: 'Control panel', mode: 'login', username: req.body.username || '', error: "That didn't match. Check your username, password and the 6-digit code in your authenticator app." });
  };
  const u = username ? await db('users').where({ panel_username: username }).first() : null;
  if (!u || !u.panel_setup_at || !crm.roleOf(u)) return fail(null);
  if (u.panel_locked_until && new Date(u.panel_locked_until) > new Date()) {
    return res.status(429).render('portal/gate', { title: 'Control panel', mode: 'login', username: req.body.username || '', error: `Too many tries. This account is locked for ${LOCK_MINUTES} minutes.` });
  }
  if (!checkPassword(req.body.password || '', u.panel_password_hash)) return fail(u);
  const code = String(req.body.code || '').trim();
  const step = totp.verify(u.panel_totp_secret, code, u.panel_last_step);
  const update = { panel_failed: 0, panel_locked_until: null };
  if (step != null) update.panel_last_step = step;
  else {
    const list = JSON.parse(u.panel_recovery || '[]');
    const i = code.length >= 8 ? list.indexOf(sha(code)) : -1;
    if (i === -1) return fail(u);
    list.splice(i, 1);
    update.panel_recovery = JSON.stringify(list);
    await db('audit').insert({ event: 'panel_recovery_code_used', user_id: u.id, detail: `${list.length} left` });
  }
  await db('users').where({ id: u.id }).update(update);
  await db('audit').insert({ event: 'panel_login', user_id: u.id, detail: `ip=${req.ip}` });
  req.session.uid = u.id;
  req.session.panel = { uid: u.id, at: Date.now() };
  const next = req.session.panelNext && req.session.panelNext.startsWith('/admin') ? req.session.panelNext : '/admin';
  delete req.session.panelNext;
  if (update.panel_recovery) req.session.flash = { type: 'warn', text: `You used a recovery code. ${JSON.parse(update.panel_recovery).length} left. If your phone is lost, ask another owner to reset your control panel login.` };
  res.redirect(next);
});

router.post('/admin/lock', (req, res) => {
  if (req.session) delete req.session.panel;
  res.redirect('/admin/login');
});

// ---------- one-time setup (after signing in with the emailed code) ----------
async function setupUser(req, res) {
  if (!req.user) { req.session.next = '/admin/setup'; res.redirect('/login'); return null; }
  if (!crm.roleOf(req.user)) { res.status(404).render('error', { title: 'Not found', message: 'Page not found.' }); return null; }
  if (req.user.panel_setup_at) { res.redirect('/admin/login'); return null; }
  return req.user;
}
async function setupView(req, res, u, extra = {}) {
  let secret = u.panel_totp_pending;
  if (!secret) { secret = totp.newSecret(); await db('users').where({ id: u.id }).update({ panel_totp_pending: secret }); }
  const qr = await QRCode.toString(totp.otpauthUrl(secret, u.email), { type: 'svg', margin: 1, color: { dark: '#0F1B2D', light: '#FFFFFF' } });
  view(res, 'setup', { secret: secret.replace(/(.{4})/g, '$1 ').trim(), qr, email: u.email, username: '', ...extra });
}
router.get('/admin/setup', async (req, res) => {
  const u = await setupUser(req, res); if (!u) return;
  await setupView(req, res, u);
});
router.post('/admin/setup', async (req, res) => {
  const u = await setupUser(req, res); if (!u) return;
  const username = cleanUsername(req.body.username);
  const again = (error) => { res.status(400); return setupView(req, res, u, { error, username: req.body.username || '' }); };
  if (!username) return again('Pick a username of 3 to 30 letters, numbers, dots, dashes or underscores.');
  if (await db('users').where({ panel_username: username }).whereNot({ id: u.id }).first()) return again('That username is taken. Pick another.');
  const pwErr = panelPasswordProblem(req.body.password, req.body.confirm);
  if (pwErr) return again(pwErr);
  const fresh = await db('users').where({ id: u.id }).first();
  const step = totp.verify(fresh.panel_totp_pending, req.body.code);
  if (step == null) return again("That code didn't match. Open your authenticator app and type the 6-digit code shown for HollaTap Control Panel.");
  const codes = Array.from({ length: 8 }, () => crypto.randomBytes(4).toString('hex').toUpperCase().replace(/(.{4})/, '$1-'));
  await db('users').where({ id: u.id }).update({
    panel_username: username, panel_password_hash: hashPassword(req.body.password), panel_totp_secret: fresh.panel_totp_pending, panel_totp_pending: null,
    panel_recovery: JSON.stringify(codes.map(sha)), panel_setup_at: new Date(), panel_failed: 0, panel_locked_until: null, panel_last_step: step,
  });
  await db('audit').insert({ event: 'panel_setup', user_id: u.id, detail: username });
  req.session.panel = { uid: u.id, at: Date.now() };
  view(res, 'recovery', { codes, username });
});

module.exports = router;
