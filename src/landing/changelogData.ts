export type ChangelogEntry = {
  date: string;
  version: string;
  title: string;
  notes: string;
  items?: string[];
};

export const changelogEntries: ChangelogEntry[] = [
  {
    date: "28 December 2026",
    version: "c6f6843",
    title: "Solana SVG partner logo",
    notes: "Added the official Solana logo to the partners strip on the landing page.",
    items: ["Solana logo added", "Partner strip updated"],
  },
  {
    date: "28 December 2026",
    version: "3eb31d3",
    title: "Rebrand phase 2",
    notes: "Second phase of the Staavlo rebrand across landing and app surfaces.",
    items: ["Landing pages updated", "Brand assets refreshed"],
  },
  {
    date: "28 December 2026",
    version: "ce0be46",
    title: "Full rebrand",
    notes: "Completed the full rebrand of the product and marketing site.",
    items: ["New brand applied", "Legacy naming removed"],
  },
  {
    date: "28 December 2026",
    version: "7b77151",
    title: "Updated landing page",
    notes: "Refactored the landing page layout and content.",
    items: ["Hero updated", "Sections reorganized"],
  },
  {
    date: "28 December 2026",
    version: "7afacb6",
    title: "Authentication page",
    notes: "Added the authentication and connect flow pages.",
    items: ["Connect page added", "Wallet flow wired"],
  },
  {
    date: "28 December 2026",
    version: "294cb4a",
    title: "Legal pages",
    notes: "Added terms, privacy, and fees legal pages.",
    items: ["Terms added", "Privacy added", "Fees disclosure added"],
  },
  {
    date: "28 December 2026",
    version: "e4a1fe0",
    title: "People page bug fix",
    notes: "Fixed bugs on the people landing page.",
    items: ["People page fixes"],
  },
  {
    date: "28 December 2026",
    version: "4c902f1",
    title: "Total landing page rebrand",
    notes: "Rebranded the total landing page experience.",
    items: ["Landing rebrand complete"],
  },
  {
    date: "26 December 2026",
    version: "56640bd",
    title: "Update",
    notes: "General update and cleanup.",
    items: ["Cleanup"],
  },
  {
    date: "24 December 2026",
    version: "1899710",
    title: "Full landing page redesign and UI components",
    notes: "Redesigned the landing page and added UI components.",
    items: ["New UI components", "Landing redesign"],
  },
];