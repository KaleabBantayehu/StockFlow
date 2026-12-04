import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material";
import type { ItemDto } from "@stockflow/contracts";
import { archiveInventoryItem, getItems } from "../api.js";
import { ArchiveDialog } from "../components/ArchiveDialog.js";
import { ItemFormDialog } from "../components/ItemFormDialog.js";
import { MovementDialog } from "../components/MovementDialog.js";
import {
  Empty,
  ErrorNotice,
  Loading,
  PageHeading,
  quantity,
  statusColor,
  statusSx,
  useCurrency,
} from "../components/shared.js";
import { currentDateStamp, downloadCsv, stockValue } from "../utils/csv.js";
const queryKeys = {
  dashboard: ["dashboard"],
  items: ["items"],
  movements: ["movements"],
};
export function InventoryPage({
  onNotify,
}: {
  onNotify: (message: string) => void;
}) {
  const client = useQueryClient();
  const currency = useCurrency();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [availability, setAvailability] = useState("");
  const [formItem, setFormItem] = useState<ItemDto | null | undefined>(
    undefined,
  );
  const [movementItem, setMovementItem] = useState<ItemDto | null>(null);
  const [itemToArchive, setItemToArchive] = useState<ItemDto | null>(null);
  const filters = useMemo(
    () => ({
      search: search.trim() || undefined,
      category: category || undefined,
      availability: availability
        ? (availability as "in-stock" | "low" | "out-of-stock")
        : undefined,
    }),
    [search, category, availability],
  );
  const items = useQuery({
    queryKey: [...queryKeys.items, filters],
    queryFn: () => getItems(filters),
    retry: false,
  });
  const archive = useMutation({
    mutationFn: (id: number) => archiveInventoryItem(id),
    retry: false,
    onSuccess: async () => {
      await refresh(client);
      setItemToArchive(null);
      onNotify("Item archived.");
    },
    onError: (e: Error) => onNotify(e.message),
  });
  const clear = () => {
    setSearch("");
    setCategory("");
    setAvailability("");
  };
  return (
    <Stack spacing={3}>
      <PageHeading
        title="Inventory"
        subtitle="Manage active items and record stock changes."
        action={
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              disabled={!items.data?.length}
              onClick={() => {
                if (!items.data?.length) return;
                downloadCsv(
                  `stockflow-inventory-${currentDateStamp()}.csv`,
                  [
                    "Name",
                    "Category",
                    "Unit",
                    "Quantity",
                    "Minimum Stock",
                    "Unit Cost",
                    "Stock Value",
                    "Status",
                  ],
                  items.data.map((item) => [
                    item.name,
                    item.category,
                    item.unit,
                    item.quantity,
                    item.minimumStock,
                    item.unitCost,
                    stockValue(item.quantity, item.unitCost),
                    item.stockStatus,
                  ]),
                );
                onNotify("Inventory CSV downloaded.");
              }}
            >
              Export CSV
            </Button>
            <Button variant="contained" onClick={() => setFormItem(null)}>
              Add item
            </Button>
          </Stack>
        }
      />
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "2fr 1fr 1fr auto" },
            gap: 1.5,
          }}
        >
          <TextField
            size="small"
            label="Search items"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <TextField
            size="small"
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
          <FormControl size="small">
            <InputLabel id="availability-label">Availability</InputLabel>
            <Select
              labelId="availability-label"
              label="Availability"
              value={availability}
              onChange={(e: SelectChangeEvent) =>
                setAvailability(e.target.value)
              }
            >
              <MenuItem value="">All</MenuItem>
              <MenuItem value="in-stock">In stock</MenuItem>
              <MenuItem value="low">Low stock</MenuItem>
              <MenuItem value="out-of-stock">Out of stock</MenuItem>
            </Select>
          </FormControl>
          <Button onClick={clear}>Clear filters</Button>
        </Box>
      </Paper>
      {items.isPending ? (
        <Loading />
      ) : items.isError ? (
        <ErrorNotice error={items.error} />
      ) : items.data.length === 0 ? (
        <Empty>No inventory items match these filters.</Empty>
      ) : (
        <>
          <Stack spacing={1.5} sx={{ display: { xs: "flex", md: "none" } }}>
            {items.data.map((item) => (
              <InventoryCard
                key={item.id}
                item={item}
                currency={currency}
                archivePending={archive.isPending}
                onMove={() => setMovementItem(item)}
                onEdit={() => setFormItem(item)}
                onArchive={() => setItemToArchive(item)}
              />
            ))}
          </Stack>
          <TableContainer
            component={Paper}
            variant="outlined"
            sx={{ overflowX: "auto", display: { xs: "none", md: "block" } }}
          >
            <Table size="small">
              <TableHead>
                <TableRow>
                  {[
                    "Item",
                    "Category",
                    "On hand",
                    "Minimum",
                    "Unit cost",
                    "Stock value",
                    "Status",
                    "Actions",
                  ].map((x) => (
                    <TableCell key={x}>{x}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {items.data.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell>
                      <Typography fontWeight={650}>{item.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {item.unit}
                      </Typography>
                    </TableCell>
                    <TableCell>{item.category}</TableCell>
                    <TableCell
                      sx={{
                        whiteSpace: "nowrap",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {quantity(item.quantity, item.unit)}
                    </TableCell>
                    <TableCell
                      sx={{
                        whiteSpace: "nowrap",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {quantity(item.minimumStock, item.unit)}
                    </TableCell>
                    <TableCell
                      sx={{
                        whiteSpace: "nowrap",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {currency(item.unitCost)}
                    </TableCell>
                    <TableCell
                      sx={{
                        whiteSpace: "nowrap",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {currency(
                        (Number(item.quantity) * Number(item.unitCost)).toFixed(
                          2,
                        ),
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={item.stockStatus.replaceAll("-", " ")}
                        color={statusColor(item.stockStatus)}
                        sx={statusSx(item.stockStatus)}
                      />
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                      <Stack direction="row" spacing={0.5}>
                        <Button
                          size="small"
                          onClick={() => setMovementItem(item)}
                        >
                          Move
                        </Button>
                        <Button size="small" onClick={() => setFormItem(item)}>
                          Edit
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          disabled={archive.isPending}
                          onClick={() => setItemToArchive(item)}
                        >
                          Archive
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
      {formItem !== undefined && (
        <ItemFormDialog
          item={formItem}
          onClose={() => setFormItem(undefined)}
          onSaved={async () => {
            await refresh(client);
            setFormItem(undefined);
            onNotify(formItem ? "Item updated." : "Item created.");
          }}
        />
      )}
      {movementItem && (
        <MovementDialog
          item={movementItem}
          onClose={() => setMovementItem(null)}
          onSaved={async () => {
            await refresh(client);
            setMovementItem(null);
            onNotify("Stock movement recorded.");
          }}
        />
      )}
      {itemToArchive && (
        <ArchiveDialog
          item={itemToArchive}
          pending={archive.isPending}
          onCancel={() => setItemToArchive(null)}
          onConfirm={() => archive.mutate(itemToArchive.id)}
        />
      )}
    </Stack>
  );
}

async function refresh(client: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.items }),
    client.invalidateQueries({ queryKey: queryKeys.dashboard }),
    client.invalidateQueries({ queryKey: queryKeys.movements }),
  ]);
}

function InventoryCard({
  item,
  currency,
  archivePending,
  onMove,
  onEdit,
  onArchive,
}: {
  item: ItemDto;
  currency: (value: string) => string;
  archivePending: boolean;
  onMove: () => void;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const stockValue = (Number(item.quantity) * Number(item.unitCost)).toFixed(2);
  const rows = [
    ["On hand", quantity(item.quantity, item.unit)],
    ["Minimum", quantity(item.minimumStock, item.unit)],
    ["Unit cost", currency(item.unitCost)],
    ["Stock value", currency(stockValue)],
  ];
  return (
    <Card variant="outlined">
      <CardContent sx={{ pb: 1 }}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="flex-start"
          gap={1}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
              {item.name}
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ overflowWrap: "anywhere" }}
            >
              {item.category}
            </Typography>
          </Box>
          <Chip
            size="small"
            label={item.stockStatus.replaceAll("-", " ")}
            sx={statusSx(item.stockStatus)}
          />
        </Stack>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", mt: 0.75 }}
        >
          {item.unit}
        </Typography>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 1.25,
            mt: 2,
          }}
        >
          {rows.map(([label, value]) => (
            <Box key={label} sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary">
                {label}
              </Typography>
              <Typography
                variant="body2"
                fontWeight={600}
                sx={{
                  fontVariantNumeric: "tabular-nums",
                  overflowWrap: "anywhere",
                }}
              >
                {value}
              </Typography>
            </Box>
          ))}
        </Box>
      </CardContent>
      <CardActions
        sx={{ px: 2, pb: 1.5, justifyContent: "flex-end", gap: 0.5 }}
      >
        <Button size="small" onClick={onMove}>
          Move
        </Button>
        <Button size="small" onClick={onEdit}>
          Edit
        </Button>
        <Button
          size="small"
          color="error"
          disabled={archivePending}
          onClick={onArchive}
        >
          Archive
        </Button>
      </CardActions>
    </Card>
  );
}
