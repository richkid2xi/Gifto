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
    "content": "\r\n# Staavlo vs traditional remittance\r\n\r\nStaavlo lets you send crypto and the recipient receives local money.\r\n\r\n## Comparison\r\n\r\n| Feature | Staavlo | Traditional remittance |\r\n|---|---|---|\r\n| Speed | Minutes | 1-3 days |\r\n| Fees | Low network fees | Higher service fees |\r\n\r\n## Sources\r\n\r\n- World Bank, \"Remittance Prices Worldwide\", Q3 2026.\r\n- Staavlo internal product notes, December 2026.\r\nEOF"
  },
  {
    "slug": "how-to-send-crypto-to-mobile-money",
    "title": "How to send crypto to mobile money",
    "description": "A simple guide to sending crypto to mobile money.",
    "date": "2026-12-18",
    "category": "Guide",
    "readTime": 1,
    "content": "\r\n# How to send crypto to mobile money\r\n\r\nSending crypto to mobile money takes a few steps.\r\n\r\n## Steps\r\n\r\n1. Connect a Solana wallet.\r\n2. Choose a token and amount.\r\n3. Enter the recipient mobile money details.\r\n4. Confirm and send.\r\n\r\n## Tips\r\n\r\n- Double-check the recipient number.\r\n- Start with a small amount.\r\n- Keep your wallet secure.\r\n\r\nThe recipient gets local money in minutes.\r\nEOF"
  },
  {
    "slug": "usdc-on-solana",
    "title": "USDC on Solana",
    "description": "Why USDC on Solana works well for payments.",
    "date": "2026-12-15",
    "category": "Crypto",
    "readTime": 1,
    "content": "\r\n# USDC on Solana\r\n\r\nUSDC is a stablecoin. Solana offers fast and low-cost transfers.\r\n\r\n## Why it works\r\n\r\n- Fast settlement.\r\n- Low fees.\r\n- Wide wallet support.\r\n\r\n## Use cases\r\n\r\nUse USDC to send value and let the recipient receive local money.\r\n\r\n### Notes\r\n\r\nAlways check network fees and recipient details before sending.\r\nEOF"
  }
];
