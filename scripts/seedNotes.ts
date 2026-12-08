import { pool } from '../src/db/pool';

async function seedNotes() {
  console.log('Fetching existing user IDs...');
  // Only seed notes for real registered users (skip legacy placeholder '!' accounts if any)
  const usersRes = await pool.query<{ id: number }>(
    `SELECT id FROM users WHERE password_hash LIKE '$2%'`
  );
  const userIds = usersRes.rows.map((u) => u.id);

  if (userIds.length === 0) {
    throw new Error('No registered users found. Register at least 1-2 users via POST /auth/register before seeding.');
  }

  console.log(`Seeding 200,000 notes across ${userIds.length} user(s) (${userIds.join(', ')})...`);
  const start = Date.now();

  const query = `
    INSERT INTO notes (user_id, title, body, created_at, updated_at, deleted_at)
    SELECT
      ($1::int[])[1 + floor(random() * array_length($1::int[], 1))::int],
      'Note #' || gs || ' - ' || (ARRAY['PostgreSQL Indexes', 'Node.js Backend', 'System Design', 'JWT Security', 'Docker Setup'])[1 + (gs % 5)],
      'Generated performance test content for note number ' || gs,
      NOW() - (random() * interval '365 days'),
      NOW() - (random() * interval '30 days'),
      CASE WHEN random() < 0.1 THEN NOW() - (random() * interval '30 days') ELSE NULL END
    FROM generate_series(1, 200000) AS gs;
  `;

  await pool.query(query, [userIds]);

  // Update Postgres table statistics so EXPLAIN uses accurate row counts
  console.log('Running ANALYZE notes...');
  await pool.query('ANALYZE notes;');

  console.log(`Done in ${((Date.now() - start) / 1000).toFixed(2)}s`);
  await pool.end();
}

seedNotes().catch((err) => {
  console.error(err);
  process.exit(1);
});
