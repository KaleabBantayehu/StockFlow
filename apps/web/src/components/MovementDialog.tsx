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
  Typography,
} from "@mui/material";
import type {
  CreateMovementRequest,
  ItemDto,
  MovementType,
  Unit,
} from "@stockflow/contracts";
import { createMovement } from "../api.js";
import { quantity } from "./shared.js";
const discrete = new Set<Unit>(["PIECE", "PACK", "BOX", "BOTTLE"]);
export function MovementDialog({
  item,
  onClose,
  onSaved,
}: {
  item: ItemDto;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [type, setType] = useState<MovementType>("IN");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const val = amount.trim();
    if (!/^(0|[1-9]\d*)(\.\d+)?$/.test(val) || Number(val) <= 0) {
      setError("Enter a positive plain decimal quantity.");
      return;
    }
    if ((val.split(".")[1]?.length ?? 0) > 3) {
      setError("Use no more than 3 decimal places.");
      return;
    }
    if (discrete.has(item.unit) && !/^\d+$/.test(val)) {
      setError(`${item.unit} quantities must be whole numbers.`);
      return;
    }
    if (!reason.trim() || reason.trim().length > 250) {
      setError("Enter a reason of 1 to 250 characters.");
      return;
    }
    setPending(true);
    try {
      const body: CreateMovementRequest = {
        type,
        quantity: val,
        reason: reason.trim(),
      };
      await createMovement(item.id, body);
      await onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      open
      onClose={pending ? undefined : onClose}
      fullWidth
      maxWidth="xs"
    >
      <Box component="form" onSubmit={submit}>
        <DialogTitle>Record stock movement</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography fontWeight={650}>
              {item.name} · {quantity(item.quantity, item.unit)} on hand
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            <FormControl fullWidth>
              <InputLabel id="movement-type">Movement</InputLabel>
              <Select
                labelId="movement-type"
                label="Movement"
                value={type}
                onChange={(e) => setType(e.target.value as MovementType)}
              >
                <MenuItem value="IN">Stock IN</MenuItem>
                <MenuItem value="OUT">Stock OUT</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label={`Quantity (${item.unit})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputProps={{ inputMode: "decimal" }}
              helperText={
                discrete.has(item.unit)
                  ? "Whole numbers only"
                  : "Up to 3 decimal places"
              }
            />
            <TextField
              label="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              inputProps={{ maxLength: 250 }}
              multiline
              minRows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="contained" type="submit" disabled={pending}>
            {pending ? "Recording…" : "Record movement"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
