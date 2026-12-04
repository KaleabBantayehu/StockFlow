import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import {
  CurrencyConfigSchema,
  HealthResponseSchema,
  HealthUnavailableResponseSchema,
  type ProblemDetails,
} from "@stockflow/contracts";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { FastifyReply, FastifyRequest } from "fastify";

import * as dbSchema from "./db/schema.js";
import { ApiError } from "./errors.js";
import { registerInventoryRoutes } from "./routes.js";

type Database = NodePgDatabase<typeof dbSchema>;

export interface AppDependencies {
  checkDatabase: () => Promise<unknown>;
  currencyCode: string;
  db?: Database;
  logger?: boolean;
  production?: boolean;
}

function respondNotFound(reply: FastifyReply) {
  const problem: ProblemDetails = {
    type: "about:blank",
    title: "Not found",
    status: 404,
    code: "NOT_FOUND",
    detail: "The requested resource was not found.",
  };
  return reply.code(404).type("application/problem+json").send(problem);
}

export async function buildApp(dependencies: AppDependencies) {
  const app = Fastify({
    logger: dependencies.logger ?? true,
    ajv: {
      customOptions: {
        removeAdditional: false,
        coerceTypes: false,
        allErrors: true,
      },
    },
  }).withTypeProvider<TypeBoxTypeProvider>();

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, "Request failed");
    if (error instanceof ApiError) {
      const problem: ProblemDetails = {
        type: "about:blank",
        title:
          error.code === "VALIDATION_ERROR"
            ? "Validation failed"
            : error.message,
        status: error.status,
        code: error.code,
        detail: error.message,
        ...(error.errors ? { errors: error.errors } : {}),
      };
      return reply
        .code(error.status)
        .type("application/problem+json")
        .send(problem);
    }

    const candidate = error as Error & {
      statusCode?: number;
      validation?: Array<{
        instancePath?: string;
        keyword?: string;
        params?: { missingProperty?: string; additionalProperty?: string };
        message?: string;
      }>;
      code?: string;
    };
    if (candidate.validation || candidate.statusCode === 400) {
      const errors = (candidate.validation ?? []).map((entry) => {
        const field =
          entry.params?.missingProperty ??
          entry.params?.additionalProperty ??
          entry.instancePath?.replace(/^\//, "").replace(/\//g, ".") ??
          "";
        return {
          field,
          code: "VALIDATION_ERROR",
          message:
            entry.keyword === "additionalProperties"
              ? `Unknown field: ${field}.`
              : (entry.message ?? "Invalid value."),
        };
      });
      const problem: ProblemDetails = {
        type: "about:blank",
        title: "Validation failed",
        status: 400,
        code: "VALIDATION_ERROR",
        detail: "The request contains invalid fields.",
        ...(errors.length > 0 ? { errors } : {}),
      };
      return reply.code(400).type("application/problem+json").send(problem);
    }

    if (
      candidate.statusCode !== undefined &&
      candidate.statusCode >= 400 &&
      candidate.statusCode < 500
    ) {
      const problem: ProblemDetails = {
        type: "about:blank",
        title:
          candidate.statusCode === 415
            ? "Unsupported media type"
            : "Request failed",
        status: candidate.statusCode,
        code: "VALIDATION_ERROR",
        detail:
          candidate.statusCode === 415
            ? "Use a supported request content type."
            : "The request could not be processed.",
      };
      return reply
        .code(candidate.statusCode)
        .type("application/problem+json")
        .send(problem);
    }

    const unavailableCodes = new Set([
      "ECONNREFUSED",
      "ECONNRESET",
      "ETIMEDOUT",
      "57P01",
      "57P02",
      "57P03",
    ]);
    const unavailable =
      candidate.code?.startsWith("08") ||
      unavailableCodes.has(candidate.code ?? "");
    const status = unavailable ? 503 : 500;
    const problem: ProblemDetails = {
      type: "about:blank",
      title: unavailable ? "Service unavailable" : "Internal server error",
      status,
      code: unavailable ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR",
      detail: unavailable
        ? "The database is temporarily unavailable."
        : "An unexpected error occurred.",
    };
    return reply.code(status).type("application/problem+json").send(problem);
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "StockFlow API",
        description: "Inventory, stock movement, and dashboard API.",
        version: "1.0.0",
      },
      tags: [
        { name: "Health", description: "Service readiness" },
        { name: "Config", description: "Public deployment settings" },
        { name: "Items", description: "Active inventory items" },
        { name: "Movements", description: "Stock movement history" },
        { name: "Dashboard", description: "Inventory summary metrics" },
      ],
    },
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  const healthOptions = {
    schema: {
      tags: ["Health"],
      summary: "Check service and database readiness",
      response: {
        200: HealthResponseSchema,
        503: HealthUnavailableResponseSchema,
      },
    },
  };
  const healthHandler = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    try {
      await dependencies.checkDatabase();
      return reply.code(200).send({ status: "ok" as const });
    } catch (error) {
      request.log.error({ err: error }, "Database health check failed");
      return reply.code(503).send({ status: "unavailable" as const });
    }
  };

  app.get("/health", healthOptions, healthHandler);
  app.get("/api/v1/health", healthOptions, healthHandler);
  app.get(
    "/api/v1/config",
    {
      schema: {
        tags: ["Config"],
        summary: "Get public deployment configuration",
        response: { 200: CurrencyConfigSchema },
      },
    },
    async () => ({ currencyCode: dependencies.currencyCode }),
  );

  if (dependencies.db) {
    await registerInventoryRoutes(app, dependencies.db);
  }

  if (dependencies.production) {
    const webRoot = resolve(process.cwd(), "../../apps/web/dist");
    if (!existsSync(resolve(webRoot, "index.html"))) {
      throw new Error(
        `Built frontend not found at ${webRoot}. Build the web workspace before starting in production.`,
      );
    }
    await app.register(fastifyStatic, { root: webRoot });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith("/api/")) {
        return respondNotFound(reply);
      }
      return reply.sendFile("index.html");
    });
  } else {
    app.setNotFoundHandler((_request, reply) => respondNotFound(reply));
  }

  return app;
}
