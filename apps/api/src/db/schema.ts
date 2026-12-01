import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  numeric,
  pgTable,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    unit: varchar("unit", { length: 10 }).notNull(),
    quantity: numeric("quantity", { precision: 12, scale: 3 })
      .notNull()
      .default("0"),
    minimumStock: numeric("minimum_stock", {
      precision: 12,
      scale: 3,
    }).notNull(),
    unitCost: numeric("unit_cost", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "inventory_items_name_nonempty",
      sql`length(btrim(${table.name})) > 0`,
    ),
    check(
      "inventory_items_category_nonempty",
      sql`length(btrim(${table.category})) > 0`,
    ),
    check(
      "inventory_items_unit_valid",
      sql`${table.unit} IN ('KG', 'G', 'L', 'ML', 'PIECE', 'PACK', 'BOX', 'BOTTLE')`,
    ),
    check("inventory_items_quantity_nonnegative", sql`${table.quantity} >= 0`),
    check(
      "inventory_items_minimum_stock_nonnegative",
      sql`${table.minimumStock} >= 0`,
    ),
    check("inventory_items_unit_cost_nonnegative", sql`${table.unitCost} >= 0`),
  ],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    itemId: integer("item_id")
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    type: varchar("type", { length: 3 }).notNull(),
    quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull(),
    reason: varchar("reason", { length: 250 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    check("stock_movements_type_valid", sql`${table.type} IN ('IN', 'OUT')`),
    check("stock_movements_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "stock_movements_reason_nonempty",
      sql`length(btrim(${table.reason})) > 0`,
    ),
    index("idx_stock_movements_history").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("idx_stock_movements_item_history").on(
      table.itemId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
  ],
);
