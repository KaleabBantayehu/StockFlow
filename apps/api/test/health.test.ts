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

  it("serves OpenAPI metadata as JSON", async () => {
    const app = await buildApp({
      checkDatabase: vi.fn(),
      currencyCode: "USD",
      logger: false,
      db: {} as never,
    });

    const response = await app.inject({ method: "GET", url: "/docs/json" });
    const uiResponse = await app.inject({ method: "GET", url: "/docs" });
    const document = response.json();

    expect(response.statusCode).toBe(200);
    expect(document.openapi).toMatch(/^3\./);
    expect(document.info).toMatchObject({
      title: "StockFlow API",
      version: "1.0.0",
    });
    expect(document.paths).toHaveProperty("/api/v1/items");
    expect(document.paths).toHaveProperty("/api/v1/items/{id}/movements");
    expect(document.paths).toHaveProperty("/api/v1/dashboard");
    expect(uiResponse.statusCode).toBe(200);
    expect(uiResponse.headers["content-type"]).toContain("text/html");
    await app.close();
  });
});
