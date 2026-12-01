import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import {
  CurrencyConfigSchema,
  HealthResponseSchema,
  HealthUnavailableResponseSchema,
  type ProblemDetails,
} from "@stockflow/contracts";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { FastifyReply, FastifyRequest } from "fastify";

export interface AppDependencies {
  checkDatabase: () => Promise<unknown>;
  currencyCode: string;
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
  const app = Fastify({ logger: true }).withTypeProvider<TypeBoxTypeProvider>();

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, "Request failed");
    const errorStatus =
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number"
        ? error.statusCode
        : 500;
    const status = errorStatus >= 400 && errorStatus < 500 ? errorStatus : 500;
    const problem: ProblemDetails = {
      type: "about:blank",
      title: status === 500 ? "Internal server error" : "Request failed",
      status,
      code: status === 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR",
      detail:
        status === 500
          ? "An unexpected error occurred."
          : error instanceof Error
            ? error.message
            : "Request failed.",
    };
    return reply.code(status).type("application/problem+json").send(problem);
  });

  const healthOptions = {
    schema: {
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
        response: { 200: CurrencyConfigSchema },
      },
    },
    async () => ({ currencyCode: dependencies.currencyCode }),
  );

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
