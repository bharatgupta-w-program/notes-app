/**
 * Fixes the users table so it matches what the auth code expects:
 *  - adds the password_hash column (bcrypt hash stored at register time)
 *  - makes `name` optional, since registration only requires email + password
 *
 * The table may already contain users created before passwords existed.
 * Postgres refuses to add a NOT NULL column to non-empty rows, so we do it in 3 steps:
 *   1. add the column as nullable
 *   2. back-fill existing rows with a placeholder that is NOT a valid bcrypt hash
 *      (so those legacy accounts can never be logged into with any password)
 *   3. enforce NOT NULL
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.addColumn('users', {
    password_hash: { type: 'varchar(255)', notNull: false },
  });
  pgm.sql(`UPDATE users SET password_hash = '!' WHERE password_hash IS NULL;`);
  pgm.alterColumn('users', 'password_hash', { notNull: true });

  pgm.alterColumn('users', 'name', { notNull: false });
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.down = (pgm) => {
  pgm.sql(`UPDATE users SET name = '' WHERE name IS NULL;`);
  pgm.alterColumn('users', 'name', { notNull: true });
  pgm.dropColumn('users', 'password_hash');
};
