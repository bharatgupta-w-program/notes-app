import { pool } from '../db/pool';
import type { NoteCursor, SortOption } from '../utils/cursor';

export interface Note {
  id: number;
  user_id: number;
  title: string;
  body: string | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface PaginatedNoteRow extends Note {
  created_at_raw: string;
  updated_at_raw: string;
}

export interface ListNotesParams {
  userId: number;
  limit: number;
  cursor?: NoteCursor | undefined;
  search?: string | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
  deleted: boolean;
  sortBy: SortOption;
}

interface SortSpec {
  orderBy: string;
  buildCursorClause: (valParam: string, idParam: string) => string;
}

// Strict whitelist mapping each allowed sort key to hardcoded SQL fragments.
// Both columns in ORDER BY use the SAME direction so Postgres tuple comparison
// (< for DESC, > for ASC) matches the index order with no skipped ties.
const SORT_SPECS: Record<SortOption, SortSpec> = {
  created_at: {
    orderBy: 'created_at DESC, id DESC',
    buildCursorClause: (v, id) => `(created_at, id) < (${v}::timestamp, ${id}::int)`,
  },
  created_at_asc: {
    orderBy: 'created_at ASC, id ASC',
    buildCursorClause: (v, id) => `(created_at, id) > (${v}::timestamp, ${id}::int)`,
  },
  updated_at: {
    orderBy: 'updated_at DESC, id DESC',
    buildCursorClause: (v, id) => `(updated_at, id) < (${v}::timestamp, ${id}::int)`,
  },
  title: {
    orderBy: 'title ASC, id ASC',
    buildCursorClause: (v, id) => `(title, id) > (${v}::text, ${id}::int)`,
  },
};

// Every query that touches notes is scoped by user_id so users can only access their own notes.
export const noteRepository = {
  async create(userId: number, title: string, body?: string): Promise<Note> {
    const result = await pool.query<Note>(
      `INSERT INTO notes (user_id, title, body)
       VALUES ($1, $2, $3)
       RETURNING *;`,
      [userId, title, body ?? null]
    );
    return result.rows[0]!;
  },

  async getById(id: number, userId: number): Promise<Note | null> {
    const result = await pool.query<Note>(
      `SELECT *
       FROM notes
       WHERE id = $1
         AND user_id = $2
         AND deleted_at IS NULL;`,
      [id, userId]
    );
    return result.rows[0] ?? null;
  },

  async listPaginated(params: ListNotesParams): Promise<PaginatedNoteRow[]> {
    const values: unknown[] = [params.userId];
    const conditions: string[] = ['user_id = $1'];

    // 1. Deleted filter
    if (params.deleted) {
      conditions.push('deleted_at IS NOT NULL');
    } else {
      conditions.push('deleted_at IS NULL');
    }

    // 2. Title search (escape SQL LIKE wildcards % and _ in user input)
    if (params.search) {
      const escaped = params.search.replace(/[\\%_]/g, '\\$&');
      values.push(`%${escaped}%`);
      conditions.push(`title ILIKE $${values.length} ESCAPE '\\'`);
    }

    // 3. Date range filters on created_at
    if (params.startDate) {
      values.push(params.startDate);
      conditions.push(`created_at >= $${values.length}::timestamp`);
    }
    if (params.endDate) {
      values.push(params.endDate);
      conditions.push(`created_at <= $${values.length}::timestamp`);
    }

    const sortSpec = SORT_SPECS[params.sortBy];

    // 4. Keyset cursor condition matched to the active sort column & direction
    if (params.cursor) {
      values.push(params.cursor.value, params.cursor.id);
      const valIdx = `$${values.length - 1}`;
      const idIdx = `$${values.length}`;
      conditions.push(sortSpec.buildCursorClause(valIdx, idIdx));
    }

    // 5. Fetch limit + 1 rows to know whether another page exists
    values.push(params.limit + 1);
    const limitIdx = `$${values.length}`;

    // to_char preserves Postgres's 6-digit microseconds without JS Date truncation or timezone shift
    const sql = `
      SELECT id, user_id, title, body, created_at, updated_at, deleted_at,
             to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US') AS created_at_raw,
             to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US') AS updated_at_raw
      FROM notes
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${sortSpec.orderBy}
      LIMIT ${limitIdx};
    `;

    const result = await pool.query<PaginatedNoteRow>(sql, values);
    return result.rows;
  },

  async update(id: number, userId: number, title: string, body: string | null): Promise<Note | null> {
    const result = await pool.query<Note>(
      `UPDATE notes
       SET title = $1,
           body = $2,
           updated_at = NOW()
       WHERE id = $3
         AND user_id = $4
         AND deleted_at IS NULL
       RETURNING *;`,
      [title, body, id, userId]
    );
    return result.rows[0] ?? null;
  },

  async softDelete(id: number, userId: number): Promise<Note | null> {
    const result = await pool.query<Note>(
      `UPDATE notes
       SET deleted_at = NOW()
       WHERE id = $1
         AND user_id = $2
         AND deleted_at IS NULL
       RETURNING *;`,
      [id, userId]
    );
    return result.rows[0] ?? null;
  },
};
