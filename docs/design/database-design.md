# Domain and Database Design

**Document stage:** Stage 2 — Domain & Database Design  
**Status:** Approved v1 design; PostgreSQL selected

## 1. Purpose and technology boundary

This document defines the inventory domain and PostgreSQL schema consistent with the [SRS](../requirements/srs.md). PostgreSQL is approved for v1 because it provides exact decimal storage, constraints, transactions, and atomic row updates.

The MVP has two entities and one inventory scope. It does not need category, unit, user, warehouse, archive-event, or balance-snapshot tables.

## 2. Domain model

### Inventory item

An item identifies a stockable product and carries its current operational balance, minimum threshold, current unit cost, and archive state. The stored balance is used for efficient reads and concurrency guards; the immutable ledger is the audit record. They are redundant representations required to satisfy INV-2, and the single transactional write path keeps them equal.

### Stock movement

A movement is an immutable record for a positive stock quantity and direction (`IN` or `OUT`), with a required reason and server-recorded timestamp. Every movement belongs to exactly one item. An item can have zero or many movements.

Opening stock is represented as an ordinary IN movement with reason `Initial stock`, not as a separate movement type. A zero opening balance has no movement.

### Relationship

```mermaid
erDiagram
    INVENTORY_ITEMS ||--o{ STOCK_MOVEMENTS : has
    INVENTORY_ITEMS {
        integer id PK
        varchar name
        varchar category
        varchar unit
        numeric quantity
        numeric minimum_stock
        numeric unit_cost
        timestamptz created_at
        timestamptz updated_at
        timestamptz archived_at
    }
    STOCK_MOVEMENTS {
        integer id PK
        integer item_id FK
        varchar type
        numeric quantity
        varchar reason
        timestamptz created_at
    }
```

## 3. PostgreSQL schema reference

The following is a reference shape, not an approved migration. Lengths and numeric limits are engineering choices. Application validation must reject excess decimal places before binding values: PostgreSQL `NUMERIC(p,s)` can round input to the declared scale rather than reject it.

```sql
CREATE TABLE inventory_items (
  id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name               VARCHAR(120) NOT NULL
                       CHECK (length(btrim(name)) > 0),
  category           VARCHAR(80) NOT NULL
                       CHECK (length(btrim(category)) > 0),
  unit               VARCHAR(10) NOT NULL
                       CHECK (unit IN ('KG', 'G', 'L', 'ML', 'PIECE',
                                       'PACK', 'BOX', 'BOTTLE')),
  quantity           NUMERIC(12, 3) NOT NULL DEFAULT 0
                       CHECK (quantity >= 0),
  minimum_stock      NUMERIC(12, 3) NOT NULL
                       CHECK (minimum_stock >= 0),
  unit_cost          NUMERIC(12, 2) NOT NULL
                       CHECK (unit_cost >= 0),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  archived_at        TIMESTAMPTZ
);

CREATE TABLE stock_movements (
  id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id            INTEGER NOT NULL
                       REFERENCES inventory_items(id) ON DELETE RESTRICT,
  type               VARCHAR(3) NOT NULL CHECK (type IN ('IN', 'OUT')),
  quantity           NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  reason             VARCHAR(250) NOT NULL
                       CHECK (length(btrim(reason)) > 0),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX idx_stock_movements_history
  ON stock_movements (created_at DESC, id DESC);

CREATE INDEX idx_stock_movements_item_history
  ON stock_movements (item_id, created_at DESC, id DESC);
```

### Field and precision notes

- `INTEGER` identity keys are simple and safe to represent in JavaScript's integer range. They are adequate for the MVP; a very large or long-lived deployment may need a planned migration to a wider key.
- `NUMERIC(12,3)` allows up to nine integer digits and three fractional digits (maximum `999999999.999`) for balances, thresholds, and movement amounts. `NUMERIC(12,2)` allows up to ten integer digits and two fractional digits for unit cost (maximum `9999999999.99`). The application must enforce these bounds and decimal scales before database writes.
- Unit-aware API validation requires whole-number quantities for `PIECE`, `PACK`, `BOX`, and `BOTTLE`; continuous units allow up to three decimal places. The database uses the same `NUMERIC(12,3)` columns for all units and does not enforce this distinction.
- Do not parse decimal API strings into JavaScript `number` for arithmetic. Use exact decimal handling in the service or delegate arithmetic to the database. Serialize decimal values as strings at API boundaries.
- Movement magnitudes are always positive; `type` determines direction. A net-ledger calculation adds IN and subtracts OUT.
- Unit and movement type use `VARCHAR` plus `CHECK` rather than database enums, keeping the fixed domain explicit while avoiding enum-alteration friction.
- `name` and `category` have illustrative limits of 120 and 80 characters; a movement reason is limited to 250. These limits are implementation choices, not ToR facts.
- There is intentionally no unique constraint on item names.
- `unit` is set at item creation and is not included in the item-update API or persistence update allowlist. The backend rejects update requests containing `unit`; ordinary application operations therefore cannot change it. The schema does not independently prohibit privileged direct SQL updates to this column.
- `created_at` uses server time. The application must set `updated_at` on every item update, balance change, and archive operation; no trigger is assumed.

## 4. Archive and physical deletion

`archived_at IS NULL` means active; non-null means archived. Archive sets this timestamp and never deletes the item or its movements. Item, dashboard, and movement queries must apply the appropriate active/archive policy; a shared persistence query path should centralize active-item filtering where practical.

Archived items:

- Are not included in active inventory lists, search, filters, counts, or active value.
- Cannot be updated or receive further movements.
- Remain joinable from history, where the current item name and archived state are shown.
- Keep their current balance and prior movements; archive is not a stock write-off.
- Cannot be restored in the MVP.

`ON DELETE RESTRICT` is appropriate: it prevents deleting an item that has movement history and silently losing the referenced record. The application exposes archive, not physical delete. For stronger protection, the deployed application database role should not have `DELETE` permission on these tables; the foreign key alone does not prohibit deleting an item that has no movements.

## 5. Invariants and enforcement

**INV-1 — Non-negative balance:** every committed item balance is at least zero. A `CHECK (quantity >= 0)` is the database backstop; OUT operations also use a conditional atomic update.

**INV-2 — Balance equals ledger net:** for every item, active or archived,

`quantity = SUM(IN quantities) - SUM(OUT quantities)`

including the opening IN movement when initial quantity was non-zero. Item creation and every movement update the balance and ledger in one transaction. Ordinary SQL `CHECK` constraints cannot enforce an aggregate across another table; without a trigger, the invariant depends on the single write path and is audited by reconciliation and tests. Privileged manual database edits remain a drift risk.

**INV-3 — Movement immutability:** the application provides no movement update or delete operation; corrections are additional movements. The application role should be restricted to SELECT/INSERT on movement rows where practical. The foreign key protects referenced history, but a privileged database owner can still alter data; this is application-level immutability, not tamper-proof audit storage.

### Reconciliation query

The query should return no rows. It includes archived items and treats no movements as a net balance of zero.

```sql
SELECT i.id, i.name, i.quantity AS stored_quantity,
       COALESCE(m.net_quantity, 0) AS ledger_quantity
FROM inventory_items AS i
LEFT JOIN (
  SELECT item_id,
         SUM(CASE WHEN type = 'IN' THEN quantity ELSE -quantity END)
           AS net_quantity
  FROM stock_movements
  GROUP BY item_id
) AS m ON m.item_id = i.id
WHERE i.quantity <> COALESCE(m.net_quantity, 0);
```

Use this in development and as a database-backed invariant test. Do not silently repair mismatches; surface them for investigation.

## 6. Transactions and concurrency

All stock writes use one service/repository path. The balance update and movement insert are in one transaction. Default PostgreSQL `READ COMMITTED` isolation is adequate for the guarded row update described here; no serializable retries, distributed locks, or separate balance source are required.

### T1 — Create item and opening stock

1. Validate and normalize all fields, including exact decimal scale/range.
2. Insert the item with its initial quantity.
3. If initial quantity is greater than zero, insert a matching IN movement with reason `Initial stock`.
4. Commit both together; roll back both on any failure.
5. If initial quantity is zero, insert no movement.

### T2 — Record IN or OUT

Within one transaction:

1. Validate positive amount and trimmed reason.
2. For IN, atomically add the amount only when the item is active (`archived_at IS NULL`), guarding against the configured numeric maximum.
3. For OUT, atomically subtract only when the item is active and `quantity >= requested_amount`.
4. Insert the movement with the same item, type, quantity, and reason.
5. Commit. If the balance update affects no row or the insert fails, roll back; a rejected movement leaves no balance change or ledger row.

Illustrative IN operation:

```sql
BEGIN;

UPDATE inventory_items
SET quantity = quantity + :amount,
    updated_at = clock_timestamp()
WHERE id = :item_id
  AND archived_at IS NULL
  AND quantity <= :max_quantity - :amount;

-- Require exactly one row. Otherwise roll back and classify the error.

INSERT INTO stock_movements (item_id, type, quantity, reason)
VALUES (:item_id, 'IN', :amount, :reason);

COMMIT;
```

Illustrative OUT operation:

```sql
BEGIN;

UPDATE inventory_items
SET quantity = quantity - :amount,
    updated_at = clock_timestamp()
WHERE id = :item_id
  AND archived_at IS NULL
  AND quantity >= :amount;

-- Require exactly one row. Otherwise roll back and classify the error.

INSERT INTO stock_movements (item_id, type, quantity, reason)
VALUES (:item_id, 'OUT', :amount, :reason);

COMMIT;
```

Both conditional `UPDATE` operations take the item-row lock and use database arithmetic, not application read-modify-write. If concurrent requests contend for an item, PostgreSQL serializes the row writes and rechecks each statement's predicates against the latest committed row. Thus OUT requests cannot consume the same stock, and neither IN nor OUT can update an item archived by a request that acquired the row first.

When the conditional update affects no row, a follow-up read may classify the current state as missing, archived, or insufficient stock for a useful error. That read is for the message only; it is not part of the stock authorization check and may reflect a later state.

### T3 — Archive

Use a conditional update such as `UPDATE ... SET archived_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = :id AND archived_at IS NULL`. It takes the same item-row lock as T2:

- If an IN or OUT movement gets the row first, its transaction commits before the archive can complete.
- If archive gets the row first, a waiting IN or OUT update rechecks `archived_at IS NULL` against the archived row and is rejected; its transaction creates no movement.

This provides an unambiguous per-item order without a separate archive event or lock service.

### T4 — Update item details

Update only name, category, minimum threshold, and unit cost, with `WHERE archived_at IS NULL`. The API rejects requests containing `unit` or `quantity`, and the repository update method uses an explicit allowlist that excludes both columns. The unit is assigned only on item creation. If a wrong unit was selected, archive the item and create a replacement. Concurrent descriptive edits are last-write-wins in the MVP; optimistic versioning is not justified by current scope.

## 7. History ordering and indexes

The UI orders history by `created_at DESC, id DESC`. The server-generated timestamp is the event's recorded wall-clock time; the ID is only a deterministic tie-breaker. Neither identity allocation nor a timestamp assigned before commit guarantees commit order under concurrent transactions. The product promises display ordering by recorded timestamp, not a globally serialized chronology. Enforcing commit-order chronology would require additional serialization that is not justified.

Indexes:

- Primary keys provide item and movement lookup by ID.
- `(created_at DESC, id DESC)` supports the global history order and latest-10 feed.
- `(item_id, created_at DESC, id DESC)` supports per-item history and item-to-movement history access.
- No category or name index is included initially. The expected MVP data volume is small; ordinary B-tree indexes do not accelerate a leading-wildcard substring search. Measure before adding a specialized index such as PostgreSQL trigram search.
- There is no pagination. The history index improves ordering but does not remove the unbounded result-size limitation.

## 8. Dashboard calculations

Calculate item count, total value, low-stock count, and replenishment count over active items only, preferably in one aggregate query. Use exact database numeric arithmetic for `SUM(quantity * unit_cost)` and return decimal text. An empty inventory yields zero counts and zero value.

- Item count: count active items, including zero-quantity items.
- Value: sum current quantity times current unit cost for active items; archived stock is excluded.
- Low stock: active items where `quantity > 0 AND quantity <= minimum_stock`.
- Replenishment: active items where `quantity <= minimum_stock`, including out-of-stock items.
- Recent movements: a separate query over all movements, including archived items, joined to their current item name/state, ordered by `created_at DESC, id DESC`, limited to 10.

The metrics aggregate and recent-movement query may observe slightly different committed snapshots if executed as separate statements. This minor dashboard staleness is acceptable for the MVP; use a read-only consistent-snapshot transaction only if a later requirement demands it.

## 9. Known tradeoffs and limitations

- The stored balance duplicates ledger-derived data. Transactional writes, one write path, a non-negative check, reconciliation, and tests reduce—but do not eliminate—drift risk.
- No trigger enforces ledger equality or movement immutability against a database owner. Triggers were excluded to keep business logic visible and explainable.
- Archived items can retain non-zero balances while disappearing from active metrics. No write-off is implied.
- Changing an item's unit cost changes current inventory value; prior valuation cannot be reconstructed.
- Free-text categories can fragment due to spelling; trimming, whitespace normalization, case-insensitive matching, and suggestions mitigate this without a category-management subsystem.
- Discrete units (`PIECE`, `PACK`, `BOX`, `BOTTLE`) require whole-number quantities and minimum thresholds through API validation; continuous units allow up to three decimal places. All use the same `NUMERIC(12,3)` columns.
- No history pagination is provided.
- `CURRENCY_CODE` is set per deployment and defaults to `USD`; formatting is UI-only, and the database stores unformatted numeric amounts with no currency conversion.

## 10. Critical concurrency test

Given one active item with balance 5, issue ten concurrent OUT movements of 1:

- Exactly five operations succeed and five fail as insufficient stock.
- The final stored balance is 0.
- Exactly five corresponding OUT rows are committed.
- Rejected requests create no movement and do not change quantity.
- The reconciliation query returns no mismatch for the item.

Also test simultaneous archive and movement to confirm either the movement commits before archive or the movement is rejected after archive, with no partial state.

## 11. SRS consistency review

| SRS requirement | Design support |
|---|---|
| FR-01 opening stock | T1, initial item balance and optional IN movement in one transaction |
| FR-02–04 active listing, update, archive | Nullable `archived_at`; update predicate and explicit field allowlist exclude `quantity` and immutable `unit`; archive predicate and no physical-delete operation |
| FR-05–06 movements and non-negative balance | Positive `NUMERIC` amount, IN/OUT type, conditional atomic update, T2 |
| FR-07 immutable/full history and archived indicator | Append-only application write path, FK RESTRICT, history joins current item state |
| FR-08 dashboard and active-only metrics | Aggregate over active items; recent feed over all movements |
| FR-09–10 search and filters | Free-text category and active-item query policy; implementation must use AND filter semantics |
| NFR-01–02 persistent storage and invariants | Relational persistence, transactional writes, constraints and reconciliation |
| Decimal and unit rules | Exact numeric columns, scale/range validation, supported-unit check |
| No pagination | Documented query/result growth limitation |

PostgreSQL, unit precision rules, and currency configuration are approved decisions; implementation details are specified in Stage 3.