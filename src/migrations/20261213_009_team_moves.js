// Moving existing HollaTap users into a company team: keep their card, pause paid Pro, give the card back on leaving.
exports.up = async function (knex) {
  await knex.schema.alterTable('users', (t) => {
    t.integer('pro_paused_days'); // Pro days left when they joined a team; restarted if they leave
    t.timestamp('pro_paused_at');
  });
  await knex.schema.alterTable('cards', (t) => {
    t.boolean('was_personal').notNullable().defaultTo(false); // a personal card moved into the team
    t.text('personal_snapshot'); // its own design before it took the company's, restored on leaving
  });
};
exports.down = async function (knex) {
  await knex.schema.alterTable('users', (t) => { t.dropColumn('pro_paused_days'); t.dropColumn('pro_paused_at'); });
  await knex.schema.alterTable('cards', (t) => { t.dropColumn('was_personal'); t.dropColumn('personal_snapshot'); });
};
