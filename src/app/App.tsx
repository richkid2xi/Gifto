import { useEffect } from "react";
import { RouterProvider } from "react-router";
import { ClientProvider } from "@solana/react";
import { clearToasts, ToastViewport } from "../ui/toast";
import { InstallPromptBanner } from "../components/InstallAppButton";
import { solanaClient } from "../lib/solana/client";
import { router } from "./routes";

export default function App() {
  useEffect(() => {
    let path = router.state.location.pathname;
    return router.subscribe((state) => {
      if (state.location.pathname === path) return;
      path = state.location.pathname;
      clearToasts("error");
    });
  }, []);

  return (
    <ClientProvider client={solanaClient}>
      <RouterProvider router={router} />
      <InstallPromptBanner />
      <ToastViewport />
    </ClientProvider>
  );
}
