// Emergency reset of someone's control panel login, run from the Render shell:
//   node scripts/panel-reset.js global@hollatap.com
// They then sign in with their emailed code and set up a new username, password and authenticator.
const { db, migrate } = require('../src/db');
(async () => {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  if (!email) { console.error('Usage: node scripts/panel-reset.js <email>'); process.exit(1); }
  await migrate();
  const n = await db('users').where({ email }).update({ panel_username: null, panel_password_hash: null, panel_totp_secret: null, panel_totp_pending: null, panel_recovery: null, panel_setup_at: null, panel_failed: 0, panel_locked_until: null, panel_last_step: null });
  if (n) await db('audit').insert({ event: 'panel_reset_cli', detail: email });
  console.log(n ? `Reset the control panel login for ${email}.` : `No account found for ${email}.`);
  await db.destroy();
})().catch((e) => { console.error(e.message); process.exit(1); });
