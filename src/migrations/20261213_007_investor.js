// Investor metrics: which card brought each sign-up, a nightly roll-up, promotion notes, costs and app health.
exports.up = async function (knex) {
  await knex.schema.alterTable('users', (t) => {
    t.integer('via_card_id').index(); // the card whose "Get your own free card" link they used
    t.integer('via_user_id').index(); // the owner of that card
  });
  await knex.schema.createTable('metrics_daily', (t) => {
    t.string('day', 10).primary(); // YYYY-MM-DD, Lagos time
    t.text('data').notNullable(); // JSON of the day's numbers
    t.timestamp('computed_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable('metric_notes', (t) => {
    t.increments('id');
    t.string('day', 10).notNullable().index();
    t.string('note', 200).notNullable(); // e.g. "Flyers at Lekki market", "Instagram promo"
    t.integer('created_by');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable('costs', (t) => {
    t.increments('id');
    t.string('month', 7).notNullable().index(); // YYYY-MM
    t.string('category', 30).notNullable(); // ads | flyers | promotions | influencers | hosting | sms | staff | printing | other
    t.integer('amount_naira').notNullable();
    t.string('note', 200);
    t.integer('created_by');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable('site_health', (t) => {
    t.string('day', 10).primary();
    t.integer('requests').notNullable().defaultTo(0);
    t.integer('errors').notNullable().defaultTo(0); // 5xx responses
    t.bigInteger('ms_total').notNullable().defaultTo(0);
    t.integer('slow').notNullable().defaultTo(0); // slower than 2 seconds
  });
};

exports.down = async function (knex) {
  await knex.schema.alterTable('users', (t) => { t.dropColumn('via_card_id'); t.dropColumn('via_user_id'); });
  for (const t of ['metrics_daily', 'metric_notes', 'costs', 'site_health']) await knex.schema.dropTableIfExists(t);
};
