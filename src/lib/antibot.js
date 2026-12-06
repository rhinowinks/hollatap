// Anti-bot checks for public forms: a hidden honeypot field, a signed timestamp
// (a person takes a few seconds to fill a form; a bot posts at once or replays an old page)
// and a link check on free-text fields. No third-party captcha, so nothing to load or click.
const crypto = require('crypto');
const config = require('../config');

const FIELD = 'hpv_note'; // hidden from people; bots fill every field they find
const MIN_MS = config.env === 'test' ? 0 : 3000;
const MAX_MS = 24 * 60 * 60 * 1000;
const LINK = /https?:\/\/|www\.|\[url|<a\s/gi;

const sign = (ts) => crypto.createHmac('sha256', config.sessionSecret).update(`antibot:${ts}`).digest('base64url').slice(0, 20);
const token = () => { const ts = Date.now(); return `${ts}.${sign(ts)}`; };

function verdict(body, minMs = MIN_MS) {
  if (!body) return 'no body';
  if (body[FIELD] || body.website_url) return 'honeypot';
  const [ts, sig] = String(body._t || '').split('.');
  if (!ts || !sig || sig !== sign(ts)) return 'no token';
  const age = Date.now() - Number(ts);
  if (age < (config.env === 'test' ? 0 : minMs)) return 'too fast';
  if (age > MAX_MS) return 'expired';
  if (LINK.test(String(body.name || '')) || LINK.test(String(body.company || ''))) { LINK.lastIndex = 0; return 'link in name'; }
  LINK.lastIndex = 0;
  if ((String(body.message || '').match(LINK) || []).length > 1) return 'links in message';
  return null;
}

// Human check: a small sum written in words ("three plus four"), answered with a number.
// The answer is never in the page: the form carries a signed timestamp and a hash of the answer.
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const hsign = (ts, ans) => crypto.createHmac('sha256', config.sessionSecret).update(`human:${ts}:${ans}`).digest('base64url').slice(0, 22);
function humanQuestion() {
  const a = 1 + crypto.randomInt(9), b = 1 + crypto.randomInt(9);
  const ts = Date.now();
  return { q: `${WORDS[a]} plus ${WORDS[b]}`, t: `${ts}.${hsign(ts, a + b)}` };
}
function humanOk(body) {
  const ans = String((body && body.hc_answer) || '').trim();
  const [ts, sig] = String((body && body.hc_t) || '').split('.');
  if (!/^\d{1,2}$/.test(ans) || !ts || !sig) return false;
  if (Date.now() - Number(ts) > MAX_MS) return false;
  return sig === hsign(ts, Number(ans));
}

let blocked = 0;

// Puts a fresh token on every page so forms can include partials/antibot.
function locals(req, res, next) {
  res.locals.antibotField = FIELD;
  res.locals.antibotToken = token();
  res.locals.human = humanQuestion();
  next();
}

// opts.silent(req): where to send a bot so it thinks it succeeded (lead and enquiry forms).
// opts.minMs: shorter wait for forms a browser may autofill (log in).
function check(opts = {}) {
  return (req, res, next) => {
    let why = verdict(req.body, opts.minMs);
    if (!why && opts.human && !humanOk(req.body)) {
      blocked += 1;
      console.warn(`[antibot] human check failed ${req.method} ${req.path} ip=${req.ip} total=${blocked}`);
      return res.status(400).render('error', { title: 'Please try the human check again', message: 'The answer to the quick human check did not match. Go back, type the answer as a number (for example, three plus four = 7), and send it again.' });
    }
    if (!why) return next();
    blocked += 1;
    console.warn(`[antibot] blocked ${req.method} ${req.path} (${why}) ip=${req.ip} total=${blocked}`);
    if (why === 'expired') {
      return res.status(400).render('error', { title: 'Please try again', message: 'This page was open for a long time. Go back, refresh the page and send it again.' });
    }
    if (opts.silent && (why === 'honeypot' || why === 'no token' || why === 'too fast')) return res.redirect(opts.silent(req));
    return res.status(400).render('error', { title: 'Please try again', message: 'We could not accept that form. Wait a few seconds, then send it again. Please leave out web links.' });
  };
}

module.exports = { locals, check, verdict, humanOk, humanQuestion, FIELD, stats: () => ({ blocked }) };
