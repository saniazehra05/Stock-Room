# StockRoom Backend

Express and Prisma API for the StockRoom frontend.

## Start

```bash
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run dev
```

The API runs at `http://localhost:4000` and is prefixed with `/api`.

## Live stock updates

The backend exposes an authenticated Socket.IO connection. Stock-changing API
requests notify connected users in the same organization after the response is
committed; the Find Stock screen then reloads its current search. Set the
frontend's `NEXT_PUBLIC_API_URL` to the backend origin and set `FRONTEND_URL`
to the frontend origin.

## Parallel stock test

Set `TEST_DATABASE_URL` to a dedicated test database, apply the schema to that
database, and run `npm run test:concurrency`. The test creates and removes its
own organization and verifies 50 concurrent entries against the movement
ledger. Do not point it at a production database.

## Security notes

- Helmet adds HTTP security headers; Swagger UI permits inline scripts/styles for its UI.
- API requests are limited to 300 per IP per 15 minutes; login and signup are limited to 10 failed requests per IP per 15 minutes.
- Rate limiting uses an in-memory store by default. For multi-instance production deployments, configure a shared rate-limit store.
- Production defaults to trusting one reverse-proxy hop so forwarded client IPs work with hosting proxies such as Render. Set `TRUST_PROXY=false` when running directly without a proxy, or set it to the trusted hop count/network when your deployment differs. Do not trust forwarded headers from untrusted clients.
- Prisma uses parameterized queries. Keep raw SQL tagged (`$queryRaw`); do not use `$queryRawUnsafe` with user input.
- Request bodies are Zod-validated and JSON payloads are capped at 1 MB.

## Tenant isolation status

The current Prisma schema is not yet multi-company safe. `Organization` exists as a
standalone model, but business records are not related to an organization and queries
do not apply tenant scoping. Do not use this schema for multiple companies until those
relationships and authorization filters are implemented.

## Source structure

```text
src/
  config/        Database and Swagger configuration
  controllers/   HTTP request/response handlers
  middleware/    Authentication, async, error, and 404 handling
  routes/        Endpoint declarations grouped by feature
  services/      Business logic and database operations
  types/         Express request type extensions
  validators/    Zod request schemas
  app.ts         Express middleware and route registration
  server.ts      HTTP server bootstrap
```

## API documentation

- Swagger UI: `http://localhost:4000/api/docs`
- OpenAPI JSON: `http://localhost:4000/api/docs.json`
