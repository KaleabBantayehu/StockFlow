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
  },
  { additionalProperties: false },
);

export type HealthResponse = Static<typeof HealthResponseSchema>;
export type HealthUnavailableResponse = Static<
  typeof HealthUnavailableResponseSchema
>;
export type CurrencyConfig = Static<typeof CurrencyConfigSchema>;
export type ProblemDetails = Static<typeof ProblemDetailsSchema>;

export function isHealthResponse(value: unknown): value is HealthResponse {
  return Value.Check(HealthResponseSchema, value);
}
