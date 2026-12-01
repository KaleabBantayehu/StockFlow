import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import type { ItemDto, MovementType, Unit } from "@stockflow/contracts";
import { getCurrency } from "../api.js";

export function useCurrency() {
  const config = useQuery({
    queryKey: ["config"],
    queryFn: getCurrency,
    retry: false,
  });
  return (value: string) => {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: config.data?.currencyCode ?? "USD",
      }).format(Number(value));
    } catch {
      return `${value} ${config.data?.currencyCode ?? "USD"}`;
    }
  };
}
export function quantity(value: string, unit: Unit) {
  return `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 })} ${unit}`;
}
export function statusColor(
  status: ItemDto["stockStatus"],
): "success" | "warning" | "error" {
  return status === "in-stock"
    ? "success"
    : status === "low"
      ? "warning"
      : "error";
}
export function statusSx(status: ItemDto["stockStatus"]) {
  const colors = {
    "in-stock": { bg: "#dcfce7", fg: "#166534" },
    low: { bg: "#fef3c7", fg: "#92400e" },
    "out-of-stock": { bg: "#fee2e2", fg: "#991b1b" },
  };
  const selected = colors[status];
  return { bgcolor: selected.bg, color: selected.fg, fontWeight: 600 };
}
export function ErrorNotice({ error }: { error: Error | null }) {
  return error ? <Alert severity="error">{error.message}</Alert> : null;
}
export function Loading() {
  return (
    <Stack alignItems="center" py={6}>
      <CircularProgress aria-label="Loading" />
    </Stack>
  );
}
export function Empty({ children }: { children: string }) {
  return (
    <Paper
      variant="outlined"
      sx={{ p: 5, textAlign: "center", color: "text.secondary" }}
    >
      {children}
    </Paper>
  );
}
export function PageHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      justifyContent="space-between"
      alignItems={{ sm: "center" }}
      gap={2}
    >
      <Box>
        <Typography variant="h4" component="h1" fontWeight={750}>
          {title}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          {subtitle}
        </Typography>
      </Box>
      {action}
    </Stack>
  );
}

export function MovementCard({
  movement,
}: {
  movement: {
    id: number;
    itemName: string;
    itemArchived: boolean;
    type: MovementType;
    quantity: string;
    reason: string;
    createdAt: string;
  };
}) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={1.5}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="flex-start"
            gap={1}
          >
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{ minWidth: 0, flexWrap: "wrap" }}
            >
              <MovementBadge type={movement.type} />
              <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
                {movement.itemName}
              </Typography>
            </Stack>
            {movement.itemArchived && (
              <Chip size="small" label="Archived" variant="outlined" />
            )}
          </Stack>
          <InfoPair label="Quantity" value={movement.quantity} numeric />
          <InfoPair label="Reason" value={movement.reason} />
          <InfoPair
            label="Date and time"
            value={new Date(movement.createdAt).toLocaleString()}
          />
        </Stack>
      </CardContent>
    </Card>
  );
}

export function InfoPair({
  label,
  value,
  numeric = false,
}: {
  label: string;
  value: string;
  numeric?: boolean;
}) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography
        variant="body2"
        sx={{
          fontVariantNumeric: numeric ? "tabular-nums" : undefined,
          overflowWrap: "anywhere",
        }}
      >
        {value}
      </Typography>
    </Box>
  );
}

export function MovementBadge({ type }: { type: MovementType }) {
  return (
    <Chip
      size="small"
      label={type}
      sx={
        type === "IN"
          ? { bgcolor: "#dcfce7", color: "#166534", fontWeight: 600 }
          : { bgcolor: "#ffedd5", color: "#9a3412", fontWeight: 600 }
      }
    />
  );
}

export function MovementTable({
  movements,
}: {
  movements: {
    id: number;
    itemId: number;
    itemName: string;
    itemArchived: boolean;
    type: MovementType;
    quantity: string;
    reason: string;
    createdAt: string;
  }[];
}) {
  return (
    <TableContainer sx={{ overflowX: "auto" }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {["Type", "Item", "Quantity", "Reason", "Date and time"].map(
              (x) => (
                <TableCell key={x}>{x}</TableCell>
              ),
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {movements.length ? (
            movements.map((m) => (
              <TableRow key={m.id}>
                <TableCell>
                  <Chip
                    size="small"
                    color={m.type === "IN" ? "success" : "warning"}
                    label={m.type}
                    sx={
                      m.type === "IN"
                        ? {
                            bgcolor: "#dcfce7",
                            color: "#166534",
                            fontWeight: 600,
                          }
                        : {
                            bgcolor: "#ffedd5",
                            color: "#9a3412",
                            fontWeight: 600,
                          }
                    }
                  />
                </TableCell>
                <TableCell>
                  <Typography fontWeight={600}>{m.itemName}</Typography>
                  {m.itemArchived && (
                    <Typography variant="caption" color="text.secondary">
                      Archived item
                    </Typography>
                  )}
                </TableCell>
                <TableCell
                  sx={{
                    whiteSpace: "nowrap",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {m.quantity}
                </TableCell>
                <TableCell sx={{ maxWidth: 280 }}>{m.reason}</TableCell>
                <TableCell sx={{ whiteSpace: "nowrap" }}>
                  {new Date(m.createdAt).toLocaleString()}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={5} sx={{ color: "text.secondary", py: 3 }}>
                No recent movements.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
