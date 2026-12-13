// HollaTap blog: use-case articles for search and AI answers.
// Prices come from config so articles never disagree with checkout.
const express = require('express');
const config = require('../config');
const { naira } = require('../lib/util');

const router = express.Router();
const P = config.pricing;
const PAPER_PACK = 25000; // typical Lagos price for a pack of 100 printed business cards
const perCard = PAPER_PACK / 100;
const paperYear = (n) => naira((n / 100) * PAPER_PACK);
const PUBLISHED = '2026-12-09';

function posts() {
  return [
    {
      slug: 'best-digital-business-card-apps-nigeria',
      tag: 'Comparison', image: 'compare-apps', imageAlt: 'Illustration comparing card apps priced in dollars with HollaTap priced in naira',
      title: 'Best digital business card apps in Nigeria: HollaTap vs Popl vs Blinq vs HiHello',
      seoTitle: 'Best Digital Business Card Apps in Nigeria (Paid in Naira): HollaTap vs Popl vs Blinq vs HiHello',
      description: 'Comparing the best digital business card apps for Nigerians in 2026: HollaTap, Popl, Blinq and HiHello. Prices, Naira payments, NFC card delivery in Lagos and team features.',
      keywords: 'best digital business card app Nigeria, Popl alternative Nigeria, Blinq alternative, HiHello alternative, digital business card pay in naira, NFC business card Paystack',
      date: '2026-12-09',
      lead: 'Popl, Blinq and HiHello are popular digital business card apps worldwide. For professionals and companies in Nigeria, the questions are simple: can I pay in Naira, can I get a physical tap card delivered quickly, and who do I call when I need help? Here is a fair comparison, with prices as listed on each company\'s site in December 2026.',
      body: [
        ['What to look for', 'A good digital business card app should let people save your contact with one tap, work on iPhone and Android without an app on their side, give you a QR code and a link to share on WhatsApp, and collect the details of people you meet. For companies, you also need one dashboard, a locked brand design and a way to switch off cards when staff leave.'],
        ['HollaTap: built for Nigeria', `HollaTap is made in Lagos by Rhinowinks LLC. The free plan gives you a card with a QR code and link. Pro is ${naira(P.proFounding)} a year at the founding price, and NFC tap cards are ${naira(P.nfcCard)}, delivered in Lagos in 2 to 3 working days. Teams is ${naira(P.teamSeat)} per staff a year, or ${naira(P.teamSeat50)} from 50 staff. You pay in Naira through Paystack by card, bank transfer or USSD, and support is on WhatsApp.`],
        ['Popl', 'Popl is a well-known US platform with strong event and CRM features. It has a free plan; Pro is listed at $7.99 a month and Pro+ at $14.99 a month, and Teams is priced per member, with a minimum of 5 members. Prices are in US dollars, so you need a card that works for dollar payments, and the cost moves with the exchange rate.'],
        ['Blinq', 'Blinq is a polished app from Australia with good design tools and team management. It has a free plan; Premium is listed at $9.99 a month, and Business is charged per card per month with a minimum of 5 cards. Like Popl, it bills in dollars.'],
        ['HiHello', 'HiHello is a US app with a generous free plan, email signatures and a card scanner. Professional is listed at about $8 a month (less when billed yearly), and Business is priced per user. It also bills in dollars.'],
        ['Which should you choose?', `If you need deep US CRM integrations and you already pay for tools in dollars, the international apps are solid choices. If you want to pay in Naira, get a physical tap card delivered in Lagos within days, and talk to a local team on WhatsApp, HollaTap is built for you, and you can start free today with no card details.`],
      ],
      faq: [
        ['Which digital business card app accepts Naira?', `HollaTap charges in Naira through Paystack. Pro is ${naira(P.proFounding)} a year at the founding price, and NFC cards are ${naira(P.nfcCard)}.`],
        ['Is there a free digital business card app in Nigeria?', 'Yes. HollaTap, Popl, Blinq and HiHello all have free plans. HollaTap\'s free plan includes a card with a QR code and link.'],
        ['Are these prices final?', 'International prices are as listed on each company\'s website in December 2026 and can change. Check their sites before you buy.'],
      ],
    },
    {
      slug: 'nfc-google-review-cards-for-restaurants-and-salons-lagos',
      tag: 'Restaurants and salons', image: 'restaurant-reviews', imageAlt: 'Illustration of a tap card opening a five-star Google review page',
      title: 'How Lagos restaurants and salons get more Google reviews with NFC cards',
      seoTitle: 'NFC Google Review Cards for Restaurants, Salons and Shops in Lagos | HollaTap',
      description: 'Restaurants, salons, barbers and shops in Lagos use NFC tap cards and QR stands to collect more Google reviews, share menus and take WhatsApp orders. Here is how.',
      keywords: 'Google review NFC card Nigeria, get more Google reviews Lagos, restaurant QR code menu Nigeria, salon Google reviews, NFC review stand Lagos, digital menu Lagos',
      date: '2026-12-09',
      lead: 'When people in Lagos look for a restaurant, salon or barber, they check Google Maps first, and they pick the place with more and better reviews. Most happy customers would leave a review if you asked at the right moment and made it easy. A tap card on the counter does exactly that.',
      body: [
        ['Why reviews matter so much', 'Google reviews decide who shows up first on Maps and who gets the visit. A business with 300 recent reviews looks safer than one with 12, even if the food or the haircut is just as good. More reviews also give you more words that match what people search, such as "best suya in Lekki" or "braids in Yaba".'],
        ['Ask at the right moment', 'The best time to ask for a review is when the customer is happiest: when the plate is cleared, the haircut is done or the order is handed over. A card on the table or at the counter that says "Tap to review us" turns that moment into a review in under a minute.'],
        ['How the tap works', 'Link a HollaTap card to your Google review page. The customer taps the card with their phone, the review page opens and they tap the stars. Phones without NFC scan the QR code on the back instead. No app is needed.'],
        ['One card for the menu, another for reviews', 'HollaTap Pro gives you up to 5 cards, so you can point one to your menu and one to your Google review link. Change the menu or prices and every table card updates at once, with nothing to reprint.'],
        ['Orders and bookings on WhatsApp', 'Add your WhatsApp and booking link so customers can order again or book their next appointment before they leave. Their phone saves your number with your business name, so you are easy to find next time.'],
        ['Keep it honest', 'Ask every customer, not only the happiest ones, and never pay for reviews or offer rewards for five stars. Google can remove reviews that break its rules. Real, steady reviews from real customers are what lift you on Maps.'],
      ],
      faq: [
        ['Can an NFC card open my Google review page?', 'Yes. Set your card to your Google review link and a tap opens it on the customer\'s phone.'],
        ['How much does it cost?', `The digital card is free. Physical NFC tap cards are ${naira(P.nfcCard)} each, delivered in Lagos in 2 to 3 working days.`],
      ],
    },
    {
      slug: 'nigerian-companies-replacing-paper-cards-with-team-nfc-cards',
      tag: 'For companies', image: 'team-cards', imageAlt: 'Illustration of a stack of branded team tap cards',
      title: 'Why Nigerian companies are replacing paper business cards with team NFC cards',
      seoTitle: 'Team NFC Business Cards for Companies in Nigeria: Bulk Branded Staff Cards | HollaTap',
      description: 'Banks, estate firms, FMCG and oil and gas companies in Nigeria are moving staff from paper business cards to branded team NFC cards. The costs, the control and how to switch.',
      keywords: 'bulk NFC business cards Nigeria, corporate NFC cards Nigeria, branded staff business cards Lagos, company digital business cards, team business cards Nigeria, employee business cards',
      date: '2026-12-09',
      lead: 'For a company with 50, 200 or 1,000 staff, business cards are a quiet but steady cost: print runs, reprints for every promotion and new number, and boxes of cards that leave with staff who resign. More Nigerian companies are switching their teams to branded NFC cards managed from one dashboard.',
      body: [
        ['The hidden cost of paper', `A pack of 100 cards costs about ${naira(PAPER_PACK)} in Lagos. If 100 staff each use 500 cards a year, that is about ${paperYear(50000)} a year on printing, before reprints for promotions, rebrands and new phone numbers.`],
        ['What a team NFC card does', 'Each staff member gets a physical card in your company design. A tap on any phone saves their name, title, direct line, WhatsApp and the company website. The same card has a QR code and a link to share on WhatsApp and email.'],
        ['Control from one dashboard', 'Lock the company design so every card is on brand. Invite staff from a spreadsheet, approve cards and update titles after promotions. When someone leaves, switch off their card and their contacts and leads stay with the company.'],
        ['See what your teams are doing', 'Teams shows card views, saves and leads for each staff member, so sales and marketing heads can see which reps are meeting prospects and following up.'],
        ['What it costs', `HollaTap Teams is ${naira(P.teamSeat)} per staff a year, or ${naira(P.teamSeat50)} per staff from 50 staff. Branded staff tap cards are ${naira(P.nfcCard)} per card, with ${P.teamCardsIncluded} free for teams of ${P.teamCardIncludedFrom} or more. For 100 staff, that is ${naira(P.teamSeat50 * 100)} a year for the platform.`],
        ['How to switch', 'Start with one team, such as sales or relationship managers. Set up your company design, import the team, order their cards and run both for a month. Most companies then move every customer-facing role across. Book a demo and we will walk you through it.'],
      ],
      faq: [
        ['Can we order branded NFC cards in bulk?', `Yes. Branded staff tap cards are ${naira(P.nfcCard)} per card, with ${P.teamCardsIncluded} free for teams of ${P.teamCardIncludedFrom} or more, and delivered in Lagos in 2 to 3 working days.`],
        ['Can staff keep their cards when they change roles?', 'Yes. Update their title or department and the same card shows the new details.'],
        ['What happens to leads when staff leave?', 'An admin switches off the card. Leads and contacts stay in the company dashboard.'],
      ],
    },
    {
      slug: 'detty-december-nfc-digital-business-cards',
      tag: 'Detty December', image: 'detty-december', imageAlt: 'Illustration of a HollaTap tap card sharing a contact with a phone, with festive confetti',
      title: 'Detty December: carry tap cards, leave the paper at home',
      seoTitle: 'Detty December Networking: Carry NFC and Digital Business Cards in Lagos | HollaTap',
      description: 'Detty December in Lagos means concerts, owambes, beach days and homecoming parties full of new contacts. Share yours with a tap or a link, not a soggy paper card.',
      keywords: 'Detty December Lagos, December networking Nigeria, Lagos December events, owambe networking, IJGB, NFC business card Lagos, digital business card WhatsApp',
      date: '2026-12-09',
      lead: 'December in Lagos is the busiest networking season of the year. Concerts, weddings, owambes, beach parties, alumni nights and homecoming dinners bring everyone back to town at once. You will meet the investor, the client and the old classmate who now runs a company. There is no room in your outfit, or your night, for a box of paper cards.',
      body: [
        ['The best contacts of the year happen in December', 'Diaspora returnees, business owners on break and decision-makers with free evenings are all in one city. Many of the deals, hires and collaborations that start in January began with "let me get your number" at a December event. Make sure they get it right.'],
        ['No pockets, no problem', 'Party outfits do not have room for a card holder, and paper cards end up wet, crushed or left on a table. A HollaTap NFC card fits in your phone case. Tap it on their phone and your name, photo, WhatsApp and Instagram save in a second, even with loud music and bad lighting.'],
        ['Your phone is your card', `Forgot the card? Open your HollaTap QR code on your phone and let them scan it, or send your card link on WhatsApp before the conversation ends. The digital card is free, so there is nothing to run out of. Paper cards cost about ${naira(perCard)} each, and most of them never make it past the after-party.`],
        ['Save the people you meet too', 'Everyone who opens your card can send you their details with one tap. Wake up on Boxing Day with a list of the people you met, with names and numbers, instead of trying to remember "the tall guy from the wedding".'],
        ['Made for returnees and visitors', 'If you are home for the holidays, your card works on any phone in Nigeria or abroad, with no app needed. Add your international number, LinkedIn and email so new contacts can keep in touch after you fly back.'],
        ['Get set before the big nights', `Make your free digital card in two minutes at hollatap.com/signup. Want the tap card in your pocket for the season? It is ${naira(P.nfcCard)}, delivered in Lagos in 2 to 3 working days, so order early.`],
      ],
      faq: [
        ['Will a tap card work at a loud, dark party?', 'Yes. The tap does not need light or quiet. If a phone does not read NFC, the QR code on the back works too.'],
        ['Can I share my card on WhatsApp?', 'Yes. Every HollaTap card has its own link. Send it on WhatsApp, post it in your status or add it to your Instagram bio.'],
        ['How fast can I get an NFC card in Lagos?', `NFC cards are ${naira(P.nfcCard)} and are delivered in Lagos in 2 to 3 working days.`],
      ],
    },
    {
      slug: 'digital-business-cards-for-ceos',
      tag: 'For CEOs', image: 'ceo', imageAlt: 'A CEO leading a meeting with his team in a Lagos office',
      title: 'Why CEOs in Nigeria are switching to digital business cards',
      seoTitle: 'Digital Business Cards for CEOs and Business Owners in Nigeria | HollaTap',
      description: 'How CEOs and MDs in Lagos use digital and NFC business cards to make a sharper first impression, keep staff on brand and keep client contacts with the company.',
      keywords: 'digital business card for CEO, executive business card Nigeria, NFC business card Lagos, corporate business cards Nigeria',
      lead: 'A CEO hands out a business card at every conference, board meeting and client lunch. A paper card says who you are. A digital card does that and then keeps working: it saves straight into the other person\'s phone, links to your company profile and never runs out.',
      body: [
        ['First impressions happen on the phone now', 'The people you meet will look you up on their phone within minutes of meeting you. A HollaTap card puts the right answer in front of them: your photo, title, company, direct line, WhatsApp, LinkedIn and company website, on one page they save with a single tap. No typing your name into a search bar and landing on someone else.'],
        ['One tap at the conference table', 'Hold your NFC card near a phone and your contact opens. If their phone does not read NFC, they scan the QR code on the back. It works on iPhone and Android, with no app to download, which matters when the person across the table is a minister, an investor or a busy procurement head.'],
        ['Your whole company, on brand', 'Most CEOs care less about their own card than about every sales rep, branch manager and relationship officer looking the same. With HollaTap Teams you set the company design once, invite staff from a spreadsheet and approve every card from one dashboard. When someone leaves, you switch their card off and their contacts stay with the business.'],
        ['What it costs', `The digital card is free. Branded NFC tap cards are ${naira(P.nfcCard)} per card. HollaTap Teams is ${naira(P.teamSeat)} per staff a year, or ${naira(P.teamSeat50)} from 50 staff. Compare that with reprinting paper cards for every promotion, new phone number and office move.`],
        ['A quiet signal of a modern company', 'Clients notice when a company has thought about the small details. A tap card is a small detail that says your business is organised, current and easy to reach.'],
      ],
      faq: [
        ['Can my executive assistant manage my card?', 'Yes. With Teams, an admin can update details for any staff card, including yours, from the company dashboard.'],
        ['Can we order branded cards for the whole management team?', `Yes. Companies can order branded staff tap cards at ${naira(P.nfcCard)} per card, delivered in Lagos in 2 to 3 working days.`],
      ],
    },
    {
      slug: 'digital-business-cards-for-hr-teams',
      tag: 'For HR', image: 'hr', imageAlt: 'An HR professional checking her phone in a modern office corridor',
      title: 'HR\'s guide to staff business cards: onboarding, exits and brand control',
      seoTitle: 'Staff Business Cards for HR Teams: Onboarding and Offboarding Made Easy | HollaTap',
      description: 'HR managers in Nigeria use HollaTap to issue staff business cards on day one, keep every card on brand and switch cards off when people leave. No more print runs.',
      keywords: 'employee business cards, staff ID business card, HR onboarding Nigeria, digital business cards for companies, team business cards',
      lead: 'Ordering business cards is one of those HR jobs that never ends. New hires wait two weeks for a print run, promotions mean reprints, and former staff keep handing out cards with your logo on them. Digital staff cards fix all three.',
      body: [
        ['Cards ready on day one', 'Upload new hires from a spreadsheet, or invite them by email. Each person gets a card in the company design the same day, with their name, title, department, office line and WhatsApp. If you order NFC tap cards, they arrive in Lagos in 2 to 3 working days.'],
        ['Brand control without chasing people', 'Lock the company logo, colours and layout. Staff can update their own photo and phone number, but they cannot invent a new job title or change the brand. Every card you approve looks like it came from the same company, because it did.'],
        ['Promotions and transfers in one edit', 'When someone is promoted or moves to another branch, update their card once. The same card, link and QR code show the new details. Nothing to reprint, nothing to throw away.'],
        ['Clean exits', 'When a staff member leaves, switch off their card from the dashboard. Anyone who taps or scans it sees the company instead, and the leads they collected stay with the business. That is something paper cards can never do.'],
        ['Budget it simply', `HollaTap Teams is ${naira(P.teamSeat)} per staff a year, ${naira(P.teamSeat50)} from 50 staff. Branded tap cards are ${naira(P.nfcCard)} per card. One printed box of 100 cards costs about ${naira(PAPER_PACK)}, and most staff need a new box every time a detail changes.`],
      ],
      faq: [
        ['Can staff edit their own cards?', 'Yes, within the fields you allow. The company design and protected fields stay locked.'],
        ['Can we import staff from Excel?', 'Yes. Upload a spreadsheet of names, emails, titles and departments and HollaTap sends each person an invite.'],
        ['What happens to a card when someone resigns?', 'An admin switches it off. The card then points to your company page, and enquiries stay with the business.'],
      ],
    },
    {
      slug: 'nfc-business-cards-for-bank-marketing-teams',
      tag: 'Banking', image: 'bank-marketing', imageAlt: 'A banker shaking hands with a client after a meeting',
      title: 'How bank marketing and relationship teams win accounts with tap cards',
      seoTitle: 'NFC Business Cards for Banks and Relationship Managers in Nigeria | HollaTap',
      description: 'Relationship managers and bank marketing teams in Nigeria use HollaTap tap cards to share contacts at market storms, collect prospect details and follow up on WhatsApp.',
      keywords: 'bank relationship manager business card, bank marketing Nigeria, account opening leads, NFC card for banks, digital business card bank staff',
      lead: 'A bank marketer meets dozens of prospects a week: at market storms, estate visits, corporate presentations and church events. Most of those conversations end with a paper card in a pocket and no way to follow up. Tap cards turn each one into a saved contact and a lead.',
      body: [
        ['Save the RM, not just the bank', 'Customers open accounts with people they trust. When a relationship manager taps a card on a prospect\'s phone, their name, photo, branch and WhatsApp save into the phone. The next time that prospect needs a loan or a POS terminal, the RM is one search away.'],
        ['Collect leads in the field', 'Every HollaTap card has a "share my details" form. At a market storm, a trader taps the card and sends their name and number back in seconds. The lead lands in the marketer\'s email, ready to follow up, instead of on a sheet of paper that gets lost on the way back to the branch.'],
        ['Compliance-friendly branding', 'Banks need every staff card to look the same and carry the right details. With Teams, head office locks the design, approves cards and switches them off when staff move on, so customers never call an RM who left two years ago.'],
        ['Link straight to account opening', 'Add your bank\'s account opening page, mobile app download link and customer care line to every card. One tap, and the prospect is on the page that matters.'],
        ['The numbers', `A sales team of 50 marketers handing out 1,000 paper cards each a year spends about ${paperYear(50000)} on printing. The same team on HollaTap Teams costs ${naira(P.teamSeat50 * 50)} a year, with branded tap cards at ${naira(P.nfcCard)} each, and every contact comes with a way to measure it.`],
      ],
      faq: [
        ['Can we see how many prospects each marketer reaches?', 'Yes. Teams shows card views, saves and leads for each staff member.'],
        ['Do customers need to install anything?', 'No. The card opens in the phone\'s browser on iPhone and Android, and older phones can scan the QR code.'],
      ],
    },
    {
      slug: 'digital-business-cards-for-fmcg-sales-and-marketing',
      tag: 'FMCG', image: 'fmcg-marketing', imageAlt: 'A shopper looking into a store in Lagos',
      title: 'FMCG sales and trade marketing: one tap from the shelf to WhatsApp',
      seoTitle: 'Digital Business Cards for FMCG Sales Reps and Trade Marketing in Nigeria | HollaTap',
      description: 'FMCG sales reps, merchandisers and trade marketers use HollaTap to connect with distributors and retailers, take orders on WhatsApp and track field activity.',
      keywords: 'FMCG sales rep Nigeria, trade marketing, distributor contact, retailer WhatsApp orders, field sales business card',
      lead: 'In FMCG, the sales rep is the brand. They visit supermarkets, kiosks, open markets and distributors every day, and each visit ends the same way: "Call me when you need stock." Tap cards make sure the retailer can.',
      body: [
        ['Every retailer saves your rep', 'A shop owner in Mile 12 does not want another paper card. A tap on their phone saves your rep\'s name, route, WhatsApp and the brand\'s order line. When stock runs low, they message the rep instead of the competitor\'s rep who happened to walk in.'],
        ['Orders on WhatsApp', 'Most retail orders in Nigeria already happen on WhatsApp. A HollaTap card puts the rep\'s WhatsApp one tap away, with a pre-filled message, so reorders are quick for the retailer and traceable for you.'],
        ['Trade marketing that you can measure', 'Put a tap card or QR stand at the point of sale. Shoppers tap to see a promotion, a product video or your social pages. Teams shows how often each card is viewed, so you can see which outlets and which reps are working.'],
        ['Reps change routes; the card follows', 'Field teams change often. When a rep moves to a new territory or leaves, update or switch off their card. The distributor list and contacts stay with the company.'],
        ['Cost per contact', `A field team of 100 reps handing out 500 paper cards each a year spends about ${paperYear(50000)} on printing. On HollaTap Teams, the same team costs ${naira(P.teamSeat50 * 100)} a year, with branded tap cards at ${naira(P.nfcCard)} each.`],
      ],
      faq: [
        ['Can a card link to our product catalogue?', 'Yes. Add links to your catalogue, price list, promotions or a product video.'],
        ['Does it work in markets with poor network?', 'The tap shares a link, so the retailer needs data to open it. The rep\'s contact saves to the phone and works offline after that.'],
      ],
    },
    {
      slug: 'nfc-business-cards-for-oil-and-gas-managers',
      tag: 'Oil and gas', image: 'oil-and-gas', imageAlt: 'An offshore oil and gas platform at sea',
      title: 'Oil and gas managers: professional networking without the paper',
      seoTitle: 'NFC Business Cards for Oil and Gas Managers and Engineers in Nigeria | HollaTap',
      description: 'Managers, engineers and business development teams in Nigeria\'s oil and gas sector use HollaTap tap cards at NOG Energy Week, client sites and vendor meetings.',
      keywords: 'oil and gas business card Nigeria, NOG Energy Week networking, energy sector business cards, engineer business card, Port Harcourt business cards',
      lead: 'Oil and gas runs on relationships: operators, contractors, regulators and vendors meeting at conferences, site visits and tender briefings. The contacts you make at an energy week can be worth more than the contract you went there for, if you can keep them.',
      body: [
        ['Built for energy conferences', 'At a busy conference stand you might meet 200 people in two days. Paper cards run out and get lost. A tap card shares your contact as fast as a handshake, and visitors can send you their details back, so you leave with a list of leads instead of a pocket of cards.'],
        ['Credentials in one place', 'Add your company profile, HSE certifications, capability statement or NUPRC and NCDMB registration pages to your card. A procurement officer gets your contact and your paperwork in one tap.'],
        ['Works from Lagos to Port Harcourt to offshore', 'Your details save into the other person\'s phone and stay there, whether they are in an office in Victoria Island or on a platform with limited signal. When your number or role changes, update the card once and the same QR code shows the new details.'],
        ['Corporate control for large teams', 'Operators and service companies can issue cards to every manager, engineer and business development lead, lock the company design and switch cards off when contracts end or staff rotate out.'],
        ['Cost', `The digital card is free. Branded NFC tap cards are ${naira(P.nfcCard)} per card, and Teams is ${naira(P.teamSeat)} per staff a year, or ${naira(P.teamSeat50)} from 50 staff.`],
      ],
      faq: [
        ['Can we add documents like our company profile?', 'Yes. Add a link to any document or web page, such as your company profile, certifications or brochure.'],
        ['Can contractors on short assignments get cards?', 'Yes. Add them to your team and switch their cards off when the assignment ends.'],
      ],
    },
    {
      slug: 'digital-business-cards-for-government-officials',
      tag: 'Public sector', image: 'government', imageAlt: 'Illustration of a government building beside a HollaTap tap card',
      title: 'Digital business cards for government officials and public servants',
      seoTitle: 'Digital Business Cards for Government Officials and Agencies in Nigeria | HollaTap',
      description: 'How ministries, agencies and public officials in Nigeria use digital and NFC business cards to share verified contacts, cut printing costs and stay reachable.',
      keywords: 'government business cards Nigeria, ministry business cards, public servant contact card, agency staff ID card, digital card for government officials',
      lead: 'Public officials meet citizens, investors, development partners and other agencies every day. Being easy to reach, through the right official channel, is part of good service. A digital card makes that simple and keeps contact details current.',
      body: [
        ['Verified, official contact details', 'A HollaTap card shows the official\'s name, title, office address, official email and phone, plus links to the agency website and public service portals. Citizens save the correct contact instead of a number passed around on WhatsApp.'],
        ['Postings and redeployment', 'Officials are posted, promoted and redeployed. With a digital card, the agency updates the details once. The same card and QR code show the new office, so stakeholders always reach the right person.'],
        ['Lower printing costs', `Printing ${naira(PAPER_PACK)} packs of 100 cards for every director and desk officer adds up across a ministry, and the cards go out of date at every reshuffle. Digital cards are free, and branded tap cards are ${naira(P.nfcCard)} each, used for years.`],
        ['Ready for summits and investor events', 'At summits, trade missions and investor forums, officials can share their contact with a tap, and investors can share theirs back with a short form, so follow-up does not depend on a pile of paper.'],
        ['Agency-wide management', 'Agencies can run all staff cards from one dashboard, lock the official design and switch cards off when officers retire or leave the service.'],
      ],
      faq: [
        ['Can an agency control what appears on staff cards?', 'Yes. With Teams, the agency sets the design and approved fields, and approves each card.'],
        ['Is citizen data protected?', 'HollaTap handles personal data in line with the Nigeria Data Protection Act. See our privacy policy for details.'],
      ],
    },
    {
      slug: 'why-nfc-is-the-future-of-business-cards',
      tag: 'Future of NFC', image: 'nfc-future', imageAlt: 'Illustration of a tap card sharing a contact with a phone using NFC',
      title: 'Why NFC is the future of business cards in Nigeria',
      seoTitle: 'Why NFC Is the Future of Business Cards and Networking in Nigeria | HollaTap',
      description: 'NFC, the same tap technology used in contactless payments, now shares business contacts. Here is why NFC business cards are replacing paper in Nigeria.',
      keywords: 'NFC business card, what is NFC, contactless business card, tap to share contact, future of networking, smart business card Nigeria',
      lead: 'NFC (near-field communication) is the technology behind contactless card payments and tap-to-pay phones. The same chip, inside a business card, shares your contact when someone holds their phone near it. Here is why it is fast becoming the standard way to exchange details.',
      body: [
        ['Phones already speak NFC', 'iPhone XR and newer read NFC cards without an app, and most mid-range and premium Android phones do too. Nigerians are getting used to tapping for payments; tapping to save a contact feels the same.'],
        ['Faster than typing, more reliable than paper', 'Typing a number from a paper card takes a minute and invites mistakes. A tap takes a second and saves the right details, with your photo, every time.'],
        ['Your details stay current', 'The chip holds a link to your digital card, not your details themselves. Change your number, role or company and every card you have ever handed out shows the update.'],
        ['It works with the phones you have', 'Every HollaTap card also carries a QR code, so phones without NFC simply scan it. Nobody is left out, and you never need a second kind of card.'],
        ['Measurable networking', 'Paper cards disappear without a trace. With tap cards you can see how many people viewed and saved your card, and collect leads from the people you meet.'],
        ['Better for the environment', 'One tap card can replace thousands of paper cards over its life. Less printing, less waste, no boxes of out-of-date cards in a drawer.'],
      ],
      faq: [
        ['What chip should an NFC business card have?', 'Look for NXP NTAG215 or NTAG216 chips, which work with iPhones and Android phones.'],
        ['Is NFC safe?', 'An NFC business card only shares a web link. It cannot read the other phone, and it holds no payment details.'],
        ['How much is an NFC business card?', `A HollaTap NFC card is ${naira(P.nfcCard)}, delivered in Lagos in 2 to 3 working days.`],
      ],
    },
    {
      slug: 'paper-business-cards-vs-nfc-tap-cards-cost',
      tag: 'Paper vs tap', image: 'paper-vs-tap', imageAlt: 'A stack of blank printed business cards',
      title: 'Paper business cards vs tap cards: the real cost in Nigeria',
      seoTitle: `Paper Business Cards vs NFC Tap Cards: Cost Comparison in Nigeria | HollaTap`,
      description: `A pack of 100 business cards costs about ${naira(PAPER_PACK)} in Lagos. See how much paper really costs over a year compared with a free digital card and a ${naira(P.nfcCard)} NFC tap card.`,
      keywords: 'business card printing price Lagos, cost of business cards Nigeria, paper vs digital business card, NFC card vs paper card, cheapest business card Nigeria',
      lead: `Printed business cards look cheap: about ${naira(PAPER_PACK)} for a pack of 100 in Lagos, or roughly ${naira(perCard)} a card. But you pay that every time you run out, every time a detail changes and for every card that ends up in a bin.`,
      body: [
        ['The cost of paper over a year', `If you hand out 300 cards a year, that is about ${paperYear(300)}. At 500 cards a year it is ${paperYear(500)}, and at 1,000 cards a year it is ${paperYear(1000)}. Change your phone number or job title halfway through, and the leftover cards are wasted.`],
        ['The cost of a tap card', `A HollaTap digital card is free, with a link and QR code you can share on WhatsApp, email and social media. An NFC tap card is a one-off ${naira(P.nfcCard)} and can be used thousands of times. Pro, with more cards, statistics and leads, is ${naira(P.proFounding)} a year at the founding price.`],
        ['Side by side', `Paper: about ${naira(perCard)} per card, every card, forever. Runs out. Goes out of date. No way to know who kept it. Tap card: ${naira(0)} for the digital card, ${naira(P.nfcCard)} once for NFC. Never runs out. Update any time. See views, saves and leads.`],
        ['What paper does better', 'Paper is familiar, and some people like something to hold. That is why every HollaTap NFC card is a physical card too, with your design on the front and a QR code on the back. You keep the handshake moment and lose the waste.'],
        ['When the switch pays for itself', `If you give out more than about ${Math.ceil(P.nfcCard / perCard)} paper cards, a ${naira(P.nfcCard)} tap card has already paid for itself. For most professionals, that happens within the first few months.`],
      ],
      faq: [
        ['How much do business cards cost in Lagos?', `Typically about ${naira(PAPER_PACK)} for a pack of 100, roughly ${naira(perCard)} per card, depending on paper and finish.`],
        ['Is a digital business card really free?', 'Yes. The HollaTap free plan includes a card with a link and QR code. You only pay for extras or a physical NFC card.'],
      ],
    },
    {
      slug: 'digital-business-cards-for-real-estate-agents',
      tag: 'Estate agents', image: 'real-estate', imageAlt: 'Illustration of a house beside a HollaTap tap card',
      title: 'Estate agents: stop printing hundreds of cards a year',
      seoTitle: 'Digital Business Cards for Real Estate Agents and Realtors in Lagos | HollaTap',
      description: `Estate agents in Lagos can spend ${paperYear(1000)} a year on paper cards. Share a free digital card instantly instead, and collect buyer leads at every viewing.`,
      keywords: 'real estate agent business card Lagos, realtor digital business card, property agent Nigeria, estate agent leads, house viewing business card',
      lead: `Imagine handing out hundreds of business cards a year: at viewings, open houses, inspections and estate launches. At about ${naira(perCard)} a card, an agent who shares 1,000 cards spends around ${paperYear(1000)} on paper alone. A digital card can be shared instantly, as often as you like, without cost.`,
      body: [
        ['Share instantly, at no cost', 'Send your HollaTap card link on WhatsApp to every enquiry, post it in your Instagram bio and put the QR code on your yard signs and flyers. Sharing it a thousand times costs the same as sharing it once: nothing.'],
        ['Tap at the viewing', `With an NFC card (${naira(P.nfcCard)}, once), you tap the buyer\'s phone at the end of a viewing and your name, photo, agency and WhatsApp save into their contacts before they get back in their car.`],
        ['Turn viewers into leads', 'Buyers and tenants can send you their details from your card in one step. Each enquiry arrives in your email, so you can follow up with matching listings the same day.'],
        ['Show your listings', 'Link your card to your listings page, property portals, video tours and Instagram. One tap, and a buyer sees everything you are selling.'],
        ['For agencies and developers', `With HollaTap Teams, agencies give every agent a branded card for ${naira(P.teamSeat)} a year (${naira(P.teamSeat50)} from 50 agents), and the leads stay with the agency when an agent moves on.`],
      ],
      faq: [
        ['How much would I save compared with paper?', `An agent sharing 500 cards a year spends about ${paperYear(500)} on paper. A HollaTap digital card is free, and an NFC card is ${naira(P.nfcCard)} once.`],
        ['Can buyers save my card on iPhone and Android?', 'Yes. It opens in any phone\'s browser and saves to contacts in one tap.'],
      ],
    },
    {
      slug: 'free-digital-business-card-for-small-business-owners',
      tag: 'Small business', image: 'small-business', imageAlt: 'A small business owner taking a call at her laptop',
      title: 'Small business owners: why spend scarce profit on printing?',
      seoTitle: 'Free Digital Business Card for Small Business Owners in Nigeria | HollaTap',
      description: 'For small businesses in Nigeria, every naira counts. Share a free digital business card on WhatsApp instead of paying for printing, and get more customers saving your number.',
      keywords: 'free business card Nigeria, small business owner Lagos, WhatsApp business card, SME marketing Nigeria, free digital business card',
      lead: 'For a small business, margins are thin. Money spent on printing is money not spent on stock, staff or data for your WhatsApp business. A free digital business card does the same job, for nothing, and does it better.',
      body: [
        ['Free means free', 'The HollaTap free plan gives you a card with your logo, photo, phone, WhatsApp, address, social links and a QR code. No card details needed to sign up.'],
        ['Share it where your customers already are', 'Put your card link in your WhatsApp status, your Instagram bio and your Google Business profile. Customers tap it and save your number with your business name and logo, so you are easy to find when they need you again.'],
        ['Look bigger than you are', 'A neat, branded card with your catalogue, location map and payment details tells customers you are serious. It is the professional touch big companies pay agencies for.'],
        ['Get paid and get reviews', 'Add your bank details, payment link or Google review link to your card. Happy customers can pay or review you from the same page.'],
        ['Upgrade only if it helps', `When you want more cards, statistics or a physical NFC card, Pro is ${naira(P.proFounding)} a year at the founding price, and NFC cards are ${naira(P.nfcCard)}. Compare that with ${naira(PAPER_PACK)} for every box of 100 paper cards.`],
      ],
      faq: [
        ['Do I need a website?', 'No. Your HollaTap card can work as a simple one-page website for your business.'],
        ['Can my customers order on WhatsApp from my card?', 'Yes. Add your WhatsApp and customers can message you with one tap.'],
      ],
    },
    {
      slug: 'create-free-digital-business-card-in-3-steps', pinned: true,
      tag: 'Free to start', image: 'subscribe-123', imageAlt: 'Illustration of three steps: sign up, add your details, share the link',
      title: 'Get your free digital business card in 3 easy steps',
      seoTitle: 'How to Create a Free Digital Business Card in 3 Steps | HollaTap',
      description: 'Make a free digital business card in Nigeria in about two minutes: sign up, add your details and share your link or QR code. No payment needed.',
      keywords: 'how to create digital business card, free digital business card, make business card online free, digital business card Nigeria, QR code business card free',
      lead: 'Signing up for HollaTap is as easy as 1, 2, 3. The free plan takes about two minutes and needs no payment details.',
      body: [
        ['Step 1: Sign up free', 'Go to hollatap.com/signup and sign up with your email or your Google account. You get a sign-in code by email, so there is no password to remember.'],
        ['Step 2: Add your details', 'Add your name, photo, job title and company, then your phone, WhatsApp, email, website and social links. Pick your colours and upload your logo. You can see exactly how your card looks as you go.'],
        ['Step 3: Share your link', 'Your card is live straight away, with its own link and QR code. Share it on WhatsApp, add it to your email signature and Instagram bio, or show the QR code on your phone for people to scan.'],
        ['What the free plan includes', 'Two cards, your own link and QR code, unlimited sharing, contact saving in one tap and a form for people to send you their details. Free for as long as you want it.'],
        ['When you are ready for more', `Add an NFC tap card for ${naira(P.nfcCard)}, or upgrade to Pro for ${naira(P.proFounding)} a year at the founding price for more cards and statistics. Companies can set up Teams for their staff.`],
      ],
      faq: [
        ['Do I need a credit card to sign up?', 'No. The free plan needs no payment details.'],
        ['How long does it take?', 'About two minutes for a basic card. You can add more details any time.'],
      ],
    },
    {
      slug: 'there-is-love-in-sharing',
      tag: 'Share the love', image: 'love-sharing', imageAlt: 'Illustration of a heart beside a phone showing a HollaTap card',
      title: 'There is love in sharing: why sharing your card grows your business',
      seoTitle: 'There Is Love in Sharing: Share Your Digital Business Card and Grow | HollaTap',
      description: 'Every time you share your digital business card, you make it easier for people to recommend you. Here is how sharing builds trust, referrals and sales in Nigeria.',
      keywords: 'share business card WhatsApp, referral marketing Nigeria, word of mouth business, networking tips Lagos, share contact card',
      lead: 'In Nigeria, business moves on recommendations. "Do you know a good caterer?" "Send me your lawyer\'s number." The people who get recommended are the people whose details are easy to pass on. There is love in sharing, and it grows your business.',
      body: [
        ['Make it easy to recommend you', 'A paper card is passed on once, if ever. A digital card link is forwarded on WhatsApp again and again, with your photo, services and contact intact. Every forward is a warm introduction.'],
        ['Share generously', 'Put your card in your WhatsApp status, your email signature, your church and estate groups and your social media bio. Sharing costs nothing, so there is no reason to hold back.'],
        ['Share your friends too', 'Help people you trust by sharing their cards when someone asks for a recommendation. People remember who connected them, and they return the favour.'],
        ['Invite friends and earn', `When a friend upgrades through your link, they get ${P.friendDiscountPct}% off and you earn ${naira(P.userCredit)} credit. Want to earn more? Join the HollaTap affiliate programme and earn a commission on every sale you refer.`],
        ['A small act, a big return', 'Every tap, scan and forward puts you in someone\'s contacts. Over a year, that is hundreds of people who can find you, call you and recommend you. Start sharing today.'],
      ],
      faq: [
        ['How do I share my card on WhatsApp?', 'Open your card in HollaTap, tap Share and choose WhatsApp. Your contacts get a link that opens your card.'],
        ['Can I earn from sharing HollaTap?', 'Yes. Invite friends for account credit, or join the affiliate programme to earn commission on sales.'],
      ],
    },
  ].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)).map((p) => ({ date: PUBLISHED, ...p, url: `/blog/${p.slug}`, minutes: Math.max(3, Math.round(p.body.reduce((n, [h, t]) => n + h.split(' ').length + t.split(' ').length, p.lead.split(' ').length) / 200)) }));
}

// Hand-picked "keep reading" links and the sales page each article should send readers to.
const RELATED = {
  'digital-business-cards-for-ceos': ['nigerian-companies-replacing-paper-cards-with-team-nfc-cards', 'digital-business-cards-for-hr-teams', 'nfc-business-cards-for-oil-and-gas-managers'],
  'digital-business-cards-for-hr-teams': ['nigerian-companies-replacing-paper-cards-with-team-nfc-cards', 'digital-business-cards-for-ceos', 'digital-business-cards-for-government-officials'],
  'nfc-business-cards-for-bank-marketing-teams': ['digital-business-cards-for-fmcg-sales-and-marketing', 'nfc-business-cards-for-oil-and-gas-managers', 'nigerian-companies-replacing-paper-cards-with-team-nfc-cards'],
  'digital-business-cards-for-fmcg-sales-and-marketing': ['nfc-business-cards-for-bank-marketing-teams', 'nfc-google-review-cards-for-restaurants-and-salons-lagos', 'nigerian-companies-replacing-paper-cards-with-team-nfc-cards'],
  'nfc-business-cards-for-oil-and-gas-managers': ['nfc-business-cards-for-bank-marketing-teams', 'digital-business-cards-for-government-officials', 'digital-business-cards-for-ceos'],
  'digital-business-cards-for-government-officials': ['digital-business-cards-for-hr-teams', 'nfc-business-cards-for-oil-and-gas-managers', 'why-nfc-is-the-future-of-business-cards'],
  'why-nfc-is-the-future-of-business-cards': ['paper-business-cards-vs-nfc-tap-cards-cost', 'best-digital-business-card-apps-nigeria', 'create-free-digital-business-card-in-3-steps'],
  'paper-business-cards-vs-nfc-tap-cards-cost': ['why-nfc-is-the-future-of-business-cards', 'digital-business-cards-for-real-estate-agents', 'free-digital-business-card-for-small-business-owners'],
  'digital-business-cards-for-real-estate-agents': ['free-digital-business-card-for-small-business-owners', 'paper-business-cards-vs-nfc-tap-cards-cost', 'there-is-love-in-sharing'],
  'free-digital-business-card-for-small-business-owners': ['nfc-google-review-cards-for-restaurants-and-salons-lagos', 'create-free-digital-business-card-in-3-steps', 'digital-business-cards-for-real-estate-agents'],
  'create-free-digital-business-card-in-3-steps': ['there-is-love-in-sharing', 'free-digital-business-card-for-small-business-owners', 'best-digital-business-card-apps-nigeria'],
  'there-is-love-in-sharing': ['create-free-digital-business-card-in-3-steps', 'detty-december-nfc-digital-business-cards', 'free-digital-business-card-for-small-business-owners'],
  'detty-december-nfc-digital-business-cards': ['there-is-love-in-sharing', 'why-nfc-is-the-future-of-business-cards', 'create-free-digital-business-card-in-3-steps'],
  'best-digital-business-card-apps-nigeria': ['paper-business-cards-vs-nfc-tap-cards-cost', 'create-free-digital-business-card-in-3-steps', 'nigerian-companies-replacing-paper-cards-with-team-nfc-cards'],
  'nfc-google-review-cards-for-restaurants-and-salons-lagos': ['free-digital-business-card-for-small-business-owners', 'digital-business-cards-for-fmcg-sales-and-marketing', 'create-free-digital-business-card-in-3-steps'],
  'nigerian-companies-replacing-paper-cards-with-team-nfc-cards': ['digital-business-cards-for-hr-teams', 'nfc-business-cards-for-bank-marketing-teams', 'digital-business-cards-for-ceos'],
};
const TEAMS_NEXT = ['Cards for your whole team', 'See how HollaTap Teams works: one dashboard, your company design and branded staff tap cards.', '/for-teams', 'See HollaTap Teams'];
const NEXT = {
  'digital-business-cards-for-ceos': TEAMS_NEXT, 'digital-business-cards-for-hr-teams': TEAMS_NEXT, 'nfc-business-cards-for-bank-marketing-teams': TEAMS_NEXT,
  'digital-business-cards-for-fmcg-sales-and-marketing': TEAMS_NEXT, 'nfc-business-cards-for-oil-and-gas-managers': TEAMS_NEXT, 'digital-business-cards-for-government-officials': TEAMS_NEXT,
  'nigerian-companies-replacing-paper-cards-with-team-nfc-cards': TEAMS_NEXT,
  'digital-business-cards-for-real-estate-agents': ['Built for estate agents', 'See how agents use HollaTap at viewings, on yard signs and on WhatsApp.', '/for/real-estate', 'HollaTap for estate agents'],
  'paper-business-cards-vs-nfc-tap-cards-cost': ['NFC card prices in Nigeria', 'Our full guide to what NFC business cards cost and what you get for the money.', '/guides/nfc-business-card-price-nigeria', 'Read the price guide'],
  'why-nfc-is-the-future-of-business-cards': ['NFC card prices in Nigeria', 'What NFC business cards cost, and what to check before you buy one.', '/guides/nfc-business-card-price-nigeria', 'Read the price guide'],
  'best-digital-business-card-apps-nigeria': ['Compare the plans', 'See exactly what is free and what Pro and Teams add, in Naira.', '/upgrade', 'See HollaTap pricing'],
  'nfc-google-review-cards-for-restaurants-and-salons-lagos': ['Built for restaurants and shops', 'Menus, Google reviews and WhatsApp orders from one tap card.', '/for/restaurants', 'HollaTap for restaurants and shops'],
  'free-digital-business-card-for-small-business-owners': ['Built for restaurants and shops', 'Menus, Google reviews and WhatsApp orders from one tap card.', '/for/restaurants', 'HollaTap for restaurants and shops'],
};

const B = () => config.baseUrl;
const publisher = () => ({ '@type': 'Organization', name: 'HollaTap', url: `${B()}/`, logo: { '@type': 'ImageObject', url: `${B()}/brand/app-icon-192.png` }, parentOrganization: { '@type': 'Organization', name: config.company, url: 'https://rhinowinks.xyz' } });

router.get('/blog', (req, res) => {
  const list = posts();
  res.render('blog-index', {
    title: 'HollaTap blog', seoTitle: 'Digital Business Card & NFC Tap Card Blog for Nigerian Professionals | HollaTap',
    description: 'Guides and use cases for digital and NFC business cards in Nigeria: for CEOs, HR, banks, FMCG, oil and gas, government, estate agents and small businesses.',
    canonical: '/blog', ogImage: '/img/blog/blog-hero.webp', marketing: true, posts: list,
    jsonld: { '@context': 'https://schema.org', '@type': 'Blog', name: 'HollaTap blog', url: `${B()}/blog`, inLanguage: 'en-NG', publisher: publisher(),
      blogPost: list.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: `${B()}${p.url}`, datePublished: p.date, image: `${B()}/img/blog/${p.image}.webp` })) },
  });
});

router.get('/blog/:slug', (req, res, next) => {
  const list = posts();
  const post = list.find((p) => p.slug === req.params.slug);
  if (!post) return next();
  const picks = (RELATED[post.slug] || []).map((sl) => list.find((p) => p.slug === sl)).filter(Boolean);
  const related = picks.concat(list.filter((p) => p.slug !== post.slug && !picks.includes(p))).slice(0, 3);
  const nextStep = NEXT[post.slug] || null;
  res.render('blog-post', {
    title: post.title, seoTitle: post.seoTitle, description: post.description, keywords: post.keywords,
    canonical: post.url, ogImage: `/img/blog/${post.image}.webp`, ogType: 'article', marketing: true, post, related, next: nextStep,
    jsonld: {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'BlogPosting', headline: post.title, description: post.description, keywords: post.keywords, url: `${B()}${post.url}`, mainEntityOfPage: `${B()}${post.url}`,
          image: `${B()}/img/blog/${post.image}.webp`, datePublished: post.date, dateModified: post.date, inLanguage: 'en-NG', author: { '@type': 'Organization', name: 'HollaTap' }, publisher: publisher() },
        { '@type': 'FAQPage', mainEntity: post.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${B()}/` },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: `${B()}/blog` },
          { '@type': 'ListItem', position: 3, name: post.title, item: `${B()}${post.url}` }] },
      ],
    },
  });
});

router.blogPaths = ['/blog', ...posts().map((p) => p.url)];
router.posts = posts;
module.exports = router;
