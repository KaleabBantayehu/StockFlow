import {
  type Availability,
  type CreateItemRequest,
  type CreateMovementRequest,
  type DashboardDto,
  type ItemDto,
  type MovementDto,
  type UpdateItemRequest,
  type Unit,
} from "@stockflow/contracts";
import { and, asc, desc, eq, gt, ilike, isNull, lte, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { ApiError, invalidField } from "./errors.js";
import * as schema from "./db/schema.js";
import { inventoryItems, stockMovements } from "./db/schema.js";
import {
  compareQuantity,
  isZero,
  normalizeCategory,
  normalizeName,
  normalizeNumericResult,
  normalizeReason,
  quantityOverflow,
  validateQuantity,
  validateUnitCost,
} from "./validation.js";

type Database = NodePgDatabase<typeof schema>;
type ItemRow = typeof inventoryItems.$inferSelect;
type MovementJoinRow = {
  id: number;
  itemId: number;
  type: string;
  quantity: string;
  reason: string;
  createdAt: Date;
  itemName: string;
  itemArchived: boolean;
};

function stockStatus(item: Pick<ItemRow, "quantity" | "minimumStock">) {
  if (isZero(item.quantity)) return "out-of-stock" as const;
  return compareQuantity(item.quantity, item.minimumStock) <= 0
    ? ("low" as const)
    : ("in-stock" as const);
}

function toItemDto(item: ItemRow): ItemDto {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    unit: item.unit as Unit,
    quantity: item.quantity,
    minimumStock: item.minimumStock,
    unitCost: item.unitCost,
    stockStatus: stockStatus(item),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

function toMovementDto(row: MovementJoinRow): MovementDto {
  return {
    id: row.id,
    itemId: row.itemId,
    itemName: row.itemName,
    itemArchived: row.itemArchived,
    type: row.type as "IN" | "OUT",
    quantity: row.quantity,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

function parseId(id: string): number {
  const parsed = Number(id);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 2_147_483_647) {
    throw invalidField("id", "ID must be a positive 32-bit integer.");
  }
  return parsed;
}

async function findActiveItem(db: Database, id: number): Promise<ItemRow> {
  const [item] = await db
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.id, id), isNull(inventoryItems.archivedAt)))
    .limit(1);
  if (!item) throw new ApiError(404, "ITEM_NOT_FOUND", "Item was not found.");
  return item;
}

export async function createItem(
  db: Database,
  input: CreateItemRequest,
): Promise<{ item: ItemDto; openingMovement: MovementDto | null }> {
  const name = normalizeName(input.name);
  const category = normalizeCategory(input.category);
  const initialQuantity = validateQuantity(
    "initialQuantity",
    input.initialQuantity,
    input.unit,
  );
  const minimumStock = validateQuantity(
    "minimumStock",
    input.minimumStock,
    input.unit,
  );
  const unitCost = validateUnitCost(input.unitCost);

  return db.transaction(async (tx) => {
    const [item] = await tx
      .insert(inventoryItems)
      .values({
        name,
        category,
        unit: input.unit,
        quantity: initialQuantity,
        minimumStock,
        unitCost,
      })
      .returning();
    if (!item) throw new Error("Item insert returned no row.");

    let openingMovement: MovementDto | null = null;
    if (!isZero(initialQuantity)) {
      const [movement] = await tx
        .insert(stockMovements)
        .values({
          itemId: item.id,
          type: "IN",
          quantity: initialQuantity,
          reason: "Initial stock",
        })
        .returning();
      if (!movement)
        throw new Error("Opening movement insert returned no row.");
      openingMovement = toMovementDto({
        ...movement,
        itemName: item.name,
        itemArchived: false,
      });
    }

    return { item: toItemDto(item), openingMovement };
  });
}

export async function listItems(
  db: Database,
  query: {
    search?: string;
    category?: string;
    availability?: Availability;
  },
): Promise<ItemDto[]> {
  const conditions = [isNull(inventoryItems.archivedAt)];
  const search = query.search?.trim();
  if (search) {
    const escaped = search.replace(/[\\%_]/g, "\\$&");
    conditions.push(ilike(inventoryItems.name, `%${escaped}%`));
  }
  const category = query.category?.trim().replace(/\s+/g, " ");
  if (category) {
    conditions.push(
      sql`lower(${inventoryItems.category}) = lower(${category})`,
    );
  }
  if (query.availability === "in-stock") {
    conditions.push(gt(inventoryItems.quantity, inventoryItems.minimumStock));
  } else if (query.availability === "low") {
    conditions.push(
      and(
        gt(inventoryItems.quantity, "0"),
        lte(inventoryItems.quantity, inventoryItems.minimumStock),
      )!,
    );
  } else if (query.availability === "out-of-stock") {
    conditions.push(eq(inventoryItems.quantity, "0"));
  }

  const rows = await db
    .select()
    .from(inventoryItems)
    .where(and(...conditions))
    .orderBy(asc(inventoryItems.name), asc(inventoryItems.id));
  return rows.map(toItemDto);
}

export async function getItem(db: Database, idText: string): Promise<ItemDto> {
  return toItemDto(await findActiveItem(db, parseId(idText)));
}

export async function updateItem(
  db: Database,
  idText: string,
  input: UpdateItemRequest,
): Promise<ItemDto> {
  const id = parseId(idText);
  const current = await findActiveItem(db, id);
  const changes: {
    name?: string;
    category?: string;
    minimumStock?: string;
    unitCost?: string;
    updatedAt: Date;
  } = { updatedAt: new Date() };

  if (input.name !== undefined) changes.name = normalizeName(input.name);
  if (input.category !== undefined) {
    changes.category = normalizeCategory(input.category);
  }
  if (input.minimumStock !== undefined) {
    changes.minimumStock = validateQuantity(
      "minimumStock",
      input.minimumStock,
      current.unit as Unit,
    );
  }
  if (input.unitCost !== undefined) {
    changes.unitCost = validateUnitCost(input.unitCost);
  }

  const [updated] = await db
    .update(inventoryItems)
    .set(changes)
    .where(and(eq(inventoryItems.id, id), isNull(inventoryItems.archivedAt)))
    .returning();
  if (!updated)
    throw new ApiError(404, "ITEM_NOT_FOUND", "Item was not found.");
  return toItemDto(updated);
}

export async function archiveItem(db: Database, idText: string): Promise<void> {
  const id = parseId(idText);
  const [archived] = await db
    .update(inventoryItems)
    .set({
      archivedAt: sql`clock_timestamp()`,
      updatedAt: sql`clock_timestamp()`,
    })
    .where(and(eq(inventoryItems.id, id), isNull(inventoryItems.archivedAt)))
    .returning({ id: inventoryItems.id });
  if (!archived)
    throw new ApiError(404, "ITEM_NOT_FOUND", "Item was not found.");
}

export async function recordMovement(
  db: Database,
  idText: string,
  input: CreateMovementRequest,
): Promise<{ movement: MovementDto; item: { id: number; quantity: string } }> {
  const id = parseId(idText);
  const [current] = await db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.id, id))
    .limit(1);
  if (!current)
    throw new ApiError(404, "ITEM_NOT_FOUND", "Item was not found.");
  if (current.archivedAt !== null) {
    throw new ApiError(
      409,
      "ITEM_ARCHIVED",
      "Archived items cannot receive movements.",
    );
  }
  const quantity = validateQuantity(
    "quantity",
    input.quantity,
    current.unit as Unit,
    true,
  );
  const reason = normalizeReason(input.reason);

  const result = await db.transaction(async (tx) => {
    const predicate =
      input.type === "IN"
        ? sql`${inventoryItems.quantity} <= 999999999.999::numeric - ${quantity}::numeric`
        : sql`${inventoryItems.quantity} >= ${quantity}::numeric`;
    const arithmetic =
      input.type === "IN"
        ? sql`${inventoryItems.quantity} + ${quantity}::numeric`
        : sql`${inventoryItems.quantity} - ${quantity}::numeric`;
    const [item] = await tx
      .update(inventoryItems)
      .set({ quantity: arithmetic, updatedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(inventoryItems.id, id),
          isNull(inventoryItems.archivedAt),
          predicate,
        ),
      )
      .returning({ id: inventoryItems.id, quantity: inventoryItems.quantity });
    if (!item) {
      const [currentItem] = await tx
        .select({
          quantity: inventoryItems.quantity,
          archivedAt: inventoryItems.archivedAt,
        })
        .from(inventoryItems)
        .where(eq(inventoryItems.id, id))
        .limit(1);
      if (!currentItem) {
        throw new ApiError(404, "ITEM_NOT_FOUND", "Item was not found.");
      }
      if (currentItem.archivedAt !== null) {
        throw new ApiError(
          409,
          "ITEM_ARCHIVED",
          "Archived items cannot receive movements.",
        );
      }
      if (input.type === "OUT") {
        throw new ApiError(
          409,
          "INSUFFICIENT_STOCK",
          "The requested quantity exceeds available stock.",
        );
      }
      if (quantityOverflow(currentItem.quantity, quantity)) {
        throw new ApiError(
          400,
          "NUMERIC_OVERFLOW",
          "The resulting stock exceeds the supported maximum.",
        );
      }
      throw new Error("Active item conditional update did not match.");
    }

    const [movement] = await tx
      .insert(stockMovements)
      .values({ itemId: id, type: input.type, quantity, reason })
      .returning();
    if (!movement) throw new Error("Movement insert returned no row.");

    return {
      movement: toMovementDto({
        ...movement,
        itemName: current.name,
        itemArchived: false,
      }),
      item: { id: item.id, quantity: item.quantity },
    };
  });
  return result;
}

export async function listMovements(db: Database): Promise<MovementDto[]> {
  const rows = await db
    .select({
      id: stockMovements.id,
      itemId: stockMovements.itemId,
      type: stockMovements.type,
      quantity: stockMovements.quantity,
      reason: stockMovements.reason,
      createdAt: stockMovements.createdAt,
      itemName: inventoryItems.name,
      itemArchived: sql<boolean>`${inventoryItems.archivedAt} IS NOT NULL`,
    })
    .from(stockMovements)
    .innerJoin(inventoryItems, eq(stockMovements.itemId, inventoryItems.id))
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id));
  return rows.map(toMovementDto);
}

export async function getDashboard(db: Database): Promise<DashboardDto> {
  const [metrics] = await db
    .select({
      itemCount: sql<string>`count(*)::text`,
      totalValue: sql<string>`coalesce(sum(${inventoryItems.quantity} * ${inventoryItems.unitCost}), 0)::text`,
      lowStockCount: sql<string>`count(*) FILTER (WHERE ${inventoryItems.quantity} > 0 AND ${inventoryItems.quantity} <= ${inventoryItems.minimumStock})::text`,
      replenishmentCount: sql<string>`count(*) FILTER (WHERE ${inventoryItems.quantity} <= ${inventoryItems.minimumStock})::text`,
    })
    .from(inventoryItems)
    .where(isNull(inventoryItems.archivedAt));
  const recentRows = await db
    .select({
      id: stockMovements.id,
      itemId: stockMovements.itemId,
      type: stockMovements.type,
      quantity: stockMovements.quantity,
      reason: stockMovements.reason,
      createdAt: stockMovements.createdAt,
      itemName: inventoryItems.name,
      itemArchived: sql<boolean>`${inventoryItems.archivedAt} IS NOT NULL`,
    })
    .from(stockMovements)
    .innerJoin(inventoryItems, eq(stockMovements.itemId, inventoryItems.id))
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .limit(10);

  return {
    itemCount: Number(metrics?.itemCount ?? 0),
    totalValue: normalizeNumericResult(metrics?.totalValue ?? "0"),
    lowStockCount: Number(metrics?.lowStockCount ?? 0),
    replenishmentCount: Number(metrics?.replenishmentCount ?? 0),
    recentMovements: recentRows.map(toMovementDto),
  };
}

export { parseId };
