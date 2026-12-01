import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import {
  AppBar,
  Box,
  Button,
  Container,
  Drawer,
  IconButton,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import MenuIcon from "@mui/icons-material/Menu";

export function Layout() {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down("md"));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navItems = [
    { label: "Dashboard", href: "/", icon: <DashboardOutlinedIcon /> },
    {
      label: "Inventory",
      href: "/inventory",
      icon: <Inventory2OutlinedIcon />,
    },
    { label: "History", href: "/movements", icon: <HistoryOutlinedIcon /> },
  ];
  const nav = (
    <Box component="nav" sx={{ p: 2, width: 240 }}>
      {navItems.map(({ label, href, icon }) => (
        <Button
          key={href}
          component={NavLink}
          to={href}
          onClick={() => setDrawerOpen(false)}
          startIcon={icon}
          sx={{
            display: "flex",
            justifyContent: "flex-start",
            gap: 1.25,
            minHeight: 44,
            borderRadius: 2,
            color: "text.primary",
            "&.active": { bgcolor: "#eaf1fb", color: "primary.main" },
          }}
        >
          {label}
        </Button>
      ))}
    </Box>
  );

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        sx={{
          borderBottom: "1px solid",
          borderColor: "divider",
          zIndex: (currentTheme) => currentTheme.zIndex.drawer + 1,
        }}
      >
        <Toolbar>
          {mobile && (
            <IconButton
              aria-label="Open navigation menu"
              edge="start"
              onClick={() => setDrawerOpen(true)}
              sx={{ mr: 1 }}
            >
              <MenuIcon />
            </IconButton>
          )}
          <Typography
            component={Link}
            to="/"
            variant="h6"
            fontWeight={800}
            color="primary.main"
            sx={{ textDecoration: "none", flexGrow: 1 }}
          >
            StockFlow
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              display: { xs: "none", sm: "block" },
              whiteSpace: "nowrap",
              ml: 2,
            }}
          >
            Inventory management
          </Typography>
        </Toolbar>
      </AppBar>
      {mobile && (
        <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
          {nav}
        </Drawer>
      )}
      <Box sx={{ display: "flex", minHeight: "calc(100vh - 64px)" }}>
        {!mobile && (
          <Box
            sx={{
              width: 240,
              flexShrink: 0,
              borderRight: "1px solid",
              borderColor: "divider",
              pt: 1,
            }}
          >
            {nav}
          </Box>
        )}
        <Container
          component="main"
          maxWidth={false}
          sx={{ py: { xs: 2.5, md: 4 }, px: { xs: 2, md: 4 }, minWidth: 0 }}
        >
          <Outlet />
        </Container>
      </Box>
    </Box>
  );
}
