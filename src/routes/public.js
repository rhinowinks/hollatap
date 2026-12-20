const antibot = require('../lib/antibot');
const express = require('express');
const metrics = require('../lib/metrics');
const rateLimit = require('express-rate-limit');
const sharp = require('sharp');
const { db } = require('../db');
const config = require('../config');
const mailer = require('../lib/mailer');
const { effectivePlan } = require('../lib/auth');
const { buildVCard, leadVCard } = require('../lib/vcard');
const { showFooter, publicUrl, TEMPLATES } = require('../lib/cards');
const { onColour } = require('../lib/images');
const { clean, cleanEmail, cleanPhone, waNumber, isFuture, naira } = require('../lib/util');
const { foundingAvailable } = require('../lib/billing');

const QRCode = require('qrcode');
const router = express.Router();
const leadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const trackLimiter = rateLimit({ windowMs: 60 * 1000, limit: config.env === 'test' ? 1000 : 60, standardHeaders: true, legacyHeaders: false });
// Taps on a card's buttons (call, WhatsApp, links) and the owner's share buttons. Counts only; nothing about the visitor is kept.
const PUBLIC_KINDS = ['click_call', 'click_email', 'click_website', 'click_map', 'click_whatsapp', 'click_link', 'open_share_back'];
const OWNER_KINDS = ['share_whatsapp', 'share_link', 'share_signature'];
router.post('/api/t', trackLimiter, async (req, res) => {
  res.status(204).end();
  const kind = String(req.body.k || '');
  const id = Number(req.body.c);
  if (!id || ![...PUBLIC_KINDS, ...OWNER_KINDS].includes(kind) || metrics.isBot(req)) return;
  const card = await db('cards').where({ id }).first().catch(() => null);
  if (!card) return;
  const own = req.user && req.user.id === card.user_id;
  if (OWNER_KINDS.includes(kind) ? !own : own) return; // owners' own taps on their card don't count
  metrics.track(kind, card);
});
const enquiryLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

// Mirrors the FAQ on the home page (kept here so search engines get the same answers).
const HOME_FAQ = [
  ['How much does an NFC business card cost in Nigeria with HollaTap?', `A HollaTap NFC tap card is ${naira(config.pricing.nfcCard)}, delivered in Lagos in 2 to 3 working days. A replacement for a lost card is ${naira(config.pricing.nfcReplacement)}. The digital card with a QR code is free.`],
  ['Can companies order branded NFC cards for staff?', `Yes. HollaTap Teams is ${naira(config.pricing.teamSeat)} per staff a year (${naira(config.pricing.teamSeat50)} from 50 staff), with one dashboard and a locked company design. Branded staff tap cards can be ordered at ${naira(config.pricing.nfcCard)} per card (${config.pricing.teamCardsIncluded} free for teams of ${config.pricing.teamCardIncludedFrom} or more). Cards are switched off when staff leave.`],
  ['Do the people I meet need an app?', "No. Your card opens in their phone's browser, from a QR scan or a tap. Saving you takes one tap on iPhone and Android."],
  ['Is it really free?', 'Yes. The free plan gives you 2 cards with QR, link, WhatsApp button and 4 more links, for as long as you want. You only pay for more cards, no HollaTap line, statistics or a tap card.'],
  ['How does the tap card work?', 'It has a small NFC chip inside. When someone holds it near the back of their phone, the phone opens your HollaTap page. The QR code on the back works for every other phone.'],
  ['What happens after my 14-day Pro trial?', 'Your account goes back to the free plan on its own. Nothing is charged, and your cards keep working.'],
  ['Can I change my details after sharing my card?', 'Yes. Edit your card and the same QR, link and tap card show the new details straight away.'],
  ['What is an Instant Card?', "A one-off card made on your phone with no sign-up. We store nothing. You download the QR and contact file and you're done."],
  ["Can my company manage everyone's cards?", 'Yes, with Teams. You set the design once, invite staff from a spreadsheet, and switch cards off when people leave.'],
];

// The address people can actually reach right now (hollatap.com once DNS is live, onrender.com before).
function siteUrl(req) {
  const host = req.get('host') || '';
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return `${req.protocol}://${host}`;
  return `https://${host}`;
}
const qrCache = new Map();
async function qrSvg(url) {
  if (!qrCache.has(url)) {
    qrCache.set(url, await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0F1B2D', light: '#FFFFFF' } }));
  }
  return qrCache.get(url);
}

// The home page is a single-screen offer page; the full tour of the product lives at /welcome.
router.get('/', async (req, res) => {
  const founding = await foundingAvailable();
  const P = config.pricing;
  res.render('offer', {
    title: 'HollaTap: your business card, one tap away',
    seoTitle: 'Free Digital Business Card & Custom NFC Tap Cards in Nigeria | HollaTap',
    description: `Create a free digital business card in 2 minutes or order custom NFC tap cards in Lagos (${naira(P.nfcCard)}, delivered in 2 to 3 working days). One-tap contact save, WhatsApp links and team dashboards. Pay with Paystack.`,
    canonical: '/',
    founding, marketing: true, endBand: false,
    jsonld: homeJsonld(founding),
  });
});

router.get('/welcome', async (req, res) => {
  const founding = await foundingAvailable();
  const P = config.pricing;
  res.render('home', {
    title: 'How HollaTap works',
    seoTitle: 'How HollaTap Works: Digital Business Cards & NFC Tap Cards in Nigeria | HollaTap',
    description: `See how HollaTap works: a free digital business card in 2 minutes, custom NFC tap cards in Lagos (${naira(P.nfcCard)}), one-tap contact save, WhatsApp links and team dashboards.`,
    canonical: '/welcome',
    blogPosts: require('./blog').posts(),
    founding, marketing: true, demoQr: await qrSvg(`${siteUrl(req)}/demo`),
    jsonld: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: HOME_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  });
});

function homeJsonld(founding) {
  const B = config.baseUrl;
  const P = config.pricing;
  return {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'Organization', '@id': `${B}/#org`, name: 'HollaTap', url: `${B}/`, logo: `${B}/brand/app-icon-192.png`, email: config.supportEmail,
          parentOrganization: { '@type': 'Organization', name: config.company, url: 'https://rhinowinks.xyz', address: { '@type': 'PostalAddress', addressLocality: 'Lagos', addressCountry: 'NG' } }, areaServed: 'NG', telephone: config.supportPhone,
          contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: config.supportEmail, areaServed: 'NG', availableLanguage: 'en' } },
        { '@type': 'WebSite', '@id': `${B}/#site`, url: `${B}/`, name: 'HollaTap', publisher: { '@id': `${B}/#org` }, inLanguage: 'en-NG' },
        { '@type': 'SoftwareApplication', name: 'HollaTap digital business card', url: `${B}/`, applicationCategory: 'BusinessApplication', operatingSystem: 'Web, iOS, Android',
          description: 'Free digital business card and NFC tap card platform made in Lagos, Nigeria. Share your contact, WhatsApp, menu, booking link or Google review page in one tap, no app needed.',
          areaServed: [{ '@type': 'Country', name: 'Nigeria' }],
          offers: [
            { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'NGN' },
            { '@type': 'Offer', name: 'Pro (yearly)', price: String(founding.open ? P.proFounding : P.proAnnual), priceCurrency: 'NGN' },
            { '@type': 'Offer', name: 'Teams (per staff, yearly)', price: String(P.teamSeat), priceCurrency: 'NGN' },
          ], publisher: { '@id': `${B}/#org` } },
        { '@type': 'Product', name: 'HollaTap NFC business card', description: 'A tap-to-share NFC business card with a QR code on the back. Opens your HollaTap digital business card on any phone, no app needed.',
          image: `${B}/brand/nfc-mockup.png`, brand: { '@type': 'Brand', name: 'HollaTap' },
          offers: { '@type': 'Offer', price: String(P.nfcCard), priceCurrency: 'NGN', availability: 'https://schema.org/InStock', areaServed: 'NG', url: `${B}/welcome#nfc` } },
      ],
  };
}

router.get('/for-teams', async (req, res) => {
  res.render('for-teams', {
    sent: req.query.sent === '1',
    endBand: {
      title: 'Give your team a card worth tapping.',
      text: "Set-up takes minutes. We're on WhatsApp if you want help.",
      btns: [{ href: '/signup/company', label: 'Set up my team', cls: 'dark' },
        config.whatsappNumber ? { href: `https://wa.me/${config.whatsappNumber}`, label: 'Chat on WhatsApp', cls: 'clear', ext: true } : { href: '#enterprise', label: 'Enterprise quote', cls: 'clear' }],
    },
    title: 'HollaTap for companies: staff business cards on one dashboard',
    seoTitle: 'Digital Business Cards for Companies & Staff in Nigeria | HollaTap',
    canonical: '/for-teams',
    jsonld: {
      '@context': 'https://schema.org', '@type': 'Service', name: 'HollaTap Teams: digital and NFC business cards for staff',
      provider: { '@type': 'Organization', name: 'HollaTap', url: `${config.baseUrl}/` }, areaServed: 'NG',
      offers: [
        { '@type': 'Offer', name: 'Teams, per staff per year', price: String(config.pricing.teamSeat), priceCurrency: 'NGN' },
        { '@type': 'Offer', name: 'Teams 50+ staff, per staff per year', price: String(config.pricing.teamSeat50), priceCurrency: 'NGN' },
      ],
    },
    description: 'Digital and NFC business cards for your whole team. One dashboard, locked company design, verified badge, cards switched off when staff leave. From ₦20,000 per staff a year.',
    marketing: true,
  });
});

// Live demo: HollaTap's own card. Saving it saves HollaTap's contact.
const DEMO = {
  id: 0, slug: 'demo', template: 'classic', accent: '#0F1B2D', logo: true,
  full_name: 'HollaTap', job_title: 'Your business card, one tap away', company: 'Rhinowinks',
  bio: 'This is a live HollaTap card. Tap Save contact to see what your customers will see when they scan your QR or tap your NFC card.',
  phone: '+234 904 736 3235', whatsapp: '+234 904 736 3235', email: 'global@hollatap.com', website: 'https://hollatap.com',
};
router.get('/demo/logo', (req, res) => res.sendFile(require('path').join(__dirname, '..', '..', 'public', 'brand', 'app-icon-180.png')));
router.get('/demo/contact.vcf', async (req, res) => {
  const logoBase64 = (await sharp(require('path').join(__dirname, '..', '..', 'public', 'brand', 'app-icon-180.png')).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer()).toString('base64');
  res.setHeader('Content-Disposition', 'attachment; filename="hollatap.vcf"');
  res.type('text/vcard').send(buildVCard({ ...DEMO, full_name: 'HollaTap', company: 'HollaTap' }, { url: `${siteUrl(req)}/demo`, logoBase64 }));
});
router.get('/demo', (req, res) => {
  res.render('card-public', {
    title: 'HollaTap live demo card', card: DEMO,
    links: [{ label: 'Make my free card', url: '/signup' }, { label: 'For companies', url: '/for-teams' }],
    footer: true, verified: false, teamName: null, founding: false, onAccent: '#FFFFFF',
    wa: waNumber(DEMO.whatsapp), url: `${siteUrl(req)}/demo`, leadsOpen: false, leadSent: false, isOwner: false, demo: true,
  });
});

router.get('/instant', (req, res) => {
  res.render('instant', {
    title: 'Make an Instant Card: nothing stored', TEMPLATES,
    seoTitle: 'Free QR Code Business Card Maker, No Sign-up | HollaTap',
    description: 'Make a QR code business card on your phone in a minute. No sign-up, nothing stored. Download your QR code, contact file (vCard) and card image for free.',
    canonical: '/instant',
  });
});

router.get('/privacy', (req, res) => res.render('privacy', { title: 'Privacy notice' }));
router.get('/terms', (req, res) => res.render('terms', { title: 'Terms of service' }));
router.get('/affiliates', (req, res) => res.render('affiliates', { title: 'Earn with HollaTap' }));

router.get('/robots.txt', (req, res) => {
  const rules = ['Allow: /$', 'Allow: /welcome', 'Allow: /instant', 'Allow: /upgrade', 'Allow: /for-teams', 'Allow: /for/', 'Allow: /guides/', 'Allow: /blog', 'Allow: /demo', 'Allow: /affiliates',
    'Allow: /signup', 'Allow: /sitemap.xml', 'Allow: /privacy', 'Allow: /terms', 'Allow: /brand/', 'Allow: /img/', 'Allow: /css/', 'Allow: /js/', 'Disallow: /'];
  // Search engines and AI search assistants may read the public pages; cards and accounts stay private.
  const bots = ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'Google-Extended', 'PerplexityBot', 'ClaudeBot', 'Claude-SearchBot', 'Applebot', '*'];
  res.type('text/plain').send(bots.map((b) => [`User-agent: ${b}`, ...rules].join('\n')).join('\n\n') + `\n\nSitemap: ${config.baseUrl}/sitemap.xml\n`);
});

// Email flyers. The token stops people guessing other flyers' addresses.
router.get('/m/:file', async (req, res) => {
  const m = String(req.params.file).match(/^(\d+)-([a-f0-9]{16})\.(jpg|png)$/);
  const crm = require('../lib/crm');
  if (!m || m[2] !== crm.flyerToken(Number(m[1]))) return res.status(404).end();
  const img = await db('mail_images').where({ id: Number(m[1]) }).first();
  if (!img) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=2592000, immutable').type(img.type).send(img.data);
});

router.get('/unsubscribe/:id/:token', async (req, res) => {
  const crm = require('../lib/crm');
  const id = Number(req.params.id);
  const ok = id && req.params.token === crm.unsubToken(id);
  if (ok) {
    await db('crm_contacts').where({ id }).update({ email_ok: false, updated_at: new Date() });
    const c = await db('crm_contacts').where({ id }).first();
    if (c && c.user_id) await db('users').where({ id: c.user_id }).update({ marketing_opt_in: false });
    if (c) await crm.log(c.id, null, 'system', 'Unsubscribed from marketing emails');
  }
  res.render('error', { title: ok ? 'You are unsubscribed' : 'Link not valid', message: ok ? "You won't get marketing emails from HollaTap again. You'll still get emails you need, such as sign-in codes and receipts." : 'This unsubscribe link is not valid. Email global@hollatap.com and we will remove you.' });
});

router.get('/sitemap.xml', (req, res) => {
  const pages = [['/', '1.0', 'weekly'], ['/welcome', '0.9', 'weekly'], ['/for-teams', '0.9', 'weekly'], ['/upgrade', '0.8', 'weekly'], ['/instant', '0.8', 'monthly'],
    ['/for/restaurants', '0.8', 'monthly'], ['/for/real-estate', '0.8', 'monthly'], ['/guides/nfc-business-card-price-nigeria', '0.8', 'monthly'],
    ...require('./blog').blogPaths.map((u) => [u, u === '/blog' ? '0.8' : '0.7', u === '/blog' ? 'weekly' : 'monthly']),
    ['/demo', '0.6', 'monthly'], ['/signup', '0.6', 'monthly'], ['/affiliates', '0.4', 'monthly'], ['/privacy', '0.2', 'yearly'], ['/terms', '0.2', 'yearly']];
  const today = new Date().toISOString().slice(0, 10);
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
    .map(([u, pr, f]) => `  <url><loc>${config.baseUrl}${u}</loc><lastmod>${today}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`)
    .join('\n')}\n</urlset>\n`);
});

router.get('/go/:id', async (req, res) => {
  const p = await db('promos').where({ id: req.params.id, active: true }).first();
  if (!p) return res.redirect('/');
  await db('promos').where({ id: p.id }).increment('clicks', 1);
  const u = new URL(p.url);
  u.searchParams.set('utm_source', 'hollatap');
  u.searchParams.set('utm_medium', 'promo');
  u.searchParams.set('utm_campaign', `promo-${p.id}`);
  res.redirect(u.toString());
});

router.post('/enquiry', enquiryLimiter, antibot.check({ human: true, silent: (req) => (req.body.back === 'for-teams' ? '/for-teams?sent=1#enterprise' : '/upgrade?sent=1#services') }), async (req, res) => {
  const product = clean(req.body.product, 60);
  const name = clean(req.body.name, 120);
  const email = cleanEmail(req.body.email);
  if (!product || !name || !email) {
    req.session.flash = { type: 'warn', text: 'Add your name and a valid email so we can reply.' };
    return res.redirect(req.body.back === 'for-teams' ? '/for-teams#enterprise' : '/upgrade#services');
  }
  const row = { user_id: req.user ? req.user.id : null, product, name, email, phone: cleanPhone(req.body.phone), company: clean(req.body.company, 160), message: clean(req.body.message, 2000) };
  const [eid] = await db('enquiries').insert(row).returning('id');
  await require('../lib/crm').upsertFromEnquiry({ ...row, id: typeof eid === 'object' ? eid.id : eid }).catch((e) => console.error('[crm]', e.message));
  // Text the sales line straight away so someone can reply within 5 minutes.
  if (config.enquiryAlertPhone) {
    const alert = `HollaTap enquiry (${product}): ${row.name}${row.company ? `, ${row.company}` : ''}. ${row.phone || row.email}. ${String(row.message || '').slice(0, 70)}`.slice(0, 300);
    require('../lib/sms').sendOne(config.enquiryAlertPhone, alert, 'dnd')
      .then((r) => db('crm_messages').insert({ channel: 'sms', to: r.to || config.enquiryAlertPhone, body: alert, kind: 'alert', status: r.status, provider_ref: r.ref || null, error: r.error || null }))
      .catch((e) => console.error('[enquiry sms]', e.message));
  }
  for (const admin of config.adminEmails) {
    await mailer.send({
      to: admin,
      subject: `New enquiry: ${product}`,
      title: `New ${product} enquiry`,
      html: (() => { const e = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;'); return `<p><b>${e(row.name)}</b> (${e(row.email)}${row.phone ? ', ' + e(row.phone) : ''})${row.company ? ' at ' + e(row.company) : ''}</p><p>${e(row.message)}</p>`; })(),
      text: `${row.name} ${row.email} ${row.phone || ''} ${row.company || ''}: ${row.message || ''}`,
    }).catch(() => {});
  }
  res.redirect(req.body.back === 'for-teams' ? '/for-teams?sent=1#enterprise' : '/upgrade?sent=1#services');
});

// NFC tag: unclaimed -> claim flow; claimed -> the card
router.get('/t/:code', async (req, res) => {
  const tag = await db('nfc_tags').where({ code: String(req.params.code).toUpperCase() }).first();
  if (!tag) return res.status(404).render('error', { title: 'Card not recognised', message: 'This NFC card is not registered.' });
  if (!tag.card_id) return res.redirect(`/claim/${tag.code}`);
  const card = await db('cards').where({ id: tag.card_id }).first();
  if (!card) return res.redirect(`/claim/${tag.code}`);
  res.redirect(`/${card.slug}?src=nfc`);
});

async function loadCard(slug) {
  if (!/^[a-z0-9-]{3,64}$/.test(slug)) return null;
  const card = await db('cards').where({ slug }).first();
  if (!card || !card.active) return null;
  return card;
}

router.get('/:slug/logo', async (req, res) => {
  const card = await loadCard(req.params.slug);
  if (!card || !card.logo) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=3600');
  res.type(card.logo_type || 'image/webp').send(card.logo);
});

router.get('/:slug/contact.vcf', async (req, res) => {
  const card = await loadCard(req.params.slug);
  if (!card) return res.sendStatus(404);
  let logoBase64 = null;
  if (card.logo) {
    try {
      logoBase64 = (await sharp(card.logo).flatten({ background: '#ffffff' }).resize(256, 256, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer()).toString('base64');
    } catch { /* ignore */ }
  }
  await db('cards').where({ id: card.id }).increment('saves', 1);
  metrics.track('save', card);
  const fname = (card.full_name || 'contact').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  res.setHeader('Content-Disposition', `attachment; filename="${fname}.vcf"`);
  res.type('text/vcard').send(buildVCard(card, { url: publicUrl(card), logoBase64 }));
});

router.post('/:slug/lead', leadLimiter, antibot.check({ human: true, silent: (req) => `/${encodeURIComponent(req.params.slug)}?lead=1` }), async (req, res) => {
  const card = await loadCard(req.params.slug);
  if (!card) return res.sendStatus(404);
  if (req.body.website_url) return res.redirect(`/${card.slug}?lead=1`); // honeypot
  const name = clean(req.body.name, 120);
  const email = cleanEmail(req.body.email);
  const phone = cleanPhone(req.body.phone);
  if (!name || (!email && !phone) || req.body.consent !== 'on') {
    req.session.flash = { type: 'warn', text: 'Add your name, an email or phone, and tick the consent box.' };
    return res.redirect(`/${card.slug}#share-back`);
  }
  const owner = await db('users').where({ id: card.user_id }).first();
  const plan = await effectivePlan(owner);
  const lead = { card_id: card.id, name, email, phone, company: clean(req.body.company, 160), message: clean(req.body.message, 1000) };
  await db('leads').insert(lead);
  metrics.track('lead', card);
  const vcfFile = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contact';
  await mailer.send({
    attachments: [{ filename: `${vcfFile}.vcf`, content: leadVCard(lead, card.full_name), contentType: 'text/vcard' }],
    to: owner.email,
    subject: `${name} shared their details with you`,
    title: 'New contact from your HollaTap card',
    html: `<p><b>${name.replace(/</g, '&lt;')}</b>${lead.company ? ' (' + lead.company.replace(/</g, '&lt;') + ')' : ''}</p><p>${email ? 'Email: ' + email + '<br>' : ''}${phone ? 'Phone: ' + phone : ''}</p>${lead.message ? '<p>' + lead.message.replace(/</g, '&lt;') + '</p>' : ''}<p><b>To save ${name.replace(/</g, '&lt;').split(' ')[0]} to your phone:</b> open the attached contact file (${vcfFile}.vcf) and tap Save or Add contact.</p><p><a href="${config.baseUrl}/cards/${card.id}/leads" style="color:#C2410C">See all your leads</a></p>`,
    text: `${name} ${email || ''} ${phone || ''}`,
  }).catch(() => {});
  req.session.flash = { type: 'success', text: `Thanks, ${name}. ${card.full_name.split(' ')[0]} has your details.` };
  res.redirect(`/${card.slug}?lead=1`);
});

router.get('/:slug', async (req, res, next) => {
  const card = await loadCard(req.params.slug);
  if (!card) return next();
  const owner = await db('users').where({ id: card.user_id }).first();
  const plan = await effectivePlan(owner);
  const isOwner = req.user && req.user.id === card.user_id;

  const viewSrc = ['qr', 'nfc'].includes(req.query.src) ? req.query.src : 'link';
  const human = !isOwner && !metrics.isBot(req);
  // Card modes (paid): QR/NFC hits go straight to the chosen destination.
  if (!isOwner && plan !== 'free' && card.mode !== 'profile' && req.query.view !== 'card') {
    const counted = async () => { if (human) { await db('cards').where({ id: card.id }).increment('views', 1); metrics.track('view', card, `${viewSrc}-mode`); } };
    if (card.mode === 'whatsapp' && (card.whatsapp || card.phone)) {
      const n = waNumber(card.whatsapp || card.phone);
      if (n) { await counted(); return res.redirect(`https://wa.me/${n}`); }
    } else if (card.mode_url) {
      await counted();
      return res.redirect(card.mode_url);
    }
  }

  if (human) { await db('cards').where({ id: card.id }).increment('views', 1); metrics.track('view', card, viewSrc); }
  let team = null;
  if (card.team_id) {
    team = await db('teams').where({ id: card.team_id }).first();
  }
  // Lead capture available unless the free monthly allowance is used up
  let leadsOpen = true;
  if (plan === 'free') {
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    const n = Number((await db('leads').join('cards', 'leads.card_id', 'cards.id').where('cards.user_id', owner.id).where('leads.created_at', '>=', start).count({ n: 'leads.id' }).first()).n);
    leadsOpen = n < config.limits.free.leadsPerMonth;
  }
  res.render('card-public', {
    title: `${card.full_name}${card.company ? ' · ' + card.company : ''}`,
    card,
    links: JSON.parse(card.links_json || '[]'),
    footer: showFooter(card, plan),
    verified: !!(team && team.verified && isFuture(team.paid_until)),
    teamName: team ? team.name : null,
    partnerLabel: team && team.partner_label && isFuture(team.paid_until) ? team.partner_label : null,
    founding: !!owner.founding_member,
    onAccent: onColour(card.accent),
    wa: waNumber(card.whatsapp || ''),
    url: publicUrl(card),
    leadsOpen,
    leadSent: req.query.lead === '1',
    isOwner,
    noindex: true,
  });
});

module.exports = router;
