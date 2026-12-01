# API Specification

**Stage:** 3 — Architecture & API Specification  
**Version:** v1  
**Status:** Approved for implementation

## 1. Conventions

- Product routes are rooted at `/api/v1`; `GET /health` is an unversioned service readiness endpoint. The foundation also supports `GET /api/v1/health` as an alias with the same response.
- Requests and responses are JSON DTOs, never raw database rows.
- IDs are positive JSON integers. Timestamps are ISO-8601 UTC strings (for example `2026-12-01T06:30:00.000Z`).
- Decimal values are JSON strings, never JSON numbers. Use plain base-10 notation without exponent. Quantities, minimum stock, and movement amount have at most three decimal places for continuous units; discrete units require whole-number values. Unit cost is non-negative with at most two decimal places. Enforce database bounds described in the [database design](../design/database-design.md).
- `name` is trimmed and limited to 120 characters. `category` is trimmed, consecutive whitespace is collapsed, and its maximum is 80 characters. `reason` is trimmed and limited to 250 characters.
- Unknown request fields are rejected. In particular, item updates reject both `unit` and `quantity`; they are not silently ignored.
- Responses use stable field names and do not expose internal database details.
- Item lists and full movement history are unpaginated in v1. Movement history is ordered by `createdAt` descending and `id` descending; this does not guarantee commit-time chronology.

### Error response

Errors use `application/problem+json` with stable application codes:

```json
{
  "type": "about:blank",
  "title": "Validation failed",
  "status": 400,
  "code": "VALIDATION_ERROR",
  "detail": "The request contains invalid fields.",
  "errors": [
    {
      "field": "unit",
      "code": "IMMUTABLE_FIELD",
      "message": "Unit cannot be changed after item creation."
    }
  ]
}
```

`errors` is included for field-level validation failures. It contains `field`, stable `code`, and user-safe `message`. Unexpected failures return `500 INTERNAL_ERROR` without stack details; temporary database unavailability returns `503 SERVICE_UNAVAILABLE`. Responses may include a request identifier for support/log correlation.

## 2. Shared request rules and error codes

The TypeBox contracts define explicit request and response DTOs in `packages/contracts`; Fastify validates every request. `additionalProperties: false` is used on request objects.

| Code | HTTP | Meaning |
|---|---:|---|
| `VALIDATION_ERROR` | 400 | Malformed request, invalid field, unsupported unit/type, invalid decimal syntax/range, or unknown field |
| `IMMUTABLE_FIELD` | 400 | Item update attempts to change `unit` or `quantity` |
| `UNIT_QUANTITY_MUST_BE_INTEGER` | 400 | A discrete-unit quantity or threshold contains a fractional value |
| `ITEM_NOT_FOUND` | 404 | Item does not exist or is not available as an active item for an item read/update/archive |
| `ITEM_ARCHIVED` | 409 | A stock movement targets an archived item |
| `INSUFFICIENT_STOCK` | 409 | OUT amount exceeds the current available balance |
| `NUMERIC_OVERFLOW` | 400 | An IN would exceed the supported balance maximum |
| `SERVICE_UNAVAILABLE` | 503 | The API cannot currently use its database |
| `INTERNAL_ERROR` | 500 | Unexpected server failure |

For quantity-dependent validation, the API loads the item's immutable unit. `PIECE`, `PACK`, `BOX`, and `BOTTLE` require mathematically integral values; strings such as `"2.000"` are accepted as whole numbers. `KG`, `G`, `L`, and `ML` accept up to three fractional digits. These rules apply to initial quantity, minimum stock, and movement quantity. The backend is authoritative.

## 3. DTOs

### Item

```json
{
  "id": 42,
  "name": "Flour",
  "category": "Dry Goods",
  "unit": "KG",
  "quantity": "12.500",
  "minimumStock": "3.000",
  "unitCost": "2.45",
  "stockStatus": "in-stock",
  "createdAt": "2026-12-01T06:30:00.000Z",
  "updatedAt": "2026-12-01T06:30:00.000Z"
}
```

`stockStatus` is `in-stock`, `low`, or `out-of-stock`, using the SRS definitions. Active item responses omit `archivedAt`; archived state is included on movement DTOs.

### Movement

```json
{
  "id": 901,
  "itemId": 42,
  "itemName": "Flour",
  "itemArchived": false,
  "type": "IN",
  "quantity": "2.000",
  "reason": "Delivery",
  "createdAt": "2026-12-01T06:30:00.000Z"
}
```

`itemName` is the item's current name, not a historical snapshot. A non-zero initial quantity creates an ordinary `IN` movement with reason `Initial stock`.

## 4. Endpoints

### Service readiness

| Method and path | Purpose | Success | Errors |
|---|---|---|---|
| `GET /health`, `GET /api/v1/health` | Readiness check including a lightweight database query; reveals no config or connection details | `200 { "status": "ok" }` | `503 { "status": "unavailable" }` |

### Public deployment configuration

| Method and path | Purpose | Success | Errors |
|---|---|---|---|
| `GET /api/v1/config` | Return the non-secret deployment currency setting for UI formatting | `200 { "currencyCode": "USD" }` | `500 INTERNAL_ERROR` |

`currencyCode` comes from `CURRENCY_CODE` (default `USD`). No monetary amount is formatted or converted by this endpoint; API amounts remain decimal strings.

### Items

| Method and path | Query/body | Success | Errors |
|---|---|---|---|
| `GET /api/v1/items` | Query: optional `search`, `category`, `availability` (`in-stock`, `low`, `out-of-stock`) | `200 { "items": Item[] }` | `400 VALIDATION_ERROR`, `503 SERVICE_UNAVAILABLE` |
| `POST /api/v1/items` | Create body below | `201 { "item": Item, "openingMovement": Movement \| null }`; include `Location: /api/v1/items/{id}` | `400 VALIDATION_ERROR`, `400 UNIT_QUANTITY_MUST_BE_INTEGER`, `503 SERVICE_UNAVAILABLE` |
| `GET /api/v1/items/{id}` | Positive integer ID; active items only | `200 { "item": Item }` | `400 VALIDATION_ERROR`, `404 ITEM_NOT_FOUND`, `503 SERVICE_UNAVAILABLE` |
| `PATCH /api/v1/items/{id}` | Partial update body below | `200 { "item": Item }` | `400 VALIDATION_ERROR`, `400 IMMUTABLE_FIELD`, `400 UNIT_QUANTITY_MUST_BE_INTEGER`, `404 ITEM_NOT_FOUND`, `503 SERVICE_UNAVAILABLE` |
| `POST /api/v1/items/{id}/archive` | No body | `204` | `400 VALIDATION_ERROR`, `404 ITEM_NOT_FOUND`, `503 SERVICE_UNAVAILABLE` |

Create body (all fields required):

```json
{
  "name": "Flour",
  "category": "Dry Goods",
  "unit": "KG",
  "initialQuantity": "12.500",
  "minimumStock": "3.000",
  "unitCost": "2.45"
}
```

`initialQuantity` may be `"0"`; in that case `openingMovement` is `null`. For non-zero initial quantity, item creation and the opening movement are one transaction. Duplicate names are allowed.

Update body accepts one or more of `name`, `category`, `minimumStock`, and `unitCost`:

```json
{
  "minimumStock": "4.000",
  "unitCost": "2.50"
}
```

Reject an empty update object. `unit` and `quantity` are immutable and receive `IMMUTABLE_FIELD`; other unsupported fields receive `VALIDATION_ERROR`. Validate a changed `minimumStock` against the item's immutable unit.

List behavior:

- Return active items only, ordered by `name ASC, id ASC`.
- `search` is a trimmed, case-insensitive substring match on name; empty search is ignored.
- `category` is trimmed/whitespace-normalized and matched case-insensitively.
- Availability and other supplied filters combine with AND.
- `in-stock` means quantity greater than minimum stock; `low` means positive quantity at or below minimum; `out-of-stock` means quantity equals zero.

Archive hides the item from active item queries and dashboard item metrics, retains its balance and history, does not write off stock, and cannot be reversed in v1. Repeated archive or missing item returns `404 ITEM_NOT_FOUND`.

### Stock movements

| Method and path | Query/body | Success | Errors |
|---|---|---|---|
| `POST /api/v1/items/{id}/movements` | Movement body below | `201 { "movement": Movement, "item": { "id": number, "quantity": string } }` | `400 VALIDATION_ERROR`, `400 UNIT_QUANTITY_MUST_BE_INTEGER`, `404 ITEM_NOT_FOUND`, `409 ITEM_ARCHIVED`, `409 INSUFFICIENT_STOCK`, `400 NUMERIC_OVERFLOW`, `503 SERVICE_UNAVAILABLE` |
| `GET /api/v1/movements` | No query parameters in v1 | `200 { "movements": Movement[] }` | `503 SERVICE_UNAVAILABLE` |

Movement body:

```json
{
  "type": "OUT",
  "quantity": "1.250",
  "reason": "Preparation"
}
```

Quantity must be positive, and reason must be non-empty after trimming. The server supplies `createdAt`. IN and OUT balance updates and movement insertion run in one transaction. Insufficient stock, archive, or insert failure leaves no movement and no balance change.

`GET /api/v1/movements` returns full history, including archived items, with the current item name and `itemArchived` flag. Order by `createdAt DESC, id DESC`; this is display order, not a commit-order guarantee. There is no pagination in v1.

Movement POSTs are not idempotent in v1. The UI disables repeated submission while a request is active; clients must not automatically retry POSTs. If the result is uncertain, refresh item/history state before offering a manual retry.

### Dashboard

| Method and path | Query/body | Success | Errors |
|---|---|---|---|
| `GET /api/v1/dashboard` | None | `200` response below | `503 SERVICE_UNAVAILABLE` |

```json
{
  "itemCount": 18,
  "totalValue": "450.75",
  "lowStockCount": 3,
  "replenishmentCount": 5,
  "recentMovements": []
}
```

Metrics include active items only: count includes zero-stock items; value is the exact sum of current quantity times current unit cost; low stock excludes zero; replenishment includes zero when quantity is at or below the threshold. `recentMovements` contains at most the latest ten movements across all items, including archived items. Monetary values are plain decimal strings and are formatted by the UI using `/api/v1/config`.

## 5. Transaction and response guarantees

- Item creation and optional opening movement commit or roll back together.
- A stock movement updates one active item conditionally and inserts its movement in the same PostgreSQL transaction.
- OUT cannot reduce quantity below zero. Concurrent updates serialize on the item row; a rejected request leaves no movement.
- IN and OUT cannot update an archived item. If archive wins the row lock, a waiting movement is rejected after its active predicate is rechecked.
- No endpoint changes or deletes an existing movement. Corrections use additional movements.
- History timestamps are server-generated UTC event times; ID is a deterministic tie-breaker only.

## 6. OpenAPI

Generate OpenAPI from the Fastify route schemas and shared TypeBox contracts. Keep examples and stable error codes in sync with those schemas. Do not maintain a second manually authored schema set for the same DTOs.
