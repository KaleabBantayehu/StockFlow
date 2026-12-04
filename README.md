# StockFlow

StockFlow is a v1 inventory management application for managing active items, recording stock movements, reviewing movement history, and monitoring inventory value and stock health.

## Local setup and run

Requirements: Node.js 22.12 or later, npm, and Docker Desktop with Docker Compose.

```sh
cp .env.example .env
npm install
npm run db:up
npm run db:migrate
npm run db:seed
npm run dev
```

The web app is available at `http://127.0.0.1:5173` and the API at `http://127.0.0.1:3000`. Interactive API documentation is at `http://127.0.0.1:3000/docs`, with the OpenAPI JSON at `/docs/json`. Vite proxies `/api` requests to the API during development. The idempotent `npm run db:seed` command adds sample restaurant inventory only when no active inventory exists. Inventory and movement history pages can export the currently loaded data as CSV. Set `TEST_DATABASE_URL` in `.env` to a loopback PostgreSQL URL for the separate `stockflow_test` database, then run the PostgreSQL-backed test suite with:

```sh
npm test
```

The test setup creates and migrates only `stockflow_test`; it does not fall back to `DATABASE_URL`.

## Architecture highlights

- A strict TypeScript npm-workspaces monorepo contains the React/Vite web app, Fastify API, and shared contracts.
- Shared TypeBox contracts define request and response DTOs; the browser uses the API and never accesses the database directly.
- PostgreSQL performs conditional, row-locked stock updates and movement inserts in the same transaction.
- Stock changes are recorded in an append-only movement ledger. Archiving soft-deletes an item from active views while retaining its quantity and history.
- Integration tests use real PostgreSQL to verify stock integrity and concurrent operations.

Read the [system requirements](docs/requirements/srs.md), [database design](docs/design/database-design.md), [architecture](docs/design/architecture.md), [API specification](docs/api/api-specification.md), and [decision log](docs/decisions/decisions.md) for the approved v1 behavior and design.

## Assumptions & Known v1 Limitations

- One `CURRENCY_CODE` applies to all inventory values in a deployment. It defaults to `USD`; changing it relabels stored costs and does not convert them.
- `PIECE`, `PACK`, `BOX`, and `BOTTLE` quantities and minimum stock thresholds must be whole numbers. Continuous units allow up to three decimal places.
- The application has no authentication. Run it only behind a private network or trusted access boundary; do not expose write endpoints publicly.
- Item lists and movement history are unpaginated.
- Movement POST requests do not use idempotency keys and are not automatically retried. The UI disables repeat submission while a request is active.

## Additional checks

```sh
npm run typecheck
npm run lint
npm run format:check
npm run build
```
