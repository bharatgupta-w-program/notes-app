import { pool } from '../db/pool';

// users.id is a SERIAL column, so Postgres returns it as a number.
export interface SafeUser {
  id: number;
  name: string | null;
  email: string;
  created_at: Date;
}

export interface UserWithPassword extends SafeUser {
  password_hash: string;
}

export const userRepository = {
  async findByEmail(email: string): Promise<UserWithPassword | null> {
    const result = await pool.query<UserWithPassword>(
      'SELECT id, name, email, password_hash, created_at FROM users WHERE email = $1',
      [email]
    );
    return result.rows[0] ?? null;
  },

  async createUser(email: string, passwordHash: string, name?: string): Promise<SafeUser> {
    const result = await pool.query<SafeUser>(
      `INSERT INTO users (email, password_hash, name)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [email, passwordHash, name ?? null]
    );
    return result.rows[0]!;
  },

  async findById(id: number): Promise<SafeUser | null> {
    const result = await pool.query<SafeUser>(
      'SELECT id, name, email, created_at FROM users WHERE id = $1',
      [id]
    );
    return result.rows[0] ?? null;
  },
};
