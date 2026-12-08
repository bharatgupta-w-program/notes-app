import type { Request, Response } from 'express';
import { authService, AuthError } from '../services/authServices';

function handleError(res: Response, err: unknown): Response {
  if (err instanceof AuthError) {
    return res.status(err.statusCode).json({ message: err.message });
  }
  console.error('Unexpected Auth Error:', err);
  return res.status(500).json({ message: 'Internal server error' });
}

export const authController = {
  // POST /auth/register   body: { email, password, name? }
  async register(req: Request, res: Response) {
    try {
      const { email, password, name } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ message: 'Email and password are required' });
      }
      if (name !== undefined && typeof name !== 'string') {
        return res.status(400).json({ message: 'Name must be a string' });
      }
      const user = await authService.register(email, password, name);
      return res.status(201).json({ user });
    } catch (err) {
      return handleError(res, err);
    }
  },

  // POST /auth/login   body: { email, password }
  async login(req: Request, res: Response) {
    try {
      const { email, password } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ message: 'Email and password are required' });
      }
      const result = await authService.login(email, password);
      return res.status(200).json(result);
    } catch (err) {
      return handleError(res, err);
    }
  },

  // GET /me  (requires auth)
  async me(req: Request, res: Response) {
    try {
      const user = await authService.getCurrentUser(req.user!.id);
      return res.status(200).json(user);
    } catch (err) {
      return handleError(res, err);
    }
  },
};
