require('dotenv').config();

const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);

const config = {
  env: env('NODE_ENV', 'development'),
  port: parseInt(env('PORT', '3000'), 10),
  baseUrl: env('BASE_URL', 'http://localhost:3000').replace(/\/$/, ''),
  brand: env('BRAND_NAME', 'HollaTap'),
  company: env('COMPANY_NAME', 'Rhinowinks LLC'),
  // Every new enquiry is texted here so someone can reply within minutes.
  enquiryAlertPhone: env('ENQUIRY_ALERT_PHONE', '07033996992'),
  supportEmail: env('SUPPORT_EMAIL', 'global@hollatap.com'),
  // HollaTap messages its own sign-ups (reminders, greetings, offers). Lead import, manual contacts and
  // marketing to people who have not signed up run from the Rhinowinks CRM. CRM_FULL=on brings those back here.
  crmFull: env('CRM_FULL', 'off') === 'on',
  adminEmails: env('ADMIN_EMAILS', 'global@hollatap.com').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  whatsappNumber: env('WHATSAPP_NUMBER', '2349047363235'), // wa.me format, no +
  supportPhone: env('SUPPORT_PHONE', '+234 904 736 3235'),
  demoBookingUrl: env('DEMO_BOOKING_URL', 'https://calendly.com/rhinowinks/demo-booking'),
  sessionSecret: env('SESSION_SECRET', 'dev-only-change-me-please-0123456789'),
  databaseUrl: env('DATABASE_URL', ''),
  sqliteFile: env('SQLITE_FILE', './data/hollatap.sqlite'),
  smtp: {
    host: env('SMTP_HOST', ''),
    port: parseInt(env('SMTP_PORT', '465'), 10),
    user: env('SMTP_USER', ''),
    pass: env('SMTP_PASS', ''),
    from: env('MAIL_FROM', 'HollaTap <global@hollatap.com>'),
  },
  paystack: {
    secret: env('PAYSTACK_SECRET_KEY', ''),
    public: env('PAYSTACK_PUBLIC_KEY', ''),
  },
  termii: { apiKey: env('TERMII_API_KEY', ''), senderId: env('TERMII_SENDER_ID', 'HollaTap'), baseUrl: env('TERMII_BASE_URL', 'https://api.ng.termii.com').replace(/\/$/, ''),
    // Promotional sender IDs only work on the 'generic' route. Set to 'dnd' once a transactional sender ID is approved.
    serviceChannel: env('TERMII_SERVICE_CHANNEL', 'generic') },
  google: { clientId: env('GOOGLE_CLIENT_ID', ''), clientSecret: env('GOOGLE_CLIENT_SECRET', '') },
  turnstile: { site: env('TURNSTILE_SITE_KEY', ''), secret: env('TURNSTILE_SECRET_KEY', '') },
};

config.isProd = config.env === 'production';
config.mailEnabled = !!(config.smtp.host && config.smtp.user);
config.paymentsEnabled = !!config.paystack.secret;

// Pricing in kobo-free naira (integers). Change here only.
config.pricing = {
  proAnnual: 25000,
  proFounding: 20000,
  foundingLimit: 5000,
  foundingEnds: '2026-12-31T23:59:59+01:00',
  footerRemoval: 5000,
  teamSeat: 30000,
  teamSeat50: 20000,
  teamMinSeats: 5,
  teamCardIncludedFrom: 20,
  teamCardsIncluded: 5, // free NFC cards for a team of 20+ staff; more cards are paid
  nfcCard: 15000,
  nfcReplacement: 12000,
  friendDiscountPct: 10,
  userCredit: 5000,
  affiliatePct: 20,
  affiliateLaunchPct: 25,
  affiliateTopPct: 30,
  affiliateTopThreshold: 20,
  affiliateNfcPct: 10,
  launchEnds: '2027-02-28T23:59:59+01:00',
  trialDays: 14,
  refundWindowDays: 30,
  minPayout: 5000,
};

config.limits = {
  free: { cards: 2, links: 4, leadsPerMonth: 10 },
  pro: { cards: 5, links: 50, leadsPerMonth: 100000 },
  team: { cards: 5, links: 50, leadsPerMonth: 100000 },
};

config.smsEnabled = !!config.termii.apiKey;
// Link with the Rhinowinks Team Portal (crm.rhinowinks.xyz): one shared key, set on Render on both sides.
// Without it the link endpoints answer 503 and nothing is shared.
config.crmLink = { key: String(env('CRM_LINK_KEY', '')), portalUrl: String(env('CRM_PORTAL_URL', 'https://crm.rhinowinks.xyz')) };
// Growth targets shown on the investor page. Progress is shown as totals and weekly pace, never a daily quota.
config.targets = {
  start: process.env.TARGET_START || '2026-12-13',
  goal1: parseInt(process.env.TARGET_GOAL1 || '200000', 10), goal1Days: parseInt(process.env.TARGET_GOAL1_DAYS || '45', 10),
  goal2: parseInt(process.env.TARGET_GOAL2 || '2000000', 10), goal2By: process.env.TARGET_GOAL2_BY || '2027-12-31',
};
// What one SMS costs on Termii, for the costs page (naira).
config.smsUnitCost = parseFloat(process.env.SMS_UNIT_COST_NAIRA || '5');
config.googleEnabled = !!(config.google.clientId && config.google.clientSecret);
// Google Ads and Google Analytics 4. Nothing loads until these are set on Render.
// GOOGLE_ADS_ID looks like AW-123456789, GOOGLE_ADS_SIGNUP_LABEL is the label of the sign-up conversion, GA4_ID looks like G-ABC123XYZ.
{
  const pick = (k, re) => { const v = String(env(k, '')).trim(); return re.test(v) ? v : ''; };
  config.ads = {
    googleAdsId: pick('GOOGLE_ADS_ID', /^AW-\d{6,15}$/),
    signupLabel: pick('GOOGLE_ADS_SIGNUP_LABEL', /^[A-Za-z0-9_-]{4,40}$/),
    ga4Id: pick('GA4_ID', /^G-[A-Z0-9]{4,20}$/),
    signupValue: parseInt(env('GOOGLE_ADS_SIGNUP_VALUE', '375'), 10) || 0, // naira one sign-up is worth, for bidding
  };
  config.adsEnabled = !!(config.ads.googleAdsId || config.ads.ga4Id);
}
module.exports = config;
