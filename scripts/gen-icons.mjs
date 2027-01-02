import sharp from "sharp";
import { mkdirSync } from "fs";

const publicDir = "public";
mkdirSync(publicDir, { recursive: true });

const svgIcon = (size) => `
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#0D0E0E"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.35}" fill="#C7F464"/>
  <g transform="translate(${size * 0.25},${size * 0.35}) scale(${size / 32})" fill="none" stroke="#0D0E0E" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">
    <rect x="7" y="12" width="18" height="13" rx="2"/>
    <path d="M16 12v13M7 16h18M16 12h-3.5a2.5 2.5 0 1 1 2.5-2.5V12Zm0 0h3.5a2.5 2.5 0 1 0-2.5-2.5V12Z"/>
  </g>
</svg>`;

const svgMaskable = (size) => `
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#0D0E0E"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.28}" fill="#C7F464"/>
  <g transform="translate(${size * 0.31},${size * 0.39}) scale(${(size / 32) * 0.75})" fill="none" stroke="#0D0E0E" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">
    <rect x="7" y="12" width="18" height="13" rx="2"/>
    <path d="M16 12v13M7 16h18M16 12h-3.5a2.5 2.5 0 1 1 2.5-2.5V12Zm0 0h3.5a2.5 2.5 0 1 0-2.5-2.5V12Z"/>
  </g>
</svg>`;

async function main() {
  const files = [
    ["icon-192", 192, svgIcon(192)],
    ["icon-512", 512, svgIcon(512)],
    ["apple-touch-icon", 180, svgIcon(180)],
    ["icon-maskable-512", 512, svgMaskable(512)],
  ];
  for (const [name, size, svg] of files) {
    await sharp(Buffer.from(svg)).png().toFile(`${publicDir}/${name}.png`);
    console.log(name + " done");
  }
  const ogSvg = `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
    <rect width="1200" height="630" fill="#0D0E0E"/>
    <circle cx="600" cy="260" r="110" fill="#C7F464"/>
    <g transform="translate(552,212) scale(3)" fill="none" stroke="#0D0E0E" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6">
      <rect x="7" y="12" width="18" height="13" rx="2"/>
      <path d="M16 12v13M7 16h18M16 12h-3.5a2.5 2.5 0 1 1 2.5-2.5V12Zm0 0h3.5a2.5 2.5 0 1 0-2.5-2.5V12Z"/>
    </g>
    <text x="600" y="480" font-family="Arial, sans-serif" font-size="72" font-weight="700" fill="#F7F7F3" text-anchor="middle">Staavlo</text>
    <text x="600" y="545" font-family="Arial, sans-serif" font-size="32" fill="#C7F464" text-anchor="middle">Send crypto by link — claim to Mobile Money</text>
  </svg>`;
  await sharp(Buffer.from(ogSvg)).png().toFile(`${publicDir}/og-image.png`);
  console.log("og done");
  for (const f of [
    "icon-192.png",
    "icon-512.png",
    "apple-touch-icon.png",
    "icon-maskable-512.png",
    "og-image.png",
  ]) {
    const m = await sharp(`${publicDir}/${f}`).metadata();
    console.log(f, m.width + "x" + m.height, m.format);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
