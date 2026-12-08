// Teaches TypeScript that Express's Request can carry the authenticated user,
// which requireAuth attaches after verifying the JWT.
declare global {
  namespace Express {
    interface Request {
      user?: { id: number };
    }
  }
}

export {};

