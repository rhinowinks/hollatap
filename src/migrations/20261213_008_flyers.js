// Flyers (images) for emails: bulk sends and special-day greetings.
exports.up = async function (knex) {
  await knex.schema.createTable('mail_images', (t) => {
    t.increments('id');
    t.binary('data').notNullable();
    t.string('type', 40).notNullable(); // image/jpeg | image/png
    t.integer('width');
    t.integer('height');
    t.integer('created_by');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.alterTable('crm_campaigns', (t) => { t.integer('image_id'); });
  await knex.schema.alterTable('crm_occasions', (t) => { t.integer('image_id'); });
};
exports.down = async function (knex) {
  await knex.schema.alterTable('crm_campaigns', (t) => { t.dropColumn('image_id'); });
  await knex.schema.alterTable('crm_occasions', (t) => { t.dropColumn('image_id'); });
  await knex.schema.dropTableIfExists('mail_images');
};
