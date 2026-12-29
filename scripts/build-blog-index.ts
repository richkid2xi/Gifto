import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const contentDir = path.resolve("content/blog");
const outDir = path.resolve("src/generated");
const outFile = path.join(outDir, "blogIndex.ts");

type BlogPost = {
  slug: string;
  title: string;
  description: string;
  date: string;
  category: string;
  readTime: number;
  content: string;
};

const files = fs.readdirSync(contentDir).filter((f) => f.endsWith(".md"));
const posts: BlogPost[] = files.map((file) => {
  const raw = fs.readFileSync(path.join(contentDir, file), "utf8");
  const { data, content } = matter(raw);
  const words = content.trim().split(/\\s+/).length;
  const readTime = Math.max(1, Math.ceil(words / 200));
  return {
    slug: String(data.slug),
    title: String(data.title),
    description: String(data.description),
    date: String(data.date),
    category: String(data.category),
    readTime,
    content,
  };
});

posts.sort((a, b) => (a.date < b.date ? 1 : -1));

fs.mkdirSync(outDir, { recursive: true });
const ts = `export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  date: string;
  category: string;
  readTime: number;
  content: string;
};

export const blogPosts: BlogPost[] = ${JSON.stringify(posts, null, 2)};
`;
fs.writeFileSync(outFile, ts);
console.log(`Generated ${posts.length} blog posts.`);