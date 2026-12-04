import { useQuery } from "@tanstack/react-query";
import { Button, Paper, Stack } from "@mui/material";
import { getMovements } from "../api.js";
import { currentDateStamp, downloadCsv } from "../utils/csv.js";
import {
  Empty,
  ErrorNotice,
  Loading,
  MovementCard,
  MovementTable,
  PageHeading,
} from "../components/shared.js";
const queryKeys = { movements: ["movements"] };
export function HistoryPage({
  onNotify,
}: {
  onNotify: (message: string) => void;
}) {
  const movements = useQuery({
    queryKey: queryKeys.movements,
    queryFn: getMovements,
    retry: false,
  });
  return (
    <Stack spacing={3}>
      <PageHeading
        title="Movement history"
        subtitle="A complete record of stock IN and OUT activity."
        action={
          <Button
            variant="outlined"
            disabled={!movements.data?.length}
            onClick={() => {
              if (!movements.data?.length) return;
              downloadCsv(
                `stockflow-movements-${currentDateStamp()}.csv`,
                ["Date", "Type", "Item", "Archived", "Quantity", "Reason"],
                movements.data.map((movement) => [
                  new Date(movement.createdAt).toISOString(),
                  movement.type,
                  movement.itemName,
                  movement.itemArchived ? "Yes" : "No",
                  movement.quantity,
                  movement.reason,
                ]),
              );
              onNotify("Movement history CSV downloaded.");
            }}
          >
            Export CSV
          </Button>
        }
      />
      {movements.isPending ? (
        <Loading />
      ) : movements.isError ? (
        <ErrorNotice error={movements.error} />
      ) : movements.data.length === 0 ? (
        <Empty>No stock movements have been recorded yet.</Empty>
      ) : (
        <>
          <Stack spacing={1.5} sx={{ display: { xs: "flex", md: "none" } }}>
            {movements.data.map((movement) => (
              <MovementCard key={movement.id} movement={movement} />
            ))}
          </Stack>
          <Paper
            variant="outlined"
            sx={{ display: { xs: "none", md: "block" } }}
          >
            <MovementTable movements={movements.data} />
          </Paper>
        </>
      )}
    </Stack>
  );
}
