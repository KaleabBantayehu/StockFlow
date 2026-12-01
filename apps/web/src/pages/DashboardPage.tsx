import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Box, Button, Paper, Stack, Typography } from "@mui/material";
import { getDashboard } from "../api.js";
import {
  ErrorNotice,
  Loading,
  MovementTable,
  PageHeading,
  useCurrency,
} from "../components/shared.js";
const queryKeys = { dashboard: ["dashboard"] };
export function DashboardPage() {
  const dashboard = useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: getDashboard,
    retry: false,
  });
  const currency = useCurrency();
  return (
    <Stack spacing={3}>
      <PageHeading
        title="Dashboard"
        subtitle="A live view of stock health and recent activity."
      />
      {dashboard.isPending ? (
        <Loading />
      ) : dashboard.isError ? (
        <ErrorNotice error={dashboard.error} />
      ) : (
        <>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, 1fr)",
                lg: "repeat(4, 1fr)",
              },
              gap: 2,
            }}
          >
            {[
              [
                "Active items",
                dashboard.data.itemCount.toLocaleString(),
                "All active inventory",
              ],
              [
                "Inventory value",
                currency(dashboard.data.totalValue),
                "At current unit costs",
              ],
              [
                "Low stock",
                dashboard.data.lowStockCount.toLocaleString(),
                "Above zero and at threshold",
              ],
              [
                "Replenishment needed",
                dashboard.data.replenishmentCount.toLocaleString(),
                "At or below minimum",
              ],
            ].map(([label, value, caption]) => (
              <Paper
                key={label}
                variant="outlined"
                sx={{ p: { xs: 2, md: 2.5 } }}
              >
                <Typography color="text.secondary" variant="body2">
                  {label}
                </Typography>
                <Typography
                  variant="h4"
                  fontWeight={750}
                  sx={{ my: 1, fontVariantNumeric: "tabular-nums" }}
                >
                  {value}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {caption}
                </Typography>
              </Paper>
            ))}
          </Box>
          <Paper variant="outlined">
            <Box sx={{ p: 2.5 }}>
              <Typography variant="h6" fontWeight={700}>
                Recent movements
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Latest activity across active and archived items
              </Typography>
            </Box>
            <MovementTable movements={dashboard.data.recentMovements} />
            <Box sx={{ p: 2 }}>
              <Button component={Link} to="/movements">
                View full history
              </Button>
            </Box>
          </Paper>
        </>
      )}
    </Stack>
  );
}
