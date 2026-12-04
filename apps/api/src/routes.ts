import {
  CreateItemRequestSchema,
  CreateItemResponseSchema,
  CreateMovementRequestSchema,
  DashboardResponseSchema,
  EmptyQuerySchema,
  ItemIdParamsSchema,
  ItemListResponseSchema,
  ItemResponseSchema,
  ListItemsQuerySchema,
  MovementListResponseSchema,
  MovementResponseSchema,
  ProblemDetailsSchema,
  UpdateItemRequestSchema,
  type CreateMovementRequest,
  type ListItemsQuery,
  type UpdateItemRequest,
} from "@stockflow/contracts";
import type { FastifyInstance } from "fastify";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";

import * as schema from "./db/schema.js";
import { ApiError } from "./errors.js";
import {
  archiveItem,
  createItem,
  getDashboard,
  getItem,
  listItems,
  listMovements,
  recordMovement,
  updateItem,
} from "./inventory-service.js";

type Database = NodePgDatabase<typeof schema>;

const errorResponse = { "application/problem+json": ProblemDetailsSchema };

export async function registerInventoryRoutes(
  app: FastifyInstance,
  db: Database,
): Promise<void> {
  const typedApp = app.withTypeProvider<TypeBoxTypeProvider>();
  typedApp.post(
    "/api/v1/items",
    {
      schema: {
        tags: ["Items"],
        summary: "Create an inventory item",
        body: CreateItemRequestSchema,
        response: { 201: CreateItemResponseSchema, 400: errorResponse },
      },
    },
    async (request, reply) => {
      const result = await createItem(db, request.body);
      return reply
        .code(201)
        .header("Location", `/api/v1/items/${result.item.id}`)
        .send(result);
    },
  );

  typedApp.get<{ Querystring: ListItemsQuery }>(
    "/api/v1/items",
    {
      schema: {
        tags: ["Items"],
        summary: "List and filter active inventory items",
        querystring: ListItemsQuerySchema,
        response: { 200: ItemListResponseSchema, 400: errorResponse },
      },
    },
    async (request) => ({
      items: await listItems(db, request.query),
    }),
  );

  typedApp.get<{ Params: { id: string } }>(
    "/api/v1/items/:id",
    {
      schema: {
        params: ItemIdParamsSchema,
        response: {
          200: ItemResponseSchema,
          400: errorResponse,
          404: errorResponse,
        },
        tags: ["Items"],
        summary: "Get an active inventory item",
      },
    },
    async (request) => ({
      item: await getItem(db, request.params.id),
    }),
  );

  typedApp.patch<{ Params: { id: string }; Body: UpdateItemRequest }>(
    "/api/v1/items/:id",
    {
      schema: {
        tags: ["Items"],
        summary: "Update editable inventory item fields",
        params: ItemIdParamsSchema,
        body: UpdateItemRequestSchema,
        response: {
          200: ItemResponseSchema,
          400: errorResponse,
          404: errorResponse,
        },
      },
      preValidation: async (request) => {
        const body = request.body;
        const bodyKeys =
          body !== null && typeof body === "object" ? Object.keys(body) : [];
        const immutableFields = bodyKeys.filter(
          (field) => field === "unit" || field === "quantity",
        );
        if (immutableFields.length > 0) {
          throw new ApiError(
            400,
            "IMMUTABLE_FIELD",
            "Unit and quantity cannot be changed after item creation.",
            immutableFields.map((field) => ({
              field,
              code: "IMMUTABLE_FIELD",
              message:
                field === "unit"
                  ? "Unit cannot be changed after item creation."
                  : "Quantity can only be changed through a stock movement.",
            })),
          );
        }
      },
    },
    async (request) => ({
      item: await updateItem(db, request.params.id, request.body),
    }),
  );

  typedApp.post<{ Params: { id: string } }>(
    "/api/v1/items/:id/archive",
    {
      schema: {
        tags: ["Items"],
        summary: "Archive an inventory item",
        params: ItemIdParamsSchema,
        response: { 400: errorResponse, 404: errorResponse },
      },
    },
    async (request, reply) => {
      await archiveItem(db, request.params.id);
      return reply.code(204).send();
    },
  );

  typedApp.post<{
    Params: { id: string };
    Body: CreateMovementRequest;
  }>(
    "/api/v1/items/:id/movements",
    {
      schema: {
        tags: ["Movements"],
        summary: "Record an IN or OUT movement",
        params: ItemIdParamsSchema,
        body: CreateMovementRequestSchema,
        response: {
          201: MovementResponseSchema,
          400: errorResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (request, reply) =>
      reply
        .code(201)
        .send(await recordMovement(db, request.params.id, request.body)),
  );

  typedApp.get(
    "/api/v1/movements",
    {
      schema: {
        tags: ["Movements"],
        summary: "List full movement history",
        querystring: EmptyQuerySchema,
        response: { 200: MovementListResponseSchema },
      },
    },
    async () => ({ movements: await listMovements(db) }),
  );

  typedApp.get(
    "/api/v1/dashboard",
    {
      schema: {
        tags: ["Dashboard"],
        summary: "Get current inventory dashboard metrics",
        response: { 200: DashboardResponseSchema },
      },
    },
    async () => getDashboard(db),
  );
}
