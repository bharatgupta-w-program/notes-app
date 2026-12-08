// scripts/explain.ts
// Runs EXPLAIN (ANALYZE, BUFFERS) for every benchmark query in the perf task
// and saves the full plans plus a summary table to docs/explain/<label>.md.
//
// Usage:
//   npm run explain -- before     (before adding indexes)
//   npm run migrate:up            (adds notes_user_active_created_idx)
//   npm run explain -- after
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pool } from '../src/db/pool';

const PAGE_SIZE = 20;
const DEEP_PAGE = 5000; // page 5,000 -> OFFSET 99,980

interface BenchQuery {
  name: string;
  sql: string;
  params: unknown[];
}

interface Summary {
  name: string;
  scanTypes: string;
  executionMs: string;
  buffers: string;
  rowsRemoved: string;
}

const SCAN_PATTERN =
  /(Index Only Scan|Index Scan Backward|Index Scan|Bitmap Heap Scan|Bitmap Index Scan|Seq Scan|Parallel Seq Scan)( using \S+)?/g;

function summarize(name: string, planLines: string[]): Summary {
  const text = planLines.join('\n');
  const scans = [...new Set([...text.matchAll(SCAN_PATTERN)].map((m) => `${m[1]}${m[2] ?? ''}`))];
  const execution = text.match(/Execution Time: ([\d.]+) ms/)?.[1] ?? '?';
  // The first Buffers line belongs to the top (root) node = totals for the query.
  const buffers = text.match(/Buffers: ([^\n]+)/)?.[1]?.trim() ?? '-';
  const removed = [...text.matchAll(/Rows Removed by Filter: (\d+)/g)]
    .map((m) => Number(m[1]))
    .reduce((a, b) => a + b, 0);
  const sort = /Sort Method: ([^\n]+)/.exec(text)?.[1]?.trim();

  return {
    name,
    scanTypes: (scans.join(', ') || '-') + (sort ? ` + Sort (${sort})` : ''),
    executionMs: execution,
    buffers,
    rowsRemoved: removed ? removed.toLocaleString('en-US') : '0',
  };
}

async function main() {
  const label = (process.argv[2] ?? 'run').replace(/[^\w-]/g, '');

  // Benchmark against the user with the most active notes (most realistic worst case).
  const top = await pool.query<{ user_id: number; active: string }>(
    `SELECT user_id, COUNT(*) AS active
     FROM notes WHERE deleted_at IS NULL
     GROUP BY user_id ORDER BY COUNT(*) DESC LIMIT 1`
  );
  const userRow = top.rows[0];
  if (!userRow) {
    throw new Error('No notes found. Run `npm run seed` first.');
  }
  const userId = userRow.user_id;
  const activeCount = Number(userRow.active);

  // Page 5,000 if the user has that many notes, otherwise the deepest page they have.
  const deepOffset = Math.max(0, Math.min((DEEP_PAGE - 1) * PAGE_SIZE, activeCount - PAGE_SIZE - 1));

  // The cursor for the same deep position: the last row of the page before it.
  // to_char keeps full microsecond precision (same as the API's cursor).
  const anchor = await pool.query<{ created_at_raw: string; id: number }>(
    `SELECT to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US') AS created_at_raw, id
     FROM notes
     WHERE user_id = $1 AND deleted_at IS NULL
     ORDER BY created_at DESC, id DESC
     OFFSET $2 LIMIT 1`,
    [userId, Math.max(0, deepOffset - 1)]
  );
  const cursor = anchor.rows[0];
  if (!cursor) {
    throw new Error('Could not compute deep cursor position.');
  }

  const select = 'SELECT id, user_id, title, body, created_at, updated_at, deleted_at FROM notes';

  // These mirror the SQL that noteRepository.listPaginated generates.
  const queries: BenchQuery[] = [
    {
      name: 'Q1 first page (default sort)',
      sql: `${select}
            WHERE user_id = $1 AND deleted_at IS NULL
            ORDER BY created_at DESC, id DESC
            LIMIT ${PAGE_SIZE + 1}`,
      params: [userId],
    },
    {
      name: `Q2 deep page OFFSET ${deepOffset.toLocaleString('en-US')}`,
      sql: `${select}
            WHERE user_id = $1 AND deleted_at IS NULL
            ORDER BY created_at DESC, id DESC
            LIMIT ${PAGE_SIZE} OFFSET ${deepOffset}`,
      params: [userId],
    },
    {
      name: 'Q3 same deep page via cursor',
      sql: `${select}
            WHERE user_id = $1 AND deleted_at IS NULL
              AND (created_at, id) < ($2::timestamp, $3::int)
            ORDER BY created_at DESC, id DESC
            LIMIT ${PAGE_SIZE + 1}`,
      params: [userId, cursor.created_at_raw, cursor.id],
    },
    {
      name: "Q4 title search ILIKE '%Docker%'",
      sql: `${select}
            WHERE user_id = $1 AND deleted_at IS NULL
              AND title ILIKE $2 ESCAPE '\\'
            ORDER BY created_at DESC, id DESC
            LIMIT ${PAGE_SIZE + 1}`,
      params: [userId, '%Docker%'],
    },
    {
      name: 'Q5 date range (last 30 days)',
      sql: `${select}
            WHERE user_id = $1 AND deleted_at IS NULL
              AND created_at >= (NOW() - interval '30 days')::timestamp
              AND created_at <= NOW()::timestamp
            ORDER BY created_at DESC, id DESC
            LIMIT ${PAGE_SIZE + 1}`,
      params: [userId],
    },
    {
      name: 'Q6 deleted=true',
      sql: `${select}
            WHERE user_id = $1 AND deleted_at IS NOT NULL
            ORDER BY created_at DESC, id DESC
            LIMIT ${PAGE_SIZE + 1}`,
      params: [userId],
    },
    {
      name: 'Q7 sort=title',
      sql: `${select}
            WHERE user_id = $1 AND deleted_at IS NULL
            ORDER BY title ASC, id ASC
            LIMIT ${PAGE_SIZE + 1}`,
      params: [userId],
    },
  ];

  const summaries: Summary[] = [];
  const sections: string[] = [];

  for (const q of queries) {
    // Warm-up run so the timed run is not dominated by a cold cache.
    await pool.query(q.sql, q.params);

    const result = await pool.query<{ 'QUERY PLAN': string }>(
      `EXPLAIN (ANALYZE, BUFFERS) ${q.sql}`,
      q.params
    );
    const planLines = result.rows.map((r) => r['QUERY PLAN']);
    const summary = summarize(q.name, planLines);
    summaries.push(summary);

    sections.push(`### ${q.name}\n\n\`\`\`sql\n${q.sql.replace(/^\s+/gm, '')}\n\`\`\`\n\n\`\`\`text\n${planLines.join('\n')}\n\`\`\``);
    console.log(`${summary.name.padEnd(36)} ${summary.executionMs.padStart(9)} ms   ${summary.scanTypes}`);
  }

  const indexStats = await pool.query<{ index: string; scans: string; size: string }>(
    `SELECT indexrelname AS index, idx_scan::text AS scans,
            pg_size_pretty(pg_relation_size(indexrelid)) AS size
     FROM pg_stat_user_indexes
     WHERE relname = 'notes'
     ORDER BY indexrelname`
  );

  const table = [
    '| Query | Scan type | Execution time (ms) | Buffers | Rows removed by filter |',
    '|---|---|---|---|---|',
    ...summaries.map(
      (s) => `| ${s.name} | ${s.scanTypes} | ${s.executionMs} | ${s.buffers} | ${s.rowsRemoved} |`
    ),
  ].join('\n');

  const indexTable = [
    '| Index | idx_scan (cumulative) | Size |',
    '|---|---|---|',
    ...indexStats.rows.map((r) => `| ${r.index} | ${r.scans} | ${r.size} |`),
  ].join('\n');

  const report = `# EXPLAIN results: ${label}

Generated: ${new Date().toISOString()}
Benchmark user: ${userId} (${activeCount.toLocaleString('en-US')} active notes)
Deep position: OFFSET ${deepOffset.toLocaleString('en-US')} (page ${Math.floor(deepOffset / PAGE_SIZE) + 1} at ${PAGE_SIZE}/page)

## Summary

${table}

## Index usage on \`notes\` (pg_stat_user_indexes)

${indexTable}

## Full plans

${sections.join('\n\n')}
`;

  const outDir = join(__dirname, '..', 'docs', 'explain');
  mkdirSync(outDir, { recursive: true });
  const outFile = join(outDir, `${label}.md`);
  writeFileSync(outFile, report, 'utf-8');

  console.log(`\nSaved full plans to ${outFile}`);
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});

