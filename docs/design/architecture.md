# Architecture

**Stage:** 3 — Architecture & API Specification  
**Status:** Approved v1 architecture  
**Delivery constraint:** Solo developer; one week / eight hours total

## 1. Goals and boundaries

Build the SRS scope as a small, maintainable modular monolith. Use PostgreSQL as approved in v1. Do not add authentication, multi-tenancy, multiple warehouses, microservices, automatic POST retries, or browser E2E infrastructure. Because v1 has no authentication, deployment must be private or protected by a trusted access boundary.

## 2. System and workspace layout

```text
apps/
  web/                 React + Vite user interface
    src/
      components/      Layout, shared presentation, and item/movement/archive dialogs
      pages/           Dashboard, inventory, and movement history
      theme.ts         MUI theme configuration
      App.tsx          Providers, routes, and app-level notifications
  api/                 Fastify HTTP server and business services
packages/
  contracts/           Shared TypeBox API DTO schemas and inferred types
docs/
  api/api-specification.md
  design/architecture.md
```

Use npm workspaces, strict TypeScript, ESLint, and Prettier. The web application talks to the API over same-origin HTTPS at `/api/v1`; the Node service serves the built Vite assets and the API. Local development uses Vite's development server proxying API requests to Fastify, with PostgreSQL provided by Docker Compose.

## 3. Component responsibilities

- **Web (`apps/web`):** `App.tsx` owns React Router, TanStack Query, theme, and Snackbar providers. `pages/` contains dashboard, inventory, and movement-history screens; `components/` contains responsive layout, shared presentation, and item, movement, and archive dialogs; `theme.ts` defines MUI styling. TanStack Query handles server state and invalidation after writes. Forms provide usability validation while API validation remains authoritative.
- **API routes (`apps/api`):** Fastify route schemas, parsing, response serialization, and mapping known domain failures to HTTP status/error codes. Routes do not contain stock arithmetic.
- **Services:** item create/update/archive, movement recording, list/filter, and dashboard business rules. `recordMovement` is the only application path that changes stock.
- **Repositories:** Drizzle queries and migrations. Use parameterized SQL inside Drizzle transactions for conditional balance updates; keep the transaction and movement insert on the same connection.
- **PostgreSQL:** persistent source for items and immutable movement rows; enforces primary/foreign keys, valid units/types, positive movement amounts, non-negative quantity, and exact numeric storage.
- **Contracts (`packages/contracts`):** public request/response DTO schemas and shared constants. It contains no database models or secrets.

The frontend calls the routes listed in the [API specification](../api/api-specification.md): `GET /api/v1/config`, `GET /api/v1/dashboard`, item list/create/read/update/archive routes under `/api/v1/items`, `POST /api/v1/items/{id}/movements`, and `GET /api/v1/movements`. Service readiness is available at `/api/v1/health` (and `/health`).

## 4. Contracts and validation

The shared TypeBox schemas define API DTOs, not Drizzle table rows. Fastify uses these schemas for server-side validation and OpenAPI generation. The web app uses form-level validation for usability and displays API field errors; the server remains authoritative. Keep create, update, movement, and response schemas distinct because their fields and semantics differ.

- Set `additionalProperties: false` for request objects. Do not silently strip invalid fields.
- The item update schema permits only name, category, minimum stock, and unit cost. The API explicitly rejects `unit` and `quantity` with an immutable-field validation error; the repository uses an explicit update allowlist that excludes both.
- Server validation is authoritative. Validate text length/normalization, unit enum, decimal syntax/scale/range, and required reasons at the boundary.
- Validate quantity and minimum stock against the item's unit: `PIECE`, `PACK`, `BOX`, and `BOTTLE` require whole-number values; `KG`, `G`, `L`, and `ML` allow up to three decimal places. Apply the same rule to opening quantity, minimum stock, and each movement. Load the immutable item unit before validation; the conditional write still rechecks active state.
- Keep database validation separate: Drizzle describes persistence; TypeBox describes transport. Derive or reuse schemas only where the shapes truly match. Do not expose raw database rows.

## 5. Decimal and currency handling

- PostgreSQL stores quantity, minimum stock, and movement amount as `NUMERIC(12,3)` and unit cost as `NUMERIC(12,2)`.
- JSON represents all decimal amounts as base-10 strings (for example `"12.500"` and `"4.20"`). Reject exponent notation, excess scale, negative stock/minimum/cost, and out-of-range values before persistence. Do not use JavaScript `number` for decimal arithmetic.
- PostgreSQL performs balance arithmetic and dashboard valuation. Return database numerics as strings.
- `CURRENCY_CODE` configures one currency per deployment and defaults to `USD`. Validate it at startup. `GET /api/v1/config` exposes only the public currency code. Format amounts with the browser's `Intl.NumberFormat`; formatting does not alter API or database values.
- Keep the currency setting stable for a data set. Changing it relabels existing unit-cost values; no conversion or revaluation is performed.

## 6. Stock transactions and concurrency

Use PostgreSQL `READ COMMITTED` and one Drizzle-managed transaction per stock operation. Prefer conditional arithmetic `UPDATE`s: the update itself locks the item row, evaluates the active/stock predicate atomically, and avoids application read-modify-write. Do not read a balance, check it in application code, then write an absolute balance.

### Create item (including opening stock)

Insert the item with its validated initial balance. If it is non-zero, insert one IN movement with reason `Initial stock` in the same transaction. Commit both or roll back both. A zero initial balance creates no movement. Unit-aware API validation applies to initial quantity and minimum stock.

### Record IN or OUT

1. Load the item's immutable unit and validate the positive amount according to that unit.
2. In a transaction, apply a conditional active-item update using database arithmetic. IN adds only if `archived_at IS NULL` and the resulting quantity fits `NUMERIC(12,3)`; OUT subtracts only if `archived_at IS NULL` and the available quantity is sufficient.
3. If exactly one row was not updated, roll back and classify the failure as not found, archived, insufficient stock, or numeric overflow. The classification read is for the response only; it is not the authorization guard.
4. Insert the matching movement in the same transaction and commit. If insertion fails, roll back the balance update. Rejected requests persist neither change.

An illustrative OUT update is:

```sql
UPDATE inventory_items
SET quantity = quantity - $1, updated_at = clock_timestamp()
WHERE id = $2
  AND archived_at IS NULL
  AND quantity >= $1
RETURNING quantity;
```

IN uses the corresponding `quantity = quantity + $1` operation with `archived_at IS NULL` and an upper-bound predicate. Both updates and archive lock the same item row. If movement gets the row first, it commits before archive. If archive commits first, a waiting movement rechecks `archived_at IS NULL`, updates zero rows, and its transaction is rolled back without a movement. This applies equally to IN and OUT.

An explicit `SELECT ... FOR UPDATE` is not needed for the balance guard. Use it only if future operation logic must make multiple reads/decisions under the same row lock; retain the conditional write predicate as the final guard.

### Update and archive

Item updates are an allowlisted SQL update of editable fields; unit and quantity are never written. Archive is a conditional update of an active row. Movement and archive transactions serialize through the same item row. Movement history is append-only through the application; database-owner direct edits are outside that application invariant.

## 7. HTTP errors and API conventions

All product routes use `/api/v1`. Use JSON DTOs and the standard error shape documented in the [API specification](../api/api-specification.md). Map validation, missing item, archived item, insufficient stock, and numeric overflow to stable codes and client-appropriate statuses. Log unexpected server errors with a request identifier; return a generic internal error without stack traces or secrets.

POST requests are not automatically retried in v1. The UI disables the submit control while a request is in flight. If a stock-operation response is lost, refresh the item and history before prompting the user to retry; idempotency keys are deferred.

## 8. Configuration, security, and operations

Runtime configuration:

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string; secret | Required |
| `CURRENCY_CODE` | Single deployment currency used for UI formatting | `USD` |
| `HOST` | Bind address | `127.0.0.1` locally; deployment-specific |
| `PORT` | HTTP port | `3000` |
| `NODE_ENV` | Runtime mode | `development` locally |

Fail startup for missing/invalid required configuration. Never include `DATABASE_URL` in client bundles or logs. `GET /health` checks service readiness, including a lightweight database query, and returns no configuration or database details. The foundation also exposes the same readiness response at `GET /api/v1/health` for the frontend connection check.

There is no application authentication. Deploy only behind a private network or trusted hosting access control; do not expose write endpoints directly to the public internet. Use HTTPS at the trusted boundary, restrict database network access, and use a runtime database role with only required permissions. CORS is not an access-control mechanism.

Use Drizzle migrations. Apply migrations as a deployment step before serving traffic, not concurrently from every application instance. Enable managed PostgreSQL backups and document and periodically verify a restore procedure. Keep logs sufficient to diagnose failures without logging credentials or sensitive connection data. Do not add orchestration or observability infrastructure beyond the hosting platform's basic health/log facilities for v1.

## 9. Testing strategy

Use Vitest for service and contract tests, Fastify `inject` for HTTP tests, and React Testing Library for core UI interactions. Run PostgreSQL-backed integration tests against the same major PostgreSQL version used for deployment; mocks cannot validate row locking or transaction rollback.

Prioritize:

- Create item with zero/non-zero opening stock; verify rollback if movement insertion fails.
- IN and OUT, exact-zero OUT, insufficient stock, invalid precision, and discrete-unit fractional rejection.
- Ten concurrent OUT requests of one unit against stock five: exactly five succeed, five fail, final quantity zero, and five OUT rows.
- Concurrent IN requests with no lost updates.
- Archive racing with both IN and OUT in both lock orders; no movement may commit after archive wins.
- Reconciliation query returns no mismatches after successful and rejected operations.
- Unit and quantity update attempts are rejected without changing the item.

Playwright E2E is deferred for v1. Manually verify the core responsive flows and deployment smoke test within the time budget.
