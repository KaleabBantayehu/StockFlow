import { useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CssBaseline, Snackbar, ThemeProvider } from "@mui/material";
import { theme } from "./theme.js";
import { Layout } from "./components/Layout.js";
import { DashboardPage } from "./pages/DashboardPage.js";
import { HistoryPage } from "./pages/HistoryPage.js";
import { InventoryPage } from "./pages/InventoryPage.js";
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});
export function App() {
  const [notice, setNotice] = useState("");
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route
                path="/inventory"
                element={<InventoryPage onNotify={setNotice} />}
              />
              <Route
                path="/movements"
                element={<HistoryPage onNotify={setNotice} />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          <Snackbar
            open={!!notice}
            autoHideDuration={5000}
            onClose={() => setNotice("")}
            message={notice}
          />
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
