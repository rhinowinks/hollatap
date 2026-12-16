// Partner packages: a company package with a price staff set (₦0 and up), sent as a private link.
const { db } = require('../db');
const { isFuture } = require('./util');

const TYPES = [['influencer', 'Influencer'], ['company', 'Company'], ['brand', 'Brand'], ['association', 'Association or group'], ['other', 'Other']];
const typeLabel = (k) => (TYPES.find((t) => t[0] === k) || [k, k])[1];

function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0); // 31 Jan + 1 month = 28/29 Feb, not 3 Mar
  return d;
}

function offerOpen(deal) {
  if (!deal || deal.status === 'cancelled' || deal.status === 'active') return false;
  return !deal.offer_expires_at || isFuture(deal.offer_expires_at);
}

const label = (deal) => `HollaTap partner package: ${deal.partner_name}, ${deal.seats} staff, ${deal.term_months} month${deal.term_months === 1 ? '' : 's'}`;

// Switch the partner's team on. Safe to call twice: the second call extends nothing.
async function activate(trx, deal, { how, userId, paymentId } = {}) {
  if (deal.status === 'active') return false;
  const team = await trx('teams').where({ id: deal.team_id }).first();
  if (!team) throw new Error('The partner has not accepted yet, so there is no team to switch on.');
  const now = new Date();
  const from = isFuture(team.paid_until) ? new Date(team.paid_until) : now;
  await trx('teams').where({ id: team.id }).update({
    seats: Math.max(team.seats || 0, deal.seats),
    paid_until: addMonths(from, deal.term_months),
    verified: true,
    partner_deal_id: deal.id,
    partner_label: deal.co_brand_label || null,
    updated_at: now,
  });
  if (deal.free_nfc > 0 && !deal.nfc_issued) {
    await trx('nfc_orders').insert({ user_id: userId || team.owner_id, team_id: team.id, quantity: deal.free_nfc, kind: 'included', status: 'new', payment_id: paymentId || null });
  }
  await trx('partner_deals').where({ id: deal.id }).update({ status: 'active', activated_at: now, activated_how: how || 'free', nfc_issued: true, updated_at: now });
  await trx('audit').insert({ event: 'partner_active', user_id: userId || team.owner_id, detail: `${deal.partner_name} (deal ${deal.id}) ${how || 'free'}` });
  return true;
}

module.exports = { TYPES, typeLabel, addMonths, offerOpen, label, activate, db };
