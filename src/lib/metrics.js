// First-party metrics. No cookies, no third-party trackers, no IP addresses stored:
// visitors are counted with a salted monthly hash that can't be turned back into a person.
const crypto = require('crypto');
const { db } = require('../db');
const config = require('../config');

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack|skype|embedly|curl|wget|python|axios|node-fetch|go-http|headless|lighthouse|pingdom|uptime|monitor|render|vercel|semrush|ahrefs|mj12|bingpreview|gptbot|claude|perplexity|bytespider|petal/i;
const isBot = (req) => { const ua = req.get('user-agent') || ''; return !ua || BOT.test(ua); };

const today = () => new Date().toISOString().slice(0, 10);

async function bump(table, keys, col = 'views') {
  const n = await db(table).where(keys).increment(col, 1);
  if (n) return;
  try { await db(table).insert({ ...keys, [col]: 1 }); } catch { await db(table).where(keys).increment(col, 1).catch(() => {}); }
}

// ---------- card activity ----------
async function track(kind, card, src = null) {
  if (!card) return;
  await db('card_events').insert({ card_id: card.id, owner_id: card.user_id || null, kind: String(kind).slice(0, 24), src: src ? String(src).slice(0, 16) : null, created_at: new Date() }).catch(() => {});
}

// ---------- where a visitor came from ----------
const SOURCES = [
  [/google\./, 'google'], [/bing\.com/, 'bing'], [/duckduckgo/, 'duckduckgo'], [/yahoo\./, 'yahoo'],
  [/chatgpt\.com|openai\.com/, 'chatgpt'], [/perplexity\.ai/, 'perplexity'], [/gemini\.google|bard\.google/, 'gemini'], [/claude\.ai/, 'claude'], [/copilot\.microsoft/, 'copilot'],
  [/facebook\.com|fb\.com|fb\.me|l\.facebook/, 'facebook'], [/instagram\.com|l\.instagram/, 'instagram'], [/whatsapp|wa\.me/, 'whatsapp'],
  [/linkedin\.com|lnkd\.in/, 'linkedin'], [/t\.co$|twitter\.com|x\.com/, 'x'], [/tiktok\.com/, 'tiktok'], [/youtube\.com|youtu\.be/, 'youtube'],
  [/nairaland/, 'nairaland'], [/reddit\.com/, 'reddit'], [/telegram|t\.me/, 'telegram'], [/pinterest/, 'pinterest'], [/threads\.net/, 'threads'],
];
function sourceOf(req) {
  const utm = String(req.query.utm_source || req.query.src || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40);
  if (utm) return utm;
  let host = '';
  try { host = new URL(req.get('referer') || '').hostname.replace(/^www\./, ''); } catch { /* none */ }
  if (!host) return 'direct';
  const own = (() => { try { return new URL(config.baseUrl).hostname.replace(/^www\./, ''); } catch { return 'hollatap.com'; } })();
  if (host === own || host.endsWith('.' + own) || host === 'localhost') return null; // moving between our own pages
  const hit = SOURCES.find(([re]) => re.test(host));
  return hit ? hit[1] : host.slice(0, 40);
}

// Website pages we count (the marketing site, not the app or the cards).
const SITE = /^\/($|for-teams$|upgrade$|instant$|signup$|login(\/company)?$|demo$|affiliates$|privacy$|terms$|blog(\/[a-z0-9-]+)?$|for\/[a-z0-9-]+$|guides\/[a-z0-9-]+$)/;

function visitorHash(req) {
  const month = today().slice(0, 7);
  return crypto.createHash('sha256').update(`${config.sessionSecret || 'ht'}|${month}|${req.ip}|${req.get('user-agent') || ''}`).digest('hex').slice(0, 32);
}

// Middleware: remember a new visitor's source for sign-up attribution, and count website page views.
function middleware(req, res, next) {
  if (req.method !== 'GET' || isBot(req)) return next();
  const src = sourceOf(req);
  if (src && req.session && !req.session.firstSrc) { req.session.firstSrc = src; req.session.firstLanding = req.path.slice(0, 200); }
  if (!SITE.test(req.path)) return next();
  res.on('finish', () => {
    if (res.statusCode !== 200) return;
    const day = today();
    const work = [bump('site_daily', { day, path: req.path.slice(0, 200) })];
    if (src) work.push(bump('site_sources', { day, source: src }));
    work.push(db('site_visitors').insert({ month: day.slice(0, 7), day, hash: visitorHash(req) }).catch(() => {}));
    Promise.all(work).catch(() => {});
  });
  next();
}

// ---------- reading ----------
const STORE = /\b(shop|store|stores|buy|order|orders|catalog(ue)?|menu|products?|market(place)?|boutique|mall|delivery|price ?list|pricelist|wholesale)\b|jumia|konga|selar|bumpa|paystack\.(shop|com\/(pay|buy))|flutterwave\.com\/(store|pay)|wa\.me\/c\/|shopify|etsy|amazon\.|chowdeck|glovo|mainstack|linktr\.ee|beacons\.ai|takeapp|tiendanube/i;
const SOCIAL = [
  ['LinkedIn', /linkedin\.com|lnkd\.in/i], ['Instagram', /instagram\.com|instagr\.am/i], ['Facebook', /facebook\.com|fb\.com|fb\.me/i],
  ['X (Twitter)', /twitter\.com|(^|\/\/|\.)x\.com/i], ['TikTok', /tiktok\.com/i], ['YouTube', /youtube\.com|youtu\.be/i],
  ['Snapchat', /snapchat\.com/i], ['Threads', /threads\.net/i], ['Telegram', /t\.me\/|telegram\./i], ['Google reviews / Maps', /g\.page|google\.com\/maps|maps\.app\.goo|search\.google\.com\/local/i],
  ['Calendly / booking', /calendly\.com|cal\.com|booksy|fresha|zcal|tidycal/i], ['Spotify / music', /spotify\.com|audiomack|boomplay|apple\.com\/music/i],
];
function linksOf(card) { try { return JSON.parse(card.links_json || '[]') || []; } catch { return []; } }

async function contentStats() {
  const cards = await db('cards').select('id', 'user_id', 'links_json', 'website', 'bio', 'company', 'job_title', 'logo_type', 'whatsapp', 'phone', 'email', 'address', 'template', 'mode', 'team_id');
  const s = { cards: cards.length, owners: new Set(cards.map((c) => c.user_id)).size, withLogo: 0, withBio: 0, withWebsite: 0, withWhatsApp: 0, withAddress: 0, withCompany: 0, withLinks: 0, totalLinks: 0, store: 0, storeCards: [], social: {}, templates: {}, modes: {}, teamCards: 0 };
  SOCIAL.forEach(([n]) => { s.social[n] = 0; });
  for (const c of cards) {
    const links = linksOf(c);
    if (c.logo_type) s.withLogo++;
    if (c.bio) s.withBio++;
    if (c.website) s.withWebsite++;
    if (c.whatsapp || c.phone) s.withWhatsApp++;
    if (c.address) s.withAddress++;
    if (c.company) s.withCompany++;
    if (c.team_id) s.teamCards++;
    if (links.length) s.withLinks++;
    s.totalLinks += links.length;
    s.templates[c.template || 'classic'] = (s.templates[c.template || 'classic'] || 0) + 1;
    s.modes[c.mode || 'profile'] = (s.modes[c.mode || 'profile'] || 0) + 1;
    const hay = [c.website, ...links.map((l) => `${l.label || ''} ${l.url || ''}`)].filter(Boolean).join(' \n ');
    SOCIAL.forEach(([n, re]) => { if (re.test(hay)) s.social[n]++; });
    if (STORE.test(hay) || STORE.test(c.bio || '')) { s.store++; if (s.storeCards.length < 50) s.storeCards.push(c.id); }
  }
  return s;
}

module.exports = { track, middleware, isBot, contentStats, sourceOf, STORE, SOCIAL, linksOf };
