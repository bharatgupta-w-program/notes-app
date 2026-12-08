import 'dotenv/config';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { pool } from './db/pool';
import { swaggerSpec } from './docs/swagger';
import authRoutes from './routes/authRoutes';
import noteRoutes from './routes/noteRoutes';
import { requireAuth } from './middleware/authMiddleware';

const app = express();

// Parse JSON request bodies (only needs to be registered once).
app.use(express.json());

// Serve the plain HTML/CSS/JS frontend at http://localhost:3000
app.use(express.static(path.join(__dirname, '..', 'public')));

// Interactive Swagger UI documentation & raw OpenAPI JSON (public)
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/docs.json', (_req: Request, res: Response) => {
  res.status(200).json(swaggerSpec);
});

// Health check endpoint (public)
app.get('/health', async (_req: Request, res: Response) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Health check DB error:', err);
    res.status(503).json({ status: 'error', database: 'disconnected' });
  }
});

// Auth routes: /auth/register, /auth/login (public), /me (protected inside the router)
app.use(authRoutes);

// Note routes: every /notes endpoint requires a valid JWT.
// Mounted exactly once so there is no unprotected duplicate.
app.use('/notes', requireAuth, noteRoutes);

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log(`Frontend & API running on http://localhost:${PORT}`);
  console.log(`Swagger docs available at http://localhost:${PORT}/docs`);
});
