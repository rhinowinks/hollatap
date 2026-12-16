// HollaTap Team Portal: how Rhinowinks staff run HollaTap (CRM, messages, money, NFC, affiliates, staff).
const express = require('express');
const { db } = require('../db');
const config = require('../config');
const { clean, cleanUrl, cleanEmail, randomCode, naira, addDays, randomDigits } = require('../lib/util');
const { INDUSTRIES } = require('../lib/promos');
const { foundingAvailable } = require('../lib/billing');
const crm = require('../lib/crm');
const mailer = require('../lib/mailer');
const demo = require('../lib/demo');

const router = express.Router();

// ---------- access ----------
const { panelOk } = require('./adminauth');
router.use('/admin', (req, res, next) => {
  const role = crm.roleOf(req.user);
  // The control panel has its own login (username, password, authenticator code); an emailed code alone never opens it.
  if (!req.user) { req.session.panelNext = req.originalUrl; return res.redirect('/admin/login'); }
  if (!role) return res.status(404).render('error', { title: 'Not found', message: 'Page not found.' });
  if (!panelOk(req)) {
    if (!req.user.panel_setup_at) return res.redirect('/admin/setup');
    req.session.panelNext = req.originalUrl;
    return res.redirect('/admin/login');
  }
  res.locals.role = role;
  res.locals.perms = crm.CAN[role] || [];
  res.locals.crmFull = config.crmFull;
  res.locals.C = crm;
  res.locals.naira = naira;
  res.locals.nairaShort = (v) => (Math.abs(v) >= 1e6 ? `₦${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.0+$/, '')}m` : naira(v));
  next();
});
const need = (what) => (req, res, next) => (res.locals.perms.includes(what) ? next() : res.status(403).render('portal/denied', { title: 'Not for your role', section: '' }));
const page = (res, view, title, extra = {}) => res.render(`portal/${view}`, { title, section: '', intro: null, actions: null, ...extra });
const back = (req, res, fallback) => res.redirect(req.get('referer') && req.get('referer').includes('/admin') ? req.get('referer') : fallback);
const flash = (req, type, text) => { req.session.flash = { type, text }; };

const count = async (q) => Number((await q.count({ n: '*' }).first()).n || 0);
const sum = async (q, col) => Number((await q.sum({ s: col }).first()).s || 0);
const staffList = () => db('users').where((w) => w.where({ is_admin: true }).orWhereNotNull('staff_role')).orderBy('email');
const staffName = (s) => (s ? (s.name || s.email.split('@')[0]) : '');
const days = (req) => ([7, 14, 30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30);
const csvCell = (v) => { const s = String(v == null ? '' : v); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
const toInt = (v) => { const n = parseInt(String(v || '').replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : 0; };
// Flyers attached to emails (bulk sends and special days).
const flyerUpload = require('multer')({
  storage: require('multer').memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(png|jpe?g|webp)$/.test(file.mimetype)),
}).single('flyer');
const withFlyer = (req, res, next) => flyerUpload(req, res, (err) => {
  if (err) { req.flyerError = err.code === 'LIMIT_FILE_SIZE' ? 'That picture is over 5 MB. Use a smaller one.' : "We couldn't read that picture."; }
  require('../lib/csrf').after(req, res, next);
});
async function saveFlyer(req) {
  if (!req.file) return null;
  const f = await require('../lib/images').processFlyer(req.file.buffer);
  const [row] = await db('mail_images').insert({ data: f.data, type: f.type, width: f.width, height: f.height, created_by: req.user.id }).returning('id');
  return { id: typeof row === 'object' ? row.id : row, type: f.type, width: f.width };
}

// HollaTap messages its own sign-ups only; other lists live in the Rhinowinks CRM.
const signupsOnlyQ = (q) => (config.crmFull ? q : q.whereNotNull('crm_contacts.user_id'));
const mmdd = (v) => { const m = String(v || '').match(/^(?:\d{4}-)?(\d{2})-(\d{2})$/); return m ? `${m[1]}-${m[2]}` : null; };

// ---------- dashboard ----------
router.get('/admin', async (req, res) => {
  await crm.syncAll().catch(() => {});
  const d = days(req);
  const since = new Date(Date.now() - d * 864e5);
  const product = req.query.product || '';
  const who = req.query.who || '';
  const acts = String(req.query.acts || '').split(',').filter(Boolean);
  const actQ = db('crm_activities').where('created_at', '>=', since).whereNotIn('type', ['system', 'stage']);
  if (who) actQ.where({ staff_id: Number(who) });
  if (acts.length) actQ.whereIn('type', acts);
  const dealQ = () => { const q = db('crm_deals'); if (product) q.where({ product }); if (who) q.where({ owner_id: Number(who) }); return q; };
  const now = new Date();
  const money = res.locals.perms.includes('money');
  const founding = await foundingAvailable();
  const stats = {
    activities: await count(actQ.clone()),
    signups: await count(db('users').where('created_at', '>=', since)),
    pipeline: await sum(dealQ().whereNotIn('stage', ['won', 'lost']), 'value_naira'),
    openDeals: await count(dealQ().whereNotIn('stage', ['won', 'lost'])),
    warm: await count(db('crm_contacts').where({ stage: 'warm' }).where('updated_at', '>=', since)),
    won: await sum(dealQ().where({ stage: 'won' }).where('closed_at', '>=', since), 'value_naira'),
    wonCount: await count(dealQ().where({ stage: 'won' }).where('closed_at', '>=', since)),
    revenue: money ? await sum(db('payments').where({ status: 'success' }).where('paid_at', '>=', since), 'amount_naira') : null,
    paidNow: await count(db('users').whereIn('plan', ['pro', 'team']).where('plan_expires_at', '>', now)),
    trials: await count(db('users').where('trial_ends_at', '>', now).where((w) => w.whereNull('plan_expires_at').orWhere('plan_expires_at', '<', now))),
    newLeads: await count(db('crm_contacts').where({ stage: 'new' }).whereNot({ source: 'signup' })),
    nfcOpen: await count(db('nfc_orders').whereNotIn('status', ['delivered'])),
  };
  const me = req.user.id;
  const today = {
    signups: await db('crm_contacts').whereNotNull('user_id').orderBy('created_at', 'desc').limit(8),
    leads: await db('crm_contacts').where({ stage: 'new' }).whereNot({ source: 'signup' }).orderBy('created_at', 'desc').limit(8),
    trialsEnding: await db('users').whereBetween('trial_ends_at', [now, addDays(now, 3)]).where((w) => w.whereNull('plan_expires_at').orWhere('plan_expires_at', '<', now)).orderBy('trial_ends_at').limit(8),
    renewals: await db('users').whereIn('plan', ['pro', 'team']).whereBetween('plan_expires_at', [now, addDays(now, 30)]).orderBy('plan_expires_at').limit(8),
    birthdays: await db('crm_contacts').whereIn('birthday', [0, 1, 2, 3, 4, 5, 6].map((i) => { const x = addDays(now, i); return `${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })).limit(8),
  };
  for (const k of ['trialsEnding', 'renewals']) {
    const ids = today[k].map((u) => u.id);
    const map = ids.length ? Object.fromEntries((await db('crm_contacts').whereIn('user_id', ids).select('id', 'user_id')).map((c) => [c.user_id, c.id])) : {};
    today[k].forEach((u) => { u.contact_id = map[u.id]; });
  }
  page(res, 'dashboard', 'Dashboard', {
    section: 'dashboard', intro: 'The whole of HollaTap at a glance. Pick the period, product, person and activities to view.',
    stats, today, founding, d, product, who, acts, staff: await staffList(),
    demoCount: await count(db('crm_contacts').where({ is_demo: true })),
  });
});

router.get('/admin/menu', (req, res) => page(res, 'menu', 'Main menu', { section: 'menu', intro: 'Everything in the portal, one tap away.' }));

// ---------- contacts ----------
router.get('/admin/contacts', need('contacts'), async (req, res) => {
  await crm.syncAll().catch(() => {});
  const seg = crm.segmentFrom(req.query);
  const pg = Math.max(1, toInt(req.query.page) || 1);
  const base = crm.applySegment(db('crm_contacts'), seg);
  if (!config.crmFull) base.whereNotNull('crm_contacts.user_id'); // sign-ups only
  const total = await count(base.clone());
  const rows = await base.clone().leftJoin('users as o', 'crm_contacts.owner_id', 'o.id').leftJoin('users as u', 'crm_contacts.user_id', 'u.id')
    .select('crm_contacts.*', 'o.email as owner_email', 'o.name as owner_name', 'u.plan', 'u.plan_expires_at', 'u.trial_ends_at', 'u.signup_source', 'u.created_at as signed_up_at')
    .orderBy('crm_contacts.updated_at', 'desc').limit(50).offset((pg - 1) * 50);
  const tags = [...new Set((await db('crm_contacts').select('tags').whereNot({ tags: '' }).limit(3000)).flatMap((r) => r.tags.split(',').map((t) => t.trim()).filter(Boolean)))].sort();
  page(res, 'contacts', 'Contacts', {
    section: 'crm', intro: config.crmFull ? 'Every sign-up, customer, lead and enquiry in one list. Filter, then act on the whole list.' : 'Everyone who has signed up for HollaTap. Filter, then send reminders, greetings or offers to the list. Marketing to people who have not signed up runs from the Rhinowinks CRM.',
    rows, total, pg, seg, qs: new URLSearchParams(seg).toString(), tags, staff: await staffList(), industries: INDUSTRIES,
    actions: config.crmFull ? [{ href: '/admin/contacts/new', label: 'Add contact', primary: true }, { href: `/admin/contacts.csv?${new URLSearchParams(seg)}`, label: 'Export CSV' }] : [{ href: `/admin/contacts.csv?${new URLSearchParams(seg)}`, label: 'Export CSV', primary: true }],
  });
});

router.get('/admin/contacts.csv', need('contacts'), async (req, res) => {
  const seg = crm.segmentFrom(req.query);
  const q = crm.applySegment(db('crm_contacts'), seg);
  if (!config.crmFull) q.whereNotNull('crm_contacts.user_id');
  const rows = await q.orderBy('id').limit(50000);
  const head = ['id', 'name', 'company', 'job_title', 'email', 'phone', 'city', 'industry', 'source', 'stage', 'tags', 'birthday', 'sms_ok', 'email_ok', 'created_at'];
  const lines = [head.join(',')].concat(rows.map((r) => head.map((h) => csvCell(r[h] instanceof Date ? r[h].toISOString() : r[h])).join(',')));
  await db('audit').insert({ event: 'crm_export', user_id: req.user.id, detail: `${rows.length} contacts ${JSON.stringify(seg)}` });
  res.setHeader('Content-Disposition', `attachment; filename="hollatap-contacts-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.type('text/csv').send(lines.join('\r\n'));
});

// Bulk actions on ticked contacts
router.post('/admin/contacts/bulk', need('contacts'), async (req, res) => {
  const ids = [].concat(req.body.ids || []).map(Number).filter(Boolean);
  if (!ids.length) { flash(req, 'warn', 'Tick at least one contact first.'); return back(req, res, '/admin/contacts'); }
  const a = req.body.action;
  if (a === 'owner') await db('crm_contacts').whereIn('id', ids).update({ owner_id: Number(req.body.owner_id) || null, updated_at: new Date() });
  else if (a === 'stage' && crm.CONTACT_STAGES.some((s) => s[0] === req.body.stage)) await db('crm_contacts').whereIn('id', ids).update({ stage: req.body.stage, updated_at: new Date() });
  else if (a === 'tag' && clean(req.body.tag, 40)) {
    const t = clean(req.body.tag, 40).replace(/,/g, ' ');
    for (const c of await db('crm_contacts').whereIn('id', ids)) {
      const set = new Set(c.tags.split(',').map((x) => x.trim()).filter(Boolean)); set.add(t);
      await db('crm_contacts').where({ id: c.id }).update({ tags: [...set].join(','), updated_at: new Date() });
    }
  } else if (a === 'delete' && res.locals.role === 'owner') {
    for (const t of ['crm_activities', 'crm_tasks', 'crm_messages', 'crm_deals']) await db(t).whereIn('contact_id', ids).del();
    await db('crm_contacts').whereIn('id', ids).whereNull('user_id').del();
  }
  flash(req, 'success', `Updated ${ids.length} contact${ids.length > 1 ? 's' : ''}.`);
  back(req, res, '/admin/contacts');
});

const signupsOnly = (req, res, next) => {
  if (config.crmFull) return next();
  flash(req, 'warn', 'Contacts here are HollaTap sign-ups only. Add and import leads in the Rhinowinks CRM.');
  res.redirect('/admin/contacts');
};
router.post('/admin/contacts/import', need('contacts'), signupsOnly, async (req, res) => {
  // Paste rows: name, phone, email, company, city, tags, birthday (MM-DD)
  const lines = String(req.body.rows || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 5000);
  let added = 0;
  for (const line of lines) {
    const [name, phone, email, company, city, tags, bday] = line.split(/[,\t]/).map((x) => (x || '').trim());
    if (!name || /^name$/i.test(name)) continue;
    const em = cleanEmail(email);
    if (em && await db('crm_contacts').where({ email: em }).first()) continue;
    await db('crm_contacts').insert({ name: name.slice(0, 160), phone: phone || null, email: em || null, company: company || null, city: city || null, tags: (tags || '').replace(/;/g, ','), birthday: mmdd(bday), source: req.body.source || 'import', owner_id: req.user.id, sms_ok: req.body.consent === 'on', email_ok: req.body.consent === 'on' });
    added++;
  }
  flash(req, 'success', `Imported ${added} contact${added === 1 ? '' : 's'}. Rows with an email already in the CRM were skipped.`);
  res.redirect('/admin/contacts');
});

router.get('/admin/contacts/new', need('contacts'), signupsOnly, async (req, res) => {
  page(res, 'contact-form', 'Add a contact', { section: 'crm', c: { stage: 'new', source: 'manual', tags: '' }, staff: await staffList(), industries: INDUSTRIES });
});

function contactFields(b) {
  return {
    name: clean(b.name, 160), company: clean(b.company, 160) || null, job_title: clean(b.job_title, 120) || null,
    email: cleanEmail(b.email) || null, phone: clean(b.phone, 40) || null, city: clean(b.city, 80) || null,
    industry: INDUSTRIES.includes(b.industry) ? b.industry : null,
    source: crm.SOURCES.some((s) => s[0] === b.source) ? b.source : 'manual',
    stage: crm.CONTACT_STAGES.some((s) => s[0] === b.stage) ? b.stage : 'new',
    owner_id: Number(b.owner_id) || null, tags: String(b.tags || '').split(',').map((t) => clean(t, 40)).filter(Boolean).join(','),
    birthday: mmdd(b.birthday), sms_ok: b.sms_ok === 'on', email_ok: b.email_ok === 'on',
  };
}
router.post('/admin/contacts', need('contacts'), signupsOnly, async (req, res) => {
  const f = contactFields(req.body);
  if (!f.name) return page(res.status(400), 'contact-form', 'Add a contact', { section: 'crm', c: req.body, staff: await staffList(), industries: INDUSTRIES, error: 'Type the contact\'s name.' });
  if (!f.owner_id) f.owner_id = req.user.id;
  const [row] = await db('crm_contacts').insert(f).returning('id');
  const id = typeof row === 'object' ? row.id : row;
  await crm.log(id, req.user.id, 'system', `Added by ${staffName(req.user)}`);
  flash(req, 'success', `${f.name} added.`);
  res.redirect(`/admin/contacts/${id}`);
});

async function loadContact(req, res) {
  const c = await db('crm_contacts').where({ id: Number(req.params.id) }).first();
  if (!c) { res.status(404).render('error', { title: 'Not found', message: 'That contact no longer exists.' }); return null; }
  return c;
}

router.get('/admin/contacts/:id', need('contacts'), async (req, res) => {
  const c = await loadContact(req, res); if (!c) return;
  const [account, deals, tasks, timeline, messages, templates, staff] = await Promise.all([
    c.user_id ? db('users').where({ id: c.user_id }).first() : null,
    db('crm_deals').where({ contact_id: c.id }).orderBy('id', 'desc'),
    db('crm_tasks').where({ contact_id: c.id }).orderBy([{ column: 'done_at', order: 'desc' }, { column: 'due_at' }]),
    db('crm_activities').leftJoin('users', 'crm_activities.staff_id', 'users.id').where({ contact_id: c.id }).select('crm_activities.*', 'users.email as staff_email', 'users.name as staff_name').orderBy('crm_activities.id', 'desc').limit(200),
    db('crm_messages').where({ contact_id: c.id }).orderBy('id', 'desc').limit(30),
    db('crm_templates').orderBy('name'),
    staffList(),
  ]);
  let extra = {};
  if (account) {
    extra = {
      cards: await db('cards').where({ user_id: account.id }).select('id', 'slug', 'full_name', 'views', 'saves'),
      payments: await db('payments').where({ user_id: account.id, status: 'success' }).orderBy('id', 'desc'),
      nfc: await db('nfc_orders').where({ user_id: account.id }).orderBy('id', 'desc'),
      referrer: account.referred_by ? await db('users').where({ id: account.referred_by }).first() : null,
      team: account.team_id ? await db('teams').where({ id: account.team_id }).first() : null,
    };
  }
  page(res, 'contact', c.name, {
    section: 'crm', crumb: 'CRM · Contact', c, account, deals, tasks, timeline, messages, templates, staff, industries: INDUSTRIES, ...extra,
    wa: c.phone ? require('../lib/sms').intl(c.phone) : null,
  });
});

router.post('/admin/contacts/:id', need('contacts'), async (req, res) => {
  const c = await loadContact(req, res); if (!c) return;
  const f = contactFields(req.body);
  if (!f.name) f.name = c.name;
  if (c.user_id) f.email = c.email; // account email is changed by the customer, not here
  if (f.stage !== c.stage) await crm.log(c.id, req.user.id, 'stage', `Stage: ${crm.label(crm.CONTACT_STAGES, c.stage)} → ${crm.label(crm.CONTACT_STAGES, f.stage)}`);
  await db('crm_contacts').where({ id: c.id }).update({ ...f, updated_at: new Date() });
  flash(req, 'success', 'Saved.');
  res.redirect(`/admin/contacts/${c.id}`);
});

router.post('/admin/contacts/:id/activity', need('contacts'), async (req, res) => {
  const c = await loadContact(req, res); if (!c) return;
  const type = crm.ACTIVITY_TYPES.some((t) => t[0] === req.body.type) ? req.body.type : 'note';
  const summary = clean(req.body.summary, 4000);
  if (!summary) { flash(req, 'warn', 'Write what happened first.'); return res.redirect(`/admin/contacts/${c.id}`); }
  await crm.log(c.id, req.user.id, type, summary);
  if (req.body.stage && crm.CONTACT_STAGES.some((s) => s[0] === req.body.stage) && req.body.stage !== c.stage) {
    await db('crm_contacts').where({ id: c.id }).update({ stage: req.body.stage, updated_at: new Date() });
    await crm.log(c.id, req.user.id, 'stage', `Stage: ${crm.label(crm.CONTACT_STAGES, c.stage)} → ${crm.label(crm.CONTACT_STAGES, req.body.stage)}`);
  }
  flash(req, 'success', 'Logged.');
  res.redirect(`/admin/contacts/${c.id}`);
});

router.post('/admin/contacts/:id/message', need('messages'), async (req, res) => {
  const c = await loadContact(req, res); if (!c) return;
  const channel = ['sms', 'email'].includes(req.body.channel) ? req.body.channel : 'sms';
  const body = String(req.body.body || '').trim().slice(0, 2000);
  if (!body) { flash(req, 'warn', 'Write the message first.'); return res.redirect(`/admin/contacts/${c.id}#message`); }
  const r = await crm.sendToContact(c, { channel, subject: clean(req.body.subject, 200), body, staffId: req.user.id });
  const st = r[0] || { status: 'skipped' };
  if (st.status === 'skipped') flash(req, 'warn', channel === 'sms' ? 'No phone number on this contact.' : 'No email address on this contact.');
  else if (st.status === 'failed') flash(req, 'error', `Not sent: ${st.error || 'the provider refused it'}.`);
  else flash(req, 'success', st.status === 'simulated' ? `Recorded as a test (${channel === 'sms' ? 'Termii key not set yet' : 'demo contact or email not set up'}). Nothing was sent.` : `${channel === 'sms' ? 'SMS' : 'Email'} sent to ${c.name}.`);
  res.redirect(req.body.back === 'enquiries' ? '/admin/enquiries' : `/admin/contacts/${c.id}`);
});

router.post('/admin/contacts/:id/delete', need('settings'), async (req, res) => {
  const c = await loadContact(req, res); if (!c) return;
  if (c.user_id) { flash(req, 'warn', 'This person has a HollaTap account. Their record is removed when they delete their account.'); return res.redirect(`/admin/contacts/${c.id}`); }
  for (const t of ['crm_activities', 'crm_tasks', 'crm_messages', 'crm_deals']) await db(t).where({ contact_id: c.id }).del();
  await db('crm_contacts').where({ id: c.id }).del();
  await db('audit').insert({ event: 'crm_contact_deleted', user_id: req.user.id, detail: c.name });
  flash(req, 'success', `${c.name} deleted.`);
  res.redirect('/admin/contacts');
});

// ---------- deals ----------
const STAGE_SEGMENT = { new: 'since=7', trial: 'plan=trial', free: 'plan=free', offer: 'plan=offer', lapsed: 'plan=lapsed', paid: 'plan=paid' };
router.get('/admin/pipeline', need('pipeline'), async (req, res) => {
  await crm.syncAll().catch(() => {});
  const now = new Date();
  const stage = crm.SIGNUP_STAGES.some((x) => x[0] === req.query.stage) ? req.query.stage : 'new';
  const q = clean(req.query.q, 80) || '';
  const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest';
  const per = 50;
  const pg = Math.max(1, parseInt(req.query.page, 10) || 1);
  const base = (k) => crm.stageFilter(k, now)(db('users').where({ 'users.is_demo': false }).whereNull('users.team_id'));
  const stages = [];
  for (const [key, label, hint] of crm.SIGNUP_STAGES) stages.push({ key, label, hint, total: await count(base(key)) });
  const list = () => {
    const b = base(stage);
    if (q) { const like = `%${q.toLowerCase()}%`; b.where((w) => w.whereRaw('lower(users.email) like ?', [like]).orWhereRaw("lower(coalesce(users.name, '')) like ?", [like])); }
    return b;
  };
  const total = await count(list());
  const col = stage === 'paid' || stage === 'lapsed' ? 'users.plan_expires_at' : stage === 'trial' ? 'users.trial_ends_at' : stage === 'offer' ? 'users.offer_ends_at' : 'users.created_at';
  const people = await list().leftJoin('crm_contacts', 'crm_contacts.user_id', 'users.id')
    .select('users.id', 'users.name', 'users.email', 'users.created_at', 'users.trial_ends_at', 'users.plan_expires_at', 'users.offer_pct', 'users.offer_ends_at', 'users.signup_source', 'users.marketing_opt_in', 'crm_contacts.id as contact_id', 'crm_contacts.phone')
    .orderBy(col, sort === 'oldest' ? 'asc' : 'desc').limit(per).offset((pg - 1) * per);
  page(res, 'pipeline', 'Sign-up pipeline', {
    section: 'crm', intro: 'Every HollaTap account, from new sign-up to paying customer. Each person sits in one stage and moves on their own as they trial, take an offer or pay. Pick a stage, then give the people you tick a discount, or message the whole stage.',
    stages, stage, q, sort, pg, per, total, people, segment: STAGE_SEGMENT[stage], canOffer: ['new', 'trial', 'free', 'lapsed'].includes(stage),
  });
});

// Discount for the people ticked on the pipeline.
router.post('/admin/pipeline/offer', need('messages'), async (req, res) => {
  const ids = [].concat(req.body.ids || []).map(Number).filter(Boolean).slice(0, 500);
  const pct = Math.max(5, Math.min(50, toInt(req.body.pct) || 20));
  const days = Math.max(1, Math.min(60, toInt(req.body.days) || 7));
  const channel = ['sms', 'email', 'both', 'none'].includes(req.body.channel) ? req.body.channel : 'both';
  if (!ids.length) { flash(req, 'warn', 'Tick the people first.'); return back(req, res, '/admin/pipeline'); }
  let given = 0; let told = 0;
  for (const uid of ids) {
    const offer = await crm.grantOffer(uid, pct, days, 'Your special offer');
    if (!offer) continue;
    given++;
    const cid = await crm.upsertFromUser(await db('users').where({ id: uid }).first());
    if (channel !== 'none') {
      const c = await db('crm_contacts').where({ id: cid }).first();
      const r = await crm.sendToContact(c, { channel, subject: `${offer.pct}% off HollaTap Pro, just for you`, body: 'Hi {first_name}, here is a personal offer from HollaTap.', staffId: req.user.id, kind: 'offer', offer });
      if (r.some((x) => x.status === 'sent' || x.status === 'simulated')) told++;
    }
    await crm.log(cid, req.user.id, 'system', `Discount given: ${offer.pct}% until ${offer.ends.toLocaleDateString('en-GB')}`);
  }
  flash(req, 'success', `${given} ${given === 1 ? 'person has' : 'people have'} ${pct}% off Pro for ${days} days.${channel !== 'none' ? ` ${told} told by ${channel === 'both' ? 'SMS and email' : channel.toUpperCase()}.` : ''}`);
  back(req, res, '/admin/pipeline');
});

// Personal discount for one sign-up, sent by SMS and/or email.
router.post('/admin/contacts/:id/offer', need('messages'), async (req, res) => {
  const c = await loadContact(req, res); if (!c) return;
  if (!c.user_id) { flash(req, 'warn', 'Discounts are for HollaTap sign-ups only.'); return back(req, res, `/admin/contacts/${c.id}`); }
  const pct = Math.max(5, Math.min(50, toInt(req.body.pct) || 20));
  const offer = await crm.grantOffer(c.user_id, pct, toInt(req.body.days) || 7, clean(req.body.label, 60) || 'Your special offer');
  if (!offer) { flash(req, 'warn', `${c.name} already pays, so no discount was given.`); return back(req, res, `/admin/contacts/${c.id}`); }
  const channel = ['sms', 'email', 'both', 'none'].includes(req.body.channel) ? req.body.channel : 'both';
  let note = '';
  if (channel !== 'none') {
    const r = await crm.sendToContact(c, { channel, subject: `${offer.pct}% off HollaTap Pro, just for you`, body: 'Hi {first_name}, here is a personal offer from HollaTap.', staffId: req.user.id, kind: 'offer', offer });
    const ok = r.filter((x) => x.status === 'sent' || x.status === 'simulated').map((x) => x.channel.toUpperCase());
    note = ok.length ? ` Sent by ${ok.join(' and ')}.` : ' Not sent: no phone/email, or they have not agreed to offers.';
  }
  await crm.log(c.id, req.user.id, 'system', `Discount given: ${offer.pct}% until ${offer.ends.toLocaleDateString('en-GB')}`);
  flash(req, 'success', `${c.name} has ${offer.pct}% off Pro until ${offer.ends.toLocaleDateString('en-GB')}.${note}`);
  back(req, res, `/admin/contacts/${c.id}`);
});

router.post('/admin/deals', need('pipeline'), async (req, res) => {
  const contactId = Number(req.body.contact_id);
  if (!contactId || !(await db('crm_contacts').where({ id: contactId }).first())) return back(req, res, '/admin/pipeline');
  const product = crm.PRODUCTS.includes(req.body.product) ? req.body.product : crm.PRODUCTS[0];
  await db('crm_deals').insert({
    contact_id: contactId, title: clean(req.body.title, 160) || product, product, value_naira: toInt(req.body.value_naira),
    stage: 'new', expected_month: /^\d{4}-\d{2}$/.test(req.body.expected_month || '') ? req.body.expected_month : null, owner_id: Number(req.body.owner_id) || req.user.id,
  });
  await crm.log(contactId, req.user.id, 'system', `New deal: ${product}${toInt(req.body.value_naira) ? ` worth ${naira(toInt(req.body.value_naira))}` : ''}`);
  flash(req, 'success', 'Deal added.');
  res.redirect(`/admin/contacts/${contactId}`);
});

router.post('/admin/deals/:id', need('pipeline'), async (req, res) => {
  const d = await db('crm_deals').where({ id: Number(req.params.id) }).first();
  if (!d) return back(req, res, '/admin/pipeline');
  const patch = { updated_at: new Date() };
  if (crm.DEAL_STAGES.some((s) => s[0] === req.body.stage)) patch.stage = req.body.stage;
  if (req.body.value_naira !== undefined) patch.value_naira = toInt(req.body.value_naira);
  if (req.body.title) patch.title = clean(req.body.title, 160);
  if (req.body.product && crm.PRODUCTS.includes(req.body.product)) patch.product = req.body.product;
  if (req.body.owner_id !== undefined) patch.owner_id = Number(req.body.owner_id) || null;
  if (req.body.expected_month !== undefined) patch.expected_month = /^\d{4}-\d{2}$/.test(req.body.expected_month) ? req.body.expected_month : null;
  if (req.body.lost_reason !== undefined) patch.lost_reason = crm.LOST_REASONS.includes(req.body.lost_reason) ? req.body.lost_reason : null;
  if (patch.stage && patch.stage !== d.stage) {
    patch.closed_at = ['won', 'lost'].includes(patch.stage) ? new Date() : null;
    await crm.log(d.contact_id, req.user.id, 'stage', `Deal "${d.title}": ${crm.label(crm.DEAL_STAGES, d.stage)} → ${crm.label(crm.DEAL_STAGES, patch.stage)}`, { deal_id: d.id });
    if (patch.stage === 'won') await db('crm_contacts').where({ id: d.contact_id }).update({ stage: 'customer', updated_at: new Date() });
  }
  await db('crm_deals').where({ id: d.id }).update(patch);
  back(req, res, '/admin/pipeline');
});

// Tasks were removed (Dec 2026): follow-ups are run from the Rhinowinks CRM.
router.get('/admin/tasks', (req, res) => res.redirect('/admin'));

// ---------- SMS & email ----------
router.get('/admin/messages', need('messages'), async (req, res) => {
  const seg = crm.segmentFrom(req.query);
  const list = () => signupsOnlyQ(crm.applySegment(db('crm_contacts'), seg));
  const audience = Object.keys(seg).length ? await count(list()) : null;
  const reach = Object.keys(seg).length ? {
    sms: await count(list().whereNotNull('phone')), smsOk: await count(list().where({ sms_ok: true }).whereNotNull('phone')),
    email: await count(list().whereNotNull('email')), emailOk: await count(list().where({ email_ok: true }).whereNotNull('email')),
  } : null;
  page(res, 'messages', 'SMS & Email', {
    section: 'crm', intro: 'Reminders, payment notices, promotions and discounts for HollaTap sign-ups. SMS goes through Termii; email goes from HollaTap. Marketing to people who have not signed up runs from the Rhinowinks CRM.',
    seg, qs: new URLSearchParams(seg).toString(), audience, reach,
    templates: await db('crm_templates').orderBy('name'),
    campaigns: await db('crm_campaigns').orderBy('id', 'desc').limit(30),
    history: await db('crm_messages').leftJoin('crm_contacts', 'crm_messages.contact_id', 'crm_contacts.id').select('crm_messages.*', 'crm_contacts.name as contact_name').orderBy('crm_messages.id', 'desc').limit(60),
    smsEnabled: config.smsEnabled, mailEnabled: config.mailEnabled, industries: INDUSTRIES, staff: await staffList(),
  });
});

router.post('/admin/campaigns', need('bulk'), withFlyer, async (req, res) => {
  if (req.flyerError) { flash(req, 'warn', req.flyerError); return back(req, res, '/admin/messages'); }
  const seg = crm.segmentFrom(JSON.parse(req.body.segment || '{}'));
  const channel = ['sms', 'email', 'both'].includes(req.body.channel) ? req.body.channel : 'sms';
  const body = String(req.body.body || '').trim().slice(0, 2000);
  const name = clean(req.body.name, 160) || `${channel.toUpperCase()} ${new Date().toLocaleDateString('en-GB')}`;
  if (!body) { flash(req, 'warn', 'Write the message first.'); return back(req, res, '/admin/messages'); }
  if (!Object.keys(seg).length && req.body.everyone !== 'yes') { flash(req, 'warn', 'Pick a list with the filters first, or tick "Send to everyone who agreed to messages".'); return back(req, res, '/admin/messages'); }
  const purpose = req.body.purpose === 'service' ? 'service' : 'promo';
  const offerPct = purpose === 'promo' ? Math.max(0, Math.min(50, toInt(req.body.offer_pct))) : 0;
  const offerDays = Math.max(1, Math.min(60, toInt(req.body.offer_days) || 7));
  let image = null;
  try { image = await saveFlyer(req); } catch { flash(req, 'warn', "We couldn't read that picture. Try a JPG or PNG."); return back(req, res, '/admin/messages'); }
  const [cid] = await db('crm_campaigns').insert({ image_id: image ? image.id : null, name, channel, segment_json: JSON.stringify(seg), subject: clean(req.body.subject, 200), body, status: 'sending', created_by: req.user.id, purpose, offer_pct: offerPct, offer_days: offerDays }).returning('id');
  const campaignId = typeof cid === 'object' ? cid.id : cid;
  const people = await signupsOnlyQ(crm.applySegment(db('crm_contacts'), seg)).limit(20000);
  let sent = 0; let failed = 0; let skipped = 0;
  for (const c of people) {
    const offer = offerPct && c.user_id ? await crm.grantOffer(c.user_id, offerPct, offerDays, clean(req.body.offer_label, 60) || name) : null;
    // Reminders and payment notices are service messages; promotions only reach people who agreed to offers.
    const r = await crm.sendToContact(c, { channel, subject: req.body.subject, body, staffId: req.user.id, kind: purpose === 'service' ? 'notice' : 'campaign', campaignId, marketing: purpose === 'promo', offer, image });
    for (const x of r) { if (x.status === 'sent' || x.status === 'simulated') sent++; else if (x.status === 'failed') failed++; else skipped++; }
  }
  await db('crm_campaigns').where({ id: campaignId }).update({ status: 'sent', sent_count: sent, failed_count: failed, sent_at: new Date() });
  await db('audit').insert({ event: 'crm_campaign', user_id: req.user.id, detail: `${name}: ${sent} sent, ${failed} failed, ${skipped} skipped` });
  flash(req, failed ? 'warn' : 'success', `"${name}": ${sent} sent${failed ? `, ${failed} failed` : ''}${skipped ? `, ${skipped} skipped (no consent or no number/email)` : ''}.${!config.smsEnabled && channel !== 'email' ? ' SMS are recorded as tests until the Termii key is added.' : ''}`);
  res.redirect('/admin/messages');
});

router.post('/admin/templates', need('messages'), async (req, res) => {
  const row = { name: clean(req.body.name, 120), channel: ['sms', 'email', 'whatsapp'].includes(req.body.channel) ? req.body.channel : 'sms', subject: clean(req.body.subject, 200) || null, body: String(req.body.body || '').trim().slice(0, 2000) };
  if (!row.name || !row.body) { flash(req, 'warn', 'A template needs a name and a message.'); return back(req, res, '/admin/messages'); }
  if (req.body.id) await db('crm_templates').where({ id: Number(req.body.id) }).update({ ...row, updated_at: new Date() });
  else await db('crm_templates').insert(row);
  flash(req, 'success', 'Template saved.');
  res.redirect('/admin/messages#templates');
});
router.post('/admin/templates/:id/delete', need('bulk'), async (req, res) => {
  await db('crm_templates').where({ id: Number(req.params.id) }).del();
  res.redirect('/admin/messages#templates');
});

// ---------- birthdays and special days ----------
router.get('/admin/occasions', need('occasions'), async (req, res) => {
  const occasions = await db('crm_occasions').orderBy([{ column: 'is_birthday', order: 'desc' }, { column: 'date' }]);
  const imgs = occasions.some((o) => o.image_id) ? await db('mail_images').whereIn('id', occasions.filter((o) => o.image_id).map((o) => o.image_id)).select('id', 'type', 'width') : [];
  occasions.forEach((o) => { const im = imgs.find((x) => x.id === o.image_id); o.flyer = im ? crm.flyerUrl(im) : null; });
  const now = new Date();
  const next30 = [];
  for (let i = 0; i < 30; i++) { const x = addDays(now, i); next30.push(`${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`); }
  const birthdays = await signupsOnlyQ(db('crm_contacts')).whereIn('birthday', next30).select('id', 'name', 'company', 'birthday', 'phone', 'email', 'sms_ok', 'email_ok').limit(200);
  birthdays.sort((a, b) => next30.indexOf(a.birthday) - next30.indexOf(b.birthday));
  page(res, 'occasions', 'Birthdays & special days', {
    section: 'crm', intro: 'Greetings go out at 8am Lagos time on the day, by SMS and email, to sign-ups who agreed to messages. Add a discount and free accounts get a personal offer with their greeting.',
    occasions, birthdays, withBirthday: await count(signupsOnlyQ(db('crm_contacts')).whereNotNull('birthday')), smsEnabled: config.smsEnabled, mailEnabled: config.mailEnabled,
    reminders: crm.REMINDERS, remindersOn: (await crm.getSetting('auto_reminders', 'on')) === 'on',
  });
});
router.post('/admin/occasions', need('occasions'), withFlyer, async (req, res) => {
  if (req.flyerError) { flash(req, 'warn', req.flyerError); return res.redirect('/admin/occasions'); }
  const row = {
    name: clean(req.body.name, 120), date: mmdd(req.body.date), channel: ['sms', 'email', 'both'].includes(req.body.channel) ? req.body.channel : 'sms',
    subject: clean(req.body.subject, 200) || null, body: String(req.body.body || '').trim().slice(0, 1000), auto: req.body.auto === 'on',
    audience: ['all', 'customers', 'leads'].includes(req.body.audience) ? req.body.audience : 'all',
    offer_pct: Math.max(0, Math.min(50, toInt(req.body.offer_pct))), offer_days: Math.max(1, Math.min(60, toInt(req.body.offer_days) || 7)),
  };
  const id = Number(req.body.id);
  const existing = id ? await db('crm_occasions').where({ id }).first() : null;
  if (existing && existing.is_birthday) row.date = null;
  try { const img = await saveFlyer(req); if (img) row.image_id = img.id; } catch { flash(req, 'warn', "We couldn't read that picture. Try a JPG or PNG."); return res.redirect('/admin/occasions'); }
  if (req.body.remove_flyer === 'on' && !req.file) row.image_id = null;
  if (!row.body || (!existing && (!row.name || !row.date))) { flash(req, 'warn', 'A special day needs a name, a date and a message.'); return res.redirect('/admin/occasions'); }
  if (existing) await db('crm_occasions').where({ id }).update({ ...row, name: row.name || existing.name, updated_at: new Date() });
  else await db('crm_occasions').insert(row);
  flash(req, 'success', 'Saved.');
  res.redirect('/admin/occasions');
});
router.post('/admin/reminders', need('occasions'), async (req, res) => {
  await crm.setSetting('auto_reminders', req.body.on === 'on' ? 'on' : 'off');
  flash(req, 'success', req.body.on === 'on' ? 'Automatic reminders are on.' : 'Automatic reminders are off.');
  res.redirect('/admin/occasions#reminders');
});
router.post('/admin/occasions/:id/delete', need('bulk'), async (req, res) => {
  await db('crm_occasions').where({ id: Number(req.params.id), is_birthday: false }).del();
  res.redirect('/admin/occasions');
});

// ---------- enquiries (raw form submissions) ----------
router.get('/admin/enquiries', need('enquiries'), async (req, res) => {
  await crm.syncAll().catch(() => {});
  const rows = await db('enquiries').leftJoin('crm_contacts', 'crm_contacts.enquiry_id', 'enquiries.id').select('enquiries.*', 'crm_contacts.id as contact_id').orderBy('enquiries.id', 'desc').limit(300);
  page(res, 'enquiries', 'Enquiries', { section: 'crm', intro: `Every "Talk to us" and Enterprise form. Reply by SMS or email right here. Each new enquiry is also texted to ${config.enquiryAlertPhone} so someone can respond within 5 minutes.`, rows, templates: await db('crm_templates').orderBy('name') });
});

// ---------- money ----------
router.get('/admin/revenue', need('money'), async (req, res) => {
  const pays = await db('payments').where({ status: 'success' }).select('amount_naira', 'kind', 'paid_at', 'is_demo');
  const months = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('en-GB', { month: 'short' }), total: 0 }); }
  const byKind = {};
  let thisMonth = 0; let thisYear = 0; let all = 0;
  for (const p of pays) {
    const t = new Date(p.paid_at || now);
    const key = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
    const m = months.find((x) => x.key === key); if (m) m.total += p.amount_naira;
    byKind[p.kind] = (byKind[p.kind] || 0) + p.amount_naira;
    all += p.amount_naira;
    if (t.getFullYear() === now.getFullYear()) thisYear += p.amount_naira;
    if (key === months[11].key) thisMonth += p.amount_naira;
  }
  const deals = await db('crm_deals').where({ stage: 'won' }).select('product').sum({ v: 'value_naira' }).count({ n: '*' }).groupBy('product');
  const forecast = await db('crm_deals').whereNotIn('stage', ['won', 'lost']).whereNotNull('expected_month').select('expected_month').sum({ v: 'value_naira' }).groupBy('expected_month').orderBy('expected_month');
  page(res, 'revenue', 'Revenue', {
    section: 'biz', intro: 'Money received through Paystack, plus deals won and expected.', months, byKind, thisMonth, thisYear, all, deals, forecast,
    founding: await foundingAvailable(),
  });
});

router.get('/admin/renewals', need('money'), async (req, res) => {
  const now = new Date();
  const withContact = async (rows) => {
    const ids = rows.map((u) => u.id);
    const map = ids.length ? Object.fromEntries((await db('crm_contacts').whereIn('user_id', ids).select('id', 'user_id', 'phone')).map((c) => [c.user_id, c])) : {};
    return rows.map((u) => ({ ...u, contact: map[u.id] }));
  };
  page(res, 'renewals', 'Renewals & trials', {
    section: 'biz', intro: 'Who renews soon, who did not renew, and which trials need a nudge.',
    r30: await withContact(await db('users').whereIn('plan', ['pro', 'team']).whereBetween('plan_expires_at', [now, addDays(now, 30)]).orderBy('plan_expires_at')),
    r90: await withContact(await db('users').whereIn('plan', ['pro', 'team']).whereBetween('plan_expires_at', [addDays(now, 30), addDays(now, 90)]).orderBy('plan_expires_at')),
    lapsed: await withContact(await db('users').whereIn('plan', ['pro', 'team']).whereBetween('plan_expires_at', [addDays(now, -60), now]).orderBy('plan_expires_at', 'desc')),
    trials: await withContact(await db('users').where('trial_ends_at', '>', now).where((w) => w.whereNull('plan_expires_at').orWhere('plan_expires_at', '<', now)).orderBy('trial_ends_at').limit(300)),
    converted: await count(db('users').whereNotNull('trial_ends_at').whereIn('plan', ['pro', 'team'])),
    endedUnpaid: await count(db('users').where('trial_ends_at', '<', now).where((w) => w.where('plan', 'free').orWhereNull('plan_expires_at'))),
  });
});

router.get('/admin/payments', need('money'), async (req, res) => {
  const payments = await db('payments').leftJoin('users', 'payments.user_id', 'users.id').select('payments.*', 'users.email').orderBy('payments.id', 'desc').limit(500);
  page(res, 'payments', 'Payments', { section: 'biz', intro: 'Every Paystack payment. Pending ones were started but not finished.', payments });
});

// ---------- NFC orders ----------
const NFC_STAGES = [['new', 'Paid / new'], ['printing', 'Printing & programming'], ['ready', 'Ready'], ['dispatched', 'Out for delivery'], ['delivered', 'Delivered']];
router.get('/admin/nfc', need('nfc'), async (req, res) => {
  const orders = await db('nfc_orders').leftJoin('users', 'nfc_orders.user_id', 'users.id').leftJoin('teams', 'nfc_orders.team_id', 'teams.id').select('nfc_orders.*', 'users.email', 'teams.name as team_name').orderBy('nfc_orders.id', 'desc').limit(500);
  const batches = await db('nfc_tags').select('batch').count({ total: '*' }).count({ claimed: 'card_id' }).groupBy('batch').orderBy('batch', 'desc');
  page(res, 'nfc', 'NFC card orders', { section: 'biz', intro: 'Move each order along as it is printed, packed and delivered. The customer gets an email at each step.', orders, batches, stages: NFC_STAGES });
});
router.post('/admin/nfc/orders/:id', need('nfc'), async (req, res) => {
  const o = await db('nfc_orders').where({ id: Number(req.params.id) }).first();
  const status = NFC_STAGES.some((s) => s[0] === req.body.status) ? req.body.status : null;
  if (o && status && status !== o.status) {
    await db('nfc_orders').where({ id: o.id }).update({ status, notes: clean(req.body.notes, 500) || o.notes, updated_at: new Date() });
    const u = await db('users').where({ id: o.user_id }).first();
    const text = { printing: 'is being printed and programmed', ready: 'is ready and will be sent out shortly', dispatched: 'is on its way to you', delivered: 'has been delivered' }[status];
    if (u && text && !o.is_demo) {
      await mailer.send({ to: u.email, subject: `Your HollaTap card ${text}`, title: 'Your HollaTap tap card', html: `<p>Your order of ${o.quantity} HollaTap card${o.quantity > 1 ? 's' : ''} ${text}.</p>${status === 'delivered' ? `<p>Tap it on the back of any phone to test it, then link it to your card from your <a href="${config.baseUrl}/dashboard" style="color:#C2410C">dashboard</a>.</p>` : ''}`, text: `Your HollaTap card ${text}.` }).catch(() => {});
    }
    const cc = u ? await db('crm_contacts').where({ user_id: u.id }).first() : null;
    if (cc) await crm.log(cc.id, req.user.id, 'system', `NFC order #${o.id}: ${crm.label(NFC_STAGES, status)}`);
  } else if (o && req.body.notes !== undefined) {
    await db('nfc_orders').where({ id: o.id }).update({ notes: clean(req.body.notes, 500), updated_at: new Date() });
  }
  back(req, res, '/admin/nfc');
});
router.get('/admin/nfc/orders/:id/label', need('nfc'), async (req, res) => {
  const o = await db('nfc_orders').leftJoin('users', 'nfc_orders.user_id', 'users.id').where('nfc_orders.id', Number(req.params.id)).select('nfc_orders.*', 'users.email').first();
  if (!o) return res.sendStatus(404);
  res.render('portal/nfc-label', { o, title: `Delivery note #${o.id}` });
});
router.post('/admin/nfc/batch', need('settings'), async (req, res) => {
  const qty = Math.max(1, Math.min(10000, parseInt(req.body.qty, 10) || 0));
  const batch = clean(req.body.batch, 40) || `B${new Date().toISOString().slice(0, 10)}`;
  const rows = []; const seen = new Set();
  while (rows.length < qty) { const code = randomCode(7); if (seen.has(code)) continue; seen.add(code); rows.push({ code, batch }); }
  for (let i = 0; i < rows.length; i += 500) await db('nfc_tags').insert(rows.slice(i, i + 500)).onConflict('code').ignore();
  res.redirect(`/admin/nfc/batch/${encodeURIComponent(batch)}.csv`);
});
router.get('/admin/nfc/batch/:batch.csv', need('nfc'), async (req, res) => {
  const tags = await db('nfc_tags').where({ batch: req.params.batch }).orderBy('id');
  const lines = ['serial,url'].concat(tags.map((t) => `${t.code},${config.baseUrl}/t/${t.code}`));
  res.setHeader('Content-Disposition', `attachment; filename="hollatap-nfc-${req.params.batch}.csv"`);
  res.type('text/csv').send(lines.join('\r\n'));
});

// ---------- affiliates ----------
router.get('/admin/affiliates', need('affiliates'), async (req, res) => {
  const affs = await db('users').where({ is_affiliate: true }).select('id', 'email', 'name', 'ref_code', 'affiliate_bank', 'created_at');
  const stats = [];
  for (const a of affs) {
    const referred = await count(db('users').where({ referred_by: a.id }));
    const paidRef = await count(db('users').where({ referred_by: a.id }).whereIn('plan', ['pro', 'team']));
    const c = await db('commissions').where({ affiliate_id: a.id }).select('status').sum({ s: 'amount_naira' }).groupBy('status');
    const by = Object.fromEntries(c.map((x) => [x.status, Number(x.s || 0)]));
    stats.push({ ...a, referred, paidRef, pending: by.pending || 0, payable: by.payable || 0, paid: by.paid || 0 });
  }
  stats.sort((x, y) => y.paidRef - x.paidRef || y.referred - x.referred);
  const payouts = await db('commissions').leftJoin('users', 'commissions.affiliate_id', 'users.id').where('commissions.status', 'payable')
    .select('commissions.affiliate_id', 'users.email', 'users.affiliate_bank').sum({ total: 'commissions.amount_naira' }).count({ n: '*' }).groupBy('commissions.affiliate_id', 'users.email', 'users.affiliate_bank');
  const rows = await db('commissions').leftJoin('users', 'commissions.affiliate_id', 'users.id').select('commissions.*', 'users.email').orderBy('commissions.id', 'desc').limit(300);
  page(res, 'affiliates', 'Affiliates & payouts', { section: 'biz', intro: 'Referrals, commission owed and payouts. Commission becomes payable after the 30-day refund window.', stats, payouts, rows, minPayout: config.pricing.minPayout });
});
router.post('/admin/affiliates/:id/payout', need('affiliates'), async (req, res) => {
  const id = Number(req.params.id);
  const total = await sum(db('commissions').where({ affiliate_id: id, status: 'payable' }), 'amount_naira');
  if (total < config.pricing.minPayout) { flash(req, 'warn', `Below the ${naira(config.pricing.minPayout)} minimum payout.`); return res.redirect('/admin/affiliates'); }
  await db('commissions').where({ affiliate_id: id, status: 'payable' }).update({ status: 'paid', paid_at: new Date(), updated_at: new Date() });
  await db('audit').insert({ event: 'affiliate_payout', user_id: req.user.id, detail: `affiliate ${id} ${naira(total)}` });
  flash(req, 'success', `${naira(total)} marked as paid. Make the bank transfer if you haven't yet.`);
  res.redirect('/admin/affiliates');
});
router.post('/admin/commissions/:id/void', need('affiliates'), async (req, res) => {
  await db('commissions').where({ id: Number(req.params.id) }).whereIn('status', ['pending', 'payable']).update({ status: 'void', updated_at: new Date() });
  res.redirect('/admin/affiliates');
});

// ---------- accounts and promos (owner) ----------
router.get('/admin/users', need('users'), async (req, res) => {
  const q = clean(req.query.q, 120);
  let query = db('users').leftJoin('crm_contacts', 'users.id', 'crm_contacts.user_id').select('users.*', 'crm_contacts.id as contact_id').orderBy('users.id', 'desc').limit(300);
  if (q) query = query.where('users.email', 'like', `%${q.toLowerCase()}%`);
  page(res, 'users', 'All accounts', { section: 'biz', intro: 'Every HollaTap account. Open one to see its CRM record.', users: await query, q });
});
router.get('/admin/promos', need('promos'), async (req, res) => {
  page(res, 'promos', 'Card promotions', { section: 'biz', intro: 'The Rhinowinks offers shown to card owners, by industry.', promos: await db('promos').orderBy('id'), industries: INDUSTRIES, error: null });
});
router.post('/admin/promos', need('promos'), async (req, res) => {
  const row = {
    title: clean(req.body.title, 120), body: clean(req.body.body, 300), cta: clean(req.body.cta, 40) || 'Learn more', url: cleanUrl(req.body.url),
    industry: INDUSTRIES.includes(req.body.industry) ? req.body.industry : null, slot: ['any', 'created', 'dashboard'].includes(req.body.slot) ? req.body.slot : 'any', active: req.body.active === 'on',
  };
  if (!row.title || !row.url) { flash(req, 'warn', 'Title and a valid link are required.'); return res.redirect('/admin/promos'); }
  if (req.body.id) await db('promos').where({ id: req.body.id }).update({ ...row, updated_at: new Date() });
  else await db('promos').insert(row);
  res.redirect('/admin/promos');
});
router.post('/admin/promos/:id/delete', need('promos'), async (req, res) => {
  await db('promos').where({ id: req.params.id }).del();
  res.redirect('/admin/promos');
});

// ---------- partner packages (private, priced by hand; never on the public site) ----------
const partnersLib = require('../lib/partners');
const partnerRow = (b) => {
  const price = toInt(b.price);
  return {
    partner_name: clean(b.partner_name, 160),
    partner_type: partnersLib.TYPES.some((t) => t[0] === b.partner_type) ? b.partner_type : 'company',
    contact_name: clean(b.contact_name, 120) || null,
    contact_email: cleanEmail(b.contact_email) || null,
    contact_phone: clean(b.contact_phone, 40) || null,
    seats: Math.min(5000, Math.max(1, toInt(b.seats) || 1)),
    price_naira: price,
    term_months: Math.min(60, Math.max(1, toInt(b.term_months) || 12)),
    free_nfc: Math.min(5000, toInt(b.free_nfc)),
    co_brand_label: clean(b.co_brand_label, 80) || null,
    notes: clean(b.notes, 2000) || null,
    offer_expires_at: toInt(b.offer_days) ? addDays(new Date(), toInt(b.offer_days)) : null,
  };
};
const partnerLink = (d) => `${config.baseUrl}/partner/${d.token}`;

router.get('/admin/partners', need('partners'), async (req, res) => {
  const deals = await db('partner_deals').orderBy('id', 'desc').limit(500);
  const teams = deals.some((d) => d.team_id) ? await db('teams').whereIn('id', deals.filter((d) => d.team_id).map((d) => d.team_id)) : [];
  const members = teams.length ? await db('users').whereIn('team_id', teams.map((t) => t.id)).select('team_id').count({ n: '*' }).groupBy('team_id') : [];
  deals.forEach((d) => {
    d.team = teams.find((t) => t.id === d.team_id) || null;
    d.used = Number((members.find((m) => m.team_id === d.team_id) || {}).n || 0);
    d.link = partnerLink(d);
    d.open = partnersLib.offerOpen(d);
  });
  const edit = req.query.edit ? deals.find((d) => String(d.id) === String(req.query.edit) && d.status === 'offered') : null;
  page(res, 'partners', 'Partner packages', {
    section: 'biz',
    intro: 'Company packages for influencers, brands and partner companies, at a price you set (₦0 for free). Not shown on the website: each partner gets a private link.',
    deals, edit, types: partnersLib.TYPES, typeLabel: partnersLib.typeLabel,
    totals: { active: deals.filter((d) => d.status === 'active').length, waiting: deals.filter((d) => d.status === 'offered' || d.status === 'accepted').length, value: deals.filter((d) => d.status === 'active').reduce((a, d) => a + d.price_naira, 0) },
  });
});

router.post('/admin/partners', need('partners'), async (req, res) => {
  const row = partnerRow(req.body);
  if (!row.partner_name) { flash(req, 'warn', 'Enter the partner name.'); return res.redirect('/admin/partners'); }
  if (row.price_naira > 0 && row.price_naira < 100) { flash(req, 'warn', 'Set the price to ₦0 (free) or at least ₦100: Paystack cannot take less.'); return res.redirect('/admin/partners'); }
  if (req.body.id) {
    const d = await db('partner_deals').where({ id: req.body.id }).first();
    if (!d || d.status !== 'offered') { flash(req, 'warn', 'Only offers nobody has accepted yet can be changed. Make a new one instead.'); return res.redirect('/admin/partners'); }
    if (!toInt(req.body.offer_days)) row.offer_expires_at = d.offer_expires_at;
    await db('partner_deals').where({ id: d.id }).update({ ...row, updated_at: new Date() });
    await db('audit').insert({ event: 'partner_edit', user_id: req.user.id, detail: `${row.partner_name} (deal ${d.id}) ₦${row.price_naira}` });
    flash(req, 'success', `Saved. The same link still works for ${row.partner_name}.`);
    return res.redirect('/admin/partners');
  }
  const token = require('crypto').randomBytes(18).toString('base64url');
  const [created] = await db('partner_deals').insert({ ...row, token, created_by: req.user.id }).returning('id');
  const id = typeof created === 'object' ? created.id : created;
  await db('audit').insert({ event: 'partner_new', user_id: req.user.id, detail: `${row.partner_name} (deal ${id}) ₦${row.price_naira}, ${row.seats} seats` });
  flash(req, 'success', `Partner package made for ${row.partner_name}. Copy the link below and send it to them.`);
  res.redirect('/admin/partners');
});

router.post('/admin/partners/:id/email', need('partners'), async (req, res) => {
  const d = await db('partner_deals').where({ id: req.params.id }).first();
  if (!d || !d.contact_email || !partnersLib.offerOpen(d)) { flash(req, 'warn', 'Add a contact email, and make sure the offer is still open.'); return res.redirect('/admin/partners'); }
  const price = d.price_naira > 0 ? naira(d.price_naira) : 'free';
  await mailer.send({
    to: d.contact_email,
    subject: `Your HollaTap partner package, ${d.partner_name}`,
    title: 'Your partner package',
    html: `<p>Hello${d.contact_name ? ' ' + d.contact_name.split(' ')[0] : ''},</p><p>We've set up a HollaTap company card package for <b>${d.partner_name}</b>: digital business cards for up to ${d.seats} ${d.seats === 1 ? 'person' : 'staff'}, in your own design, for ${d.term_months} month${d.term_months === 1 ? '' : 's'}${d.free_nfc ? `, with ${d.free_nfc} NFC tap card${d.free_nfc === 1 ? '' : 's'}` : ''}. Price: <b>${price}</b>.</p><p><a href="${partnerLink(d)}" style="color:#C2410C;font-weight:700">See your package and accept it</a></p><p>Any questions, just reply to this email.</p>`,
    text: `Your HollaTap partner package for ${d.partner_name} (${price}): ${partnerLink(d)}`,
  });
  await db('audit').insert({ event: 'partner_email', user_id: req.user.id, detail: `${d.partner_name} (deal ${d.id}) to ${d.contact_email}` });
  flash(req, 'success', `Offer emailed to ${d.contact_email}.`);
  res.redirect('/admin/partners');
});

// For partners who paid by bank transfer or cash, or a free package someone accepted while it was priced.
router.post('/admin/partners/:id/activate', need('partners'), async (req, res) => {
  const d = await db('partner_deals').where({ id: req.params.id }).first();
  if (!d || d.status !== 'accepted') { flash(req, 'warn', 'The partner must accept the offer first, so their team exists.'); return res.redirect('/admin/partners'); }
  await db.transaction((trx) => partnersLib.activate(trx, d, { how: 'marked paid', userId: d.accepted_by }));
  await db('audit').insert({ event: 'partner_marked_paid', user_id: req.user.id, detail: `${d.partner_name} (deal ${d.id})` });
  flash(req, 'success', `${d.partner_name} is active.`);
  res.redirect('/admin/partners');
});

router.post('/admin/partners/:id/cancel', need('partners'), async (req, res) => {
  const d = await db('partner_deals').where({ id: req.params.id }).first();
  if (!d || d.status === 'active') { flash(req, 'warn', 'An active package cannot be cancelled here. It ends on its own on the end date.'); return res.redirect('/admin/partners'); }
  await db('partner_deals').where({ id: d.id }).update({ status: 'cancelled', updated_at: new Date() });
  await db('audit').insert({ event: 'partner_cancel', user_id: req.user.id, detail: `${d.partner_name} (deal ${d.id})` });
  flash(req, 'success', 'Offer cancelled. The link no longer works.');
  res.redirect('/admin/partners');
});

// ---------- reports ----------
router.get('/admin/reports', need('reports'), async (req, res) => {
  const d = days(req);
  const since = new Date(Date.now() - d * 864e5);
  const users = await count(db('users').where('created_at', '>=', since));
  const withCard = await count(db('users').where('created_at', '>=', since).whereIn('id', db('cards').select('user_id')));
  const paid = await count(db('users').where('created_at', '>=', since).whereIn('id', db('payments').where({ status: 'success' }).select('user_id')));
  const group = async (col) => db('crm_contacts').where('created_at', '>=', since).select(col).count({ n: '*' }).groupBy(col).orderBy('n', 'desc').limit(12);
  const staff = await staffList();
  const perStaff = [];
  for (const s of staff) {
    perStaff.push({
      name: staffName(s),
      activities: await count(db('crm_activities').where({ staff_id: s.id }).where('created_at', '>=', since).whereNotIn('type', ['system', 'stage'])),
      contacts: await count(db('crm_contacts').where({ owner_id: s.id })),
      won: await count(db('crm_deals').where({ owner_id: s.id, stage: 'won' }).where('closed_at', '>=', since)),
      wonValue: await sum(db('crm_deals').where({ owner_id: s.id, stage: 'won' }).where('closed_at', '>=', since), 'value_naira'),
    });
  }
  const lost = await db('crm_deals').where({ stage: 'lost' }).where('closed_at', '>=', since).select('lost_reason').count({ n: '*' }).groupBy('lost_reason').orderBy('n', 'desc');
  page(res, 'reports', 'Reports', {
    section: 'biz', intro: 'Where people come from, where they drop off, and how the team is doing.', d,
    funnel: [['Signed up', users], ['Made a card', withCard], ['Paid', paid]],
    bySource: await group('source'), byIndustry: await group('industry'), byCity: await group('city'), perStaff, lost,
  });
});

// ---------- growth metrics ----------
const metricsLib = require('../lib/metrics');
const REAL_USERS = (q) => q.whereNot('users.email', 'like', '%@example.com');
function monthsBack(n) {
  const out = []; const d = new Date(); d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0);
  for (let i = 0; i < n; i++) {
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    out.push({ key: start.toISOString().slice(0, 7), start, end, label: start.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) });
  }
  return out;
}
const ev = (kinds, m, srcLike) => {
  const q = db('card_events').whereIn('kind', [].concat(kinds)).where('created_at', '>=', m.start).where('created_at', '<', m.end);
  if (srcLike) q.where('src', 'like', `${srcLike}%`);
  return count(q);
};
const SHARE_KINDS = ['share_whatsapp', 'share_link', 'share_signature', 'qr_png', 'qr_svg'];
const CLICK_KINDS = ['click_call', 'click_email', 'click_website', 'click_map', 'click_whatsapp', 'click_link'];
async function monthRow(m) {
  const pv = await db('site_daily').where('day', 'like', `${m.key}%`).sum({ s: 'views' }).first();
  const vis = await db('site_visitors').where({ month: m.key }).countDistinct({ n: 'hash' }).first();
  return {
    month: m.key, label: m.label,
    signups: await count(REAL_USERS(db('users')).where('created_at', '>=', m.start).where('created_at', '<', m.end)),
    cards: await count(db('cards').where('created_at', '>=', m.start).where('created_at', '<', m.end)),
    views: await ev('view', m), qr: await ev('view', m, 'qr'), nfc: await ev('view', m, 'nfc'),
    saves: await ev('save', m),
    leads: await count(db('leads').where('created_at', '>=', m.start).where('created_at', '<', m.end)),
    shares: await ev(SHARE_KINDS, m),
    updates: await ev('update', m),
    clicks: await ev(CLICK_KINDS, m),
    paid: await count(db('payments').where({ status: 'success', is_demo: false }).where('paid_at', '>=', m.start).where('paid_at', '<', m.end)),
    pageviews: Number((pv && pv.s) || 0), visitors: Number((vis && vis.n) || 0),
  };
}
const METRIC_COLS = [['signups', 'Sign-ups'], ['cards', 'Cards made'], ['views', 'Card views'], ['qr', 'of which QR scans'], ['nfc', 'of which NFC taps'], ['saves', 'Contacts saved'], ['leads', 'Details shared with card holders'], ['shares', 'Cards shared by owners'], ['updates', 'Card updates'], ['clicks', 'Button taps on cards'], ['paid', 'Payments'], ['pageviews', 'Website page views'], ['visitors', 'Website visitors']];

router.get('/admin/metrics', need('reports'), async (req, res) => {
  const months = monthsBack(12);
  const rows = [];
  for (const m of months) rows.push(await monthRow(m));
  const thisMonth = months[0].key;
  const users = await count(REAL_USERS(db('users')));
  const withCard = await count(REAL_USERS(db('users')).whereIn('id', db('cards').select('user_id')));
  const payers = await count(REAL_USERS(db('users')).whereIn('id', db('payments').where({ status: 'success', is_demo: false }).select('user_id')));
  const totals = await db('cards').sum({ v: 'views', s: 'saves' }).first();
  const shareBreak = await db('card_events').whereIn('kind', SHARE_KINDS).select('kind').count({ n: '*' }).groupBy('kind');
  const clickBreak = await db('card_events').whereIn('kind', CLICK_KINDS).select('kind').count({ n: '*' }).groupBy('kind');
  const viewSrc = await db('card_events').where({ kind: 'view' }).select('src').count({ n: '*' }).groupBy('src');
  const signupSources = await REAL_USERS(db('users')).select('signup_source').count({ n: '*' }).groupBy('signup_source').orderBy('n', 'desc').limit(15);
  const trafficSources = await db('site_sources').where('day', 'like', `${thisMonth}%`).select('source').sum({ n: 'views' }).groupBy('source').orderBy('n', 'desc').limit(15);
  const topPages = await db('site_daily').where('day', 'like', `${thisMonth}%`).select('path').sum({ n: 'views' }).groupBy('path').orderBy('n', 'desc').limit(15);
  const byIndustry = await REAL_USERS(db('users')).select('industry').count({ n: '*' }).groupBy('industry').orderBy('n', 'desc').limit(12);
  const content = await metricsLib.contentStats();
  const allTime = {
    users, withCard, payers, cards: content.cards,
    views: Number(totals.v || 0), saves: Number(totals.s || 0),
    leads: await count(db('leads')),
    shares: await count(db('card_events').whereIn('kind', SHARE_KINDS)),
    updates: await count(db('card_events').where({ kind: 'update' })),
    nfcLinked: await count(db('nfc_tags').whereNotNull('card_id')),
    pageviews: Number(((await db('site_daily').sum({ s: 'views' }).first()) || {}).s || 0),
  };
  const since = await db('card_events').min({ d: 'created_at' }).first();
  page(res, 'metrics', 'Growth metrics', {
    section: 'biz', intro: 'Everything we can count about HollaTap, month by month. Use these numbers in adverts and posts.',
    rows, METRIC_COLS, allTime, content, shareBreak, clickBreak, viewSrc, signupSources, trafficSources, topPages, byIndustry, trackingSince: since && since.d,
  });
});

// ---------- investor dashboard ----------
const inv = require('../lib/investor');
router.get('/admin/investors', need('reports'), async (req, res) => {
  const range = [30, 60, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 60;
  const [progress, ser, loop, fun, coh, rev, econ, rel] = await Promise.all([
    inv.progress(), inv.series(range), inv.viralLoop(30), inv.funnel(30), inv.cohorts(6), inv.revenue(), inv.unitEconomics(6), inv.reliability(30),
  ]);
  page(res, 'investors', 'Investor dashboard', {
    section: 'biz', intro: 'The numbers that show HollaTap is growing on its own: users against target, the viral loop, activation, retention, revenue and costs. Saved every night; today is live.',
    progress, ser, range, loop, fun, coh, rev, econ, rel, COST_CATEGORIES: inv.COST_CATEGORIES, MARKETING: inv.MARKETING, smsUnitCost: config.smsUnitCost,
    actions: [{ href: '/admin/investors.csv', label: 'Download daily CSV' }],
  });
});
router.get('/admin/investors.csv', need('reports'), async (req, res) => {
  await inv.rollup();
  const rows = (await db('metrics_daily').orderBy('day')).map((r) => ({ day: r.day, ...JSON.parse(r.data) }));
  const cols = ['signups', 'viral', 'viaCard', 'users', 'cardsCreated', 'cardViews', 'activeCards', 'ctaClicks', 'shares', 'saves', 'leads', 'newPaid', 'revenue', 'mrr', 'paying', 'churned', 'nfcOrders', 'visitors'];
  const notes = await db('metric_notes').orderBy('day');
  const lines = [['day', ...cols, 'notes'], ...rows.map((r) => [r.day, ...cols.map((c) => r[c] ?? ''), notes.filter((x) => x.day === r.day).map((x) => x.note).join('; ')])].map((l) => l.map(csvCell).join(','));
  await db('audit').insert({ event: 'investor_export', user_id: req.user.id, detail: '' });
  res.setHeader('Content-Disposition', `attachment; filename="hollatap-daily-${inv.lagosDay()}.csv"`);
  res.type('text/csv').send(lines.join('\n'));
});
router.post('/admin/investors/note', need('reports'), async (req, res) => {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(req.body.day || '') ? req.body.day : inv.lagosDay();
  const note = clean(req.body.note, 200);
  if (note) await db('metric_notes').insert({ day, note, created_by: req.user.id });
  flash(req, 'success', note ? 'Promotion noted on the chart.' : 'Write what happened first.');
  res.redirect('/admin/investors#daily');
});
router.post('/admin/investors/note/:id/delete', need('reports'), async (req, res) => {
  await db('metric_notes').where({ id: Number(req.params.id) }).del();
  res.redirect('/admin/investors#daily');
});
router.post('/admin/investors/cost', need('money'), async (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.body.month || '') ? req.body.month : inv.lagosDay().slice(0, 7);
  const category = inv.COST_CATEGORIES.some((c) => c[0] === req.body.category) ? req.body.category : 'other';
  const amount = toInt(req.body.amount);
  if (amount > 0) await db('costs').insert({ month, category, amount_naira: amount, note: clean(req.body.note, 200), created_by: req.user.id });
  flash(req, amount > 0 ? 'success' : 'warn', amount > 0 ? 'Cost added.' : 'Enter an amount.');
  res.redirect('/admin/investors#costs');
});
router.post('/admin/investors/cost/:id/delete', need('money'), async (req, res) => {
  await db('costs').where({ id: Number(req.params.id) }).del();
  res.redirect('/admin/investors#costs');
});

router.get('/admin/metrics.csv', need('reports'), async (req, res) => {
  const rows = [];
  for (const m of monthsBack(12)) rows.push(await monthRow(m));
  const head = ['Month', ...METRIC_COLS.map(([, l]) => l)];
  const lines = [head, ...rows.map((r) => [r.month, ...METRIC_COLS.map(([k]) => r[k])])].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
  await db('audit').insert({ event: 'metrics_export', user_id: req.user.id, detail: '' });
  res.setHeader('Content-Disposition', `attachment; filename="hollatap-metrics-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.type('text/csv').send(lines.join('\n'));
});

// ---------- staff ----------
// Email staff their personal referral links. Sign-ups and sales through a staff link are tracked as KPIs
// (Referrals page); staff links earn no automatic commission or credit.
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const refLink = (u) => `${config.baseUrl}/?ref=${u.ref_code}`;
function staffLinkEmail(u) {
  const link = refLink(u);
  const first = String(u.name || '').trim().split(/\s+/)[0] || 'there';
  return {
    to: u.email,
    subject: 'Your HollaTap referral link',
    title: 'Your HollaTap referral link',
    html: `<p>Hi ${esc(first)},</p>
<p>Here is your personal HollaTap link. Every sign-up and sale that comes through it is recorded against your name.</p>
<p style="font-size:16px"><b>Your link:</b> <a href="${link}" style="color:#C2410C">${link}</a></p>
<p><b>How to use it</b></p>
<ul>
<li>Send it on WhatsApp to every prospect and customer you talk to</li>
<li>Put it in your WhatsApp status, your email signature and your social media bio</li>
<li>When you help someone sign up, ask them to open your link first, so the sign-up is counted for you</li>
</ul>
<p>People who sign up through your link also get ${config.pricing.friendDiscountPct}% off their first payment.</p>
<p>You can see your numbers in the Team Portal under Referrals.</p>`,
  };
}
router.post('/admin/staff/referral-links', need('staff'), async (req, res) => {
  if (crm.roleOf(req.user) !== 'owner') return res.status(403).render('portal/denied', { title: 'Not for your role', section: '' });
  const ids = [].concat(req.body.ids || []).map(Number).filter(Boolean);
  if (!ids.length) { flash(req, 'warn', 'Tick the staff you want to email.'); return res.redirect('/admin/staff#links'); }
  const staff = (await staffList()).filter((s) => ids.includes(s.id));
  let sent = 0; const failed = [];
  for (const u of staff) {
    try { await mailer.send(staffLinkEmail(u)); sent++; } catch (e) { failed.push(u.email); }
    await db('audit').insert({ event: 'staff_link_sent', user_id: req.user.id, detail: u.email });
  }
  flash(req, failed.length ? 'warn' : 'success', `Emailed ${sent} of ${staff.length} staff their referral link.${failed.length ? ' Could not email: ' + failed.join(', ') + '.' : ''}`);
  res.redirect('/admin/staff#links');
});

// ---------- referrals: who brought whom ----------
const PERIODS = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 365: 'Last 12 months', 0: 'All time' };
router.get('/admin/referrals', need('referrals'), async (req, res) => {
  const days = Object.prototype.hasOwnProperty.call(PERIODS, req.query.days) ? Number(req.query.days) : 30;
  const since = days ? new Date(Date.now() - days * 864e5) : new Date(0);
  const role = crm.roleOf(req.user);
  const q = (clean(req.query.q, 120) || '').toLowerCase();
  const kpis = async (u) => {
    const referred = db('users').where({ referred_by: u.id });
    const signups = await count(referred.clone().where('created_at', '>=', since));
    const withCard = await count(referred.clone().where('created_at', '>=', since).whereIn('id', db('cards').select('user_id')));
    const pays = await db('payments').where({ status: 'success', is_demo: false }).where('paid_at', '>=', since).whereIn('user_id', db('users').where({ referred_by: u.id }).select('id')).select('user_id', 'amount_naira', 'credit_used', 'kind');
    const payers = new Set(pays.map((p) => p.user_id)).size;
    const revenue = pays.reduce((a, p) => a + p.amount_naira + (p.credit_used || 0), 0);
    const nfc = pays.filter((p) => String(p.kind).startsWith('nfc')).length;
    const total = await count(db('users').where({ referred_by: u.id }));
    return { id: u.id, name: u.name, email: u.email, role: crm.roleOf(u) || 'customer', link: refLink(u), signups, withCard, payers, revenue, nfc, total, credit: u.credit_naira || 0, affiliate: !!u.is_affiliate };
  };
  const staffRows = [];
  for (const u of await staffList()) if (role === 'owner' || u.id === req.user.id) staffRows.push(await kpis(u));
  staffRows.sort((a, b) => b.signups - a.signups || b.revenue - a.revenue);
  let publicRows = [], recent = [], found = null;
  if (role === 'owner') {
    const staffIds = staffRows.map((s) => s.id);
    const top = await db('users').whereNotNull('referred_by').whereNotIn('referred_by', staffIds.length ? staffIds : [0]).select('referred_by').count({ n: '*' }).groupBy('referred_by').orderBy('n', 'desc').limit(50);
    for (const t of top) { const u = await db('users').where({ id: t.referred_by }).first(); if (u) publicRows.push(await kpis(u)); }
    recent = await db('users as u').join('users as r', 'r.id', 'u.referred_by').select('u.id', 'u.email', 'u.created_at', 'u.plan', 'r.email as by_email', 'r.name as by_name', 'r.staff_role as by_staff', 'r.is_admin as by_admin').orderBy('u.id', 'desc').limit(50);
    if (q) { const u = await db('users').where('email', 'like', `%${q}%`).first(); if (u) found = await kpis(u); }
  }
  page(res, 'referrals', 'Referrals', {
    section: 'crm', intro: 'Who brought whom: sign-ups and sales through each person\'s link. Staff links are KPIs only; customers earn ₦' + config.pricing.userCredit.toLocaleString('en-NG') + ' credit per friend who buys.',
    staffRows, publicRows, recent, found, q, days, PERIODS, isOwner: role === 'owner',
  });
});

router.get('/admin/staff', need('staff'), async (req, res) => {
  page(res, 'staff', 'Staff & roles', { section: 'staff', intro: 'Who can use the Team Portal. Staff log in at hollatap.com/login with their email; they get a code by email each time.', staff: await staffList() });
});
router.post('/admin/staff', need('staff'), async (req, res) => {
  const email = cleanEmail(req.body.email);
  const role = ['owner', 'sales', 'support'].includes(req.body.role) ? req.body.role : 'sales';
  if (!email) { flash(req, 'warn', 'Type the staff member\'s email.'); return res.redirect('/admin/staff'); }
  let u = await db('users').where({ email }).first();
  if (!u) {
    let ref; do ref = randomCode(6); while (await db('users').where({ ref_code: ref }).first());
    await db('users').insert({ email, name: clean(req.body.name, 120) || null, ref_code: ref, last_seen_at: new Date() });
    u = await db('users').where({ email }).first();
  } else if (clean(req.body.name, 120)) await db('users').where({ id: u.id }).update({ name: clean(req.body.name, 120) });
  await db('users').where({ id: u.id }).update({ staff_role: role, updated_at: new Date() });
  await db('audit').insert({ event: 'staff_added', user_id: req.user.id, detail: `${email} as ${role}` });
  await mailer.send({ to: email, subject: 'You have access to the HollaTap Team Portal', title: 'Welcome to the team', html: `<p>You now have <b>${role}</b> access to the HollaTap Team Portal.</p><p>Log in at <a href="${config.baseUrl}/login" style="color:#C2410C">hollatap.com/login</a> with this email. We'll send you a 6-digit code. Then open <a href="${config.baseUrl}/admin" style="color:#C2410C">the Team Portal</a>.</p>`, text: `You now have ${role} access to the HollaTap Team Portal: ${config.baseUrl}/admin` }).catch(() => {});
  flash(req, 'success', `${email} can now use the Team Portal as ${role}.`);
  res.redirect('/admin/staff');
});
router.post('/admin/staff/:id/panel-reset', need('staff'), async (req, res) => {
  if (crm.roleOf(req.user) !== 'owner') return res.status(403).render('portal/denied', { title: 'Not for your role', section: '' });
  const u = await db('users').where({ id: Number(req.params.id) }).first();
  if (!u) return back(req, res, '/admin/staff');
  await db('users').where({ id: u.id }).update({ panel_username: null, panel_password_hash: null, panel_totp_secret: null, panel_totp_pending: null, panel_recovery: null, panel_setup_at: null, panel_failed: 0, panel_locked_until: null, panel_last_step: null });
  await db('audit').insert({ event: 'panel_reset', user_id: req.user.id, detail: u.email });
  flash(req, 'success', `${u.email} must set up their control panel login again next time they open it.`);
  back(req, res, '/admin/staff');
});
router.post('/admin/staff/:id', need('staff'), async (req, res) => {
  const u = await db('users').where({ id: Number(req.params.id) }).first();
  if (!u) return res.redirect('/admin/staff');
  if (u.id === req.user.id) { flash(req, 'warn', 'You can\'t change your own access.'); return res.redirect('/admin/staff'); }
  if (u.is_admin || config.adminEmails.includes(u.email)) { flash(req, 'warn', 'Main owner accounts are set on the server (ADMIN_EMAILS) and can\'t be changed here.'); return res.redirect('/admin/staff'); }
  const role = ['owner', 'sales', 'support'].includes(req.body.role) ? req.body.role : null;
  await db('users').where({ id: u.id }).update({ staff_role: req.body.remove === '1' ? null : role, updated_at: new Date() });
  if (req.body.remove === '1') await db('crm_contacts').where({ owner_id: u.id }).update({ owner_id: null });
  await db('audit').insert({ event: req.body.remove === '1' ? 'staff_removed' : 'staff_role', user_id: req.user.id, detail: `${u.email} ${req.body.remove === '1' ? 'removed' : role}` });
  flash(req, 'success', req.body.remove === '1' ? `${u.email} no longer has access. Their contacts are now unassigned.` : `${u.email} is now ${role}.`);
  res.redirect('/admin/staff');
});

router.get('/admin/audit', need('staff'), async (req, res) => {
  const audit = await db('audit').leftJoin('users', 'audit.user_id', 'users.id').select('audit.*', 'users.email').orderBy('audit.id', 'desc').limit(300);
  const acts = await db('crm_activities').leftJoin('users', 'crm_activities.staff_id', 'users.id').leftJoin('crm_contacts', 'crm_activities.contact_id', 'crm_contacts.id')
    .whereNotNull('crm_activities.staff_id').select('crm_activities.*', 'users.email', 'crm_contacts.name as contact_name').orderBy('crm_activities.id', 'desc').limit(300);
  page(res, 'audit', 'Activity log', { section: 'staff', intro: 'Who did what, and when.', audit, acts });
});

// ---------- settings and demo data ----------
router.get('/admin/settings', need('settings'), async (req, res) => {
  page(res, 'settings', 'Settings & demo data', {
    section: 'staff', intro: 'Connections, and the demo data used for testing before launch.',
    demoCounts: {
      contacts: await count(db('crm_contacts').where({ is_demo: true })), deals: await count(db('crm_deals').where({ is_demo: true })),
      users: await count(db('users').where({ is_demo: true })), payments: await count(db('payments').where({ is_demo: true })),
    },
    smsEnabled: config.smsEnabled, mailEnabled: config.mailEnabled, googleEnabled: config.googleEnabled, paymentsEnabled: config.paymentsEnabled,
    termii: { sender: config.termii.senderId, base: config.termii.baseUrl },
  });
});
router.post('/admin/settings/test-sms', need('settings'), async (req, res) => {
  const r = await require('../lib/sms').sendOne(req.body.phone, 'HollaTap test: your Termii SMS connection works.');
  flash(req, r.status === 'sent' ? 'success' : r.status === 'simulated' ? 'warn' : 'error', r.status === 'sent' ? `Test SMS sent to ${r.to}.` : r.status === 'simulated' ? 'No Termii key yet, so nothing was sent.' : `Termii said: ${r.error}`);
  res.redirect('/admin/settings');
});
router.post('/admin/demo/load', need('demo'), async (req, res) => {
  const n = await demo.load(req.user.id);
  await db('audit').insert({ event: 'demo_load', user_id: req.user.id, detail: JSON.stringify(n) });
  flash(req, 'success', `Demo data loaded: ${n.contacts} contacts, ${n.deals} deals, ${n.users} accounts, ${n.payments} payments. Clear it before launch.`);
  res.redirect('/admin');
});
router.post('/admin/demo/clear', need('demo'), async (req, res) => {
  if (req.body.confirm !== 'CLEAR') { flash(req, 'warn', 'Type CLEAR to confirm.'); return res.redirect('/admin/settings'); }
  const n = await demo.clear();
  await db('audit').insert({ event: 'demo_clear', user_id: req.user.id, detail: JSON.stringify(n) });
  flash(req, 'success', 'All demo data has been removed. Real data was not touched.');
  res.redirect('/admin/settings');
});

module.exports = router;
