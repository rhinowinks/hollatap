// Engagement with sign-ups: birthdays, personal discount offers, and automatic reminders.
exports.up = async function (knex) {
  await knex.schema.alterTable('users', (t) => {
    t.string('birthday', 5); // MM-DD, given by the user on the account page
    t.integer('offer_pct').notNullable().defaultTo(0); // personal discount on Pro/Teams
    t.timestamp('offer_ends_at');
    t.string('offer_label', 60); // e.g. "Birthday gift"
    t.string('last_reminder', 60); // key of the last automatic reminder, so each is sent once
  });
  await knex.schema.alterTable('crm_occasions', (t) => {
    t.integer('offer_pct').notNullable().defaultTo(0);
    t.integer('offer_days').notNullable().defaultTo(7);
  });
  await knex.schema.alterTable('crm_campaigns', (t) => {
    t.integer('offer_pct').notNullable().defaultTo(0);
    t.integer('offer_days').notNullable().defaultTo(7);
    t.string('purpose', 12).notNullable().defaultTo('promo'); // promo | service
  });
  // Birthday greetings go out automatically by SMS and email, with a gift for free accounts.
  await knex('crm_occasions').where({ is_birthday: true }).update({
    auto: true, channel: 'both', offer_pct: 20, offer_days: 7, subject: 'Happy birthday from HollaTap',
    body: 'Happy birthday, {first_name}! Wishing you a wonderful year ahead. From all of us at HollaTap.',
  });
};

exports.down = async function (knex) {
  await knex.schema.alterTable('users', (t) => { t.dropColumn('birthday'); t.dropColumn('offer_pct'); t.dropColumn('offer_ends_at'); t.dropColumn('offer_label'); t.dropColumn('last_reminder'); });
  await knex.schema.alterTable('crm_occasions', (t) => { t.dropColumn('offer_pct'); t.dropColumn('offer_days'); });
  await knex.schema.alterTable('crm_campaigns', (t) => { t.dropColumn('offer_pct'); t.dropColumn('offer_days'); t.dropColumn('purpose'); });
};
