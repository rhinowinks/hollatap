// Investor metrics: growth against targets, the viral loop, activation, cohort retention, revenue,
// costs and reliability. A nightly roll-up stores each day's numbers in metrics_daily so history
// stays fast to read and does not change when old data is cleaned up.
const { db } = require('../db');
const config = require('../config');

const DAY = 864e5;
const SHARE_KINDS = ['share_whatsapp', 'share_link', 'share_signature', 'qr_png', 'qr_svg'];
const MARKETING = ['ads', 'flyers', 'promotions', 'influencers', 'printing', 'events'];
const COST_CATEGORIES = [
  ['ads', 'Online ads'], ['flyers', 'Flyers and posters'], ['promotions', 'Promotions and giveaways'], ['influencers', 'Influencers'],
  ['events', 'Events and stands'], ['printing', 'Printing'], ['hosting', 'Hosting and software'], ['staff', 'Staff'], ['other', 'Other'],
];

// Lagos has no daylight saving, so a Lagos day is always UTC+1.
const lagosDay = (d = new Date()) => new Date(new Date(d).getTime() + 3600e3).toISOString().slice(0, 10);
const dayStart = (day) => new Date(`${day}T00:00:00+01:00`);

const real = (q, t = 'users') => q.where(`${t}.is_demo`, false).whereNot(`${t}.email`, 'like', '%@example.com');
const n = async (q) => Number(((await q.count({ n: '*' }).first()) || {}).n || 0);
const total = async (q, col) => Number(((await q.sum({ s: col }).first()) || {}).s || 0);
const viral = (q) => q.where((w) => w.whereNotNull('users.via_user_id').orWhereNotNull('users.referred_by'));

// ---------- targets ----------
function targets() {
  const t = config.targets;
  const start = dayStart(t.start);
  return [
    { key: 't1', label: `${t.goal1.toLocaleString('en-NG')} users in ${t.goal1Days} days`, goal: t.goal1, start, end: new Date(start.getTime() + t.goal1Days * DAY) },
    { key: 't2', label: `${t.goal2.toLocaleString('en-NG')} users by ${new Date(dayStart(t.goal2By)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`, goal: t.goal2, start, end: new Date(dayStart(t.goal2By).getTime() + DAY) },
  ];
}

// ---------- one day's numbers ----------
async function computeDay(day) {
  const s = dayStart(day); const e = new Date(s.getTime() + DAY);
  const inDay = (q, col) => q.where(col, '>=', s).where(col, '<', e);
  const signups = await n(inDay(real(db('users')), 'users.created_at'));
  const year = new Date(e.getTime() - 365 * DAY);
  const subs = await total(db('payments').where({ status: 'success', is_demo: false }).whereIn('kind', ['pro', 'team']).where('paid_at', '>', year).where('paid_at', '<=', e), 'amount_naira');
  return {
    signups,
    viral: await n(viral(inDay(real(db('users')), 'users.created_at'))),
    viaCard: await n(inDay(real(db('users')), 'users.created_at').whereNotNull('users.via_card_id')),
    users: await n(real(db('users')).where('users.created_at', '<', e)),
    cardsCreated: await n(inDay(db('cards'), 'created_at')),
    cardViews: await n(inDay(db('card_events').where({ kind: 'view' }), 'created_at')),
    activeCards: Number(((await inDay(db('card_events').where({ kind: 'view' }), 'created_at').countDistinct({ n: 'card_id' }).first()) || {}).n || 0),
    ctaClicks: await n(inDay(db('card_events').where({ kind: 'cta' }), 'created_at')),
    shares: await n(inDay(db('card_events').whereIn('kind', SHARE_KINDS), 'created_at')),
    saves: await n(inDay(db('card_events').where({ kind: 'save' }), 'created_at')),
    leads: await n(inDay(db('leads'), 'created_at')),
    newPaid: await n(inDay(db('payments').where({ status: 'success', is_demo: false }).whereIn('kind', ['pro', 'team']), 'paid_at')),
    revenue: await total(inDay(db('payments').where({ status: 'success', is_demo: false }), 'paid_at'), 'amount_naira'),
    nfcOrders: await n(inDay(db('nfc_orders').where({ is_demo: false }), 'created_at')),
    paying: await n(real(db('users')).whereIn('users.plan', ['pro', 'team']).where('users.plan_expires_at', '>', e)) + await n(db('teams').where('paid_until', '>', e)),
    mrr: Math.round(subs / 12),
    churned: await n(inDay(real(db('users')).whereIn('users.plan', ['pro', 'team']), 'users.plan_expires_at')),
    visitors: Number(((await db('site_visitors').where({ day }).countDistinct({ n: 'hash' }).first()) || {}).n || 0),
  };
}

// Stores yesterday (and any missing days back to `backDays`). Today is always computed live.
async function rollup(now = new Date(), backDays = 120) {
  const today = lagosDay(now);
  const have = new Set((await db('metrics_daily').select('day')).map((r) => r.day));
  const first = await db('users').min({ d: 'created_at' }).first();
  const earliest = first && first.d ? lagosDay(first.d) : today;
  let done = 0;
  for (let i = 1; i <= backDays; i++) {
    const day = lagosDay(dayStart(today).getTime() - i * DAY + 3600e3);
    if (day < earliest) break;
    if (have.has(day) && i > 1) continue; // yesterday is always recomputed (late payments, webhooks)
    const data = JSON.stringify(await computeDay(day));
    if (have.has(day)) await db('metrics_daily').where({ day }).update({ data, computed_at: new Date() });
    else await db('metrics_daily').insert({ day, data, computed_at: new Date() });
    done++;
  }
  return done;
}

async function series(days = 60, now = new Date()) {
  const today = lagosDay(now);
  const from = lagosDay(dayStart(today).getTime() - (days - 1) * DAY + 3600e3);
  const rows = await db('metrics_daily').where('day', '>=', from).where('day', '<', today).orderBy('day');
  const out = rows.map((r) => ({ day: r.day, ...JSON.parse(r.data) }));
  out.push({ day: today, ...(await computeDay(today)), live: true });
  const notes = await db('metric_notes').where('day', '>=', from).orderBy('day');
  return { rows: out, notes };
}

// ---------- the viral loop ----------
async function viralLoop(days = 30, now = new Date()) {
  const from = new Date(now.getTime() - days * DAY);
  const usersAtStart = await n(real(db('users')).where('users.created_at', '<', from));
  const signups = await n(real(db('users')).where('users.created_at', '>=', from));
  const viralSignups = await n(viral(real(db('users')).where('users.created_at', '>=', from)));
  const viaCard = await n(real(db('users')).where('users.created_at', '>=', from).whereNotNull('users.via_card_id'));
  const viaInvite = await n(real(db('users')).where('users.created_at', '>=', from).whereNotNull('users.referred_by'));
  const views = await n(db('card_events').where({ kind: 'view' }).where('created_at', '>=', from));
  const clicks = await n(db('card_events').where({ kind: 'cta' }).where('created_at', '>=', from));
  const shares = await n(db('card_events').whereIn('kind', SHARE_KINDS).where('created_at', '>=', from));
  const sharers = Number(((await db('card_events').whereIn('kind', SHARE_KINDS).where('created_at', '>=', from).countDistinct({ n: 'owner_id' }).first()) || {}).n || 0);
  const topInviters = await real(db('users').join('users as v', 'v.via_user_id', 'users.id'))
    .where('v.created_at', '>=', from).select('users.id', 'users.name', 'users.email').count({ n: 'v.id' })
    .groupBy('users.id', 'users.name', 'users.email').orderBy('n', 'desc').limit(10);
  return {
    days, signups, viralSignups, viaCard, viaInvite, views, clicks, shares, sharers,
    k: usersAtStart ? viralSignups / usersAtStart : null,
    viralShare: signups ? viralSignups / signups : null,
    clickRate: views ? clicks / views : null, // of card views, how many tapped "Get your own free card"
    clickToSignup: clicks ? viaCard / clicks : null,
    viewToSignup: views ? viaCard / views : null,
    topInviters,
  };
}

// ---------- activation funnel ----------
async function funnel(days = 30, now = new Date()) {
  const from = new Date(now.getTime() - days * DAY);
  const cohort = () => real(db('users')).where('users.created_at', '>=', from).select('users.id');
  const owners = (q) => q.whereIn('owner_id', cohort());
  const distinctOwners = async (q) => Number(((await q.countDistinct({ n: 'owner_id' }).first()) || {}).n || 0);
  const steps = [
    ['Signed up', await n(real(db('users')).where('users.created_at', '>=', from))],
    ['Made a card', Number(((await db('cards').whereIn('user_id', cohort()).countDistinct({ n: 'user_id' }).first()) || {}).n || 0)],
    ['Added a logo or photo', Number(((await db('cards').whereIn('user_id', cohort()).whereNotNull('logo_type').countDistinct({ n: 'user_id' }).first()) || {}).n || 0)],
    ['Shared it (WhatsApp, link, QR, signature)', await distinctOwners(owners(db('card_events').whereIn('kind', SHARE_KINDS)))],
    ['Someone viewed it', await distinctOwners(owners(db('card_events').where({ kind: 'view' })))],
    ['Someone saved it or sent details', await distinctOwners(owners(db('card_events').whereIn('kind', ['save', 'lead'])))],
    ['Paid', Number(((await db('payments').where({ status: 'success', is_demo: false }).whereIn('user_id', cohort()).countDistinct({ n: 'user_id' }).first()) || {}).n || 0)],
  ];
  return { days, steps: steps.map(([label, v], i) => ({ label, v, pct: steps[0][1] ? v / steps[0][1] : 0, step: i ? (steps[i - 1][1] ? v / steps[i - 1][1] : 0) : 1 })) };
}

// ---------- cohort retention: share of each month's sign-ups whose card was still being opened ----------
async function cohorts(months = 6, now = new Date()) {
  const out = [];
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  for (let i = months - 1; i >= 0; i--) {
    const s = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1));
    const e = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1));
    const ids = () => real(db('users')).where('users.created_at', '>=', s).where('users.created_at', '<', e).select('users.id');
    const size = await n(real(db('users')).where('users.created_at', '>=', s).where('users.created_at', '<', e));
    const cells = [];
    for (let k = 0; k <= i; k++) {
      const ms = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + k, 1));
      const me = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + k + 1, 1));
      const active = Number(((await db('card_events').where({ kind: 'view' }).whereIn('owner_id', ids()).where('created_at', '>=', ms).where('created_at', '<', me).countDistinct({ n: 'owner_id' }).first()) || {}).n || 0);
      cells.push(size ? active / size : null);
    }
    const paid = Number(((await db('payments').where({ status: 'success', is_demo: false }).whereIn('user_id', ids()).countDistinct({ n: 'user_id' }).first()) || {}).n || 0);
    out.push({ label: s.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }), size, cells, paid: size ? paid / size : null });
  }
  return out;
}

// ---------- revenue ----------
async function revenue(now = new Date()) {
  const year = new Date(now.getTime() - 365 * DAY);
  const month = new Date(now.getTime() - 30 * DAY);
  const pay = () => db('payments').where({ status: 'success', is_demo: false });
  const subs = await total(pay().whereIn('kind', ['pro', 'team']).where('paid_at', '>', year), 'amount_naira');
  const paying = await n(real(db('users')).whereIn('users.plan', ['pro', 'team']).where('users.plan_expires_at', '>', now)) + await n(db('teams').where('paid_until', '>', now));
  const users = await n(real(db('users')));
  const dueLast30 = await n(real(db('users')).whereIn('users.plan', ['pro', 'team']).where('users.plan_expires_at', '>=', month).where('users.plan_expires_at', '<', now));
  const renewedLast30 = await n(db('payments').where({ status: 'success', is_demo: false }).where({ kind: 'pro' }).where('paid_at', '>=', month)
    .whereIn('user_id', db('payments').where({ status: 'success', kind: 'pro' }).where('paid_at', '<', month).select('user_id')));
  return {
    mrr: Math.round(subs / 12), arr: subs, paying, users,
    conversion: users ? paying / users : null,
    arpa: paying ? Math.round(subs / paying) : null, // average yearly revenue per paying account
    last30: await total(pay().where('paid_at', '>=', month), 'amount_naira'),
    nfc30: await total(pay().whereIn('kind', ['nfc', 'nfc_replacement']).where('paid_at', '>=', month), 'amount_naira'),
    churned30: dueLast30, renewed30: renewedLast30,
    churnRate: dueLast30 + renewedLast30 ? dueLast30 / (dueLast30 + renewedLast30) : null,
  };
}

// ---------- costs, CAC and reliability ----------
async function unitEconomics(monthsN = 6, now = new Date()) {
  const out = [];
  for (let i = monthsN - 1; i >= 0; i--) {
    const s = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const e = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1));
    const key = s.toISOString().slice(0, 7);
    const rows = await db('costs').where({ month: key });
    const smsSent = await n(db('crm_messages').where({ channel: 'sms', status: 'sent' }).where('created_at', '>=', s).where('created_at', '<', e));
    const sms = smsSent * config.smsUnitCost;
    const marketing = rows.filter((r) => MARKETING.includes(r.category)).reduce((a, r) => a + r.amount_naira, 0);
    const all = rows.reduce((a, r) => a + r.amount_naira, 0) + sms;
    const signups = await n(real(db('users')).where('users.created_at', '>=', s).where('users.created_at', '<', e));
    const newPaying = Number(((await db('payments').where({ status: 'success', is_demo: false }).whereIn('kind', ['pro', 'team']).where('paid_at', '>=', s).where('paid_at', '<', e).countDistinct({ n: 'user_id' }).first()) || {}).n || 0);
    const income = await total(db('payments').where({ status: 'success', is_demo: false }).where('paid_at', '>=', s).where('paid_at', '<', e), 'amount_naira');
    out.push({ key, label: s.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }), rows, sms, smsSent, marketing, all, signups, newPaying, income,
      perSignup: signups ? Math.round(marketing / signups) : null, cac: newPaying ? Math.round(marketing / newPaying) : null });
  }
  return out;
}

async function reliability(days = 30, now = new Date()) {
  const from = lagosDay(now.getTime() - days * DAY);
  const rows = await db('site_health').where('day', '>=', from).orderBy('day');
  const req = rows.reduce((a, r) => a + r.requests, 0);
  const err = rows.reduce((a, r) => a + r.errors, 0);
  const ms = rows.reduce((a, r) => a + Number(r.ms_total), 0);
  const slow = rows.reduce((a, r) => a + r.slow, 0);
  const restarts = await n(db('audit').where({ event: 'app_start' }).where('created_at', '>=', new Date(now.getTime() - days * DAY)));
  return { days, requests: req, errors: err, errorRate: req ? err / req : null, avgMs: req ? Math.round(ms / req) : null, slowRate: req ? slow / req : null, restarts, rows };
}

// Counts each request's result and speed (no personal data).
function healthMiddleware(req, res, next) {
  if (/^\/(css|js|img|brand|fonts|favicon|health)/.test(req.path)) return next();
  const t0 = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number((process.hrtime.bigint() - t0) / 1000000n);
    const day = lagosDay();
    const patch = { requests: db.raw('requests + 1'), ms_total: db.raw('ms_total + ?', [ms]) };
    if (res.statusCode >= 500) patch.errors = db.raw('errors + 1');
    if (ms > 2000) patch.slow = db.raw('slow + 1');
    db('site_health').where({ day }).update(patch)
      .then((k) => (k ? null : db('site_health').insert({ day, requests: 1, errors: res.statusCode >= 500 ? 1 : 0, ms_total: ms, slow: ms > 2000 ? 1 : 0 })))
      .catch(() => db('site_health').where({ day }).update(patch).catch(() => {}));
  });
  next();
}

// ---------- progress against the targets (totals and weekly pace; no daily quota) ----------
async function progress(now = new Date()) {
  const users = await n(real(db('users')));
  const out = [];
  for (const t of targets()) {
    const daysLeft = Math.max(0, Math.ceil((t.end - now) / DAY));
    const daysGone = Math.max(0, Math.floor((now - t.start) / DAY));
    const since = await n(real(db('users')).where('users.created_at', '>=', t.start));
    out.push({ ...t, users, since, pct: Math.min(1, users / t.goal), toGo: Math.max(0, t.goal - users), daysLeft, daysGone, started: now >= t.start, done: users >= t.goal });
  }
  const week = await n(real(db('users')).where('users.created_at', '>=', new Date(now.getTime() - 7 * DAY)));
  const lastWeek = await n(real(db('users')).where('users.created_at', '>=', new Date(now.getTime() - 14 * DAY)).where('users.created_at', '<', new Date(now.getTime() - 7 * DAY)));
  return { users, goals: out, week, lastWeek };
}

module.exports = {
  SHARE_KINDS, COST_CATEGORIES, MARKETING, lagosDay, dayStart, targets, computeDay, rollup, series,
  viralLoop, funnel, cohorts, revenue, unitEconomics, reliability, healthMiddleware, progress,
};
