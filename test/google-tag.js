// Google tag test: runs the app with Google Ads and GA4 IDs set and checks the tag, the CSP and the one-time sign-up conversion.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ht-tag-'));
Object.assign(process.env, {
  SQLITE_FILE: path.join(tmp, 'test.sqlite'), PORT: '3398', BASE_URL: 'http://localhost:3398', NODE_ENV: 'test',
  PAYSTACK_SECRET_KEY: '', SMTP_HOST: '',
  GOOGLE_ADS_ID: 'AW-123456789', GOOGLE_ADS_SIGNUP_LABEL: 'AbC-dEf_123', GA4_ID: 'G-TEST12345',
});
const { start } = require('../src/server');
const mailer = require('../src/lib/mailer');
const BASE = 'http://localhost:3398';
const W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

const jar = {};
async function req(method, url, body, headers = {}) {
  const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await fetch(BASE + url, { method, body, headers: { cookie, ...headers }, redirect: 'manual' });
  for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
  return { status: res.status, location: res.headers.get('location'), text: await res.text(), headers: res.headers };
}
async function post(url, fields, from) {
  const r = await req('GET', from);
  const extra = { _csrf: r.text.match(/name="_csrf" value="([^"]+)"/)[1] };
  const t = r.text.match(/name="_t" value="([^"]+)"/); if (t) extra._t = t[1];
  const hq = r.text.match(/what is <b>(\w+) plus (\w+)<\/b>/); const ht = r.text.match(/name="hc_t" value="([^"]+)"/);
  if (hq && ht) Object.assign(extra, { hc_answer: String(W.indexOf(hq[1]) + W.indexOf(hq[2])), hc_t: ht[1] });
  return req('POST', url, new URLSearchParams({ ...extra, ...fields }).toString(), { 'content-type': 'application/x-www-form-urlencoded' });
}

(async () => {
  const server = await start();
  try {
    let r = await req('GET', '/');
    assert(r.text.includes('googletagmanager.com/gtag/js?id=AW-123456789'), 'tag loads on the home page');
    assert(/data-aw="AW-123456789"/.test(r.text) && /data-ga4="G-TEST12345"/.test(r.text));
    assert(!/data-signup-id/.test(r.text), 'no conversion for a visitor');
    const csp = r.headers.get('content-security-policy');
    assert(/script-src[^;]*googletagmanager/.test(csp) && /connect-src[^;]*google-analytics/.test(csp), 'CSP allows the tag');

    r = await post('/signup', { email: 'tagtest@example.com' }, '/signup');
    assert.strictEqual(r.location, '/verify');
    const code = [...mailer.sentLog].reverse().find((m) => m.to === 'tagtest@example.com').text.match(/\d{6}/)[0];
    r = await post('/verify', { code }, '/verify');
    assert.strictEqual(r.location, '/cards/new');
    r = await req('GET', '/cards/new');
    const m = r.text.match(/data-signup-id="u(\d+)" data-signup-method="email" data-signup-label="AbC-dEf_123" data-signup-value="375"/);
    assert(m, 'sign-up conversion on the first page after sign-up');
    r = await req('GET', '/dashboard');
    assert(!/data-signup-id/.test(r.text), 'reported only once');
    assert(r.text.includes('gtag-init.js'), 'tag still on member pages');
    console.log('Google tag tests passed.');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.close();
    setTimeout(() => process.exit(process.exitCode || 0), 200);
  }
})();
