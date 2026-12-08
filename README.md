# Noted: Notes API

REST API for personal notes. Built with **Node.js, Express 5, TypeScript and PostgreSQL 16 (Docker)**. It has JWT auth, soft deletes and cursor pagination.

## Quick start

```powershell
copy .env.example .env        # then edit the values
npm install
docker compose up -d          # starts Postgres on localhost:5433
npm run migrate:up            # creates tables + indexes
npm run dev                   # http://localhost:3000
```

API docs (Swagger UI): **http://localhost:3000/docs**. The raw OpenAPI JSON is at `/docs.json`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the server with auto-reload (tsx) |
| `npm run build` / `npm start` | Compile to `dist/` and run the compiled build |
| `npm run typecheck` | TypeScript check without emitting |
| `npm run migrate:up` / `migrate:down` | Apply / roll back node-pg-migrate migrations |
| `npm run seed` | Insert 200,000 test notes for registered users |
| `npm run explain -- <label>` | Run `EXPLAIN (ANALYZE, BUFFERS)` benchmarks → `docs/explain/<label>.md` |
| `npm run contract:emit` | Regenerate Prisma 8 contract types after editing `src/prisma/contract.prisma` |

## Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | – | Server and database health |
| POST | `/auth/register` | – | Register `{ email, password, name? }` |
| POST | `/auth/login` | – | Returns `{ accessToken, user }` |
| GET | `/me` | Bearer | Current user |
| GET | `/notes` | Bearer | Paginated list: `limit`, `cursor`, `search`, `startDate`, `endDate`, `deleted`, `sort` |
| POST | `/notes` | Bearer | Create `{ title, body? }` |
| GET | `/notes/:id` | Bearer | Get one note |
| PUT | `/notes/:id` | Bearer | Update `{ title, body? }` |
| DELETE | `/notes/:id` | Bearer | Soft delete |

## Architecture

```
routes → middleware (requireAuth) → controllers → services → repositories → pg Pool → PostgreSQL
```

- **Controllers** read the request and map errors to HTTP status codes.
- **Services** hold the business rules and validation (`ValidationError` → 400, `NotFoundError` → 404).
- **Repositories** run the SQL. Every note query is scoped by `user_id` from the JWT, so users only see their own notes.

## Project layout

```
src/
  app.ts                 Express app, routes, Swagger
  controllers/           HTTP layer
  services/              business logic + validation
  repositories/          SQL (raw pg)
  middleware/            JWT auth
  utils/cursor.ts        cursor encode/decode
  docs/swagger.ts        OpenAPI 3 spec
  prisma/                Prisma 8 contract + client (set up, not yet used by repositories)
  types/express.d.ts     req.user typing
migrations/              node-pg-migrate migrations (+ Prisma snapshot folders)
scripts/                 seed + EXPLAIN benchmark
docs/perf.md             pagination/index performance write-up
```

## Performance notes

See [docs/perf.md](docs/perf.md) for the pagination design, the index choice, before/after `EXPLAIN` numbers and the review.
