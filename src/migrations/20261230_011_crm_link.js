// Two-way link with the Rhinowinks Team Portal (CRM): calls logged in the CRM land on the matching contact here.
exports.up = async function (knex) {
  await knex.schema.alterTable('crm_activities', (t) => { t.string('ext_ref', 80).index(); });
};
exports.down = async function (knex) {
  await knex.schema.alterTable('crm_activities', (t) => { t.dropColumn('ext_ref'); });
};
