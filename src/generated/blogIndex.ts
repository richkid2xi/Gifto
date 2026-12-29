export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  date: string;
  category: string;
  readTime: number;
  content: string;
};

export const blogPosts: BlogPost[] = [
  {
    "slug": "staavlo-vs-traditional-remittance",
    "title": "Staavlo vs traditional remittance",
    "description": "A dated comparison of Staavlo and traditional remittance providers.",
    "date": "2026-12-20",
    "category": "Comparison",
    "readTime": 1,
    "content": "\n# Staavlo vs traditional remittance\n\nStaavlo lets you send crypto and the recipient receives local money.\n\n## Comparison\n\n| Feature | Staavlo | Traditional remittance |\n|---|---|---|\n| Speed | Minutes | 1-3 days |\n| Fees | Low network fees | Higher service fees |\n\n## Sources\n\n- World Bank, \"Remittance Prices Worldwide\", Q3 2026.\n- Staavlo internal product notes, December 2026.\nEOF"
  },
  {
    "slug": "how-to-send-crypto-to-mobile-money",
    "title": "How to send crypto to mobile money",
    "description": "A simple guide to sending crypto to mobile money.",
    "date": "2026-12-18",
    "category": "Guide",
    "readTime": 1,
    "content": "\n# How to send crypto to mobile money\n\nSending crypto to mobile money takes a few steps.\n\n## Steps\n\n1. Connect a Solana wallet.\n2. Choose a token and amount.\n3. Enter the recipient mobile money details.\n4. Confirm and send.\n\n## Tips\n\n- Double-check the recipient number.\n- Start with a small amount.\n- Keep your wallet secure.\n\nThe recipient gets local money in minutes.\nEOF"
  },
  {
    "slug": "usdc-on-solana",
    "title": "USDC on Solana",
    "description": "Why USDC on Solana works well for payments.",
    "date": "2026-12-15",
    "category": "Crypto",
    "readTime": 1,
    "content": "\n# USDC on Solana\n\nUSDC is a stablecoin. Solana offers fast and low-cost transfers.\n\n## Why it works\n\n- Fast settlement.\n- Low fees.\n- Wide wallet support.\n\n## Use cases\n\nUse USDC to send value and let the recipient receive local money.\n\n### Notes\n\nAlways check network fees and recipient details before sending.\nEOF"
  }
];
