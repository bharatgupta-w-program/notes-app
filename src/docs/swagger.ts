export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Noted API',
    version: '1.0.0',
    description:
      'REST API for managing personal notes with JWT authentication, soft deletes, and keyset cursor pagination.',
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Local development server',
    },
  ],
  tags: [
    { name: 'System', description: 'Server and database health' },
    { name: 'Auth', description: 'Registration, login, and user profile' },
    { name: 'Notes', description: 'Personal notes CRUD, filtering, and cursor pagination' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Paste the `accessToken` returned by `POST /auth/login`',
      },
    },
    schemas: {
      User: {
        type: 'object',
        required: ['id', 'email', 'created_at'],
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', nullable: true, example: 'Rahul' },
          email: { type: 'string', format: 'email', example: 'rahul@example.com' },
          created_at: { type: 'string', format: 'date-time', example: '2026-12-05T10:30:00.000Z' },
        },
      },
      AuthUserSummary: {
        type: 'object',
        required: ['id', 'email'],
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', nullable: true, example: 'Rahul' },
          email: { type: 'string', format: 'email', example: 'rahul@example.com' },
        },
      },
      Note: {
        type: 'object',
        required: ['id', 'user_id', 'title', 'created_at', 'updated_at'],
        properties: {
          id: { type: 'integer', example: 42 },
          user_id: { type: 'integer', example: 1 },
          title: { type: 'string', example: 'PostgreSQL Indexes' },
          body: {
            type: 'string',
            nullable: true,
            example: 'Composite B-tree partial index notes...',
          },
          created_at: { type: 'string', format: 'date-time', example: '2026-12-05T10:30:00.000Z' },
          updated_at: { type: 'string', format: 'date-time', example: '2026-12-05T10:30:00.000Z' },
          deleted_at: { type: 'string', format: 'date-time', nullable: true, example: null },
        },
      },
      PaginatedNotesResponse: {
        type: 'object',
        required: ['data', 'pagination'],
        properties: {
          data: {
            type: 'array',
            items: { $ref: '#/components/schemas/Note' },
          },
          pagination: {
            type: 'object',
            required: ['limit', 'nextCursor', 'hasMore'],
            properties: {
              limit: { type: 'integer', example: 20 },
              nextCursor: {
                type: 'string',
                nullable: true,
                example: 'eyJzb3J0IjoiY3JlYXRlZF9hdCIsInZhbHVlIjoiMjAyNi0xMi0wNVQxMDozMDowMC4xMjM0NTYiLCJpZCI6NDJ9',
              },
              hasMore: { type: 'boolean', example: true },
            },
          },
        },
      },
      AuthError: {
        type: 'object',
        properties: {
          message: { type: 'string', example: 'Invalid or expired token' },
        },
      },
      NoteError: {
        type: 'object',
        properties: {
          error: { type: 'string', example: 'Title cannot be empty' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Database and server health check',
        responses: {
          200: {
            description: 'Server and database are healthy',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    database: { type: 'string', example: 'connected' },
                  },
                },
              },
            },
          },
          503: {
            description: 'Database connection failed',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'error' },
                    database: { type: 'string', example: 'disconnected' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user account',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email', example: 'rahul@example.com' },
                  password: { type: 'string', minLength: 8, maxLength: 128, example: 'secret1234' },
                  name: { type: 'string', example: 'Rahul' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'User registered',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    user: { $ref: '#/components/schemas/AuthUserSummary' },
                  },
                },
              },
            },
          },
          400: {
            description: 'Invalid email or password',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
          409: {
            description: 'Email already registered',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in and obtain a JWT access token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email', example: 'rahul@example.com' },
                  password: { type: 'string', example: 'secret1234' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Authenticated successfully',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['accessToken', 'user'],
                  properties: {
                    accessToken: {
                      type: 'string',
                      example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                    },
                    user: { $ref: '#/components/schemas/AuthUserSummary' },
                  },
                },
              },
            },
          },
          400: {
            description: 'Missing email or password',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
          401: {
            description: 'Invalid credentials',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
        },
      },
    },
    '/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get the currently authenticated user',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Current user profile',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } },
          },
          401: {
            description: 'Missing or invalid token',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
          404: {
            description: 'User not found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
        },
      },
    },
    '/notes': {
      get: {
        tags: ['Notes'],
        summary: 'List notes with cursor pagination, filters, and sorting',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'limit',
            in: 'query',
            description: 'Page size (1 to 100)',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
          {
            name: 'cursor',
            in: 'query',
            description: 'Opaque `nextCursor` token from the previous response',
            schema: { type: 'string' },
          },
          {
            name: 'search',
            in: 'query',
            description: 'Case-insensitive substring search on note title',
            schema: { type: 'string' },
          },
          {
            name: 'startDate',
            in: 'query',
            description: 'Filter notes created on or after this ISO date/timestamp',
            schema: { type: 'string', example: '2026-01-01' },
          },
          {
            name: 'endDate',
            in: 'query',
            description: 'Filter notes created on or before this ISO date/timestamp',
            schema: { type: 'string', example: '2026-12-31' },
          },
          {
            name: 'deleted',
            in: 'query',
            description: 'Set to `true` to view soft-deleted notes instead of active ones',
            schema: { type: 'boolean', default: false },
          },
          {
            name: 'sort',
            in: 'query',
            description: 'Whitelisted sort field and direction',
            schema: {
              type: 'string',
              enum: ['created_at', 'created_at_asc', 'updated_at', 'title'],
              default: 'created_at',
            },
          },
        ],
        responses: {
          200: {
            description: 'Paginated notes page',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PaginatedNotesResponse' },
              },
            },
          },
          400: {
            description: 'Invalid filter, sort, limit, or cursor',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
          401: {
            description: 'Missing or invalid token',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
        },
      },
      post: {
        tags: ['Notes'],
        summary: 'Create a new note',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title'],
                properties: {
                  title: { type: 'string', example: 'My First Note' },
                  body: { type: 'string', nullable: true, example: 'Optional note body' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Created note',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Note' } } },
          },
          400: {
            description: 'Validation error',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
          401: {
            description: 'Missing or invalid token',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
        },
      },
    },
    '/notes/{id}': {
      get: {
        tags: ['Notes'],
        summary: 'Get a single note by ID',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Numeric note ID',
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Note found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Note' } } },
          },
          400: {
            description: 'Invalid note ID',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
          401: {
            description: 'Missing or invalid token',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
          404: {
            description: 'Note not found (or owned by another user)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
        },
      },
      put: {
        tags: ['Notes'],
        summary: 'Update a note by ID',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Numeric note ID',
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title'],
                properties: {
                  title: { type: 'string', example: 'Updated Note Title' },
                  body: { type: 'string', nullable: true, example: 'Updated note content' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Updated note',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Note' } } },
          },
          400: {
            description: 'Validation error',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
          401: {
            description: 'Missing or invalid token',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
          404: {
            description: 'Note not found or already deleted',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
        },
      },
      delete: {
        tags: ['Notes'],
        summary: 'Soft-delete a note by ID',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Numeric note ID',
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Note soft-deleted',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    message: { type: 'string', example: 'Note deleted' },
                    note: { $ref: '#/components/schemas/Note' },
                  },
                },
              },
            },
          },
          400: {
            description: 'Invalid note ID',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
          401: {
            description: 'Missing or invalid token',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthError' } } },
          },
          404: {
            description: 'Note not found or already deleted',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/NoteError' } } },
          },
        },
      },
    },
  },
};

