const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieSession = require('cookie-session');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const { db, migrate } = require('./db');
const { loadUser, isAdmin } = require('./lib/auth');
const csrf = require('./lib/csrf');
const { seedPromos } = require('./lib/promos');
const { naira } = require('./lib/util');
const jobs = require('./jobs');

const app = express();
// Changes on every deploy, so browsers fetch fresh styles and scripts.
const ASSET_V = (process.env.RENDER_GIT_COMMIT || Date.now().toString(36)).slice(0, 10);
app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// Google's tag (Ads + GA4) needs these hosts, but only once its IDs are set.
const G = config.adsEnabled ? {
  script: ['https://*.googletagmanager.com', 'https://www.googleadservices.com', 'https://www.google.com', 'https://googleads.g.doubleclick.net'],
  img: ['https://*.google-analytics.com', 'https://*.googletagmanager.com', 'https://*.g.doubleclick.net', 'https://www.googleadservices.com', 'https://www.google.com', 'https://www.google.com.ng'],
  connect: ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com', 'https://*.g.doubleclick.net', 'https://www.googleadservices.com', 'https://www.google.com', 'https://pagead2.googlesyndication.com'],
  frame: ['https://bid.g.doubleclick.net', 'https://td.doubleclick.net', 'https://www.googletagmanager.com'],
} : { script: [], img: [], connect: [], frame: [] };

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'", 'https://challenges.cloudflare.com', ...G.script],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:', 'blob:', ...G.img],
        'connect-src': ["'self'", ...G.connect],
        'frame-src': ['https://challenges.cloudflare.com', ...G.frame],
        'worker-src': ["'self'", 'blob:'],
        'form-action': ["'self'", 'https://checkout.paystack.com'],
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// Paystack webhook needs the raw body for signature checks — mount before body parsers.
app.use('/webhooks', require('./routes/webhooks'));

app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(express.json({ limit: '200kb' }));
// Server-to-server link with the Rhinowinks Team Portal (key-checked JSON, no session, no CSRF).
app.use('/api/crm-link', require('./routes/crmlink'));
app.use(
  cookieSession({
    name: 'ht_sess',
    keys: [config.sessionSecret],
    maxAge: 30 * 24 * 3600 * 1000,
    sameSite: 'lax',
    httpOnly: true,
    secure: config.isProd,
  })
);
// Styles and scripts are re-checked on every visit (cheap 304s) so updates show at once; images can cache for a week.
app.use('/', express.static(path.join(__dirname, '..', 'public'), {
  maxAge: config.isProd ? '7d' : 0,
  setHeaders: (res, file) => { if (/\.(css|js|mjs)$/.test(file)) res.setHeader('Cache-Control', 'no-cache'); },
}));

// Capture referral codes (?ref=XXXX) for 30 days.
app.use((req, res, next) => {
  if (req.query.ref && /^[A-Z0-9]{4,16}$/i.test(req.query.ref) && !req.session.uid) {
    req.session.ref = String(req.query.ref).toUpperCase();
  }
  next();
});

app.use((req, res, next) => {
  res.locals.config = config;
  res.locals.v = ASSET_V;
  res.locals.naira = naira;
  res.locals.path = req.path;
  res.locals.flash = req.session.flash || null;
  if (req.session.flash) delete req.session.flash;
  next();
});
// "Keep me logged in": 90 days if ticked, otherwise 30.
app.use((req, res, next) => {
  if (req.session && req.session.keep90) req.sessionOptions.maxAge = 90 * 24 * 3600 * 1000;
  next();
});
app.use((req, res, next) => loadUser(req, res, next).catch(next));
app.use((req, res, next) => {
  res.locals.isAdmin = !!require('./lib/crm').roleOf(req.user);
  next();
});
app.use(require('./lib/metrics').middleware);
// Google tag on public and member pages (not the staff panel). A new sign-up is reported once, on the first page they see after it.
app.use((req, res, next) => {
  res.locals.ads = config.adsEnabled && !req.path.startsWith('/admin') ? config.ads : null;
  res.locals.signupConversion = null;
  const s = req.session && req.session.newSignup;
  if (s) {
    if (!res.locals.ads || Date.now() - (s.t || 0) > 30 * 60 * 1000) delete req.session.newSignup;
    else {
      const render = res.render.bind(res);
      res.render = (...args) => { delete req.session.newSignup; res.locals.signupConversion = s; return render(...args); };
    }
  }
  next();
});
app.use(require('./lib/investor').healthMiddleware);
// "Get your own free card" on someone's card: remember which card brought this visitor, and count the tap.
app.use((req, res, next) => {
  const c = Number(req.query.c);
  if (req.method === 'GET' && req.query.src === 'card' && Number.isInteger(c) && c > 0 && !req.user && req.session && req.session.viaCard !== c) {
    req.session.viaCard = c;
    db('cards').where({ id: c }).first().then((card) => card && require('./lib/metrics').track('cta', card, 'card')).catch(() => {});
  }
  next();
});
app.use(csrf);
app.use(require('./lib/antibot').locals);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.env === 'test' ? 500 : 20, standardHeaders: true, legacyHeaders: false, skip: (req) => req.method !== 'POST' });
app.use(['/login', '/verify', '/signup', '/forgot-password', '/reset-password'], authLimiter);

app.get('/health', (req, res) => res.json({ ok: true }));
app.use(require('./routes/auth'));
app.use(require('./routes/pay'));
app.use(require('./routes/dashboard'));
app.use(require('./routes/teams'));
app.use(require('./routes/partners'));
app.use(require('./routes/adminauth'));
app.use(require('./routes/admin'));
app.use(require('./routes/landing'));
app.use(require('./routes/blog'));
app.use(require('./routes/public')); // last: contains /:slug

app.use((req, res) => res.status(404).render('error', { title: 'Not found', message: 'That page does not exist.' }));
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).render('error', { title: 'File too large', message: 'Logos must be under 3 MB. Go back and choose a smaller file.' });
  }
  res.status(500).render('error', { title: 'Something went wrong', message: 'Please try again. If it keeps happening, email ' + config.supportEmail + '.' });
});

async function start() {
  await migrate();
  await seedPromos();
  await require('./lib/crm').seedDefaults();
  // Ensure admin emails are flagged as admin
  if (config.adminEmails.length) await db('users').whereIn('email', config.adminEmails).update({ is_admin: true });
  jobs.start();
  if (config.env !== 'test') db('audit').insert({ event: 'app_start', detail: process.env.RENDER_GIT_COMMIT ? String(process.env.RENDER_GIT_COMMIT).slice(0, 12) : '' }).catch(() => {});
  return app.listen(config.port, () => console.log(`HollaTap running on ${config.baseUrl} (port ${config.port})`));
}

if (require.main === module) {
  start().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { app, start };
