import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

export const HealthResponseSchema = Type.Object(
  { status: Type.Literal("ok") },
  { additionalProperties: false },
);

export const HealthUnavailableResponseSchema = Type.Object(
  { status: Type.Literal("unavailable") },
  { additionalProperties: false },
);

export const CurrencyConfigSchema = Type.Object(
  { currencyCode: Type.String({ minLength: 3, maxLength: 3 }) },
  { additionalProperties: false },
);

export const ProblemDetailsSchema = Type.Object(
  {
    type: Type.String(),
    title: Type.String(),
    status: Type.Integer(),
    code: Type.String(),
    detail: Type.String(),
    errors: Type.Optional(
      Type.Array(
        Type.Object(
          {
            field: Type.String(),
            code: Type.String(),
            message: Type.String(),
          },
          { additionalProperties: false },
        ),
      ),
    ),
  },
  { additionalProperties: false },
);

export const UnitSchema = Type.Union([
  Type.Literal("KG"),
  Type.Literal("G"),
  Type.Literal("L"),
  Type.Literal("ML"),
  Type.Literal("PIECE"),
  Type.Literal("PACK"),
  Type.Literal("BOX"),
  Type.Literal("BOTTLE"),
]);

export const MovementTypeSchema = Type.Union([
  Type.Literal("IN"),
  Type.Literal("OUT"),
]);

export const AvailabilitySchema = Type.Union([
  Type.Literal("in-stock"),
  Type.Literal("low"),
  Type.Literal("out-of-stock"),
]);

const DecimalInputSchema = Type.String({
  pattern: "^(0|[1-9][0-9]*)(\\.[0-9]+)?$",
});
const TimestampSchema = Type.String({ format: "date-time" });

export const CreateItemRequestSchema = Type.Object(
  {
    name: Type.String({ minLength: 1, maxLength: 120 }),
    category: Type.String({ minLength: 1, maxLength: 80 }),
    unit: UnitSchema,
    initialQuantity: DecimalInputSchema,
    minimumStock: DecimalInputSchema,
    unitCost: DecimalInputSchema,
  },
  { additionalProperties: false },
);

export const UpdateItemRequestSchema = Type.Object(
  {
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 120 })),
    category: Type.Optional(Type.String({ minLength: 1, maxLength: 80 })),
    minimumStock: Type.Optional(DecimalInputSchema),
    unitCost: Type.Optional(DecimalInputSchema),
  },
  { additionalProperties: false, minProperties: 1 },
);

export const CreateMovementRequestSchema = Type.Object(
  {
    type: MovementTypeSchema,
    quantity: DecimalInputSchema,
    reason: Type.String({ minLength: 1, maxLength: 250 }),
  },
  { additionalProperties: false },
);

export const ItemIdParamsSchema = Type.Object(
  { id: Type.String({ pattern: "^[1-9][0-9]*$" }) },
  { additionalProperties: false },
);

export const ListItemsQuerySchema = Type.Object(
  {
    search: Type.Optional(Type.String({ maxLength: 120 })),
    category: Type.Optional(Type.String({ maxLength: 80 })),
    availability: Type.Optional(AvailabilitySchema),
  },
  { additionalProperties: false },
);

export const EmptyQuerySchema = Type.Object(
  {},
  { additionalProperties: false },
);

export const ItemSchema = Type.Object(
  {
    id: Type.Integer({ minimum: 1 }),
    name: Type.String(),
    category: Type.String(),
    unit: UnitSchema,
    quantity: Type.String(),
    minimumStock: Type.String(),
    unitCost: Type.String(),
    stockStatus: Type.Union([
      Type.Literal("in-stock"),
      Type.Literal("low"),
      Type.Literal("out-of-stock"),
    ]),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  },
  { additionalProperties: false },
);

export const MovementSchema = Type.Object(
  {
    id: Type.Integer({ minimum: 1 }),
    itemId: Type.Integer({ minimum: 1 }),
    itemName: Type.String(),
    itemArchived: Type.Boolean(),
    type: MovementTypeSchema,
    quantity: Type.String(),
    reason: Type.String(),
    createdAt: TimestampSchema,
  },
  { additionalProperties: false },
);

export const ItemResponseSchema = Type.Object({ item: ItemSchema });
export const ItemListResponseSchema = Type.Object({
  items: Type.Array(ItemSchema),
});
export const CreateItemResponseSchema = Type.Object({
  item: ItemSchema,
  openingMovement: Type.Union([MovementSchema, Type.Null()]),
});
export const MovementResponseSchema = Type.Object({
  movement: MovementSchema,
  item: Type.Object({
    id: Type.Integer({ minimum: 1 }),
    quantity: Type.String(),
  }),
});
export const MovementListResponseSchema = Type.Object({
  movements: Type.Array(MovementSchema),
});
export const DashboardResponseSchema = Type.Object({
  itemCount: Type.Integer({ minimum: 0 }),
  totalValue: Type.String(),
  lowStockCount: Type.Integer({ minimum: 0 }),
  replenishmentCount: Type.Integer({ minimum: 0 }),
  recentMovements: Type.Array(MovementSchema, { maxItems: 10 }),
});

export type HealthResponse = Static<typeof HealthResponseSchema>;
export type HealthUnavailableResponse = Static<
  typeof HealthUnavailableResponseSchema
>;
export type CurrencyConfig = Static<typeof CurrencyConfigSchema>;
export type ProblemDetails = Static<typeof ProblemDetailsSchema>;
export type Unit = Static<typeof UnitSchema>;
export type MovementType = Static<typeof MovementTypeSchema>;
export type Availability = Static<typeof AvailabilitySchema>;
export type CreateItemRequest = Static<typeof CreateItemRequestSchema>;
export type UpdateItemRequest = Static<typeof UpdateItemRequestSchema>;
export type CreateMovementRequest = Static<typeof CreateMovementRequestSchema>;
export type ListItemsQuery = Static<typeof ListItemsQuerySchema>;
export type ItemDto = Static<typeof ItemSchema>;
export type MovementDto = Static<typeof MovementSchema>;
export type DashboardDto = Static<typeof DashboardResponseSchema>;

export function isHealthResponse(value: unknown): value is HealthResponse {
  return Value.Check(HealthResponseSchema, value);
}
