# Performance: scalable list endpoint (`GET /notes`)

Project 1: Notes API. This file covers the spec, the before/after `EXPLAIN` numbers, the "break it" results and the review.

> [!IMPORTANT]
> The tables marked _TODO_ are filled by running the commands in [How to reproduce](#how-to-reproduce). The real numbers come from **your** database, so they can't be written in advance.

---

## 1. Spec

### Pagination style: cursor (keyset), not offset

| | Offset (`LIMIT 20 OFFSET n`) | Cursor (`WHERE (created_at, id) < (…)`) |
|---|---|---|
| Cost of page N | Grows with N: Postgres reads and **throws away** n rows | Constant: index seek straight to the position |
| Stable with concurrent inserts | No (duplicates/skips) | Yes |
| Jump to arbitrary page | Yes | No (next-page only) |

Chosen: **cursor**, because this is an API/infinite-scroll list where deep pages must stay fast and results must be stable while new notes are being written.

- Order: `created_at DESC, id DESC`. `id` is a **tie-breaker**: `created_at` is not unique (the seed inserts many rows per millisecond), so without `id` rows sharing a timestamp would be skipped or repeated at page boundaries.
- Cursor = base64url JSON `{ sort, value, id }` of the **last row of the page**. `value` is the timestamp with full **microsecond** precision (`to_char(..., 'US')`), because JS `Date` only keeps milliseconds and would shift the timezone.
- `hasMore` is detected by fetching `limit + 1` rows.

### Allowed filters and sorts (whitelist)

| Param | Rule | Invalid → |
|---|---|---|
| `limit` | integer 1–100, default 20 | 400 |
| `cursor` | must decode and match the active `sort` | 400 |
| `search` | substring of `title`, case-insensitive (`ILIKE`, `%`/`_` escaped) | — |
| `startDate`, `endDate` | ISO date/timestamp, real calendar date; date-only `endDate` covers the whole day | 400 |
| `deleted` | `true` / `false` (default `false`) | 400 |
| `sort` | `created_at` (default), `created_at_asc`, `updated_at`, `title` | 400 |

Column names can't be SQL parameters, so `sort` is mapped through a hardcoded `SORT_SPECS` table in `noteRepository.ts`. User input never reaches the SQL text. All values are `$n` parameters.

### Response envelope

```json
{
  "data": [ { "id": 123, "title": "...", "created_at": "..." } ],
  "pagination": { "limit": 20, "nextCursor": "eyJ...", "hasMore": true }
}
```

### Expected slow queries (prediction, written before measuring)

1. Every list query before indexes: Seq Scan over all 200k rows plus a Sort.
2. Deep `OFFSET` pages: even with an index, Postgres must walk and discard ~100k index entries.
3. `title ILIKE '%word%'`: a leading `%` can't use a B-tree, so it filters row by row.
4. `deleted=true`: not covered by the partial index (`WHERE deleted_at IS NULL`).
5. `sort=title` / `sort=updated_at`: the index is on `created_at`, so they still need a Sort.

---

## 2. Seed data

`npm run seed` ([scripts/seedNotes.ts](../scripts/seedNotes.ts)) inserts **200,000 notes** with one `generate_series` statement:

- spread across all registered users (randomly),
- `created_at` spread over the last 365 days, `updated_at` over the last 30,
- ~10% soft-deleted (`deleted_at` set),
- 5 rotating title topics (`PostgreSQL Indexes`, `Node.js Backend`, `System Design`, `JWT Security`, `Docker Setup`),
- then `ANALYZE notes` so the planner has fresh statistics.

---

## 3. Before indexes

_TODO: paste the summary table from `docs/explain/before.md`._

| Query | Scan type | Execution time (ms) | Buffers | Rows removed by filter |
|---|---|---|---|---|
| Q1 first page | | | | |
| Q2 deep page OFFSET | | | | |
| Q3 deep page cursor | | | | |
| Q4 title search | | | | |
| Q5 date range | | | | |
| Q6 deleted=true | | | | |
| Q7 sort=title | | | | |

## 4. Index added

Migration: [1795816100000_add-notes-list-index.js](../migrations/1795816100000_add-notes-list-index.js)

```sql
CREATE INDEX notes_user_active_created_idx
  ON notes (user_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;
```

- **Composite:** `user_id` (equality filter) first, then `created_at, id` in the exact `ORDER BY` order and direction. Postgres reads one user's slice already sorted, needs no Sort step, and stops after `LIMIT` rows. The cursor condition becomes an index range seek.
- **Partial:** only active rows (~90%) are indexed, so the index is smaller. The query must include `deleted_at IS NULL` for it to be used.

## 5. After indexes

_TODO: paste the summary table from `docs/explain/after.md`._

| Query | Scan type | Execution time (ms) | Buffers | Rows removed by filter | Before → after |
|---|---|---|---|---|---|
| Q1 first page | | | | | |
| Q2 deep page OFFSET | | | | | |
| Q3 deep page cursor | | | | | |
| Q4 title search | | | | | |
| Q5 date range | | | | | |
| Q6 deleted=true | | | | | |
| Q7 sort=title | | | | | |

---

## 6. Break it

### (1) Page 5,000: OFFSET vs cursor

Taken from Q2 vs Q3 in `docs/explain/after.md`:

| | Execution time | Buffers |
|---|---|---|
| `OFFSET 99,980` | _TODO_ | _TODO_ |
| Cursor at same position | _TODO_ | _TODO_ |

Note: with 200k notes split across several users, one user may have fewer than 100k notes. The script then uses that user's deepest page and prints the real offset at the top of the report.

### (2) Abuse requests (all must be 400, never 500)

| Request | Expected | Result |
|---|---|---|
| `GET /notes?sort=password_hash` | 400 `Invalid sort field…` | _TODO_ |
| `GET /notes?limit=1000000` | 400 `limit must be an integer between 1 and 100` | _TODO_ |
| `GET /notes?limit=-5` / `limit=abc` | 400 | _TODO_ |
| `GET /notes?cursor=garbage` | 400 `Invalid cursor` | _TODO_ |
| `GET /notes?startDate=2026-02-30` | 400 `…not a valid calendar date` | _TODO_ |
| `GET /notes?deleted=maybe` | 400 | _TODO_ |
| Cursor from `sort=created_at` reused with `sort=title` | 400 `Cursor does not match…` | _TODO_ |

The validation layer for these was verified with a direct service-level test: all of them throw `ValidationError` (→ 400).

---

## 7. Review

### Which index is unused?

Check with the "Index usage" table in `docs/explain/after.md` (`pg_stat_user_indexes.idx_scan`):

- `users_email_key` and `users_pkey` are on `users`, not relevant here.
- `notes_pkey` (`id`) is used only by `GET/PUT/DELETE /notes/:id`, **never by the list query**.
- _TODO: record any index with `idx_scan = 0` after running the benchmarks._

There is **no index on `notes.user_id` alone**. Postgres does not create one automatically for a foreign key. The new composite index covers `user_id` lookups for active notes, but **deleted notes and the `ON DELETE CASCADE` from `users`** still scan the table.

### Does any filter bypass the index?

| Filter | Uses `notes_user_active_created_idx`? | Why |
|---|---|---|
| default list / cursor | Yes | Matches equality + order + partial predicate |
| date range | Yes (range on 2nd column) | `created_at` follows `user_id` in the index |
| `title ILIKE '%x%'` | Partly: index for user + order, then **filters row by row** | A leading `%` can't use a B-tree. Fix: `pg_trgm` GIN index |
| `deleted=true` | **No** | Partial index excludes deleted rows. Fix: a second partial index `WHERE deleted_at IS NOT NULL` if this is common |
| `sort=title` / `sort=updated_at` | **No ordering benefit** | Index order is `created_at`, so a Sort is needed. Fix: extra indexes only if these sorts are used heavily |

### Mistakes log

| Mistake | Effect | Fix |
|---|---|---|
| Cursor built with `Date.toISOString()` | Lost microseconds plus a 5h30m IST→UTC shift, so page 2 skipped or repeated rows | `to_char(created_at, '…US')` raw string in the cursor |
| Cursor always filtered on `created_at` even when sorting by `title` | Page 2+ scrambled for other sorts | Cursor stores `sort`, each sort has its own tuple comparison |
| Invalid dates/cursors passed to Postgres | 500 instead of 400 | Validate in the service layer before querying |
| Controller called the repository directly | Broke the layering, service lost `list` | Moved all list logic into `noteservices.listUserNotes` |
| _TODO: add your own_ | | |

---

## 8. Explain-back

**Why is OFFSET slow on deep pages?**
`OFFSET n` doesn't "jump". Postgres has to produce the first `n` rows in order (from the index or after sorting) and discard them before returning `LIMIT` rows. Work grows linearly with page depth: page 5,000 at 20 per page means reading ~100,000 rows to return 20. A cursor turns "skip n rows" into "seek to `(created_at, id) < X`", which costs a single B-tree descent at any depth.

**Why does column order in a composite index matter?**
A B-tree index is sorted by the first column, then by the second within equal first values, and so on, like a phone book sorted by last name then first name. Postgres can only seek efficiently on a **leading prefix**. `(user_id, created_at, id)` lets it jump to one user and read their notes already in date order. `(created_at, user_id)` would mix all users together in date order, so Postgres would walk through other users' rows. Put **equality columns first, then range/sort columns**, matching the `ORDER BY` direction.

**Seq scan vs index scan?**
A **Seq Scan** reads every page of the table in physical order. It's cheap per row and great when a large fraction of rows is needed. An **Index Scan** walks the B-tree to find matching rows, then fetches each from the table. That's very cheap for a few rows, but random I/O per row makes it expensive for many. The planner picks by estimated cost, so it may **choose a Seq Scan even when an index exists** if the query needs a large share of the table (e.g. `deleted_at IS NULL` alone matches ~90% of rows), or if statistics are stale (run `ANALYZE`).

---

## How to reproduce

```powershell
docker compose up -d
npm run migrate:down          # only if the index migration was already applied
npm run seed                  # 200k notes + ANALYZE
npm run explain -- before     # writes docs/explain/before.md
npm run migrate:up            # adds notes_user_active_created_idx
npm run explain -- after      # writes docs/explain/after.md
```

Then copy the two summary tables into sections 3 and 5 above.

