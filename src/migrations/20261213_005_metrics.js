// Growth metrics: card activity over time, website traffic and where sign-ups come from.
exports.up = async function (knex) {
  await knex.schema.createTable('card_events', (t) => {
    t.increments('id');
    t.integer('card_id').index();
    t.integer('owner_id');
    t.string('kind', 24).notNullable(); // view | save | lead | share_whatsapp | qr_png | qr_svg | create | update | click_* | nfc_link
    t.string('src', 16); // qr | nfc | link | redirect (card mode)
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['kind', 'created_at']);
  });
  await knex.schema.createTable('site_daily', (t) => {
    t.string('day', 10).notNullable();
    t.string('path', 200).notNullable();
    t.integer('views').notNullable().defaultTo(0);
    t.unique(['day', 'path']);
  });
  await knex.schema.createTable('site_sources', (t) => {
    t.string('day', 10).notNullable();
    t.string('source', 40).notNullable();
    t.integer('views').notNullable().defaultTo(0);
    t.unique(['day', 'source']);
  });
  await knex.schema.createTable('site_visitors', (t) => {
    t.string('month', 7).notNullable().index();
    t.string('day', 10).notNullable();
    t.string('hash', 32).notNullable(); // salted one-way hash; no IP or device stored
    t.unique(['day', 'hash']);
  });
  await knex.schema.alterTable('users', (t) => {
    t.string('signup_source', 40);
    t.string('signup_landing', 200);
  });
};
exports.down = async function (knex) {
  await knex.schema.dropTable('card_events');
  await knex.schema.dropTable('site_daily');
  await knex.schema.dropTable('site_sources');
  await knex.schema.dropTable('site_visitors');
  await knex.schema.alterTable('users', (t) => { t.dropColumn('signup_source'); t.dropColumn('signup_landing'); });
};
