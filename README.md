# StockFlow

A product-oriented inventory management MVP for tracking items, stock movements, current stock health, and inventory value. The initial requirements come from the technical assessment in `assessment-reference/`; that assessment is a stakeholder reference, not the product's name or identity.

## Project status

Stages 1 (Product Requirements), 2 (Domain & Database Design), and 3 (Architecture & API Specification) are approved. Pass 1 (Foundation Implementation) and Pass 2 (Core API & Inventory Integrity) are complete. The inventory API and database integrity rules are implemented; the frontend remains a connection-check shell pending its own implementation pass.

## Workspace layout

- `apps/web/` — React, Vite, and TypeScript frontend
- `apps/api/` — Fastify API, Drizzle schema, and PostgreSQL migrations
- `packages/contracts/` — shared TypeBox API contracts
- `docs/` — approved requirements, design, API specification, and decisions

## Prerequisites

- Node.js 22.12 or later and npm
- Docker Desktop with Docker Compose

## Local setup

1. Copy `.env.example` to `.env`.
2. Install dependencies: `npm install`
3. Start PostgreSQL: `npm run db:up`
4. Generate the initial migration if needed: `npm run db:generate`
5. Apply migrations: `npm run db:migrate`
6. Start the API and web development servers: `npm run dev`

The API listens at `http://127.0.0.1:3000`; readiness is available at `http://127.0.0.1:3000/health` and `http://127.0.0.1:3000/api/v1/health`. The Vite frontend is at `http://127.0.0.1:5173` and proxies API requests to the backend. Its shell reports whether the API can reach PostgreSQL. Compose publishes PostgreSQL on host port `5433` by default (container port `5432`) to avoid colliding with an existing local PostgreSQL service; change `POSTGRES_PORT` and `DATABASE_URL` together if needed.

To stop the local database without deleting its data, run `npm run db:down`. The Compose volume persists across restarts. To remove local database data, use `docker compose down --volumes` only when you intentionally want to reset the development database.

`npm test` runs API tests against the separate `stockflow_test` database. The test harness only accepts `TEST_DATABASE_URL` targeting `stockflow_test` on a loopback host, creates that database if necessary, applies the migrations, and clears only its own tables between tests. It never uses `DATABASE_URL` as a test fallback. Add `TEST_DATABASE_URL=postgres://stockflow:stockflow_dev_only@127.0.0.1:5433/stockflow_test` to `.env` if it is not already present.

## Checks and production build

- `npm run typecheck` — TypeScript checks for all workspaces
- `npm run lint` — ESLint
- `npm run format:check` — Prettier check for application and configuration files
- `npm test` — focused API health endpoint tests
- `npm run build` — build contracts, API, and frontend
- `npm start` — run the built API (build first); in production mode it also serves `apps/web/dist`

`DATABASE_URL` is required. `CURRENCY_CODE` defaults to `USD`; `HOST`, `PORT`, and `NODE_ENV` default to `127.0.0.1`, `3000`, and `development`. The no-auth v1 service must remain behind a private or trusted access boundary.

The original assessment and approved specifications are documented under `assessment-reference/` and `docs/`. Read `AGENTS.md` and the requirements/design/API/decision documents before making product changes.