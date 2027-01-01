import { createBrowserRouter, type RouteObject } from "react-router";
import LegacyApp from "../App";
import LegalPage from "../legal/LegalPage";

const routes: RouteObject[] = [
  {
    path: "/claim/:giftId/*",
    lazy: async () => {
      const { default: ClaimExperience } = await import("../claim/ClaimExperience");
      return { Component: ClaimExperience };
    },
  },
  { path: "/people", Component: LegacyApp },
  { path: "/business", Component: LegacyApp },
  { path: "/coverage", Component: LegacyApp },
  { path: "/status", Component: LegacyApp },
  { path: "/protection", Component: LegacyApp },
  { path: "/help", Component: LegacyApp },
  { path: "/terms", element: <LegalPage type="terms" /> },
  { path: "/privacy", element: <LegalPage type="privacy" /> },
  { path: "/fees", element: <LegalPage type="fees" /> },
  ...(import.meta.env.DEV
    ? [
        {
          path: "/ui-preview",
          lazy: async () => {
            const { default: UiPreview } = await import("../components/ui/UiPreview");
            return { Component: UiPreview };
          },
        },
      ]
    : []),
  { path: "*", Component: LegacyApp },
];

export const router = createBrowserRouter(routes);
