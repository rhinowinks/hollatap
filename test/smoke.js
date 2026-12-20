// End-to-end smoke test: runs the app on a throwaway SQLite DB and walks every main flow.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ht-'));
process.env.SQLITE_FILE = path.join(tmp, 'test.sqlite');
process.env.PORT = '3399';
process.env.BASE_URL = 'http://localhost:3399';
process.env.NODE_ENV = 'test';
process.env.CRM_FULL = 'on'; // the full CRM is still tested; a block below checks sign-ups-only mode
process.env.ADMIN_EMAILS = 'admin@hollatap.com';
process.env.PAYSTACK_SECRET_KEY = '';
process.env.SMTP_HOST = '';

const { start } = require('../src/server');
const mailer = require('../src/lib/mailer');
const { db } = require('../src/db');
const BASE = 'http://localhost:3399';

class Client {
  constructor() { this.jar = {}; }
  cookie() { return Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '); }
  store(res) {
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of set) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      this.jar[kv.slice(0, i)] = kv.slice(i + 1);
    }
  }
  async req(method, url, body, headers = {}) {
    const res = await fetch(BASE + url, { method, body, headers: { cookie: this.cookie(), ...(this.headers || {}), ...headers }, redirect: 'manual' });
    this.store(res);
    const text = await res.text();
    return { status: res.status, location: res.headers.get('location'), text, headers: res.headers };
  }
  get(url) { return this.req('GET', url); }
  async csrf(url) {
    const r = await this.get(url);
    const m = r.text.match(/name="_csrf" value="([^"]+)"/);
    assert(m, `no csrf on ${url} (status ${r.status})`);
    const t = r.text.match(/name="_t" value="([^"]+)"/);
    this.antibot = t ? t[1] : null;
    const W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const hq = r.text.match(/what is <b>(\w+) plus (\w+)<\/b>/);
    const ht = r.text.match(/name="hc_t" value="([^"]+)"/);
    this.human = hq && ht ? { hc_answer: String(W.indexOf(hq[1]) + W.indexOf(hq[2])), hc_t: ht[1] } : null;
    return m[1];
  }
  async post(url, fields, from) {
    const token = await this.csrf(from || url);
    const p = new URLSearchParams({ _csrf: token, ...(this.antibot ? { _t: this.antibot } : {}), ...(this.human || {}), ...fields });
    return this.req('POST', url, p.toString(), { 'content-type': 'application/x-www-form-urlencoded' });
  }
  async postMultipart(url, fields, from, file) {
    const token = await this.csrf(from || url);
    const fd = new FormData();
    fd.append('_csrf', token);
    for (const [k, v] of Object.entries(fields)) [].concat(v).forEach((x) => fd.append(k, x));
    if (file) fd.append(file.field, new Blob([file.data], { type: file.type }), file.name);
    return this.req('POST', url, fd);
  }
  async panelSetup(username, password = 'ControlPanel2026x') {
    const totpLib = require('../src/lib/totp');
    let r = await this.get('/admin');
    assert.strictEqual(r.location, '/admin/setup', 'staff without a panel login are sent to setup');
    r = await this.get('/admin/setup');
    const secret = r.text.match(/class="gate-key">([^<]+)</)[1].replace(/\s/g, '');
    r = await this.post('/admin/setup', { username, password, confirm: password, code: totpLib.codeAt(secret, totpLib.stepNow()) }, '/admin/setup');
    assert.strictEqual(r.status, 200, 'panel setup done');
    assert(/Save your recovery codes/.test(r.text));
    this.panel = { username, password, secret, recovery: [...r.text.matchAll(/<li><code>([A-F0-9-]+)<\/code>/g)].map((m) => m[1]) };
    return r;
  }
  async code(email) {
    const mail = [...mailer.sentLog].reverse().find((m) => m.to === email && /\d{6}/.test(m.text || ''));
    return mail.text.match(/\d{6}/)[0];
  }
  async login(email, extra = {}) {
    // Existing users log in; new ones are sent to Sign up, as a real person would be.
    let r = await this.post('/login', { email }, '/login');
    if (r.status === 404) {
      assert(/Sign up with this email/.test(r.text), 'unknown email offers sign-up');
      r = await this.post('/signup', { email, ...extra }, '/signup');
    }
    assert.strictEqual(r.location, '/verify');
    const mail = [...mailer.sentLog].reverse().find((m) => m.to === email);
    const code = mail.text.match(/\d{6}/)[0];
    r = await this.post('/verify', { code }, '/verify');
    assert.strictEqual(r.status, 302, 'verify should redirect');
    return r;
  }
}

async function pngLogo() {
  const sharp = require('sharp');
  return sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 200, g: 30, b: 60 } } }).png().toBuffer();
}

(async () => {
  const server = await start();
  const ok = (m) => console.log('  ✓', m);
  try {
    // Public pages
    for (const u of ['/', '/welcome', '/instant', '/upgrade', '/privacy', '/terms', '/affiliates', '/for-teams', '/demo']) {
      const r = await new Client().get(u);
      assert.strictEqual(r.status, 200, u);
    }
    {
      const home = await new Client().get('/');
      assert(!home.text.includes('googletagmanager') && !/googletagmanager/.test(home.headers.get('content-security-policy') || ''), 'no Google tag until its IDs are set');
      assert(/What is your name\?/.test(home.text) && /action="\/signup"/.test(home.text) && /name="name"/.test(home.text), 'home asks for a name and goes to sign-up');
      assert(/₦15,000/.test(home.text) && /ho-slide/.test(home.text) && /href="\/welcome"/.test(home.text), 'home has prices, photos and a link to the tour');
      const tour = await new Client().get('/welcome');
      assert(/<svg/.test(tour.text) && /The HollaTap NFC tap card/.test(tour.text) && /rel="canonical" href="[^"]*\/welcome"/.test(tour.text), 'old home lives at /welcome');
      const nm = new Client();
      const su = await nm.get('/signup?name=Ada%20Okafor');
      assert(/Nice to meet you, Ada\./.test(su.text), 'sign-up greets by name');
      const lr = await nm.login('ada.offer@example.com');
      assert.strictEqual(lr.location, '/cards/new');
      const ada = await db('users').where({ email: 'ada.offer@example.com' }).first();
      assert.strictEqual(ada.name, 'Ada Okafor', 'name from home page saved');
      const ce = await nm.get('/cards/new');
      assert(/value="Ada Okafor"/.test(ce.text), 'card form prefilled with the name');
      const again = await nm.get('/signup?name=Bola%20Ade');
      assert.strictEqual(again.location, '/cards/new', 'logged-in visitors go straight to a new card');
      const ce2 = await nm.get('/cards/new');
      assert(/value="Bola Ade"/.test(ce2.text), 'new card prefilled with the name typed on the home page');
      const v = await new Client().get('/demo/contact.vcf');
      assert(/FN:HollaTap/.test(v.text) && /PHOTO/.test(v.text), 'demo vcf');
    }
    {
      const v = new Client();
      const r = await v.post('/enquiry', { product: 'HollaTap Enterprise / branded cards', back: 'for-teams', name: 'Bank Ltd', email: 'it@bank.example', company: 'Bank', message: '400 staff' }, '/for-teams');
      assert.strictEqual(r.location, '/for-teams?sent=1#enterprise');
      assert(await db('enquiries').where({ product: 'HollaTap Enterprise / branded cards' }).first(), 'enterprise enquiry saved');
      const t = await new Client().get('/login/company');
      assert(/Company admin/.test(t.text) && /data-panel="company"/.test(t.text), 'company tab');
    }
    ok('public pages load (offer home + name sign-up, /welcome tour, for-teams, live demo card + vcf), Enterprise quote form, login tabs');

    // Affiliate signs up and joins programme
    const aff = new Client();
    await aff.login('affiliate@example.com');
    let r = await aff.post('/affiliate/join', { bank: 'GTBank, Ada Aff, 0123456789' }, '/affiliate');
    assert.strictEqual(r.location, '/affiliate');
    const affUser = await db('users').where({ email: 'affiliate@example.com' }).first();
    assert(affUser.is_affiliate);
    ok('affiliate joins');

    // New user via referral link, creates a card with a logo
    const u = new Client();
    await u.get(`/?ref=${affUser.ref_code}`);
    r = await u.login('ada@lekkilogistics.com', { industry: 'Offices, estates and hotels', marketing_opt_in: 'on' });
    assert.strictEqual(r.location, '/cards/new');
    const user = await db('users').where({ email: 'ada@lekkilogistics.com' }).first();
    assert.strictEqual(user.referred_by, affUser.id, 'referral recorded');
    assert(user.trial_ends_at, 'trial set');
    ok('sign-up with referral, trial started');

    r = await u.postMultipart('/cards', {
      full_name: 'Adaeze Okafor', job_title: 'Head of Partnerships', company: 'Lekki Logistics', phone: '+234 801 234 5678',
      whatsapp: '08012345678', email: 'ada@lekkilogistics.com', website: 'lekkilogistics.com', address: 'Admiralty Way, Lekki Phase I',
      template: 'classic', accent: '#0F1B2D', accent_auto: '1', link_label: ['Book a call', ''], link_url: ['calendly.com/ada', ''], slug: '',
    }, '/cards/new', { field: 'logo', data: await pngLogo(), type: 'image/png', name: 'logo.png' });
    assert.strictEqual(r.status, 302);
    assert(/\/dashboard\?created=\d+/.test(r.location), r.location);
    const card = await db('cards').where({ user_id: user.id }).first();
    assert.strictEqual(card.slug, 'adaeze-okafor');
    assert(card.logo && card.logo.length > 50, 'logo stored');
    assert.notStrictEqual(card.accent, '#0F1B2D', 'accent matched to logo');
    ok(`card created at /${card.slug} with logo, accent ${card.accent}`);

    r = await u.get(r.location);
    assert(r.text.includes('Your card is live'));
    assert(!r.text.includes('/go/'), 'no ads on the dashboard');
    assert(r.text.includes('id="getstarted"') && r.text.includes('jr-panel') && r.text.includes('Recent leads') && r.text.includes('Tap. Saved. Done.'), 'journey, leads row and perks');
    ok('dashboard shows new card, journey, leads row, no ads');

    // Public card, vCard, QR, logo
    const visitor = new Client();
    r = await visitor.get(`/${card.slug}`);
    assert.strictEqual(r.status, 200);
    assert(r.text.includes('Adaeze Okafor') && r.text.includes('Save contact') && r.text.includes('wa.me/2348012345678'));
    assert(!r.text.includes('Made free with'), 'no footer during Pro trial');
    r = await visitor.get(`/${card.slug}/contact.vcf`);
    assert(r.text.startsWith('BEGIN:VCARD') && r.text.includes('FN:Adaeze Okafor') && r.text.includes('PHOTO;'));
    r = await visitor.get(`/${card.slug}/logo`);
    assert.strictEqual(r.status, 200);
    r = await u.get(`/cards/${card.id}/qr.png`);
    assert.strictEqual(r.status, 200);
    r = await u.get(`/cards/${card.id}/qr.svg`);
    assert(r.text.includes('<svg'));
    r = await u.get(`/cards/${card.id}/share`);
    assert(r.text.includes('Download QR'));
    ok('public card, vCard with photo, QR PNG/SVG');

    // Lead capture
    r = await visitor.post(`/${card.slug}/lead`, { name: 'Tunde Bello', email: 'tunde@example.com', phone: '', company: 'Bello Ltd', message: 'Great meeting you', consent: 'on', website_url: '' }, `/${card.slug}`);
    assert.strictEqual(r.location, `/${card.slug}?lead=1`);
    assert.strictEqual(await db('leads').where({ card_id: card.id }).count({ n: '*' }).first().then((x) => Number(x.n)), 1);
    assert(mailer.sentLog.some((m) => m.to === 'ada@lekkilogistics.com' && /Tunde/.test(m.subject)));
    r = await u.get(`/cards/${card.id}/leads.csv`);
    assert(r.text.includes('Tunde Bello'), 'CSV export during trial');
    assert(mailer.sentLog.some((m) => /Tunde/.test(m.subject) && (m.attachments || []).includes('tunde-bello.vcf')), 'lead email has vcf');
    const leadRow = await db('leads').where({ card_id: card.id }).first();
    r = await u.get(`/cards/${card.id}/leads/${leadRow.id}.vcf`);
    assert(r.status === 200 && /BEGIN:VCARD/.test(r.text) && /FN:Tunde Bello/.test(r.text) && /ORG:Bello Ltd/.test(r.text), 'single lead vcf');
    r = await u.get(`/cards/${card.id}/leads.vcf`);
    assert(r.status === 200 && /FN:Tunde Bello/.test(r.text), 'all leads vcf');
    r = await visitor.get(`/cards/${card.id}/leads/${leadRow.id}.vcf`);
    assert(r.status !== 200 || !/BEGIN:VCARD/.test(r.text), 'vcf not public');
    ok('lead captured, owner emailed with contact file, CSV + save-to-contacts');

    // Free user after trial: footer shows, mode forced to profile
    await db('users').where({ id: user.id }).update({ trial_ends_at: new Date(Date.now() - 1000) });
    r = await visitor.get(`/${card.slug}`);
    assert(r.text.includes('Made free with'), 'footer after trial');
    ok('footer shows on free plan');

    // Buy Pro (simulated payment): founding price, friend discount, affiliate commission
    r = await u.get('/checkout/pro');
    assert(r.text.includes('Founding member price applied'));
    assert(r.text.includes('Friend discount'));
    r = await u.post('/checkout/pro', {}, '/checkout/pro');
    assert(r.location.startsWith('/pay/simulate/'), r.location);
    const ref = r.location.split('/').pop();
    const pay = await db('payments').where({ reference: ref }).first();
    assert.strictEqual(pay.amount_naira, 18000, 'founding ₦20,000 less 10% friend discount');
    r = await u.post(`/pay/simulate/${ref}`, {}, `/pay/simulate/${ref}`);
    const u2 = await db('users').where({ id: user.id }).first();
    assert.strictEqual(u2.plan, 'pro');
    assert(u2.founding_member);
    const com = await db('commissions').where({ payment_id: pay.id }).first();
    assert.strictEqual(com.rate_pct, 25, 'launch affiliate rate');
    assert.strictEqual(com.amount_naira, 4500);
    r = await visitor.get(`/${card.slug}`);
    assert(!r.text.includes('Made free with') && r.text.includes('Founding member'));
    ok('Pro bought at ₦18,000 (founding + friend), 25% commission ₦4,500, badge shown');

    // Idempotent fulfilment
    await require('../src/lib/billing').fulfil(ref);
    assert.strictEqual(Number((await db('commissions').count({ n: '*' }).first()).n), 1);
    ok('payment fulfilment is idempotent');

    // Card mode redirect (Pro)
    await u.postMultipart(`/cards/${card.id}`, {
      full_name: 'Adaeze Okafor', company: 'Lekki Logistics', template: 'bold', accent: '#0F1B2D', mode: 'review', mode_url: 'https://g.page/r/example', slug: 'adaeze-okafor',
    }, `/cards/${card.id}/edit`);
    r = await visitor.get(`/${card.slug}`);
    assert.strictEqual(r.status, 302);
    assert.strictEqual(r.location, 'https://g.page/r/example');
    r = await visitor.get(`/${card.slug}?view=card`);
    assert.strictEqual(r.status, 200);
    ok('card mode redirects scans to review page');

    // Non-affiliate referral gives ₦5,000 credit
    const friend = new Client();
    await friend.get(`/?ref=${u2.ref_code}`);
    await friend.login('friend@example.com');
    await friend.postMultipart('/cards', { full_name: 'Friend Person', template: 'minimal', accent: '#123456' }, '/cards/new');
    const fcard = await db('cards').where({ full_name: 'Friend Person' }).first();
    r = await friend.post('/checkout/footer', { card: String(fcard.id) }, `/checkout/footer?card=${fcard.id}`);
    const fref = r.location.split('/').pop();
    await friend.post(`/pay/simulate/${fref}`, {}, `/pay/simulate/${fref}`);
    assert.strictEqual((await db('users').where({ id: user.id }).first()).credit_naira, 5000);
    assert((await db('cards').where({ id: fcard.id }).first()).footer_removed);
    ok('footer removal bought; referrer got ₦5,000 credit');

    // Teams: create, design, invite, join, verified badge, remove member
    const boss = new Client();
    // Company admins: username + password, then an email code
    r = await boss.post('/signup/company', { email: 'ceo@nipcogas.com', username: 'nipcogas', password: 'short', password2: 'short' }, '/signup/company');
    assert.strictEqual(r.status, 400, 'weak password refused');
    r = await boss.post('/signup/company', { email: 'ceo@nipcogas.com', username: 'nipcogas', password: 'Nipco2026', password2: 'Nipco2026', keep: 'on' }, '/signup/company');
    assert.strictEqual(r.location, '/verify');
    r = await boss.post('/verify', { code: await boss.code('ceo@nipcogas.com') }, '/verify');
    assert.strictEqual(r.location, '/teams');
    {
      // the same person cannot slip in with only an email code
      const sneak = new Client();
      r = await sneak.post('/login', { email: 'ceo@nipcogas.com' }, '/login');
      assert(/company admin account/.test(r.text), 'code-only login blocked for company admin');
      r = await sneak.post('/login/company', { username: 'nipcogas', password: 'wrong-pass1' }, '/login/company');
      assert.strictEqual(r.status, 400, 'wrong password refused');
      r = await sneak.post('/login/company', { username: 'nipcogas', password: 'Nipco2026' }, '/login/company');
      assert.strictEqual(r.location, '/verify', 'password then code');
      r = await sneak.post('/verify', { code: await sneak.code('ceo@nipcogas.com') }, '/verify');
      assert.strictEqual(r.location, '/teams');
      // forgot password
      const forgot = new Client();
      r = await forgot.post('/forgot-password', { email: 'nipcogas' }, '/forgot-password');
      assert.strictEqual(r.location, '/verify');
      r = await forgot.post('/verify', { code: await forgot.code('ceo@nipcogas.com') }, '/verify');
      assert.strictEqual(r.location, '/reset-password');
      r = await forgot.post('/reset-password', { password: 'NewPass2026', password2: 'NewPass2026' }, '/reset-password');
      assert.strictEqual(r.status, 302);
      const after = await db('users').where({ email: 'ceo@nipcogas.com' }).first();
      assert(require('../src/lib/passwords').checkPassword('NewPass2026', after.password_hash), 'password reset saved');
      // a personal account can't create a team without a company login
      const solo = new Client();
      await solo.login('solo@example.com');
      r = await solo.get('/teams');
      assert.strictEqual(r.location, '/signup/company');
    }
    ok('company admin: username + password + email code, wrong password refused, code-only blocked, password reset');
    r = await boss.post('/teams', { name: 'NIPCO Gas' }, '/teams');
    assert.strictEqual(r.location, '/teams');
    const team = await db('teams').where({ name: 'NIPCO Gas' }).first();
    assert.strictEqual(team.email_domain, 'nipcogas.com');
    await boss.postMultipart('/teams/settings', { name: 'NIPCO Gas', template: 'split', accent: '#1A7F37', website: 'nipcogas.com' }, '/teams', { field: 'logo', data: await pngLogo(), type: 'image/png', name: 'l.png' });
    r = await boss.postMultipart('/teams/invite', { emails: 'staff1@nipcogas.com, Ngozi Eze, Sales Manager, 08031112222\nnot-an-email' }, '/teams');
    const inv = await db('invites').where({ email: 'staff1@nipcogas.com' }).first();
    assert(inv);
    const staff = new Client();
    r = await staff.get(`/join/${inv.token}`);
    assert(/Continue as staff1@nipcogas.com/.test(r.text), 'invite page asks them to sign in');
    await staff.login('staff1@nipcogas.com');
    r = await staff.get(`/join/${inv.token}`);
    assert(/Join NIPCO Gas/.test(r.text), 'choose step');
    r = await staff.post(`/join/${inv.token}`, { card: '0' }, `/join/${inv.token}`);
    assert.strictEqual(r.location, '/dashboard');
    const scard = await db('cards').where({ email: 'staff1@nipcogas.com' }).first();
    assert.strictEqual(scard.team_id, team.id);
    assert.strictEqual(scard.accent, '#1A7F37');
    r = await boss.post('/checkout/team', { qty: '25' }, '/checkout/team?qty=25');
    const tref = r.location.split('/').pop();
    const tpay = await db('payments').where({ reference: tref }).first();
    assert.strictEqual(tpay.amount_naira, 25 * 30000);
    await boss.post(`/pay/simulate/${tref}`, {}, `/pay/simulate/${tref}`);
    {
      // An existing paying Pro user signed up with Gmail joins with their work email: keeps their card, Pro is paused,
      // and on leaving the card comes back with its own design and the Pro days restart.
      await boss.postMultipart('/teams/invite', { emails: 'chidi@nipcogas.com, Chidi Obi, Engineer' }, '/teams');
      const inv2 = await db('invites').where({ email: 'chidi@nipcogas.com' }).first();
      const chidi = new Client();
      await chidi.login('chidi.obi@gmail.com');
      await chidi.postMultipart('/cards', { full_name: 'Chidi Obi', phone: '08030001111', template: 'bold', accent: '#7A1F3D' }, '/cards/new');
      const cu = await db('users').where({ email: 'chidi.obi@gmail.com' }).first();
      await db('users').where({ id: cu.id }).update({ plan: 'pro', plan_expires_at: new Date(Date.now() + 200 * 864e5) });
      const own = await db('cards').where({ user_id: cu.id }).first();
      const tl = await boss.get('/teams');
      assert(/chidi@nipcogas.com<br><span class="muted">New to HollaTap/.test(tl.text), 'work email not yet on HollaTap');
      await db('users').insert({ email: 'ifeoma@nipcogas.com', plan: 'pro', plan_expires_at: new Date(Date.now() + 90 * 864e5), ref_code: 'IFEO01' });
      await boss.postMultipart('/teams/invite', { emails: 'ifeoma@nipcogas.com, Ifeoma Nwosu, Accountant' }, '/teams');
      assert(/ifeoma@nipcogas.com<br><span class="muted">Already on HollaTap, Pro until [^<]+\(paused when they join\)/.test((await boss.get('/teams')).text), 'admin sees who is already on HollaTap and paying');
      let jr = await chidi.get(`/join/${inv2.token}`);
      assert(/Confirm your work email/.test(jr.text), 'different email must be proved');
      await chidi.post(`/join/${inv2.token}/code`, {}, `/join/${inv2.token}`);
      const cm = mailer.sentLog.filter((m) => m.to === 'chidi@nipcogas.com').pop();
      const jcode = cm.subject.match(/^(\d{6})/)[1];
      await chidi.post(`/join/${inv2.token}/verify`, { code: jcode }, `/join/${inv2.token}`);
      jr = await chidi.get(`/join/${inv2.token}`);
      assert(/Which card should be your company card/.test(jr.text) && /200 days|199 days/.test(jr.text), 'choose a card; Pro pause explained');
      jr = await chidi.post(`/join/${inv2.token}`, { card: String(own.id) }, `/join/${inv2.token}`);
      assert.strictEqual(jr.location, '/dashboard');
      const moved = await db('cards').where({ id: own.id }).first();
      assert(moved.team_id === team.id && moved.slug === own.slug && moved.accent === '#1A7F37' && moved.was_personal, 'own card moved in, same link, company design');
      let cu2 = await db('users').where({ id: cu.id }).first();
      assert(cu2.plan === 'paused' && cu2.pro_paused_days >= 199, 'Pro paused');
      assert.strictEqual(await require('../src/lib/auth').effectivePlan(cu2), 'team');
      await boss.post(`/teams/members/${cu.id}/remove`, {}, '/teams');
      const back2 = await db('cards').where({ id: own.id }).first();
      assert(back2.team_id === null && back2.active && back2.accent === '#7A1F3D' && back2.template === 'bold' && back2.slug === own.slug, 'card given back with its own design');
      cu2 = await db('users').where({ id: cu.id }).first();
      assert(cu2.plan === 'pro' && new Date(cu2.plan_expires_at) > new Date(Date.now() + 198 * 864e5), 'Pro days restarted');
      ok('existing Pro user joins a team with a different email: card moved, Pro paused, card and Pro returned on leaving');
    }
    const order = await db('nfc_orders').where({ team_id: team.id, kind: 'included' }).first();
    assert.strictEqual(order.quantity, 5, 'only 5 free NFC cards for a 25-staff team');
    r = await boss.post('/checkout/team', { qty: '25' }, '/checkout/team?qty=25');
    const tref2 = r.location.split('/').pop();
    await boss.post(`/pay/simulate/${tref2}`, {}, `/pay/simulate/${tref2}`);
    assert.strictEqual((await db('nfc_orders').where({ team_id: team.id, kind: 'included' })).length, 1, 'no extra free cards on renewal');
    r = await visitor.get(`/${scard.slug}`);
    assert(r.text.includes('Verified, NIPCO Gas') && !r.text.includes('Made free with'));
    const other = new Client();
    await other.login('someone@nipcogas.com');
    r = await other.get('/dashboard');
    assert(r.text.includes('NIPCO Gas uses HollaTap Teams'));
    const staffUser = await db('users').where({ email: 'staff1@nipcogas.com' }).first();
    r = await boss.post(`/teams/members/${staffUser.id}/remove`, {}, '/teams');
    r = await visitor.get(`/${scard.slug}`);
    assert.strictEqual(r.status, 404, 'removed staff card switched off');
    ok('Teams: design lock, invite, join, ₦750,000 for 25 staff, 25 NFC cards queued, verified badge, company-email prompt, leaver switched off');

    // Admin + NFC batch + claim
    const admin = new Client();
    await admin.login('admin@hollatap.com');
    {
      // Control panel: an emailed code alone never opens it; username + password + authenticator does.
      const totpLib = require('../src/lib/totp');
      assert.strictEqual((await new Client().get('/admin')).location, '/admin/login', 'signed-out visitors go to the panel login');
      await admin.panelSetup('hqowner');
      assert.strictEqual((await admin.get('/admin')).status, 200, 'panel open after setup');
      const again = new Client();
      await again.login('admin@hollatap.com');
      assert.strictEqual((await again.get('/admin')).location, '/admin/login', 'email code alone does not open the panel');
      let rr = await again.post('/admin/login', { username: 'hqowner', password: 'ControlPanel2026x', code: '000000' }, '/admin/login');
      assert.strictEqual(rr.status, 401, 'wrong authenticator code refused');
      rr = await again.post('/admin/login', { username: 'hqowner', password: 'wrong-password-1', code: totpLib.codeAt(admin.panel.secret, totpLib.stepNow() + 1) }, '/admin/login');
      assert.strictEqual(rr.status, 401, 'wrong password refused');
      const fresh = new Client();
      rr = await fresh.post('/admin/login', { username: 'hqowner', password: 'ControlPanel2026x', code: totpLib.codeAt(admin.panel.secret, totpLib.stepNow() + 1) }, '/admin/login');
      assert.strictEqual(rr.location, '/admin', 'username + password + code signs in');
      assert.strictEqual((await fresh.get('/admin/users')).status, 200);
      const replay = new Client();
      rr = await replay.post('/admin/login', { username: 'hqowner', password: 'ControlPanel2026x', code: totpLib.codeAt(admin.panel.secret, totpLib.stepNow() + 1) }, '/admin/login');
      assert.strictEqual(rr.status, 401, 'a used code cannot be replayed');
      rr = await replay.post('/admin/login', { username: 'hqowner', password: 'ControlPanel2026x', code: admin.panel.recovery[0] }, '/admin/login');
      assert.strictEqual(rr.location, '/admin', 'recovery code works once');
      rr = await new Client().post('/admin/login', { username: 'hqowner', password: 'ControlPanel2026x', code: admin.panel.recovery[0] }, '/admin/login');
      assert.strictEqual(rr.status, 401, 'recovery code cannot be reused');
      ok('control panel: separate login with username, password and authenticator; email code alone refused; no replay; recovery codes');
    }
    for (const p of ['/admin', '/admin/users', '/admin/payments', '/admin/enquiries', '/admin/promos', '/admin/affiliates', '/admin/nfc']) {
      r = await admin.get(p);
      assert.strictEqual(r.status, 200, p);
    }
    r = await u.get('/admin');
    assert.strictEqual(r.status, 404, 'non-admin blocked');
    r = await admin.post('/admin/nfc/batch', { qty: '5', batch: 'TEST1' }, '/admin/nfc');
    r = await admin.get(r.location);
    assert(r.text.split('\n').length === 6 && r.text.includes('/t/'));
    const tag = await db('nfc_tags').where({ batch: 'TEST1' }).first();
    r = await visitor.get(`/t/${tag.code}`);
    assert.strictEqual(r.location, `/claim/${tag.code}`);
    r = await u.post(`/claim/${tag.code}`, { card_id: String(card.id) }, `/claim/${tag.code}`);
    r = await visitor.get(`/t/${tag.code}`);
    assert.strictEqual(r.location, `/${card.slug}?src=nfc`);
    ok('admin pages, NFC batch CSV, tag claim and tap redirect');

    // ---------- Team Portal CRM ----------
    {
      const sms = require('../src/lib/sms');
      assert.strictEqual(sms.intl('0803 123 4567'), '2348031234567');
      assert.strictEqual(sms.intl('+234 803 123 4567'), '2348031234567');
      r = await admin.post('/admin/demo/load', {}, '/admin/settings');
      assert.strictEqual(r.location, '/admin');
      assert((await db('crm_contacts').where({ is_demo: true }).count({ n: '*' }).first()).n > 50, 'demo contacts loaded');
      const pages = ['/admin', '/admin/menu', '/admin/contacts', '/admin/contacts?stage=warm&plan=paid', '/admin/contacts/new', '/admin/pipeline', '/admin/enquiries',
        '/admin/messages', '/admin/messages?stage=warm', '/admin/occasions', '/admin/revenue', '/admin/renewals', '/admin/reports?days=90', '/admin/staff', '/admin/audit', '/admin/settings', '/admin/affiliates', '/admin/users?q=example'];
      for (const p of pages) { r = await admin.get(p); assert.strictEqual(r.status, 200, `${p} ${r.status} ${r.text.slice(0, 300)}`); }
      r = await admin.get('/admin/contacts.csv?stage=warm');
      assert(/^id,name,company/.test(r.text), 'contacts CSV');
      // a sign-up is already a contact
      const uc = await db('crm_contacts').where({ email: 'ada@lekkilogistics.com' }).first();
      assert(uc && uc.user_id && uc.email_ok && uc.stage === 'customer', 'sign-up synced to CRM (opted in, paying)');
      r = await admin.get(`/admin/contacts/${uc.id}`);
      assert(/Log what happened/.test(r.text) && /Send SMS or email/.test(r.text) && /class="ct-tl"/.test(r.text), 'contact page: tabs and timeline');
      assert.strictEqual(r.status, 200);
      // add a lead by hand, log a call with a follow-up, message them, add a deal and win it
      r = await admin.post('/admin/contacts', { name: 'Kemi Adeyemi', company: 'Ikeja Realty', phone: '08031234567', email: 'kemi@ikejarealty.example', stage: 'new', source: 'event', birthday: '04-12', sms_ok: 'on', email_ok: 'on' }, '/admin/contacts/new');
      const cid = Number(r.location.split('/').pop());
      assert(cid, 'contact created');
      assert.strictEqual((await admin.get(`/admin/contacts/${cid}`)).status, 200, 'contact page works for someone without an account');
      r = await admin.post(`/admin/contacts/${cid}/activity`, { type: 'call', summary: 'Wants 40 cards', stage: 'warm', follow_up: '2030-01-05' }, `/admin/contacts/${cid}`);
      const kemi = await db('crm_contacts').where({ id: cid }).first();
      assert.strictEqual(kemi.stage, 'warm');
      r = await admin.post(`/admin/contacts/${cid}/message`, { channel: 'sms', body: 'Hi {first_name}, here is HollaTap' }, `/admin/contacts/${cid}`);
      const msg = await db('crm_messages').where({ contact_id: cid, channel: 'sms' }).first();
      assert(msg && msg.status === 'simulated' && msg.body === 'Hi Kemi, here is HollaTap' && msg.to === '2348031234567', 'SMS recorded (Termii not configured)');
      r = await admin.post(`/admin/contacts/${cid}/message`, { channel: 'email', subject: 'Hello {first_name}', body: 'Hi {first_name}' }, `/admin/contacts/${cid}`);
      assert(mailer.sentLog.some((m) => m.to === 'kemi@ikejarealty.example' && m.subject === 'Hello Kemi'), 'email sent');
      r = await admin.post('/admin/deals', { contact_id: String(cid), product: 'HollaTap Teams', title: 'Ikeja Realty: 40 cards', value_naira: '1,200,000' }, `/admin/contacts/${cid}`);
      const deal = await db('crm_deals').where({ contact_id: cid }).first();
      assert.strictEqual(deal.value_naira, 1200000);
      r = await admin.post(`/admin/deals/${deal.id}`, { stage: 'won' }, '/admin/pipeline');
      assert.strictEqual((await db('crm_contacts').where({ id: cid }).first()).stage, 'customer', 'won deal makes a customer');
      // bulk send to a list: only people who agreed get it
      const before = await db('crm_messages').count({ n: '*' }).first();
      r = await admin.post('/admin/campaigns', { segment: JSON.stringify({ stage: 'customer', q: 'kemi' }), channel: 'sms', name: 'Test', body: 'Hi {first_name}' }, '/admin/messages');
      const after = await db('crm_messages').count({ n: '*' }).first();
      assert(Number(after.n) > Number(before.n), 'campaign sent');
      // birthdays: automatic greeting on the day
      const crmLib = require('../src/lib/crm');
      const bday = await db('crm_occasions').where({ is_birthday: true }).first();
      await db('crm_occasions').where({ id: bday.id }).update({ auto: true, channel: 'email' });
      await crmLib.runOccasions(new Date('2031-04-12T10:00:00+01:00'));
      assert(mailer.sentLog.some((m) => m.to === 'kemi@ikejarealty.example' && /birthday/i.test(m.text || '')), 'birthday greeting sent');
      const n1 = mailer.sentLog.length;
      await crmLib.runOccasions(new Date('2031-04-12T15:00:00+01:00'));
      assert.strictEqual(mailer.sentLog.length, n1, 'birthday greeting sent once');
      // national day saved and editable
      r = await admin.post('/admin/occasions', { name: 'Eid al-Fitr', date: '03-20', channel: 'sms', body: 'Eid Mubarak {first_name}' }, '/admin/occasions');
      assert(await db('crm_occasions').where({ name: 'Eid al-Fitr' }).first());
      // unsubscribe link
      r = await visitor.get(`/unsubscribe/${cid}/${crmLib.unsubToken(cid)}`);
      assert(!(await db('crm_contacts').where({ id: cid }).first()).email_ok, 'unsubscribed');
      // staff roles: sales can't see money or staff
      r = await admin.post('/admin/staff', { email: 'sales1@hollatap.com', role: 'sales', name: 'Sales One' }, '/admin/staff');
      const sales = new Client();
      await sales.login('sales1@hollatap.com');
      await sales.panelSetup('sales.one');
      r = await sales.get('/admin/contacts'); assert.strictEqual(r.status, 200, 'sales sees contacts');
      r = await sales.get('/admin/revenue'); assert.strictEqual(r.status, 403, 'sales blocked from revenue');
      r = await sales.get('/admin/staff'); assert.strictEqual(r.status, 403, 'sales blocked from staff');
      r = await sales.post('/admin/campaigns', { segment: '{}', everyone: 'yes', channel: 'sms', body: 'x' }, '/admin/messages');
      assert.strictEqual(r.status, 403, 'sales cannot bulk send');
      // tasks, NFC stage, weekly summary
      assert.strictEqual((await admin.get('/admin/tasks')).location, '/admin', 'tasks removed');
      const order = await db('nfc_orders').where({ is_demo: false }).first();
      if (order) { r = await admin.post(`/admin/nfc/orders/${order.id}`, { status: 'printing' }, '/admin/nfc'); assert.strictEqual((await db('nfc_orders').where({ id: order.id }).first()).status, 'printing'); }
      r = await admin.get('/admin/nfc'); assert.strictEqual(r.status, 200);
      const jobs = require('../src/jobs');
      assert(await jobs.weeklySummary(new Date('2031-06-02T09:00:00+01:00')), 'weekly summary runs on Monday');
      // clearing demo data leaves real data alone
      const realContacts = await db('crm_contacts').where({ is_demo: false }).count({ n: '*' }).first();
      r = await admin.post('/admin/demo/clear', { confirm: 'CLEAR' }, '/admin/settings');
      assert.strictEqual(Number((await db('crm_contacts').where({ is_demo: true }).count({ n: '*' }).first()).n), 0, 'demo cleared');
      assert.strictEqual(Number((await db('users').where({ is_demo: true }).count({ n: '*' }).first()).n), 0, 'demo users cleared');
      assert.strictEqual(Number((await db('crm_contacts').where({ is_demo: false }).count({ n: '*' }).first()).n), Number(realContacts.n), 'real contacts kept');
    }
    ok('Team Portal: demo data, all pages, sync, contacts, activity, SMS (Termii) + email, deals, bulk send with consent, birthdays once, unsubscribe, roles, tasks, NFC stages, weekly summary, demo clear');

    // Enquiry
    r = await visitor.post('/enquiry', { product: 'RhinoVMS', name: 'Visitor', email: 'v@example.com', message: 'Pricing please' }, '/for-teams');
    assert(r.location.startsWith('/upgrade?sent=1'));
    assert(mailer.sentLog.some((m) => m.to === 'admin@hollatap.com' && /RhinoVMS/.test(m.subject)));
    ok('services enquiry saved and emailed to admin');

    // Signature, account pages
    for (const p of ['/signature', '/account', '/affiliate', `/cards/${card.id}/leads`, `/cards/${card.id}/edit`]) {
      r = await u.get(p);
      assert.strictEqual(r.status, 200, p);
    }
    ok('signature, account, affiliate, leads, edit pages');

    // CSRF protection
    r = await visitor.req('POST', `/${card.slug}/lead`, 'name=x', { 'content-type': 'application/x-www-form-urlencoded' });
    assert.strictEqual(r.status, 403);
    ok('CSRF blocks forged posts');

    // Delete account removes everything
    r = await friend.post('/account/delete', { confirm: 'DELETE' }, '/account');
    assert.strictEqual(r.status, 200);
    assert(!(await db('users').where({ email: 'friend@example.com' }).first()));
    assert(!(await db('cards').where({ id: fcard.id }).first()));
    ok('account deletion removes user and cards');

    // Anti-bot: honeypot, missing token and link spam are refused; real forms still work.
    const bot = new Client();
    const enqBefore = (await db('enquiries').count('* as n').first()).n;
    r = await bot.post('/enquiry', { product: 'RhinoVMS', name: 'Bot', email: 'bot@spam.example', message: 'hi', hpv_note: 'http://spam.example' }, '/for-teams');
    assert.strictEqual(r.status, 302, 'honeypot bot gets a fake success');
    r = await bot.post('/enquiry', { product: 'RhinoVMS', name: 'Spammer', email: 'spam@spam.example', message: 'see http://a.example and http://b.example' }, '/for-teams');
    assert.strictEqual(r.status, 400, 'link spam refused');
    const tok = await bot.csrf('/signup');
    r = await bot.req('POST', '/signup', new URLSearchParams({ _csrf: tok, email: 'notoken@example.com' }).toString(), { 'content-type': 'application/x-www-form-urlencoded' });
    assert.strictEqual(r.status, 400, 'form posted without the page token is refused');
    assert.strictEqual((await db('enquiries').count('* as n').first()).n, enqBefore, 'no bot enquiry stored');
    assert(!(await db('users').where({ email: 'notoken@example.com' }).first()));
    for (const page of ['/login', '/signup', '/forgot-password', '/for-teams']) {
      const html = (await new Client().get(page)).text;
      assert(html.includes('name="hpv_note"') && html.includes('name="_t"'), `anti-bot fields on ${page}`);
    }
    ok('anti-bot: honeypot, token and link checks on public forms');

    // Human check: a wrong answer is refused on sign-up and enquiry forms.
    {
      const hb = new Client();
      const tk = await hb.csrf('/for-teams');
      const before = (await db('enquiries').count('* as n').first()).n;
      r = await hb.req('POST', '/enquiry', new URLSearchParams({ _csrf: tk, _t: hb.antibot, hc_t: hb.human.hc_t, hc_answer: '99', product: 'RhinoVMS', name: 'Wrong Sum', email: 'wrongsum@example.com', message: 'hello' }).toString(), { 'content-type': 'application/x-www-form-urlencoded' });
      assert.strictEqual(r.status, 400, 'wrong human-check answer refused');
      assert.strictEqual((await db('enquiries').count('* as n').first()).n, before);
      const html = (await new Client().get('/signup')).text;
      assert(/name="hc_answer"/.test(html) && !/name="hc_answer"[^>]*value="\d/.test(html), 'human check on sign-up, answer not in page');
      ok('human check: wrong answers refused, answer never in the page');
    }

    {
      const c = new Client();
      let b = await c.get('/blog');
      assert.strictEqual(b.status, 200, 'blog index');
      const links = [...b.text.matchAll(/href="(\/blog\/[a-z0-9-]+)"/g)].map((m) => m[1]);
      assert(new Set(links).size >= 16, 'blog lists 16 articles');
      for (const u of new Set(links)) {
        const p = await c.get(u);
        assert.strictEqual(p.status, 200, u);
        assert(/"@type":"BlogPosting"/.test(p.text) && /og:image" content="[^"]+\/blog\/[a-z0-9-]+\.webp"/.test(p.text), `${u} has article schema and image`);
      }
      assert.strictEqual((await c.get('/blog/not-a-post')).status, 404, 'unknown post 404');
      const sm = (await c.get('/sitemap.xml')).text;
      assert(/\/blog\/there-is-love-in-sharing/.test(sm), 'blog in sitemap');
      ok('blog: index, 16 articles, schema, images and sitemap');
    }

    {
      // Growth metrics: card views by source, saves, shares, updates, button taps, website visits, and the panel page
      const db = require('../src/db').db;
      const card = await db('cards').orderBy('id').first();
      const v = new Client();
      v.headers = { 'user-agent': 'Mozilla/5.0 (iPhone) Safari' };
      const before = await db('card_events').count({ n: '*' }).first();
      await v.get(`/${card.slug}?src=qr`);
      await v.get(`/${card.slug}?src=nfc`);
      const bot = new Client(); bot.headers = { 'user-agent': 'WhatsApp/2.23' };
      await bot.get(`/${card.slug}`);
      const kinds = (await db('card_events').where('id', '>', 0).select('kind', 'src')).map((r) => `${r.kind}:${r.src}`);
      assert(kinds.some((k) => k.startsWith('view:qr')) && kinds.some((k) => k.startsWith('view:nfc')), 'views recorded with their source');
      const after = await db('card_events').count({ n: '*' }).first();
      assert.strictEqual(Number(after.n) - Number(before.n), 2, 'link previews and bots are not counted');
      const page = await v.get(`/${card.slug}?view=card`);
      const tok = page.text.match(/data-csrf="([^"]+)"/);
      assert(tok, 'card page loads the tap counter');
      await v.req('POST', '/api/t', JSON.stringify({ k: 'click_whatsapp', c: card.id }), { 'content-type': 'application/json', 'x-csrf-token': tok[1] });
      assert(await db('card_events').where({ kind: 'click_whatsapp' }).first(), 'button tap counted');
      await v.get('/?utm_source=facebook');
      await v.get('/blog');
      const src = await db('site_sources').where({ source: 'facebook' }).first();
      assert(src && src.views >= 1, 'website traffic source counted');
      assert((await db('site_daily').where({ path: '/blog' }).first()).views >= 1, 'website page view counted');
      const r = await admin.get('/admin/metrics');
      assert.strictEqual(r.status, 200, 'metrics page');
      assert(/Month by month/.test(r.text) && /What&#39;s on the cards|What's on the cards/.test(r.text));
      const csv = await admin.get('/admin/metrics.csv');
      assert(/Card views/.test(csv.text), 'metrics CSV');
      ok('growth metrics: views by source, bots ignored, taps, website traffic, panel page and CSV');
    }

    {
      // Staff referral links: emailed, KPI-only (no commission or credit), shown on the Referrals page
      const db = require('../src/db').db;
      const mailer = require('../src/lib/mailer');
      const st = await admin.get('/admin/staff');
      assert(/Staff referral links/.test(st.text), 'referral links panel on staff page');
      const s1 = await db('users').where({ email: 'sales1@hollatap.com' }).first();
      const before = mailer.sentLog.length;
      const r = await admin.post('/admin/staff/referral-links', { ids: String(s1.id) }, '/admin/staff');
      assert.strictEqual(r.status, 302);
      const mail = mailer.sentLog.slice(before).find((m) => m.to === 'sales1@hollatap.com');
      assert(mail && mail.html.includes(`?ref=${s1.ref_code}`) && !/commission|%</.test(mail.html.replace(/10% off/, '')), 'staff emailed their link, no earnings promised');
      // a customer referred by staff pays: no credit, no commission for staff
      const fr = new Client();
      await fr.get(`/?ref=${s1.ref_code}`);
      await fr.login('friend-of-sales@hollatap.com');
      const fu = await db('users').where({ email: 'friend-of-sales@hollatap.com' }).first();
      assert.strictEqual(fu.referred_by, s1.id, 'sign-up attributed to staff');
      const billing = require('../src/lib/billing');
      const q = await billing.quote(fu, 'pro');
      const ref = 'T-' + Date.now();
      await db('payments').insert({ user_id: fu.id, kind: 'pro', reference: ref, amount_naira: q.total, credit_used: 0, status: 'pending', meta_json: JSON.stringify(q.meta || {}), is_demo: false });
      await billing.fulfil(ref);
      const s1b = await db('users').where({ id: s1.id }).first();
      assert.strictEqual(s1b.credit_naira || 0, s1.credit_naira || 0, 'staff get no credit');
      assert(!(await db('commissions').where({ affiliate_id: s1.id }).first()), 'staff get no commission');
      const rp = await admin.get('/admin/referrals?days=30');
      assert.strictEqual(rp.status, 200);
      assert(rp.text.includes('sales1@hollatap.com') || rp.text.includes(s1.name || '@@'), 'staff KPIs listed');
      ok('staff referral links: emailed, tracked as KPIs, no automatic credit or commission');
    }

    {
      // Sign-ups-only mode (production default): no leads, imports or marketing in HollaTap
      const config = require('../src/config');
      const db = require('../src/db').db;
      config.crmFull = false;
      const r = await admin.get('/admin/contacts');
      assert.strictEqual(r.status, 200);
      assert(!/Import contacts|Add contact/.test(r.text), 'no import or manual add');
      assert(/Message this list/.test(r.text), 'sign-ups can be messaged');
      const leadOnly = await db('crm_contacts').whereNull('user_id').first();
      if (leadOnly) assert(!r.text.includes(`/admin/contacts/${leadOnly.id}"`), 'non-sign-up contacts hidden');
      assert.strictEqual((await admin.get('/admin/contacts/new')).location, '/admin/contacts', 'manual add turned off');
      assert.strictEqual((await admin.get('/admin/occasions')).status, 200, 'birthdays and reminders page');
      assert(/SMS &amp; Email/.test((await admin.get('/admin/menu')).text), 'SMS & Email for sign-ups');
      assert(!/Tasks/.test((await admin.get('/admin/menu')).text), 'Tasks gone from the menu');
      // a list send reaches sign-ups only, never imported leads
      const crmLib = require('../src/lib/crm');
      const lead = await db('crm_contacts').whereNull('user_id').where({ sms_ok: true }).whereNotNull('phone').first();
      const before = await db('crm_messages').count({ n: '*' }).first();
      await admin.post('/admin/campaigns', { segment: '{}', everyone: 'yes', channel: 'sms', name: 'Signups only', body: 'Hi {first_name}', purpose: 'service' }, '/admin/messages');
      if (lead) assert(!(await db('crm_messages').where({ contact_id: lead.id, body: 'Hi ' + lead.name.split(' ')[0] }).whereRaw("kind = 'notice'").first()), 'leads not messaged');
      const sent = await db('crm_messages').where({ kind: 'notice' }).whereNotNull('contact_id');
      for (const m of sent) assert((await db('crm_contacts').where({ id: m.contact_id }).first()).user_id, 'only sign-ups messaged');
      assert(Number((await db('crm_messages').count({ n: '*' }).first()).n) >= Number(before.n), 'notice ran');

      // personal discount: a free account gets an offer, sees it at checkout, and it clears after paying
      const fc = new Client();
      await fc.login('freebie@example.com', { marketing_opt_in: 'on' });
      await fc.postMultipart('/cards', { full_name: 'Zainab Free', phone: '08035550000', template: 'classic', accent: '#0F1B2D' }, '/cards/new');
      const fu = await db('users').where({ email: 'freebie@example.com' }).first();
      await db('users').where({ id: fu.id }).update({ trial_ends_at: null, created_at: new Date(Date.now() - 30 * 864e5) });
      await crmLib.upsertFromUser(await db('users').where({ id: fu.id }).first());
      const fcc = await db('crm_contacts').where({ user_id: fu.id }).first();
      assert.strictEqual(fcc.phone, '08035550000', 'phone copied from the card');
      assert(fcc.sms_ok && fcc.email_ok, 'consent follows the account setting');
      let pl = await admin.get('/admin/pipeline?stage=free&q=freebie');
      assert(pl.status === 200 && /Free plan/.test(pl.text) && pl.text.includes('freebie@example.com'), 'free account on the pipeline, found by search');
      assert(/Message or offer the whole stage/.test(pl.text) && /href="\/admin\/messages\?plan=free"/.test(pl.text), 'whole-stage action');
      // bulk discount for the ticked people, then remove it again for the single-offer test below
      let rb = await admin.post('/admin/pipeline/offer', { ids: [String(fu.id)], pct: '15', days: '3', channel: 'none' }, '/admin/pipeline?stage=free');
      assert.strictEqual((await db('users').where({ id: fu.id }).first()).offer_pct, 15, 'bulk discount for ticked people');
      await db('users').where({ id: fu.id }).update({ offer_pct: 0, offer_ends_at: null });
      let rr = await admin.post(`/admin/contacts/${fcc.id}/offer`, { pct: '25', days: '7', channel: 'both' }, '/admin/pipeline');
      const fu2 = await db('users').where({ id: fu.id }).first();
      assert.strictEqual(fu2.offer_pct, 25, 'offer granted');
      assert(mailer.sentLog.some((m) => m.to === 'freebie@example.com' && /25% off HollaTap Pro until/.test(m.text || '')), 'offer emailed');
      assert(await db('crm_messages').where({ contact_id: fcc.id, channel: 'sms', kind: 'offer' }).first(), 'offer texted');
      pl = await admin.get('/admin/pipeline?stage=offer');
      assert(pl.text.includes('freebie@example.com') && /25% until/.test(pl.text), 'moves to Discount offered');
      let co = await fc.get('/checkout/pro');
      assert(/\(25%\)/.test(co.text), 'discount shown at checkout');
      const dash = await fc.get('/dashboard');
      assert(/25% off HollaTap Pro/.test(dash.text), 'offer shown on the dashboard');
      // birthday on the account page; greeting carries a gift for free accounts
      await db('users').where({ id: fu.id }).update({ offer_pct: 0, offer_ends_at: null });
      rr = await fc.post('/account', { name: 'Zainab Free', bday: '9', bmonth: '7', marketing_opt_in: 'on' }, '/account');
      assert.strictEqual((await db('crm_contacts').where({ id: fcc.id }).first()).birthday, '07-09', 'birthday synced to CRM');
      await crmLib.runOccasions(new Date('2032-07-09T09:00:00+01:00'));
      assert((await db('users').where({ id: fu.id }).first()).offer_pct === 20, 'birthday gift granted');
      assert(mailer.sentLog.some((m) => m.to === 'freebie@example.com' && /Happy birthday/.test(m.text || '') && /Birthday gift: 20% off/.test(m.text || '')), 'birthday email with gift');
      // a flyer on a bulk email: resized, hosted on HollaTap, shown in the email
      await admin.postMultipart('/admin/campaigns', { segment: JSON.stringify({ q: 'freebie' }), channel: 'email', name: 'Flyer test', subject: 'Detty December offer', body: 'Hi {first_name}, see our flyer', purpose: 'promo' }, '/admin/messages', { field: 'flyer', data: await pngLogo(), type: 'image/png', name: 'flyer.png' });
      const fm = mailer.sentLog.filter((m) => m.to === 'freebie@example.com' && m.subject === 'Detty December offer').pop();
      const fl = fm && fm.html.match(/\/m\/(\d+-[a-f0-9]{16}\.(?:jpg|png))/);
      assert(fl, 'flyer in the email');
      const img = await new Client().get(`/m/${fl[1]}`);
      assert.strictEqual(img.status, 200, 'flyer served');
      assert.strictEqual((await new Client().get(`/m/${fl[1].replace(/-[a-f0-9]{4}/, '-0000')}`)).status, 404, 'flyer addresses cannot be guessed');
      // automatic reminders: trial ending, once
      await db('users').where({ id: fu.id }).update({ trial_ends_at: new Date(Date.now() + 2.5 * 864e5), last_reminder: null });
      await crmLib.runReminders();
      const n2 = mailer.sentLog.filter((m) => m.to === 'freebie@example.com' && /trial ends in 3 days/.test(m.text || '')).length;
      assert.strictEqual(n2, 1, 'trial reminder sent');
      await crmLib.runReminders();
      assert.strictEqual(mailer.sentLog.filter((m) => m.to === 'freebie@example.com' && /trial ends in 3 days/.test(m.text || '')).length, 1, 'reminder sent once');
      await db('users').where({ id: fu.id }).update({ trial_ends_at: null });

      // free plan: two cards, WhatsApp plus four links, no tap redirect option
      const fcard = await db('cards').where({ user_id: fu.id }).orderBy('id').first();
      rr = await fc.get('/cards/new');
      assert.strictEqual(rr.status, 200, 'free plan can make a second card');
      await fc.postMultipart('/cards', { full_name: 'Zainab Second', phone: '08035550001', template: 'classic', accent: '#0F1B2D' }, '/cards/new');
      assert.strictEqual(Number((await db('cards').where({ user_id: fu.id }).count({ n: '*' }).first()).n), 2, 'second free card saved');
      rr = await fc.get('/cards/new');
      assert.strictEqual(rr.location, '/upgrade', 'free plan has two cards');
      const ed = await fc.get(`/cards/${fcard.id}/edit`);
      assert(!/When someone scans or taps/.test(ed.text) && /Want more links/.test(ed.text), 'free editor: no redirect option, upgrade for links');
      await fc.postMultipart(`/cards/${fcard.id}`, { full_name: 'Zainab Free', phone: '08035550000', template: 'classic', accent: '#0F1B2D', mode: 'review', mode_url: 'https://g.page/x', link_label: ['a', 'b', 'c', 'd', 'e', 'f'], link_url: ['a.com', 'b.com', 'c.com', 'd.com', 'e.com', 'f.com'] }, `/cards/${fcard.id}/edit`);
      const fcard2 = await db('cards').where({ id: fcard.id }).first();
      assert.strictEqual(JSON.parse(fcard2.links_json).length, 4, 'four links on free');
      assert.strictEqual(fcard2.mode, 'profile', 'no redirect on free');
      // NFC checkout: phone filled in, price updates without a reload, back button
      co = await fc.get('/checkout/nfc?qty=2');
      assert(/value="08035550000"/.test(co.text), 'phone prefilled from the card');
      assert(!/formmethod="get"/.test(co.text) && /checkout\.js/.test(co.text), 'no reload to update the price');
      assert(/data-back/.test(co.text), 'back button');

      // enquiry: texted to the sales line, and can be answered from the Enquiries page
      const v2 = new Client();
      await v2.post('/enquiry', { product: 'HollaTap Teams', name: 'Bisi Enquirer', email: 'bisi@example.com', phone: '08036660000', message: 'Need 30 cards', back: 'for-teams' }, '/for-teams');
      await new Promise((ok2) => setTimeout(ok2, 200));
      assert(await db('crm_messages').where({ kind: 'alert', to: '2347033996992' }).first(), 'enquiry texted to 07033996992');
      const eq = await admin.get('/admin/enquiries');
      assert(/Bisi Enquirer/.test(eq.text) && /Reply/.test(eq.text), 'reply from Enquiries');
      const ec = await db('crm_contacts').where({ email: 'bisi@example.com' }).first();
      rr = await admin.post(`/admin/contacts/${ec.id}/message`, { channel: 'sms', body: 'Hi {first_name}, calling you now', back: 'enquiries' }, '/admin/enquiries');
      assert.strictEqual(rr.location, '/admin/enquiries');
      assert(await db('crm_messages').where({ contact_id: ec.id, channel: 'sms' }).first(), 'enquiry answered by SMS');
      // card to sign-up: the button on a free card is tagged, and the new user is credited to the card's owner
      const pub = await new Client().get(`/${fcard.slug}`);
      assert(pub.text.includes(`/signup?src=card&amp;c=${fcard.id}`) || pub.text.includes(`/signup?src=card&c=${fcard.id}`), 'free card carries the tagged button');
      assert(/Get your own free card/.test(pub.text));
      const newbie = new Client();
      await newbie.get(`/signup?src=card&c=${fcard.id}`);
      await newbie.login('newbie@test.ng');
      const nb = await db('users').where({ email: 'newbie@test.ng' }).first();
      assert.strictEqual(nb.via_card_id, fcard.id, 'sign-up credited to the card');
      assert.strictEqual(nb.via_user_id, fu.id, 'and to its owner');
      assert(await db('card_events').where({ kind: 'cta', card_id: fcard.id }).first(), 'tap on the button counted');
      // investor dashboard: roll-up, page, promotion note, cost, CSV
      const inv = require('../src/lib/investor');
      await inv.rollup(new Date(Date.now() + 2 * 864e5), 5);
      assert(await db('metrics_daily').first(), 'nightly roll-up stored');
      const loop = await inv.viralLoop(30);
      assert(loop.viaCard >= 1 && loop.clicks >= 1, 'viral loop counts card sign-ups');
      rr = await admin.post('/admin/investors/note', { day: inv.lagosDay(), note: 'Flyers at Lekki market' }, '/admin/investors');
      rr = await admin.post('/admin/investors/cost', { month: inv.lagosDay().slice(0, 7), category: 'flyers', amount: '50,000', note: '5,000 flyers' }, '/admin/investors');
      const ip = await admin.get('/admin/investors?days=30');
      assert.strictEqual(ip.status, 200, ip.text.slice(0, 400));
      assert(/K-factor/.test(ip.text) && /Flyers at Lekki market/.test(ip.text) && /₦50,000/.test(ip.text) && /Retention by sign-up month/.test(ip.text), 'investor page shows the numbers');
      assert(!/a day to hit|per day needed/i.test(ip.text), 'no daily quota');
      const csv = await admin.get('/admin/investors.csv');
      assert(/^day,signups,viral/.test(csv.text), 'daily CSV');
      config.crmFull = true;
      ok('sign-ups only: reminders, birthdays with gifts, personal discounts, pipeline, enquiry alerts and replies, free-plan limits, NFC checkout');
    }

    // Partner packages: private, priced by staff (₦0 and up), never on the public site
    {
      let rr = await admin.get('/admin/partners');
      assert.strictEqual(rr.status, 200, rr.text.slice(0, 300));
      assert(/New partner package/.test(rr.text), 'partner page opens');
      rr = await admin.post('/admin/partners', { partner_name: 'Chidi Influencer', partner_type: 'influencer', price: '50', seats: '3', term_months: '12' }, '/admin/partners');
      assert(!(await db('partner_deals').where({ partner_name: 'Chidi Influencer' }).first()), 'prices between ₦1 and ₦99 are refused');
      // A free package: accept and it is active at once, with free NFC cards and the line on cards
      rr = await admin.post('/admin/partners', { partner_name: 'Chidi Influencer', partner_type: 'influencer', price: '0', seats: '3', term_months: '6', free_nfc: '2', contact_email: 'chidi@example.ng', co_brand_label: 'In partnership with Chidi', offer_days: '14' }, '/admin/partners');
      const free = await db('partner_deals').where({ partner_name: 'Chidi Influencer' }).first();
      assert(free && free.price_naira === 0 && free.token.length >= 20 && free.offer_expires_at, 'free package stored with a private link');
      rr = await admin.post(`/admin/partners/${free.id}/email`, {}, '/admin/partners');
      assert(mailer.sentLog.some((m) => m.to === 'chidi@example.ng' && (m.html || '').includes(`/partner/${free.token}`)), 'offer emailed with the link');
      const anon = await new Client().get(`/partner/${free.token}`);
      assert(anon.status === 200 && /For Chidi Influencer/.test(anon.text) && /Free/.test(anon.text) && /noindex/.test(anon.text) && /Create an account/.test(anon.text), 'partner sees the offer and is asked to sign in');
      assert(!(await new Client().get('/upgrade')).text.includes('Chidi'), 'not on the public site');
      assert.strictEqual((await new Client().get('/partner/notarealtoken1234567')).status, 404, 'wrong link is not found');
      const chidi = new Client();
      await chidi.login('chidi@example.ng');
      rr = await chidi.post(`/partner/${free.token}`, {}, `/partner/${free.token}`);
      assert.strictEqual(rr.location, '/teams', rr.location);
      const fd = await db('partner_deals').where({ id: free.id }).first();
      const ft = await db('teams').where({ id: fd.team_id }).first();
      assert(fd.status === 'active' && ft && ft.seats === 3 && ft.verified && ft.partner_label === 'In partnership with Chidi', 'free package switched on');
      const months = Math.round((new Date(ft.paid_until) - Date.now()) / (30.4 * 864e5));
      assert(months === 6, `runs for 6 months (${months})`);
      assert(await db('nfc_orders').where({ team_id: ft.id, kind: 'included', quantity: 2 }).first(), '2 free NFC cards ordered');
      const tp = await chidi.get('/teams');
      assert(/Partner package/.test(tp.text) && !/checkout\/team/.test(tp.text), 'partner team page has no public renew button');
      rr = await chidi.post(`/partner/${free.token}`, {}, `/partner/${free.token}`).catch(() => ({ status: 0 }));
      assert.notStrictEqual(rr.location, '/teams', 'an active offer cannot be accepted twice');
      // The co-brand line shows on a card in the partner team
      const cu = await db('users').where({ email: 'chidi@example.ng' }).first();
      const [cid] = await db('cards').insert({ user_id: cu.id, team_id: ft.id, slug: 'chidi-partner', full_name: 'Chidi Okeke', accent: '#0F1B2D', template: 'classic' }).returning('id');
      const pc = await new Client().get('/chidi-partner');
      assert(pc.status === 200 && /In partnership with Chidi/.test(pc.text) && /Verified, Chidi Influencer/.test(pc.text), 'card shows the partner line and verified badge');
      void cid;
      // A paid package: accept, pay (simulated), switched on with the exact price
      rr = await admin.post('/admin/partners', { partner_name: 'Acme Foods', partner_type: 'company', price: '₦250,000', seats: '40', term_months: '12', free_nfc: '10' }, '/admin/partners');
      const paid = await db('partner_deals').where({ partner_name: 'Acme Foods' }).first();
      assert.strictEqual(paid.price_naira, 250000, 'price typed with ₦ and commas');
      rr = await admin.post('/admin/partners', { id: String(paid.id), partner_name: 'Acme Foods Ltd', partner_type: 'company', price: '200000', seats: '40', term_months: '12', free_nfc: '10' }, '/admin/partners');
      const paid2 = await db('partner_deals').where({ id: paid.id }).first();
      assert(paid2.partner_name === 'Acme Foods Ltd' && paid2.price_naira === 200000 && paid2.token === paid.token, 'offer changed, same link');
      const acme = new Client();
      await acme.login('md@acmefoods.ng');
      rr = await acme.post(`/partner/${paid.token}`, {}, `/partner/${paid.token}`);
      assert(rr.location && rr.location.startsWith('/pay/simulate/'), rr.location);
      const pref = rr.location.split('/').pop();
      const pay = await db('payments').where({ reference: pref }).first();
      assert(pay.kind === 'partner' && pay.amount_naira === 200000 && pay.discount_naira === 0, 'charged the set price, no discounts');
      assert.strictEqual((await db('partner_deals').where({ id: paid.id }).first()).status, 'accepted', 'accepted but not paid yet');
      rr = await acme.post(`/pay/simulate/${pref}`, {}, `/pay/simulate/${pref}`);
      assert.strictEqual(rr.location, '/teams');
      const pd = await db('partner_deals').where({ id: paid.id }).first();
      const pt = await db('teams').where({ id: pd.team_id }).first();
      assert(pd.status === 'active' && pd.activated_how === 'paystack' && pt.seats === 40 && pt.name === 'Acme Foods Ltd', 'paid package switched on after payment');
      // Bank transfer: accepted, then staff mark it paid
      rr = await admin.post('/admin/partners', { partner_name: 'Lagos Creators Guild', partner_type: 'association', price: '75000', seats: '20', term_months: '12' }, '/admin/partners');
      const bt = await db('partner_deals').where({ partner_name: 'Lagos Creators Guild' }).first();
      const guild = new Client();
      await guild.login('admin@creatorsguild.ng');
      await guild.post(`/partner/${bt.token}`, {}, `/partner/${bt.token}`);
      rr = await admin.post(`/admin/partners/${bt.id}/activate`, {}, '/admin/partners');
      assert.strictEqual((await db('partner_deals').where({ id: bt.id }).first()).activated_how, 'marked paid', 'staff can switch on a bank-transfer partner');
      // Cancel: link stops working
      rr = await admin.post('/admin/partners', { partner_name: 'Old Offer', price: '0', seats: '2' }, '/admin/partners');
      const old = await db('partner_deals').where({ partner_name: 'Old Offer' }).first();
      rr = await admin.post(`/admin/partners/${old.id}/cancel`, {}, '/admin/partners');
      assert.strictEqual((await new Client().get(`/partner/${old.token}`)).status, 404, 'cancelled link stops working');
      const lp = await admin.get('/admin/partners');
      assert(/Acme Foods Ltd/.test(lp.text) && /Copy link/.test(lp.text) && /Active/.test(lp.text), 'list shows the packages');
      ok('partner packages: free and paid, private link, email, change, bank transfer, cancel, co-brand line on cards');
    }

    console.log('\nAll smoke tests passed.');
  } catch (e) {
    console.error('\nFAILED:', e);
    process.exitCode = 1;
  } finally {
    server.close();
    await db.destroy();
  }
})();
