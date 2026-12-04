import { isNull } from "drizzle-orm";
import dotenv from "dotenv";
import { resolve } from "node:path";
import type { CreateItemRequest, MovementType } from "@stockflow/contracts";

import {
  archiveItem,
  createItem,
  recordMovement,
} from "./inventory-service.js";
import { createDatabase } from "./db/client.js";
import { inventoryItems } from "./db/schema.js";
import { loadConfig } from "./config.js";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });

interface SeedItem {
  item: CreateItemRequest;
  movements: { type: MovementType; quantity: string; reason: string }[];
  archive?: boolean;
}

const seedItems: SeedItem[] = [
  {
    item: {
      name: "Olive Oil",
      category: "Oils",
      unit: "BOTTLE",
      initialQuantity: "5",
      minimumStock: "3",
      unitCost: "12.50",
    },
    movements: [{ type: "OUT", quantity: "2", reason: "Dinner service" }],
  },
  {
    item: {
      name: "Canola Oil",
      category: "Oils",
      unit: "L",
      initialQuantity: "12.000",
      minimumStock: "3",
      unitCost: "5.25",
    },
    movements: [{ type: "OUT", quantity: "2.000", reason: "Fryer refill" }],
  },
  {
    item: {
      name: "San Marzano Tomatoes",
      category: "Canned Goods",
      unit: "KG",
      initialQuantity: "8",
      minimumStock: "3",
      unitCost: "4.25",
    },
    movements: [
      { type: "IN", quantity: "4", reason: "Supplier delivery" },
      { type: "OUT", quantity: "6", reason: "Sauce preparation" },
    ],
  },
  {
    item: {
      name: "All-Purpose Flour",
      category: "Baking",
      unit: "KG",
      initialQuantity: "2",
      minimumStock: "3",
      unitCost: "1.80",
    },
    movements: [],
  },
  {
    item: {
      name: "Sparkling Water",
      category: "Beverages",
      unit: "PIECE",
      initialQuantity: "0",
      minimumStock: "12",
      unitCost: "1.25",
    },
    movements: [],
  },
  {
    item: {
      name: "Fresh Mozzarella",
      category: "Dairy",
      unit: "KG",
      initialQuantity: "1.500",
      minimumStock: "2",
      unitCost: "9.75",
    },
    movements: [{ type: "OUT", quantity: "0.500", reason: "Lunch service" }],
  },
  {
    item: {
      name: "Chicken Breast",
      category: "Meat",
      unit: "KG",
      initialQuantity: "10",
      minimumStock: "3",
      unitCost: "8.90",
    },
    movements: [
      { type: "IN", quantity: "5", reason: "Morning delivery" },
      { type: "OUT", quantity: "2", reason: "Grill preparation" },
    ],
  },
  {
    item: {
      name: "Napkin Packs",
      category: "Supplies",
      unit: "PACK",
      initialQuantity: "12",
      minimumStock: "4",
      unitCost: "3.20",
    },
    movements: [{ type: "OUT", quantity: "3", reason: "Dining room restock" }],
  },
  {
    item: {
      name: "Espresso Beans",
      category: "Coffee",
      unit: "KG",
      initialQuantity: "4",
      minimumStock: "2",
      unitCost: "18.00",
    },
    movements: [{ type: "OUT", quantity: "1", reason: "Coffee service" }],
  },
  {
    item: {
      name: "Vanilla Syrup",
      category: "Bar Supplies",
      unit: "BOTTLE",
      initialQuantity: "6",
      minimumStock: "2",
      unitCost: "7.50",
    },
    movements: [{ type: "OUT", quantity: "1", reason: "Bar service" }],
    archive: true,
  },
];

async function seed() {
  const config = loadConfig(process.env);
  const databaseName = decodeURIComponent(
    new URL(config.databaseUrl).pathname.slice(1),
  );
  if (databaseName.toLowerCase() === "stockflow_test") {
    throw new Error(
      "Refusing to seed stockflow_test. db:seed only uses DATABASE_URL.",
    );
  }

  const { db, pool } = createDatabase(config.databaseUrl);
  try {
    const [activeItem] = await db
      .select({ id: inventoryItems.id })
      .from(inventoryItems)
      .where(isNull(inventoryItems.archivedAt))
      .limit(1);
    if (activeItem) {
      console.info("Seed skipped: active inventory items already exist.");
      return;
    }

    for (const entry of seedItems) {
      const { item } = await createItem(db, entry.item);
      for (const movement of entry.movements) {
        await recordMovement(db, String(item.id), movement);
      }
      if (entry.archive) await archiveItem(db, String(item.id));
    }
    console.info(
      `Seeded ${seedItems.length} restaurant inventory items and their movements.`,
    );
  } finally {
    await pool.end();
  }
}

seed().catch((error: unknown) => {
  console.error("Database seed failed:", error);
  process.exitCode = 1;
});
