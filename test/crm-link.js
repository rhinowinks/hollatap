// The Team Portal link: key required, feed returns real (not demo) data, calls land on the matching contact once.
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'htl-'));
process.env.SQLITE_FILE = path.join(tmp, 't.sqlite'); process.env.PORT = '3398'; process.env.BASE_URL = 'http://localhost:3398';
process.env.NODE_ENV = 'test'; process.env.PAYSTACK_SECRET_KEY = ''; process.env.SMTP_HOST = '';
process.env.CRM_LINK_KEY = 'test-link-key-0123456789-abcdefgh';
const { start } = require('../src/server'); const { db } = require('../src/db');
const B = 'http://localhost:3398/api/crm-link';
const post = (p, body, key = process.env.CRM_LINK_KEY) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-link-key': key } : {}) }, body: JSON.stringify(body) });
(async () => {
  const srv = await start();
  try {
    assert.equal((await post('/feed', {}, '')).status, 401, 'no key');
    assert.equal((await post('/feed', {}, 'wrong-key-wrong-key-wrong-key')).status, 401, 'wrong key');
    assert.equal((await fetch(B + '/feed', { headers: { 'x-link-key': process.env.CRM_LINK_KEY } })).status, 405, 'GET refused');
    const [uid] = await db('users').insert({ email: 'ada@shop.ng', name: 'Ada Shop', plan: 'pro', plan_expires_at: new Date(Date.now() + 20 * 864e5), trial_ends_at: null }).returning('id').then((r) => r.map((x) => x.id || x));
    await db('cards').insert({ user_id: uid, slug: 'ada-shop', full_name: 'Ada Shop', phone: '+234 803 111 2222' });
    await db('users').insert({ email: 'demo@x.ng', name: 'Demo', is_demo: true });
    await db('payments').insert({ reference: 'r1', user_id: uid, kind: 'pro', amount_naira: 4999, status: 'success', paid_at: new Date() });
    await db('enquiries').insert({ product: 'HollaTap Teams', name: 'Bayo', email: 'bayo@co.ng', phone: '0802 333 4444' });
    await db('crm_contacts').insert({ name: 'Ada Shop', email: 'ada@shop.ng', phone: '08031112222', source: 'signup' });
    const f = await (await post('/feed', { since: '2000-01-01' })).json();
    assert.equal(f.accounts.length, 1, 'demo account left out');
    assert.equal(f.accounts[0].paying, true); assert.equal(f.accounts[0].phone, '+234 803 111 2222');
    assert.equal(f.payments.length, 1); assert.equal(f.payments[0].amount_naira, 4999);
    assert.equal(f.enquiries.length, 1); assert.equal(f.totals.paying, 1); assert.equal(f.totals.renewals_due_30d, 1);
    const calls = [{ ref: 'call-1', phone: '+2348031112222', staff: 'Deborah', outcome: 'Demo booked', at: new Date().toISOString() }, { ref: 'call-2', phone: '0809 000 0000', staff: 'Deborah', outcome: 'No answer' }];
    let r = await (await post('/calls', { calls })).json();
    assert.deepEqual(r, { added: 1, unmatched: 1, already: 0 });
    r = await (await post('/calls', { calls })).json();
    assert.equal(r.already, 1, 'same call not added twice');
    const act = await db('crm_activities').where({ ext_ref: 'call-1' }).first();
    assert.equal(act.type, 'call'); assert.match(act.summary, /Deborah: Demo booked/);
    console.log('crm-link: all checks passed');
  } finally { srv.close(); await db.destroy(); }
})().catch((e) => { console.error(e); process.exit(1); });
