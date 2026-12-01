import { createTheme } from "@mui/material";

export const theme = createTheme({
  shape: { borderRadius: 10 },
  palette: {
    background: { default: "#F8FAFC", paper: "#FFFFFF" },
    divider: "#E2E8F0",
    primary: { main: "#315B9A", light: "#EAF1FB", dark: "#234475" },
    success: { main: "#28734b" },
    warning: { main: "#a96712" },
  },
  typography: {
    fontFamily: 'Inter, "Segoe UI", Arial, sans-serif',
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiPaper: { styleOverrides: { outlined: { borderColor: "#E2E8F0" } } },
    MuiButton: {
      styleOverrides: { root: { textTransform: "none", fontWeight: 600 } },
    },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
  },
});
