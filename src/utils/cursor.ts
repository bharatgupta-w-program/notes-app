export type SortOption = 'created_at' | 'created_at_asc' | 'updated_at' | 'title';

const VALID_SORTS: readonly SortOption[] = ['created_at', 'created_at_asc', 'updated_at', 'title'];

const TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/;

export interface NoteCursor {
  sort: SortOption;
  value: string; // Exact microsecond timestamp string (or title string when sorting by title)
  id: number;
}

export function isValidSort(value: string): value is SortOption {
  return (VALID_SORTS as readonly string[]).includes(value);
}

export function encodeCursor(cursor: NoteCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf-8').toString('base64url');
}

export function decodeCursor(encoded: string): NoteCursor | null {
  try {
    const raw = Buffer.from(encoded, 'base64url').toString('utf-8');
    const parsed: unknown = JSON.parse(raw);

    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }

    const { sort, value, id } = parsed as Record<string, unknown>;

    if (typeof sort !== 'string' || !isValidSort(sort)) {
      return null;
    }
    if (typeof value !== 'string' || value.length === 0) {
      return null;
    }
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
      return null;
    }

    // For timestamp-based sorts, ensure value is a real timestamp so Postgres never throws 500
    if (sort !== 'title') {
      if (!TIMESTAMP_REGEX.test(value) || Number.isNaN(Date.parse(value.replace(' ', 'T') + 'Z'))) {
        return null;
      }
    }

    return { sort, value, id };
  } catch {
    return null;
  }
}
