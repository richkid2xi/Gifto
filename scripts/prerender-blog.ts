import fs from "node:fs";
import path from "node:path";
import { blogPosts } from "../src/generated/blogIndex";

const distDir = path.resolve("dist");
const template = fs.readFileSync(path.join(distDir, "index.html"), "utf8");

function writeHtml(route: string, title: string, description: string) {
  const html = template
    .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace(
      "</head>",
      `<meta name="description" content="${description}" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
</head>`,
    );
  const dir = path.join(distDir, route);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
}

// blog index
writeHtml("/blog", "Blog", "Articles and updates.");

// posts
for (const post of blogPosts) {
  writeHtml(`/blog/${post.slug}`, post.title, post.description);
}

// sitemap
const urls = [
  "https://staavlo.example/",
  "https://staavlo.example/people",
  "https://staavlo.example/business",
  "https://staavlo.example/changelog",
  "https://staavlo.example/blog",
  ...blogPosts.map((p) => `https://staavlo.example/blog/${p.slug}`),
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\\n")}
</urlset>
`;
fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemap);
console.log("Prerendered blog pages and sitemap.");