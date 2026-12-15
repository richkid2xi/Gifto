import { RouterProvider } from "react-router";
import { ClientProvider } from "@solana/react";
import { ToastViewport } from "../App";
import { InstallPromptBanner } from "../components/InstallAppButton";
import { solanaClient } from "../lib/solana/client";
import { router } from "./routes";

export default function App() {
  return (
    <ClientProvider client={solanaClient}>
      <RouterProvider router={router} />
      <InstallPromptBanner />
      <ToastViewport />
    </ClientProvider>
  );
}
