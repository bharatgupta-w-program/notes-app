import { noteRepository, type Note, type PaginatedNoteRow } from '../repositories/noteRepository';
import { decodeCursor, encodeCursor, isValidSort, type SortOption } from '../utils/cursor';

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export interface ListNotesQueryInput {
  limit?: unknown;
  cursor?: unknown;
  search?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  deleted?: unknown;
  sort?: unknown;
}

export interface PaginatedNotesResponse {
  data: Note[];
  pagination: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
  };
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const ISO_DATE_INPUT =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function assertPositiveInt(value: number, message: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(message);
  }
}

function assertTitle(title: unknown): asserts title is string {
  if (typeof title !== 'string' || title.trim().length === 0) {
    throw new ValidationError('Title cannot be empty');
  }
}

function assertBody(body: unknown): asserts body is string | undefined | null {
  if (body !== undefined && body !== null && typeof body !== 'string') {
    throw new ValidationError('Body must be a string');
  }
}

function parseOptionalString(raw: unknown, fieldName: string): string | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string') {
    throw new ValidationError(`${fieldName} must be a single string value`);
  }
  return raw;
}

function parseDateFilter(raw: unknown, fieldName: string, isEndOfDay: boolean): string | undefined {
  const str = parseOptionalString(raw, fieldName);
  if (str === undefined) return undefined;

  const trimmed = str.trim();
  if (!ISO_DATE_INPUT.test(trimmed)) {
    throw new ValidationError(`${fieldName} must be a valid ISO date (e.g. YYYY-MM-DD)`);
  }

  // Verify calendar date (catches impossible dates like 2026-02-30 that V8 rolls over)
  const [y, m, d] = trimmed.slice(0, 10).split('-').map(Number);
  const check = new Date(Date.UTC(y!, m! - 1, d!));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m! - 1 ||
    check.getUTCDate() !== d ||
    Number.isNaN(Date.parse(trimmed.includes('T') || trimmed.includes(' ') ? trimmed.replace(' ', 'T') : `${trimmed}T00:00:00Z`))
  ) {
    throw new ValidationError(`${fieldName} is not a valid calendar date`);
  }

  const normalized = trimmed.replace(' ', 'T');

  // If date-only YYYY-MM-DD is given for endDate, include the full day up to 23:59:59.999999
  if (isEndOfDay && normalized.length === 10) {
    return `${normalized}T23:59:59.999999`;
  }
  return normalized;
}

function getCursorValueForSort(row: PaginatedNoteRow, sortBy: SortOption): string {
  switch (sortBy) {
    case 'created_at':
    case 'created_at_asc':
      return row.created_at_raw;
    case 'updated_at':
      return row.updated_at_raw;
    case 'title':
      return row.title;
  }
}

function stripCursorMeta(row: PaginatedNoteRow): Note {
  const { created_at_raw: _c, updated_at_raw: _u, ...note } = row;
  return note;
}

// userId always comes from the verified JWT (req.user.id), never from the client.
export const noteservices = {
  async createNote(userId: number, title: unknown, body?: unknown): Promise<Note> {
    assertPositiveInt(userId, 'Invalid user');
    assertTitle(title);
    assertBody(body);

    return await noteRepository.create(userId, title.trim(), body ?? undefined);
  },

  async getNoteById(id: number, userId: number): Promise<Note> {
    assertPositiveInt(id, 'Invalid note ID');

    const note = await noteRepository.getById(id, userId);
    if (!note) {
      throw new NotFoundError('Note not found');
    }
    return note;
  },

  async listUserNotes(userId: number, query: ListNotesQueryInput): Promise<PaginatedNotesResponse> {
    assertPositiveInt(userId, 'Invalid user');

    // 1. Validate limit (default 20, max 100)
    const rawLimitStr = parseOptionalString(query.limit, 'limit');
    const limit = rawLimitStr !== undefined ? Number(rawLimitStr) : DEFAULT_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new ValidationError(`limit must be an integer between 1 and ${MAX_LIMIT}`);
    }

    // 2. Validate sort whitelist
    const rawSort = parseOptionalString(query.sort, 'sort') ?? 'created_at';
    if (!isValidSort(rawSort)) {
      throw new ValidationError(
        'Invalid sort field. Allowed values: created_at, created_at_asc, updated_at, title'
      );
    }

    // 3. Validate deleted flag
    const rawDeleted = parseOptionalString(query.deleted, 'deleted');
    let deleted = false;
    if (rawDeleted !== undefined) {
      if (rawDeleted === 'true') deleted = true;
      else if (rawDeleted === 'false') deleted = false;
      else throw new ValidationError('deleted must be true or false');
    }

    // 4. Validate date range
    const startDate = parseDateFilter(query.startDate, 'startDate', false);
    const endDate = parseDateFilter(query.endDate, 'endDate', true);
    if (startDate && endDate && startDate > endDate) {
      throw new ValidationError('startDate cannot be after endDate');
    }

    // 5. Validate search
    const rawSearch = parseOptionalString(query.search, 'search')?.trim();
    const search = rawSearch && rawSearch.length > 0 ? rawSearch : undefined;

    // 6. Validate cursor and ensure it matches the active sort order
    const rawCursor = parseOptionalString(query.cursor, 'cursor');
    let cursor;
    if (rawCursor !== undefined) {
      cursor = decodeCursor(rawCursor);
      if (!cursor) {
        throw new ValidationError('Invalid cursor');
      }
      if (cursor.sort !== rawSort) {
        throw new ValidationError('Cursor does not match the requested sort order');
      }
    }

    const rows = await noteRepository.listPaginated({
      userId,
      limit,
      cursor,
      search,
      startDate,
      endDate,
      deleted,
      sortBy: rawSort,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const lastRow = pageRows[pageRows.length - 1];

    const nextCursor =
      hasMore && lastRow
        ? encodeCursor({
            sort: rawSort,
            value: getCursorValueForSort(lastRow, rawSort),
            id: lastRow.id,
          })
        : null;

    return {
      data: pageRows.map(stripCursorMeta),
      pagination: {
        limit,
        nextCursor,
        hasMore,
      },
    };
  },

  async updateNote(id: number, userId: number, title: unknown, body?: unknown): Promise<Note> {
    assertPositiveInt(id, 'Invalid note ID');
    assertTitle(title);
    assertBody(body);

    const updatedNote = await noteRepository.update(id, userId, title.trim(), body ?? null);
    if (!updatedNote) {
      throw new NotFoundError('Note not found or already deleted');
    }
    return updatedNote;
  },

  async deleteNote(id: number, userId: number): Promise<Note> {
    assertPositiveInt(id, 'Invalid note ID');

    const deletedNote = await noteRepository.softDelete(id, userId);
    if (!deletedNote) {
      throw new NotFoundError('Note not found or already deleted');
    }
    return deletedNote;
  },
};
