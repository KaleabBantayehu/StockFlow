import { sql } from "drizzle-orm";
import dotenv from "dotenv";
import { resolve } from "node:path";

import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createDatabase } from "./db/client.js";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });

async function start() {
  const config = loadConfig();
  const { db, pool } = createDatabase(config.databaseUrl);
  const app = await buildApp({
    checkDatabase: () => db.execute(sql`SELECT 1`),
    currencyCode: config.currencyCode,
    db,
    production: config.nodeEnv === "production",
  });

  app.addHook("onClose", async () => {
    await pool.end();
  });

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    app.log.error({ err: error }, "Unable to start API server");
    await app.close();
    process.exitCode = 1;
  }
}

start().catch((error: unknown) => {
  console.error("API startup failed:", error);
  process.exitCode = 1;
});
