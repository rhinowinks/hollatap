// The partner's side of a partner package: open the private link, accept, pay if there is a price.
const express = require('express');
const { db } = require('../db');
const config = require('../config');
const { requireUser } = require('../lib/auth');
const paystack = require('../lib/paystack');
const P = require('../lib/partners');
const { randomCode } = require('../lib/util');

const router = express.Router();

async function findDeal(token) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(String(token || ''))) return null;
  return db('partner_deals').where({ token }).first();
}

router.get('/partner/:token', async (req, res) => {
  const deal = await findDeal(req.params.token);
  if (!deal || deal.status === 'cancelled') return res.status(404).render('error', { title: 'Offer not found', message: 'This partner offer has ended or the link is wrong. Please contact HollaTap.' });
  let team = null;
  if (deal.team_id) team = await db('teams').where({ id: deal.team_id }).first();
  const mine = req.user && deal.accepted_by === req.user.id;
  const myTeam = req.user && req.user.team_id ? await db('teams').where({ id: req.user.team_id }).first() : null;
  const blocked = req.user && myTeam && myTeam.owner_id !== req.user.id && req.user.team_role !== 'admin' && (!deal.team_id || deal.team_id !== myTeam.id);
  if (!req.user) req.session.next = `/partner/${deal.token}`;
  res.render('partner', {
    title: `Partner package for ${deal.partner_name}`,
    deal, team, mine, myTeam, blocked,
    open: P.offerOpen(deal),
    typeLabel: P.typeLabel(deal.partner_type),
    noindex: true,
    error: null,
  });
});

router.post('/partner/:token', requireUser, async (req, res) => {
  const deal = await findDeal(req.params.token);
  if (!deal || !P.offerOpen(deal)) return res.status(410).render('error', { title: 'Offer closed', message: 'This partner offer is no longer open. Please contact HollaTap.' });
  if (deal.accepted_by && deal.accepted_by !== req.user.id) return res.status(409).render('error', { title: 'Already accepted', message: 'Someone else has already accepted this offer. Please contact HollaTap if that is a mistake.' });

  // Use the person's own company team if they run one; otherwise make one in the partner's name.
  let teamId = deal.team_id;
  if (!teamId) {
    const current = req.user.team_id ? await db('teams').where({ id: req.user.team_id }).first() : null;
    if (current && (current.owner_id === req.user.id || req.user.team_role === 'admin')) teamId = current.id;
    else if (current) return res.status(409).render('error', { title: 'You are in another team', message: 'Your account is a staff member of another company team. Sign in with a different account, or ask HollaTap to help.' });
    else {
      const [row] = await db('teams').insert({ name: deal.partner_name, owner_id: req.user.id, seats: 0, accent: '#0F1B2D', template: 'classic' }).returning('id');
      teamId = typeof row === 'object' ? row.id : row;
      await db('users').where({ id: req.user.id }).update({ team_id: teamId, team_role: 'admin' });
    }
  }
  const now = new Date();
  await db('partner_deals').where({ id: deal.id }).update({ team_id: teamId, accepted_by: req.user.id, accepted_at: deal.accepted_at || now, status: 'accepted', updated_at: now });
  await db('teams').where({ id: teamId }).update({ partner_deal_id: deal.id });
  await db('audit').insert({ event: 'partner_accept', user_id: req.user.id, detail: `${deal.partner_name} (deal ${deal.id})` });
  const fresh = await db('partner_deals').where({ id: deal.id }).first();

  if (fresh.price_naira <= 0) {
    await db.transaction((trx) => P.activate(trx, fresh, { how: 'free', userId: req.user.id }));
    req.session.flash = { type: 'success', text: `Welcome, ${deal.partner_name}. Your partner package is active: add your staff below.` };
    return res.redirect('/teams');
  }

  const reference = `HT-PART-${Date.now().toString(36).toUpperCase()}-${randomCode(4)}`;
  const label = P.label(fresh);
  await db('payments').insert({
    reference, user_id: req.user.id, kind: 'partner', quantity: fresh.seats, target_id: fresh.id,
    amount_naira: fresh.price_naira, credit_used: 0, discount_naira: 0, status: 'pending',
    meta_json: JSON.stringify({ label, seats: fresh.seats, partnerDealId: fresh.id }),
  });
  if (!config.paymentsEnabled) {
    if (config.isProd) return res.status(503).render('error', { title: 'Payments unavailable', message: 'Payments are being set up. Please try again shortly.' });
    return res.redirect(`/pay/simulate/${reference}`);
  }
  try {
    const init = await paystack.initialize({ email: req.user.email, amountNaira: fresh.price_naira, reference, callbackUrl: `${config.baseUrl}/pay/callback`, metadata: { kind: 'partner', user_id: req.user.id, label } });
    res.redirect(303, init.authorization_url);
  } catch (e) {
    console.error('[paystack init]', e.message);
    res.status(502).render('error', { title: "Couldn't start payment", message: 'Paystack did not respond. Please try again in a minute.' });
  }
});

module.exports = router;
