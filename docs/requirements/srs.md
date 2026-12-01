# Software Requirements Specification

**Product:** Inventory Management System  
**Document stage:** Stage 1 — Product Requirements  
**Status:** Approved v1 scope

## 1. Purpose and product overview

This product helps a small food-service operation maintain an inventory of stockable items, record incoming and outgoing stock with reasons, review movement history, find items, and identify stock that needs attention. The first release is intentionally a single inventory rather than an enterprise or multi-location platform.

The original technical assessment is the initial stakeholder Terms of Reference (ToR). It asks for item management, stock movements, a dashboard, search and filtering, validation, responsive usability, TypeScript on frontend and backend, a persistent database, and submission documentation. Requirements below distinguish those ToR requirements from product decisions and engineering recommendations.

### Requirement labels

- **ToR** — explicitly required by the original assessment.
- **Product decision** — an agreed scope or behavior used to make an ambiguous ToR requirement precise.
- **Engineering** — a recommended quality or implementation constraint.

## 2. Scope and priorities

### In scope

- Create, view, update, and archive inventory items.
- Track quantity through immutable IN and OUT movements, including opening stock.
- Review full movement history and a recent-movement dashboard list.
- View active inventory totals and stock-health counts.
- Search by item name and filter by category and stock availability.
- Validate inputs, show useful errors, and provide a responsive interface.
- Persist application data across restarts.

### Priorities

- **Must:** all core functions and quality constraints in this specification.
- **Should:** focused automated tests for the critical inventory rules, if feasible without sacrificing the Must scope.
- **Could:** live deployment, API documentation, and CSV export, only after the core is complete.
- **Won't in the MVP:** authentication, pagination, unit conversion, multiple inventories or warehouses, suppliers, purchase orders, accounting integration, advanced roles, historical valuation, and complex reporting.

## 3. Users and use cases

The MVP has one unauthenticated staff-user role. It does not record who performed an action.

1. Create an item and optionally enter its starting quantity.
2. Update an active item's descriptive and valuation details without editing its quantity.
3. Record stock received or used/wasted, with a reason.
4. Review active stock, low-stock/replenishment status, total value, and recent movements.
5. Search and filter the active inventory.
6. Archive an item while retaining its stock record and movement history.
7. Review movement history, including movements for archived items.

## 4. Functional requirements and acceptance criteria

| ID | Priority | Requirement and acceptance criteria | Source |
|---|---|---|---|
| FR-01 | Must | Create an item with name, category, supported unit, initial quantity, minimum stock threshold, and unit cost. Reject invalid or missing required values with field-specific feedback and save nothing. Duplicate names are allowed. For initial quantity greater than zero, create an opening IN movement with reason `Initial stock` in the same transaction. For zero initial quantity, create no opening movement. | ToR + Product decision |
| FR-02 | Must | List and view active items. The list exposes name, category, unit, quantity, minimum threshold, unit cost, and stock status. Archived items do not appear in active inventory views. | ToR + Product decision |
| FR-03 | Must | Update an active item's name, category, minimum threshold, or unit cost. Apply the same relevant validation as creation. Quantity and unit are not accepted or changed by the item-update operation; the backend rejects attempts to change either. Missing or archived items cannot be updated. | ToR + Product decision |
| FR-04 | Must | Archive an active item after user confirmation. The item is excluded from active inventory and dashboard metrics, cannot be edited or receive new movements, and cannot be restored in the MVP. Archiving retains its quantity and history and does not create a movement or write off stock. Missing/already-archived items are reported as not found. | ToR + Product decision |
| FR-05 | Must | Record an IN or OUT movement for an active item, with a positive quantity and a non-empty reason. Reject missing or archived items and archived-item movements. The server supplies the movement timestamp. | ToR + Engineering |
| FR-06 | Must | A successful movement changes the item's quantity by exactly the movement amount and persists the new balance and movement together, or persists neither. Quantity never becomes negative. An OUT equal to available stock is allowed; an OUT greater than available stock is rejected without a movement or balance change. | ToR + Engineering |
| FR-07 | Must | Movement history is immutable through normal product operations. Corrections are made by recording a further movement. Full history includes archived items, their current item name, and a visible archived indicator. The dashboard shows the latest 10 movements. | ToR + Product decision |
| FR-08 | Must | Dashboard metrics show active-item count, active inventory value, low-stock count, replenishment count, and the latest 10 movements. All item-based metrics exclude archived items; recent movements include archived items and identify them. | ToR + Product decision |
| FR-09 | Must | Search active items by a case-insensitive partial match on name. An empty search returns all active items. | ToR |
| FR-10 | Must | Filter active items by category and by stock availability. Search and all selected filters combine with AND semantics. Category matching is case-insensitive after category whitespace normalization. | ToR + Product decision |
| FR-11 | Must | Validate inputs on the server; client-side validation may improve usability but is not authoritative. Errors are consistent and actionable, and users are not shown raw stack traces. | ToR + Engineering |
| FR-12 | Must | Provide a responsive, user-friendly interface for core flows at narrow mobile and desktop widths, with loading, empty, and error states. | ToR |
| FR-13 | Must | Use TypeScript for both frontend and backend and persist application data in a database across restarts. | ToR |
| FR-14 | Must | Provide a README with setup instructions and architectural decisions once an application exists, plus a concise explanation of approach, assumptions, and known limitations for submission. | ToR |

### Acceptance details for dashboard and filtering

- **Out of stock:** quantity equals zero.
- **Low stock:** quantity is greater than zero and at or below the minimum threshold.
- **Requires replenishment:** quantity is at or below the minimum threshold, including zero-stock items.
- **Active inventory value:** sum of current quantity multiplied by current unit cost for active items only. It is not historical valuation.
- A minimum threshold of zero is valid. An item at zero is out of stock and requires replenishment, but is not low stock.
- A stock-availability filter offers in stock, low, and out of stock using the definitions above. In-stock means quantity is greater than the minimum threshold.
- Full history is ordered by server-recorded event time descending, with movement ID descending as a deterministic tie-breaker. This is display ordering, not a guarantee of transaction commit order.

## 5. Business rules

### Items and categories

- Item names are required and trimmed; duplicate names are permitted, including case-insensitive duplicates.
- Categories are free text, required, trimmed, and have consecutive whitespace collapsed. Category comparison is case-insensitive; no central taxonomy is enforced. Existing category values may be offered as suggestions.
- Supported units are `KG`, `G`, `L`, `ML`, `PIECE`, `PACK`, `BOX`, and `BOTTLE`. An item's unit is immutable after creation; if the wrong unit was chosen, archive the item and create another. No conversion between units is performed.

### Quantities, cost, and movements

- Quantity and minimum threshold are non-negative. For continuous units, quantities and movement amounts support up to three decimal places; for discrete units, they must be whole numbers. Movement quantity must be positive.
- Unit cost is non-negative, with at most two decimal places. Decimal precision and range must be checked before database persistence; floating-point arithmetic is not suitable for stock or money calculations.
- Quantity can change only through a stock movement after item creation. The initial quantity is represented by the item's opening IN movement when non-zero.
- Movement reasons are required, trimmed, and limited to 250 characters. Movement type is IN or OUT; quantity is always stored as a positive magnitude.
- Movement records are append-only for product operations. Movement timestamps are server-generated. No user attribution is stored.
- Movement history displays the item's current name, not a name snapshot.

### Archive and valuation

- Archiving is a soft-delete operation. Archived stock remains recorded but is excluded from active totals; no implicit stock write-off occurs.
- Movement history for archived items remains visible with an archived indicator. Archiving and movement operations on one item must be serialized so that the movement either completes before archive or is rejected after archive.
- One currency applies to the MVP. No currency conversion or historical valuation is supported. Unit cost is the item's current cost, so changing it changes the displayed current inventory value.

## 6. Non-functional requirements

| ID | Priority | Requirement |
|---|---|---|
| NFR-01 | Must | Persist data across application restarts. |
| NFR-02 | Must | Maintain non-negative quantity and ledger/balance consistency at every committed product-operation boundary. |
| NFR-03 | Must | Use TypeScript on both frontend and backend, with clear separation between business rules, persistence, and UI. |
| NFR-04 | Must | Validate on the server, use safe parameterized database operations, and avoid exposing internal stack traces or committing credentials. |
| NFR-05 | Must | Preserve exact decimal values across validation, persistence, calculations, and API serialization; do not use binary floating-point for balances or monetary totals. |
| NFR-06 | Must | Make fresh setup reproducible and explain it in the README when implementation begins. |
| NFR-07 | Must | Keep core flows usable at mobile and desktop sizes and provide accessible labels and feedback as part of the user-friendly interface. |
| NFR-08 | Should | Verify stock and ledger invariants with focused automated tests, including concurrent movements, when feasible. |

## 7. Constraints and assumptions

### Constraints from the ToR

- The initial exercise targets a five-day submission window and estimates four to six hours of effort. Scope must favor functional completeness and code quality over feature count.
- Frontend and backend must use TypeScript; data must be persistent.
- The repository and any deployed application must be accessible to reviewers.
- The implementation must be understood and explainable by its maintainer.

### Product and engineering assumptions

- The initial usage is one inventory for one small operation; there are no locations, tenants, or user accounts.
- Discrete units (`PIECE`, `PACK`, `BOX`, `BOTTLE`) require whole-number quantities; continuous units support up to three decimal places. The API enforces this based on the item's unit; database quantity columns remain `NUMERIC(12,3)`.
- PostgreSQL is the approved v1 database.
- The MVP uses one currency per deployment, configured by `CURRENCY_CODE` with default `USD`. Currency formatting is UI-only; API and database monetary values remain plain decimal strings, with no currency conversion.
- Numeric field bounds and practical text lengths are design choices, not requirements from the ToR.
- The item balance is stored for efficient reads and kept consistent with an immutable movement ledger by a single transactional write path.
- No pagination is included. Full-history responses can grow with data volume; this is a known MVP usability and performance limit.

## 8. Optional features and exclusions

Automated tests are an optional feature in the ToR but are recommended as a Should priority for stock IN/OUT, insufficient stock, exact-zero stock, zero/negative inputs, opening stock, archive behavior, concurrent operations, and ledger reconciliation. The tests must not delay mandatory functional coverage.

Live deployment, API documentation, and CSV export are Could-priority only. Authentication is excluded, even though the ToR lists it as a bonus. Also excluded are multi-tenancy, multiple warehouses, suppliers, purchase orders, accounting integration, advanced roles, unit conversion, historical valuation, complex reporting, and pagination.

## 9. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Balance and movement ledger drift | Incorrect stock or value | One transaction/write path, a database non-negative check, reconciliation query, and focused tests. Manual privileged database edits remain a residual risk. |
| Concurrent OUT operations over-consume stock | Negative or inconsistent balance | Conditional atomic balance update and movement insert in one transaction; exercise with the specified concurrent test. |
| Archived stock is omitted from active totals without a write-off | Users may interpret totals as all physical stock | Make archive behavior explicit and show archive state in history; do not imply an accounting write-off. |
| No pagination | Large histories become slow or unwieldy | Document the limitation; introduce pagination only after an explicit scope decision and measured need. |
| Current unit cost affects all displayed inventory value | Past value cannot be reconstructed | Label value as current valuation; historical valuation is out of scope. |
| Wrong unit selected at item creation | Existing records cannot be converted in place without reinterpreting their history | Unit is immutable; archive the item and create a replacement with the correct unit. |
| Changing the configured currency after data exists may relabel stored costs | Displayed values may be interpreted in the wrong currency | Set `CURRENCY_CODE` before use and do not change it for an existing data set without an explicit revaluation/migration decision. |
| Continuous and discrete units have different precision rules | Incorrect values could be accepted if validation differs between operations | Apply the same unit-aware server validation to initial quantity, minimum threshold, and movement quantity. |

## 10. Critical verification strategy

If feasible, prioritize focused tests for: IN and OUT; exact-zero and insufficient-stock OUT; zero and negative movement quantities; opening quantity above zero and zero; rejection of item-update attempts to change quantity or unit; archived-item update/movement rejection and history retention; reconciliation of every balance against the ledger; and database concurrency.

Required concurrency scenario: start with quantity 5 and issue ten concurrent OUT movements of quantity 1. Exactly five succeed and five are rejected; final quantity is 0; exactly five OUT movements exist; rejected requests leave no movement; and the stored balance equals the ledger net.

## 11. Traceability

| ToR section / requirement | SRS coverage |
|---|---|
| §1 Inventory management | FR-01–04 |
| §2 Movements, reasons, stock prevention, and history | FR-05–07; NFR-02 |
| §3 Dashboard | FR-08 |
| §4 Search and filtering | FR-09–10 |
| §5 Validation, maintainability, responsive UI, README | FR-11–14; NFR-03–07 |
| §6 Bonus features | Sections 2 and 8 |
| §7 Explainable implementation | Section 7 constraints |
| §8 Repository, deployment URL if applicable, README, approach/assumptions/limitations | FR-14 and section 7 |
| Persistent database and TypeScript requirement appended to the assessment | FR-13; NFR-01, NFR-03 |