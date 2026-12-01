import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
} from "@mui/material";
import type {
  CreateItemRequest,
  ItemDto,
  Unit,
  UpdateItemRequest,
} from "@stockflow/contracts";
import { createItem, updateItem } from "../api.js";
import { ErrorNotice } from "./shared.js";
const units: Unit[] = ["KG", "G", "L", "ML", "PIECE", "PACK", "BOX", "BOTTLE"];
const discrete = new Set<Unit>(["PIECE", "PACK", "BOX", "BOTTLE"]);
type ItemForm = {
  name: string;
  category: string;
  unit: Unit;
  initialQuantity: string;
  minimumStock: string;
  unitCost: string;
};
export function ItemFormDialog({
  item,
  onClose,
  onSaved,
}: {
  item: ItemDto | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<ItemForm>({
    name: item?.name ?? "",
    category: item?.category ?? "",
    unit: item?.unit ?? "KG",
    initialQuantity: "0",
    minimumStock: item?.minimumStock ?? "0",
    unitCost: item?.unitCost ?? "0.00",
  });
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const set = (key: keyof ItemForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: "" }));
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setFieldErrors({});
    const required: (keyof ItemForm)[] = [
      "name",
      "category",
      ...(!item ? ["initialQuantity" as const] : []),
      "minimumStock",
      "unitCost",
    ];
    const next: Record<string, string> = {};
    for (const field of required) {
      const raw = form[field].trim();
      if (!raw) {
        next[field] = "This field is required.";
        continue;
      }
      const maxScale = field === "unitCost" ? 2 : 3;
      if (
        ["initialQuantity", "minimumStock", "unitCost"].includes(field) &&
        !/^(0|[1-9]\d*)(\.\d+)?$/.test(raw)
      )
        next[field] = "Enter a non-negative decimal without an exponent.";
      else if (
        ["initialQuantity", "minimumStock", "unitCost"].includes(field) &&
        (raw.split(".")[1]?.length ?? 0) > maxScale
      )
        next[field] = `Use no more than ${maxScale} decimal places.`;
      else if (
        ["initialQuantity", "minimumStock"].includes(field) &&
        discrete.has(form.unit) &&
        !/^\d+$/.test(raw)
      )
        next[field] = "This unit requires a whole number.";
    }
    if (form.name.trim().length > 120)
      next.name = "Use at most 120 characters.";
    if (form.category.trim().length > 80)
      next.category = "Use at most 80 characters.";
    setFieldErrors(next);
    if (Object.keys(next).length) return;
    setPending(true);
    try {
      if (item) {
        const body: UpdateItemRequest = {
          name: form.name.trim(),
          category: form.category.trim(),
          minimumStock: form.minimumStock.trim(),
          unitCost: form.unitCost.trim(),
        };
        await updateItem(item.id, body);
      } else {
        const body: CreateItemRequest = {
          name: form.name.trim(),
          category: form.category.trim(),
          unit: form.unit,
          initialQuantity: form.initialQuantity.trim(),
          minimumStock: form.minimumStock.trim(),
          unitCost: form.unitCost.trim(),
        };
        await createItem(body);
      }
      await onSaved();
    } catch (e) {
      const apiError = e as Error & {
        details?: { errors?: { field: string; message: string }[] };
      };
      const errors = apiError.details?.errors;
      if (errors?.length)
        setFieldErrors(
          Object.fromEntries(errors.map((x) => [x.field, x.message])),
        );
      else setError(apiError.message);
    } finally {
      setPending(false);
    }
  };
  const field = (name: keyof ItemForm, label: string, decimal = false) => (
    <TextField
      fullWidth
      label={label}
      value={form[name]}
      onChange={(e) => set(name, e.target.value)}
      error={!!fieldErrors[name]}
      helperText={
        fieldErrors[name] ||
        (decimal
          ? name === "unitCost"
            ? "Plain decimal, up to 2 places"
            : "Plain decimal, up to 3 places"
          : undefined)
      }
      inputProps={decimal ? { inputMode: "decimal" } : undefined}
    />
  );
  return (
    <Dialog
      open
      onClose={pending ? undefined : onClose}
      fullWidth
      maxWidth="sm"
    >
      <Box component="form" onSubmit={submit}>
        <DialogTitle>{item ? "Edit item" : "Add inventory item"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <ErrorNotice error={error ? new Error(error) : null} />
            {field("name", "Item name")}
            {field("category", "Category")}
            {!item && (
              <FormControl fullWidth>
                <InputLabel id="unit-label">Unit</InputLabel>
                <Select
                  labelId="unit-label"
                  value={form.unit}
                  label="Unit"
                  onChange={(e) => set("unit", e.target.value)}
                >
                  {units.map((u) => (
                    <MenuItem key={u} value={u}>
                      {u}
                      {discrete.has(u) ? " · whole units" : ""}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
            {!item && field("initialQuantity", "Opening stock", true)}
            {field("minimumStock", "Minimum stock", true)}
            {field("unitCost", "Unit cost", true)}
            {item && (
              <Alert severity="info">
                Unit and on-hand quantity cannot be edited. Use a stock movement
                to change quantity.
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={pending}>
            {pending ? "Saving…" : item ? "Save changes" : "Create item"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
