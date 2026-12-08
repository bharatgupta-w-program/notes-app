import type { Request, Response } from 'express';
import { noteservices, ValidationError, NotFoundError } from '../services/noteservices';

function handleError(res: Response, err: unknown): Response {
  if (err instanceof ValidationError) {
    return res.status(400).json({ error: err.message });
  }
  if (err instanceof NotFoundError) {
    return res.status(404).json({ error: err.message });
  }

  console.error('Unexpected Controller Error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

// All routes here run after requireAuth, so req.user is guaranteed to be set.
// We ALWAYS take the owner from the token, never from req.body / req.query.
export const noteController = {
  // POST /notes   body: { title, body? }
  async create(req: Request, res: Response) {
    try {
      const { title, body } = req.body ?? {};
      const note = await noteservices.createNote(req.user!.id, title, body);
      res.status(201).json(note);
    } catch (err) {
      handleError(res, err);
    }
  },

  // GET /notes?limit=20&cursor=...&search=...&startDate=...&endDate=...&deleted=false&sort=created_at
  async list(req: Request, res: Response) {
    try {
      const result = await noteservices.listUserNotes(req.user!.id, {
        limit: req.query.limit,
        cursor: req.query.cursor,
        search: req.query.search,
        startDate: req.query.startDate,
        endDate: req.query.endDate,
        deleted: req.query.deleted,
        sort: req.query.sort,
      });
      res.status(200).json(result);
    } catch (err) {
      handleError(res, err);
    }
  },

  // GET /notes/:id
  async getById(req: Request, res: Response) {
    try {
      const id = Number(req.params.id);
      const note = await noteservices.getNoteById(id, req.user!.id);
      res.status(200).json(note);
    } catch (err) {
      handleError(res, err);
    }
  },

  // PUT /notes/:id   body: { title, body? }
  async update(req: Request, res: Response) {
    try {
      const id = Number(req.params.id);
      const { title, body } = req.body ?? {};
      const updated = await noteservices.updateNote(id, req.user!.id, title, body);
      res.status(200).json(updated);
    } catch (err) {
      handleError(res, err);
    }
  },

  // DELETE /notes/:id
  async delete(req: Request, res: Response) {
    try {
      const id = Number(req.params.id);
      const deleted = await noteservices.deleteNote(id, req.user!.id);
      res.status(200).json({ message: 'Note deleted', note: deleted });
    } catch (err) {
      handleError(res, err);
    }
  },
};
