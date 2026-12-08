import bcrypt from 'bcrypt';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { userRepository } from '../repositories/userRepository';

const SALT_ROUNDS = 12;

export class AuthError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

export const authService = {
  async register(rawEmail: string, password: string, name?: string) {
    const email = rawEmail.trim().toLowerCase();

    if (!email || !email.includes('@')) {
      throw new AuthError(400, 'Invalid email format');
    }
    if (!password || password.length < 8 || password.length > 128) {
      throw new AuthError(400, 'Password must be between 8 and 128 characters');
    }

    const existingUser = await userRepository.findByEmail(email);
    if (existingUser) {
      throw new AuthError(409, 'Email already registered');
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await userRepository.createUser(email, passwordHash, name?.trim() || undefined);

    return { id: user.id, name: user.name, email: user.email };
  },

  async login(rawEmail: string, password: string) {
    const email = rawEmail.trim().toLowerCase();
    const user = await userRepository.findByEmail(email);

    // Legacy accounts (created before passwords existed) have the placeholder '!'
    // instead of a real bcrypt hash. Reject them explicitly rather than passing
    // a malformed hash to bcrypt.
    if (!user || !user.password_hash.startsWith('$2')) {
      throw new AuthError(401, 'Invalid credentials');
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      throw new AuthError(401, 'Invalid credentials');
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET is not configured');

    // The JWT spec says `sub` must be a string, so we convert the numeric id here
    // and convert it back to a number in authMiddleware.
    const accessToken = jwt.sign({ sub: String(user.id) }, secret, {
      algorithm: 'HS256',
      expiresIn: (process.env.JWT_EXPIRES_IN || '15m') as NonNullable<SignOptions['expiresIn']>,
    });

    return {
      accessToken,
      user: { id: user.id, name: user.name, email: user.email },
    };
  },

  async getCurrentUser(userId: number) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AuthError(404, 'User not found');
    }
    return user;
  },
};
