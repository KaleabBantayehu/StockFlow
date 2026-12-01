import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { getHealth } from "./api.js";

export function App() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    retry: false,
  });

  return (
    <Container maxWidth="sm" sx={{ py: { xs: 6, sm: 10 } }}>
      <Stack spacing={3}>
        <Stack spacing={0.5}>
          <Typography variant="h3" component="h1" fontWeight={700}>
            StockFlow
          </Typography>
          <Typography color="text.secondary">
            Inventory management foundation
          </Typography>
        </Stack>
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack spacing={2}>
            <Typography variant="h6" component="h2">
              Service connection
            </Typography>
            {health.isPending ? (
              <Stack direction="row" spacing={1.5} alignItems="center">
                <CircularProgress size={20} aria-label="Checking connection" />
                <Typography>Checking API and database…</Typography>
              </Stack>
            ) : health.isError ? (
              <Alert severity="error">
                Backend or database is unavailable. {health.error.message}
              </Alert>
            ) : (
              <Alert severity="success">
                API is ready and the database connection is healthy.
              </Alert>
            )}
          </Stack>
        </Paper>
      </Stack>
    </Container>
  );
}
