// Partner packages: private, staff-priced company packages for influencers, brands and partner companies.
// Never listed on the public site; each one is a private link sent to the partner.
exports.up = async function (knex) {
  await knex.schema.createTable('partner_deals', (t) => {
    t.increments('id').primary();
    t.string('token', 64).notNullable().unique(); // the private link
    t.string('partner_name', 160).notNullable();
    t.string('partner_type', 20).notNullable().defaultTo('company'); // influencer, company, brand, association, other
    t.string('contact_name', 120);
    t.string('contact_email', 190);
    t.string('contact_phone', 40);
    t.integer('seats').notNullable().defaultTo(1);
    t.integer('price_naira').notNullable().defaultTo(0); // 0 = free
    t.integer('term_months').notNullable().defaultTo(12);
    t.integer('free_nfc').notNullable().defaultTo(0);
    t.string('co_brand_label', 80); // e.g. "In partnership with Acme" on the partner's cards
    t.text('notes'); // staff only
    t.string('status', 20).notNullable().defaultTo('offered'); // offered, accepted, active, cancelled
    t.timestamp('offer_expires_at');
    t.integer('team_id').index();
    t.integer('accepted_by');
    t.timestamp('accepted_at');
    t.timestamp('activated_at');
    t.string('activated_how', 40); // free, paystack, marked paid
    t.boolean('nfc_issued').notNullable().defaultTo(false);
    t.integer('created_by');
    t.timestamps(true, true);
  });
  await knex.schema.alterTable('teams', (t) => {
    t.integer('partner_deal_id');
    t.string('partner_label', 80);
  });
};
exports.down = async function (knex) {
  await knex.schema.dropTable('partner_deals');
  await knex.schema.alterTable('teams', (t) => { t.dropColumn('partner_deal_id'); t.dropColumn('partner_label'); });
};
