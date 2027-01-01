// Link with the Rhinowinks Team Portal (crm.rhinowinks.xyz).
// Server to server only: every request must carry the shared key in the X-Link-Key header.
// Customer details travel only in POST bodies over HTTPS, never in links or URLs.
//   POST /api/crm-link/feed   { since }  -> sign-ups, paying accounts, trials, renewals, money in, enquiries, NFC orders, free Pro accounts
//   POST /api/crm-link/calls  { calls }  -> calls logged in the Team Portal, added to the matching contact's timeline
const crypto = require('crypto');
const express = require('express');
const { db } = require('../db');
const config = require('../config');

const router = express.Router();

function keyOk(req) {
  const want = config.crmLink.key;
  const got = String(req.get('x-link-key') || '');
  if (!want || want.length < 24 || !got) return false;
  const a = crypto.createHash('sha256').update(want).digest();
  const b = crypto.createHash('sha256').update(got).digest();
  return crypto.timingSafeEqual(a, b);
}
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!config.crmLink.key) return res.status(503).json({ error: 'link not set up' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!keyOk(req)) return res.status(401).json({ error: 'bad key' });
  next();
});

// Last 10 digits, so 0803..., +234803... and 234803... all match.
const phoneKey = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const iso = (d) => (d ? new Date(d).toISOString() : null);
const sinceOf = (v) => { const d = new Date(v || 0); return isNaN(d) ? new Date(0) : d; };

router.post('/feed', async (req, res, next) => {
  try {
    const since = sinceOf(req.body && req.body.since);
    const now = new Date();
    const paidNow = (u) => (u.plan === 'pro' || u.plan === 'team') && u.plan_expires_at && new Date(u.plan_expires_at) > now;

    // accounts that changed since the last pull (sign-up, plan change, trial, renewal)
    const users = await db('users').where('updated_at', '>', since).orWhere('created_at', '>', since)
      .select('id', 'email', 'name', 'plan', 'plan_expires_at', 'trial_ends_at', 'created_at', 'updated_at').limit(5000);
    const ids = users.map((u) => u.id);
    const cards = ids.length ? await db('cards').whereIn('user_id', ids).orderBy('id').select('user_id', 'phone', 'whatsapp', 'company') : [];
    const firstCard = {}; cards.forEach((c) => { if (!firstCard[c.user_id]) firstCard[c.user_id] = c; });
    const demoIds = new Set((ids.length ? await db('users').whereIn('id', ids).where({ is_demo: true }).select('id') : []).map((r) => r.id));
    const accounts = users.filter((u) => !demoIds.has(u.id)).map((u) => {
      const c = firstCard[u.id] || {};
      return { id: u.id, name: u.name || '', email: (u.email || '').toLowerCase(), phone: c.phone || c.whatsapp || '', company: c.company || '',
        plan: u.plan, paying: !!paidNow(u), plan_expires_at: iso(u.plan_expires_at), trial_ends_at: iso(u.trial_ends_at), signed_up: iso(u.created_at) };
    });

    const payments = await db('payments as p').leftJoin('users as u', 'u.id', 'p.user_id')
      .where('p.status', 'success').where('p.paid_at', '>', since).where('p.is_demo', false)
      .select('p.reference', 'p.user_id', 'p.kind', 'p.amount_naira', 'p.paid_at', 'u.email').limit(5000);
    const enquiries = await db('enquiries').where('created_at', '>', since).where({ is_demo: false })
      .select('id', 'product', 'name', 'email', 'phone', 'company', 'status', 'created_at').limit(5000);
    const nfc = await db('nfc_orders as o').leftJoin('users as u', 'u.id', 'o.user_id')
      .where('o.updated_at', '>', since).where('o.is_demo', false)
      .select('o.id', 'o.user_id', 'o.quantity', 'o.kind', 'o.status', 'o.ship_phone', 'o.created_at', 'u.email', 'u.name').limit(5000);

    // headline numbers, recomputed on every pull
    const in7 = new Date(now.getTime() + 7 * 864e5), in30 = new Date(now.getTime() + 30 * 864e5);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const real = () => db('users').where({ is_demo: false });
    const n = async (q) => Number(((await q.count({ n: '*' }).first()) || {}).n || 0);
    const totals = {
      signups: await n(real()),
      paying: await n(real().whereIn('plan', ['pro', 'team']).where('plan_expires_at', '>', now)),
      trials_ending_7d: await n(real().whereNotNull('trial_ends_at').where('trial_ends_at', '>', now).where('trial_ends_at', '<=', in7)),
      renewals_due_30d: await n(real().whereIn('plan', ['pro', 'team']).where('plan_expires_at', '>', now).where('plan_expires_at', '<=', in30)),
      money_month_naira: Number(((await db('payments').where({ status: 'success', is_demo: false }).where('paid_at', '>=', monthStart).sum({ s: 'amount_naira' }).first()) || {}).s || 0),
      enquiries_open: await n(db('enquiries').where({ is_demo: false, status: 'new' })),
      nfc_open: await n(db('nfc_orders').where({ is_demo: false }).whereNot('status', 'delivered')),
    };

    // Free Pro accounts (the Q1 2027 giveaway): on Pro or Team today with no successful payment ever.
    // Users per account = the account plus anyone in the company team it owns (up to 5 in the offer).
    const paidIds = new Set((await db('payments').where({ status: 'success', is_demo: false }).distinct('user_id')).map((r) => r.user_id));
    const proUsers = (await real().whereIn('plan', ['pro', 'team']).select('id', 'team_id', 'last_seen_at', 'created_at')).filter((u) => !paidIds.has(u.id));
    const proIds = proUsers.map((u) => u.id);
    const withCard = new Set(proIds.length ? (await db('cards').whereIn('user_id', proIds).distinct('user_id')).map((r) => r.user_id) : []);
    const owned = proIds.length ? await db('teams').whereIn('owner_id', proIds).select('id', 'owner_id') : [];
    const teamSize = {};
    if (owned.length) {
      const sizes = await db('users').whereIn('team_id', owned.map((t) => t.id)).groupBy('team_id').select('team_id').count({ n: '*' });
      const byTeam = {}; sizes.forEach((r) => { byTeam[r.team_id] = Number(r.n); });
      owned.forEach((t) => { teamSize[t.owner_id] = Math.max(1, byTeam[t.id] || 1); });
    }
    const ago30 = new Date(now.getTime() - 30 * 864e5);
    totals.pro = {
      given: proUsers.length,
      activated: proUsers.filter((u) => withCard.has(u.id) && u.last_seen_at).length,
      users: proUsers.reduce((s, u) => s + (teamSize[u.id] || 1), 0),
      active30: proUsers.filter((u) => new Date(u.created_at) <= ago30 && u.last_seen_at && new Date(u.last_seen_at) >= ago30).length,
      ids: proIds.slice(0, 20000),
    };

    res.json({
      now: now.toISOString(), accounts,
      payments: payments.map((p) => ({ reference: p.reference, account_id: p.user_id, email: (p.email || '').toLowerCase(), kind: p.kind, amount_naira: p.amount_naira, paid_at: iso(p.paid_at) })),
      enquiries: enquiries.map((e) => ({ id: e.id, product: e.product, name: e.name, email: (e.email || '').toLowerCase(), phone: e.phone || '', company: e.company || '', status: e.status, at: iso(e.created_at) })),
      nfc_orders: nfc.map((o) => ({ id: o.id, account_id: o.user_id, email: (o.email || '').toLowerCase(), name: o.name || '', phone: o.ship_phone || '', quantity: o.quantity, kind: o.kind, status: o.status, at: iso(o.created_at) })),
      totals,
    });
  } catch (e) { next(e); }
});

router.post('/calls', async (req, res, next) => {
  try {
    const calls = Array.isArray(req.body && req.body.calls) ? req.body.calls.slice(0, 2000) : [];
    let added = 0, unmatched = 0, seen = 0;
    for (const c of calls) {
      const ref = String(c.ref || '').slice(0, 80);
      if (!ref) continue;
      if (await db('crm_activities').where({ ext_ref: ref }).first()) { seen++; continue; }
      const email = String(c.email || '').toLowerCase().trim();
      const pk = phoneKey(c.phone);
      let contact = email ? await db('crm_contacts').where({ email }).first() : null;
      if (!contact && pk) {
        const rows = await db('crm_contacts').whereNotNull('phone').where('phone', 'like', '%' + pk.slice(-7)).select('id', 'phone');
        contact = rows.find((r) => phoneKey(r.phone) === pk) || null;
      }
      if (!contact) { unmatched++; continue; }
      const at = isNaN(new Date(c.at)) ? new Date() : new Date(c.at);
      const summary = `Call from the Team Portal by ${String(c.staff || 'staff').slice(0, 80)}: ${String(c.outcome || 'no outcome yet').slice(0, 120)}${c.note ? ' - ' + String(c.note).slice(0, 300) : ''}`;
      await db('crm_activities').insert({ contact_id: contact.id, type: 'call', summary, ext_ref: ref, created_at: at, updated_at: at });
      await db('crm_contacts').where({ id: contact.id }).update({ last_contacted_at: at });
      added++;
    }
    res.json({ added, unmatched, already: seen });
  } catch (e) { next(e); }
});

router.use((err, req, res, next) => { console.error('crm-link', err.message); res.status(500).json({ error: 'server error' }); });

module.exports = router;
