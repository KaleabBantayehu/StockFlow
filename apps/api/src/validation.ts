import type { Unit } from "@stockflow/contracts";

import { invalidField } from "./errors.js";

const DISCRETE_UNITS = new Set<Unit>(["PIECE", "PACK", "BOX", "BOTTLE"]);
const QUANTITY_MAX_SCALED = 999_999_999_999n;
const COST_MAX_SCALED = 999_999_999_999n;

function scaledInteger(value: string, scale: number): bigint {
  const [whole = "0", fraction = ""] = value.split(".");
  return (
    BigInt(whole) * 10n ** BigInt(scale) +
    BigInt((fraction + "0".repeat(scale)).slice(0, scale) || "0")
  );
}

function normalizeFixed(value: string, scale: number): string {
  const [whole = "0", fraction = ""] = value.split(".");
  return `${whole}.${(fraction + "0".repeat(scale)).slice(0, scale)}`;
}

function validateDecimal(
  field: string,
  value: string,
  scale: number,
  maxIntegerDigits: number,
  maximumScaled: bigint,
): string {
  if (!/^(0|[1-9]\d*)(?:\.\d+)?$/.test(value)) {
    throw invalidField(
      field,
      "Enter a non-negative decimal without an exponent.",
    );
  }
  const [whole = "0", fraction = ""] = value.split(".");
  if (fraction.length > scale) {
    throw invalidField(field, `Use no more than ${scale} decimal places.`);
  }
  if (whole.length > maxIntegerDigits) {
    throw invalidField(field, "The value exceeds the supported maximum.");
  }
  if (scaledInteger(value, scale) > maximumScaled) {
    throw invalidField(field, "The value exceeds the supported maximum.");
  }
  return normalizeFixed(value, scale);
}

export function validateQuantity(
  field: string,
  value: string,
  unit: Unit,
  positive = false,
): string {
  const normalized = validateDecimal(field, value, 3, 9, QUANTITY_MAX_SCALED);
  const scaled = scaledInteger(normalized, 3);
  if (positive && scaled === 0n) {
    throw invalidField(field, "Quantity must be greater than zero.");
  }
  if (DISCRETE_UNITS.has(unit) && scaled % 1000n !== 0n) {
    throw invalidField(
      field,
      "Discrete-unit quantities must be whole numbers.",
      "UNIT_QUANTITY_MUST_BE_INTEGER",
    );
  }
  return normalized;
}

export function validateUnitCost(value: string): string {
  return validateDecimal("unitCost", value, 2, 10, COST_MAX_SCALED);
}

export function normalizeName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 120) {
    throw invalidField(
      "name",
      "Name is required and must be at most 120 characters.",
    );
  }
  return name;
}

export function normalizeCategory(value: string): string {
  const category = value.trim().replace(/\s+/g, " ");
  if (!category || category.length > 80) {
    throw invalidField(
      "category",
      "Category is required and must be at most 80 characters.",
    );
  }
  return category;
}

export function normalizeReason(value: string): string {
  const reason = value.trim();
  if (!reason || reason.length > 250) {
    throw invalidField(
      "reason",
      "Reason is required and must be at most 250 characters.",
    );
  }
  return reason;
}

export function isZero(value: string): boolean {
  return scaledInteger(value, 3) === 0n;
}

export function compareQuantity(left: string, right: string): number {
  const a = scaledInteger(left, 3);
  const b = scaledInteger(right, 3);
  return a < b ? -1 : a > b ? 1 : 0;
}

export function normalizeNumericResult(value: string): string {
  const normalized = value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return normalized || "0";
}

export function quantityOverflow(current: string, amount: string): boolean {
  return (
    scaledInteger(current, 3) + scaledInteger(amount, 3) > QUANTITY_MAX_SCALED
  );
}
