// Control panel (Team Portal) sign-in: username, password and an authenticator app.
exports.up = async function (knex) {
  await knex.schema.alterTable('users', (t) => {
    t.string('panel_username', 40).unique();
    t.string('panel_password_hash', 200);
    t.string('panel_totp_secret', 64);
    t.string('panel_totp_pending', 64);
    t.text('panel_recovery'); // JSON list of hashed one-time recovery codes
    t.timestamp('panel_setup_at');
    t.integer('panel_failed').notNullable().defaultTo(0);
    t.timestamp('panel_locked_until');
    t.integer('panel_last_step'); // last TOTP time-step used, so a code can't be replayed
  });
};
exports.down = async function (knex) {
  await knex.schema.alterTable('users', (t) => {
    ['panel_username', 'panel_password_hash', 'panel_totp_secret', 'panel_totp_pending', 'panel_recovery', 'panel_setup_at', 'panel_failed', 'panel_locked_until', 'panel_last_step'].forEach((c) => t.dropColumn(c));
  });
};
