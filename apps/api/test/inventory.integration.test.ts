import dotenv from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Response as InjectionResponse } from "light-my-request";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resolve } from "node:path";

import * as schema from "../src/db/schema.js";
import { buildApp } from "../src/app.js";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });

const TEST_DATABASE_NAME = "stockflow_test";
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    "TEST_DATABASE_URL is required; set it to the isolated local stockflow_test database.",
  );
}

const parsedTestUrl = new URL(testDatabaseUrl);
if (
  parsedTestUrl.pathname !== `/${TEST_DATABASE_NAME}` ||
  !["localhost", "127.0.0.1", "::1"].includes(parsedTestUrl.hostname)
) {
  throw new Error(
    "Integration tests may only connect to stockflow_test on a loopback host.",
  );
}

const adminUrl = new URL(testDatabaseUrl);
adminUrl.pathname = "/postgres";
const pool = new Pool({ connectionString: testDatabaseUrl, max: 12 });
const db = drizzle(pool, { schema });
let app: Awaited<ReturnType<typeof buildApp>>;

async function ensureTestDatabase(): Promise<void> {
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const result = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [TEST_DATABASE_NAME],
    );
    if (result.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${TEST_DATABASE_NAME}"`);
    }
  } finally {
    await admin.end();
  }
}

async function request(
  method: "GET" | "POST" | "PATCH",
  url: string,
  payload?: Record<string, unknown>,
): Promise<InjectionResponse> {
  return new Promise((resolveRequest, rejectRequest) => {
    app.inject(
      {
        method,
        url,
        ...(payload === undefined ? {} : { payload }),
      },
      (error, response) => {
        if (error) {
          rejectRequest(error);
        } else if (response) {
          resolveRequest(response);
        } else {
          rejectRequest(new Error("Fastify injection returned no response."));
        }
      },
    );
  });
}

async function createItem(
  name = "Flour",
  initialQuantity = "0",
  unit = "KG",
  minimumStock = "1.000",
) {
  const response = await request("POST", "/api/v1/items", {
    name,
    category: "Dry Goods",
    unit,
    initialQuantity,
    minimumStock,
    unitCost: "2.50",
  });
  expect(response.statusCode).toBe(201);
  return response.json() as {
    item: { id: number; quantity: string; unit: string };
    openingMovement: { id: number; type: string } | null;
  };
}

async function scalar(query: string, values: unknown[] = []) {
  const result = await pool.query(query, values);
  return result.rows[0];
}

async function waitForLockedInventoryUpdates(expected: number): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const row = await scalar(
      `SELECT count(*)::int AS count
       FROM pg_stat_activity
       WHERE datname = $1 AND wait_event_type = 'Lock'
         AND query ILIKE '%UPDATE "inventory_items"%'`,
      [TEST_DATABASE_NAME],
    );
    if (row.count >= expected) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 20));
  }
  throw new Error(
    `Timed out waiting for ${expected} inventory row lock waits.`,
  );
}

beforeAll(async () => {
  await ensureTestDatabase();
  const database = await scalar("SELECT current_database() AS name");
  if (database.name !== TEST_DATABASE_NAME) {
    throw new Error(
      "Refusing to run integration tests outside stockflow_test.",
    );
  }
  await migrate(db, { migrationsFolder: resolve(process.cwd(), "drizzle") });
  app = await buildApp({
    checkDatabase: () => db.execute(sql`SELECT 1`),
    currencyCode: process.env.CURRENCY_CODE ?? "USD",
    db,
    logger: false,
  });
});

beforeEach(async () => {
  const current = await scalar("SELECT current_database() AS name");
  if (current.name !== TEST_DATABASE_NAME) {
    throw new Error("Refusing to clear tables outside stockflow_test.");
  }
  await pool.query(
    "TRUNCATE TABLE stock_movements, inventory_items RESTART IDENTITY CASCADE",
  );
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("inventory API with PostgreSQL", () => {
  it("reports database-backed readiness", async () => {
    const response = await request("GET", "/api/v1/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("creates an item with zero opening quantity and no movement", async () => {
    const created = await createItem();
    expect(created.item.quantity).toBe("0.000");
    expect(created.openingMovement).toBeNull();
    expect(
      await scalar("SELECT count(*)::int AS count FROM stock_movements"),
    ).toEqual({
      count: 0,
    });
  });

  it("creates nonzero opening stock and its ledger row atomically", async () => {
    const created = await createItem("Rice", "12.5");
    expect(created.item.quantity).toBe("12.500");
    expect(created.openingMovement).toMatchObject({
      type: "IN",
      quantity: "12.500",
      reason: "Initial stock",
    });
    expect(
      await scalar("SELECT count(*)::int AS count FROM stock_movements"),
    ).toEqual({
      count: 1,
    });
  });

  it("rolls back item creation if its opening movement insert fails", async () => {
    await pool.query(`
      CREATE FUNCTION reject_opening_movement() RETURNS trigger AS $$
      BEGIN
        IF NEW.reason = 'Initial stock' THEN
          RAISE EXCEPTION 'injected opening movement failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await pool.query(`
      CREATE TRIGGER reject_opening_movement
      BEFORE INSERT ON stock_movements
      FOR EACH ROW EXECUTE FUNCTION reject_opening_movement()
    `);
    try {
      const response = await request("POST", "/api/v1/items", {
        name: "Rollback item",
        category: "Dry Goods",
        unit: "KG",
        initialQuantity: "2",
        minimumStock: "1",
        unitCost: "2.50",
      });
      expect(response.statusCode).toBe(500);
      expect(response.json().code).toBe("INTERNAL_ERROR");
      expect(
        await scalar("SELECT count(*)::int AS count FROM inventory_items"),
      ).toEqual({
        count: 0,
      });
      expect(
        await scalar("SELECT count(*)::int AS count FROM stock_movements"),
      ).toEqual({
        count: 0,
      });
    } finally {
      await pool.query(
        "DROP TRIGGER IF EXISTS reject_opening_movement ON stock_movements",
      );
      await pool.query("DROP FUNCTION IF EXISTS reject_opening_movement()");
    }
  });

  it("records successful IN and OUT movements with exact decimal balances", async () => {
    const { item } = await createItem("Beans", "2.500");
    const inbound = await request(
      "POST",
      `/api/v1/items/${item.id}/movements`,
      {
        type: "IN",
        quantity: "1.125",
        reason: "Delivery",
      },
    );
    expect(inbound.statusCode).toBe(201);
    expect(inbound.json().item.quantity).toBe("3.625");

    const outbound = await request(
      "POST",
      `/api/v1/items/${item.id}/movements`,
      {
        type: "OUT",
        quantity: "3.625",
        reason: "Preparation",
      },
    );
    expect(outbound.statusCode).toBe(201);
    expect(outbound.json().item.quantity).toBe("0.000");
    expect(outbound.json().movement.createdAt).toMatch(/Z$/);
  });

  it("rejects insufficient stock without changing balance or ledger", async () => {
    const { item } = await createItem("Oil", "1.000");
    const response = await request(
      "POST",
      `/api/v1/items/${item.id}/movements`,
      {
        type: "OUT",
        quantity: "1.001",
        reason: "Usage",
      },
    );
    expect(response.statusCode).toBe(409);
    expect(response.json().code).toBe("INSUFFICIENT_STOCK");
    expect(
      await scalar("SELECT quantity FROM inventory_items WHERE id = $1", [
        item.id,
      ]),
    ).toEqual({
      quantity: "1.000",
    });
    expect(
      await scalar(
        "SELECT count(*)::int AS count FROM stock_movements WHERE item_id = $1",
        [item.id],
      ),
    ).toEqual({ count: 1 });
  });

  it("serializes concurrent OUT requests and never overdraws stock", async () => {
    const { item } = await createItem("Sugar", "5");
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request("POST", `/api/v1/items/${item.id}/movements`, {
          type: "OUT",
          quantity: "1",
          reason: "Concurrent use",
        }),
      ),
    );
    expect(
      responses.filter((response) => response.statusCode === 201),
    ).toHaveLength(5);
    expect(
      responses.filter((response) => response.statusCode === 409),
    ).toHaveLength(5);
    expect(
      await scalar("SELECT quantity FROM inventory_items WHERE id = $1", [
        item.id,
      ]),
    ).toEqual({
      quantity: "0.000",
    });
    expect(
      await scalar(
        "SELECT count(*)::int AS count FROM stock_movements WHERE item_id = $1 AND type = 'OUT'",
        [item.id],
      ),
    ).toEqual({ count: 5 });
  }, 30_000);

  it("preserves every concurrent IN increment", async () => {
    const { item } = await createItem("Concurrent receipts");
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        request("POST", `/api/v1/items/${item.id}/movements`, {
          type: "IN",
          quantity: "0.125",
          reason: `Receipt ${index}`,
        }),
      ),
    );
    expect(responses.every((response) => response.statusCode === 201)).toBe(
      true,
    );
    expect(
      await scalar("SELECT quantity FROM inventory_items WHERE id = $1", [
        item.id,
      ]),
    ).toEqual({
      quantity: "1.250",
    });
    expect(
      await scalar(
        "SELECT count(*)::int AS count FROM stock_movements WHERE item_id = $1 AND type = 'IN'",
        [item.id],
      ),
    ).toEqual({ count: 10 });
  }, 30_000);

  it("rejects movement waiting behind an archive that commits first", async () => {
    const { item } = await createItem("Concurrent archive", "5");
    const lockClient = await pool.connect();
    await lockClient.query("BEGIN");
    try {
      await lockClient.query(
        "UPDATE inventory_items SET updated_at = updated_at WHERE id = $1",
        [item.id],
      );
      const archivePromise = request(
        "POST",
        `/api/v1/items/${item.id}/archive`,
      );
      await waitForLockedInventoryUpdates(1);

      const movementPromise = request(
        "POST",
        `/api/v1/items/${item.id}/movements`,
        { type: "IN", quantity: "1", reason: "Concurrent delivery" },
      );
      await waitForLockedInventoryUpdates(2);
      await lockClient.query("COMMIT");

      const [archive, movement] = await Promise.all([
        archivePromise,
        movementPromise,
      ]);
      expect(archive.statusCode).toBe(204);
      expect(movement.statusCode).toBe(409);
      expect(movement.json().code).toBe("ITEM_ARCHIVED");
      expect(
        await scalar(
          "SELECT count(*)::int AS count FROM stock_movements WHERE item_id = $1",
          [item.id],
        ),
      ).toEqual({ count: 1 });
    } finally {
      await lockClient.query("ROLLBACK").catch(() => undefined);
      lockClient.release();
    }
  }, 30_000);

  it("rejects movements for archived items and retains their history", async () => {
    const { item } = await createItem("Archived item", "2");
    const archive = await request("POST", `/api/v1/items/${item.id}/archive`);
    expect(archive.statusCode).toBe(204);

    const movement = await request(
      "POST",
      `/api/v1/items/${item.id}/movements`,
      { type: "IN", quantity: "1", reason: "Late delivery" },
    );
    expect(movement.statusCode).toBe(409);
    expect(movement.json().code).toBe("ITEM_ARCHIVED");
    const history = await request("GET", "/api/v1/movements");
    expect(history.json().movements).toHaveLength(1);
    expect(history.json().movements[0]).toMatchObject({
      itemArchived: true,
      itemName: "Archived item",
    });
  });

  it("updates editable details and hides archived items from active reads", async () => {
    const { item } = await createItem("Before update", "3", "KG", "1");
    const updated = await request("PATCH", `/api/v1/items/${item.id}`, {
      name: "After update",
      category: "  Dry   Goods  ",
      minimumStock: "1.250",
      unitCost: "3.10",
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().item).toMatchObject({
      name: "After update",
      category: "Dry Goods",
      minimumStock: "1.250",
      unitCost: "3.10",
      unit: "KG",
      quantity: "3.000",
    });
    const detail = await request("GET", `/api/v1/items/${item.id}`);
    expect(detail.statusCode).toBe(200);

    const archived = await request("POST", `/api/v1/items/${item.id}/archive`);
    expect(archived.statusCode).toBe(204);
    const missing = await request("GET", `/api/v1/items/${item.id}`);
    expect(missing.statusCode).toBe(404);
    expect((await request("GET", "/api/v1/items")).json().items).toHaveLength(
      0,
    );
  });

  it.each([
    ["unit", { unit: "BOX" }],
    ["quantity", { quantity: "999" }],
    ["both", { unit: "BOX", quantity: "999" }],
  ])("rejects attempts to update immutable %s", async (_label, fields) => {
    const { item } = await createItem("Immutable item", "2");
    const response = await request("PATCH", `/api/v1/items/${item.id}`, {
      name: "Must not change",
      ...fields,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("IMMUTABLE_FIELD");
    const unchanged = await request("GET", `/api/v1/items/${item.id}`);
    expect(unchanged.json().item).toMatchObject({
      name: "Immutable item",
      unit: "KG",
      quantity: "2.000",
    });
  });

  it("rolls back a stock balance change if its ledger insert fails", async () => {
    const { item } = await createItem("Ledger rollback", "2");
    await pool.query(`
      CREATE FUNCTION reject_test_movement() RETURNS trigger AS $$
      BEGIN
        IF NEW.reason = 'force ledger failure' THEN
          RAISE EXCEPTION 'injected ledger insert failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await pool.query(`
      CREATE TRIGGER reject_test_movement
      BEFORE INSERT ON stock_movements
      FOR EACH ROW EXECUTE FUNCTION reject_test_movement()
    `);
    try {
      const response = await request(
        "POST",
        `/api/v1/items/${item.id}/movements`,
        { type: "IN", quantity: "1", reason: "force ledger failure" },
      );
      expect(response.statusCode).toBe(500);
      expect(
        await scalar("SELECT quantity FROM inventory_items WHERE id = $1", [
          item.id,
        ]),
      ).toEqual({ quantity: "2.000" });
      expect(
        await scalar(
          "SELECT count(*)::int AS count FROM stock_movements WHERE item_id = $1",
          [item.id],
        ),
      ).toEqual({ count: 1 });
    } finally {
      await pool.query(
        "DROP TRIGGER IF EXISTS reject_test_movement ON stock_movements",
      );
      await pool.query("DROP FUNCTION IF EXISTS reject_test_movement()");
    }
  });

  it("reconciles item balances to ledger totals", async () => {
    const { item } = await createItem("Reconciliation", "5.5");
    await request("POST", `/api/v1/items/${item.id}/movements`, {
      type: "IN",
      quantity: "2.125",
      reason: "Receipt",
    });
    await request("POST", `/api/v1/items/${item.id}/movements`, {
      type: "OUT",
      quantity: "1.625",
      reason: "Use",
    });
    const mismatches = await pool.query(`
      SELECT i.id
      FROM inventory_items i
      LEFT JOIN (
        SELECT item_id,
          SUM(CASE WHEN type = 'IN' THEN quantity ELSE -quantity END) AS net
        FROM stock_movements
        GROUP BY item_id
      ) m ON m.item_id = i.id
      WHERE i.quantity <> COALESCE(m.net, 0)
    `);
    expect(mismatches.rows).toEqual([]);
  });

  it("validates decimals, discrete quantities, empty updates, and unknown fields", async () => {
    const fractionalPiece = await request("POST", "/api/v1/items", {
      name: "Pieces",
      category: "Dry Goods",
      unit: "PIECE",
      initialQuantity: "1.5",
      minimumStock: "1",
      unitCost: "2",
    });
    expect(fractionalPiece.statusCode).toBe(400);
    expect(fractionalPiece.json().code).toBe("UNIT_QUANTITY_MUST_BE_INTEGER");

    const exponent = await request("POST", "/api/v1/items", {
      name: "Exponent",
      category: "Dry Goods",
      unit: "KG",
      initialQuantity: "1e2",
      minimumStock: "1",
      unitCost: "2",
    });
    expect(exponent.statusCode).toBe(400);
    expect(exponent.json().code).toBe("VALIDATION_ERROR");

    const { item } = await createItem();
    const emptyUpdate = await request("PATCH", `/api/v1/items/${item.id}`, {});
    expect(emptyUpdate.statusCode).toBe(400);
    const unknownField = await request("POST", "/api/v1/items", {
      name: "Unknown",
      category: "Dry Goods",
      unit: "KG",
      initialQuantity: "0",
      minimumStock: "1",
      unitCost: "2",
      unexpected: true,
    });
    expect(unknownField.statusCode).toBe(400);
    expect(unknownField.json().code).toBe("VALIDATION_ERROR");
  });

  it("applies list filters together and calculates active dashboard metrics", async () => {
    const matching = await createItem("Brown Beans", "5", "KG", "2");
    await createItem("Brown Rice", "1", "KG", "2");
    const hidden = await createItem("Archived Brown Beans", "10", "KG", "2");
    await request("POST", `/api/v1/items/${hidden.item.id}/archive`);

    const list = await request(
      "GET",
      "/api/v1/items?search=brown&category=dry%20goods&availability=in-stock",
    );
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((entry: { id: number }) => entry.id)).toEqual([
      matching.item.id,
    ]);

    const dashboard = await request("GET", "/api/v1/dashboard");
    expect(dashboard.statusCode).toBe(200);
    expect(dashboard.json()).toMatchObject({
      itemCount: 2,
      totalValue: "15",
      lowStockCount: 1,
      replenishmentCount: 1,
    });
    expect(dashboard.json().recentMovements).toHaveLength(3);
  });

  it("returns field-specific errors and not-found codes", async () => {
    const invalid = await request("POST", "/api/v1/items", {
      name: "  ",
      category: "Dry Goods",
      unit: "KG",
      initialQuantity: "0",
      minimumStock: "1",
      unitCost: "2",
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().errors[0].field).toBe("name");

    const absent = await request("GET", "/api/v1/items/999");
    expect(absent.statusCode).toBe(404);
    expect(absent.json().code).toBe("ITEM_NOT_FOUND");
  });
});
