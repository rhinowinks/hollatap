// Search landing pages: use cases and the NFC card buying guide.
// Prices and promises come from config so the pages never disagree with checkout.
const express = require('express');
const config = require('../config');
const { naira } = require('../lib/util');

const router = express.Router();
const P = config.pricing;

function pages() {
  return {
    '/for/restaurants': {
      seoTitle: 'Digital Menu, Booking & Google Review Cards for Restaurants and Salons in Lagos | HollaTap',
      description: `Put a HollaTap card on every table or counter. Guests tap or scan to open your menu, book, chat on WhatsApp or leave a Google review. Free to start, NFC cards ${naira(P.nfcCard)}.`,
      kicker: 'Restaurants, lounges, salons and shops',
      h1: 'One tap to your menu, bookings and Google reviews.',
      lead: 'Put a HollaTap card on every table, counter or mirror. Customers tap it or scan the QR code and land exactly where you want them: today\'s menu, your booking page, your WhatsApp or your Google review page. No app, no printing new menus.',
      sections: [
        { h: 'What customers can do with one tap', items: [
          ['Open your menu', 'Link the card to your menu page or PDF. Change the menu and every card shows the new one straight away.'],
          ['Leave a Google review', 'A happy customer at the counter reviews you before they leave, while the meal or the haircut is fresh.'],
          ['Book the next visit', 'Add your booking link so clients book their next appointment from the chair.'],
          ['Chat or order on WhatsApp', 'Orders and questions go straight to your WhatsApp, with your number saved on their phone.'],
        ] },
        { h: 'Why it beats printed menus and flyers', items: [
          ['Update once, change everywhere', 'New prices or a new dish? Edit your card and every table card is up to date.'],
          ['Works on every phone', 'Newer phones open it with a tap; every other phone scans the QR code on the back.'],
          ['See what works', 'Pro and Teams show how often your cards are viewed and saved.'],
        ] },
      ],
      faq: [
        ['Do customers need an app?', 'No. The card opens in the phone\'s browser from a tap or a QR scan.'],
        ['How much is an NFC table card?', `${naira(P.nfcCard)} per card, delivered in Lagos in 2 to 3 working days. You can start free with just the QR code.`],
        ['Can I have different cards for menu and reviews?', 'Yes, on Pro: you get up to 5 cards, and each can point to a different page. The free plan has two cards.'],
      ],
    },
    '/for/real-estate': {
      seoTitle: 'Digital Business Cards for Estate Agents & Realtors in Lagos | HollaTap',
      description: `Realtors and property developers in Lagos: share your contact with a tap at every viewing, collect buyer details and follow up on WhatsApp. Free digital card, NFC cards ${naira(P.nfcCard)}.`,
      kicker: 'Estate agents, realtors and property developers',
      h1: 'Buyers save your number before they leave the viewing.',
      lead: 'At a viewing or an open house, hand nobody paper. Tap your HollaTap card on their phone and your name, number, WhatsApp and listings land straight in their contacts. Interested buyers can send you their details back in one step.',
      sections: [
        { h: 'Built for how property is sold in Lagos', items: [
          ['Save in one tap', 'Your contact goes into the buyer\'s phone with your photo and company, not into a pocket where paper cards get lost.'],
          ['Buyers send you their details', 'Your card has a "share my details" form. Each enquiry arrives in your email, ready to save to your phone.'],
          ['Your listings and WhatsApp', 'Add links to your listings, your website, Instagram and WhatsApp, all on one card.'],
          ['Change details any time', 'New number or new agency? Edit once; the same card and QR code show the new details.'],
        ] },
        { h: 'For agencies and developers', items: [
          ['Every agent on brand', 'With Teams, set your company design once and invite agents from a spreadsheet.'],
          ['Leads stay with the business', 'When an agent leaves, switch off their card. Their contacts and enquiries stay with the company.'],
        ] },
      ],
      faq: [
        ['Do buyers need to download anything?', 'No. Your card opens in their phone\'s browser, on iPhone and Android.'],
        ['What does it cost?', `The digital card is free. NFC tap cards are ${naira(P.nfcCard)}. Teams for agencies is ${naira(P.teamSeat)} per agent a year (${naira(P.teamSeat50)} from 50 agents).`],
      ],
    },
    '/guides/nfc-business-card-price-nigeria': {
      seoTitle: 'NFC Business Card Price in Nigeria: 2027 Buying Guide | HollaTap',
      description: `How much an NFC business card costs in Nigeria, what to look for in the chip, which phones can read it, and where to buy in Lagos. HollaTap NFC cards cost ${naira(P.nfcCard)}.`,
      kicker: 'Buying guide',
      h1: 'NFC business card prices in Nigeria: what to know before you buy',
      lead: 'An NFC business card shares your contact when someone holds it near their phone. This guide explains what you are paying for, what affects the price, and what to check before you order.',
      article: [
        ['What an NFC business card is', 'It is a card with a small NFC chip inside, usually PVC or metal. The chip holds a web link. When a phone touches the card, the phone opens that link: your digital business card, where the person saves your contact in one tap. A good card also has a QR code on the back for phones that cannot read NFC.'],
        ['What NFC business cards cost in Nigeria', `Prices in Lagos commonly run from about ${naira(15000)} for a printed PVC card to ${naira(50000)} or more for metal cards and custom designs. A HollaTap NFC card is ${naira(P.nfcCard)}, delivered in Lagos in 2 to 3 working days, and a replacement for a lost card is ${naira(P.nfcReplacement)}.`],
        ['One-off price or yearly plan?', 'Some suppliers charge once for the card and the profile. Others, including HollaTap, keep the digital card free and charge yearly only for extras such as more cards, statistics, leads and team management. Ask what happens to your profile if the supplier stops trading, and whether your card still works if you stop paying.'],
        ['The chip matters', 'Look for an NXP NTAG215 or NTAG216 chip. These work with iPhones and Android phones. Avoid cards built on older MIFARE Classic chips, which many phones, especially iPhones, cannot read.'],
        ['Which phones can read it', 'iPhone XR and newer read NFC cards without an app. Most mid-range and premium Android phones have NFC; on some it must be switched on in settings. For any phone without NFC, the QR code on the back does the same job.'],
        ['Questions to ask before you buy', 'Can I change my details without a new card? Is there a QR code as backup? What happens if I lose the card? Can my company manage staff cards in one place? Can people send me their details back, so I get leads and not just give my number away?'],
        ['For companies', `If you are buying for a team, look for one dashboard, a locked company design and a way to switch off cards when staff leave. HollaTap Teams is ${naira(P.teamSeat)} per staff a year, ${naira(P.teamSeat50)} from 50 staff, and branded staff tap cards at ${naira(P.nfcCard)} per card (${P.teamCardsIncluded} free for teams of ${P.teamCardIncludedFrom} or more).`],
      ],
      faq: [
        ['How much is an NFC business card in Nigeria?', `Commonly from about ${naira(15000)} to ${naira(50000)}. A HollaTap NFC card is ${naira(P.nfcCard)}, delivered in Lagos in 2 to 3 working days.`],
        ['Does the other person need an app?', 'No. Modern iPhones and Android phones open the card in the browser. Phones without NFC scan the QR code instead.'],
        ['Can I start without buying a card?', 'Yes. HollaTap digital business cards are free, with a QR code and link you can share on WhatsApp. Add a tap card later if you want one.'],
      ],
    },
  };
}

for (const [path, pg] of Object.entries(pages())) {
  router.get(path, (req, res) => {
    const page = pages()[path];
    const B = config.baseUrl;
    res.render('landing', {
      title: page.h1, seoTitle: page.seoTitle, description: page.description, canonical: path,
      page, marketing: true,
      jsonld: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': page.article ? 'Article' : 'WebPage', name: page.h1, headline: page.h1, url: `${B}${path}`, inLanguage: 'en-NG',
            publisher: { '@type': 'Organization', name: 'HollaTap', url: `${B}/`, parentOrganization: { '@type': 'Organization', name: config.company, url: 'https://rhinowinks.xyz' } } },
          { '@type': 'FAQPage', mainEntity: page.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
        ],
      },
    });
  });
}

router.landingPaths = Object.keys(pages());
module.exports = router;
