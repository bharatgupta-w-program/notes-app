/**
 * Performance index for the main notes list query.
 *
 * Matches the default GET /notes query exactly:
 *   WHERE user_id = $1 AND deleted_at IS NULL
 *   ORDER BY created_at DESC, id DESC
 *   LIMIT n
 *
 * Why this shape:
 *  - user_id first: it is the equality filter, so Postgres jumps straight to one
 *    user's slice of the index (phone book: last name first).
 *  - created_at DESC, id DESC next: the slice is already in the exact ORDER BY
 *    order, so there is no Sort step and Postgres stops after LIMIT rows.
 *    The cursor condition (created_at, id) < (...) becomes an index seek too.
 *  - WHERE deleted_at IS NULL (partial index): ~90% of rows are active and almost
 *    every query asks for them, so deleted rows are left out of the index, which
 *    makes it smaller. Queries must contain the same condition to use it, so
 *    `deleted=true` queries will NOT use this index (see docs/perf.md review).
 *
 * Run EXPLAIN for the "before" numbers BEFORE applying this migration:
 *   npm run explain -- before
 *   npm run migrate:up
 *   npm run explain -- after
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.sql(`
    CREATE INDEX notes_user_active_created_idx
      ON notes (user_id, created_at DESC, id DESC)
      WHERE deleted_at IS NULL;
  `);
  // Refresh planner statistics so the new index is costed correctly.
  pgm.sql(`ANALYZE notes;`);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.down = (pgm) => {
  pgm.sql(`DROP INDEX IF EXISTS notes_user_active_created_idx;`);
};

