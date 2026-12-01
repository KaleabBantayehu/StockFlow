import { afterEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../src/app.js";

describe("health endpoints", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["/health", "/api/v1/health"])(
    "checks database connectivity at %s",
    async (url) => {
      const checkDatabase = vi.fn().mockResolvedValue(undefined);
      const app = await buildApp({
        checkDatabase,
        currencyCode: "USD",
        logger: false,
      });

      const response = await app.inject({ method: "GET", url });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: "ok" });
      expect(checkDatabase).toHaveBeenCalledOnce();
      await app.close();
    },
  );

  it("reports unavailable when the database check fails", async () => {
    const app = await buildApp({
      checkDatabase: vi.fn().mockRejectedValue(new Error("connection refused")),
      currencyCode: "USD",
      logger: false,
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health",
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "unavailable" });
    await app.close();
  });

  it("returns only the configured public currency", async () => {
    const app = await buildApp({
      checkDatabase: vi.fn(),
      currencyCode: "EUR",
      logger: false,
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/config",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ currencyCode: "EUR" });
    await app.close();
  });
});
