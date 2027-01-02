import sharp from "sharp";
import { mkdirSync } from "fs";

const publicDir = "public";
mkdirSync(publicDir, { recursive: true });

const BG = "#0B1A16";
const MARK_FILL = "#FFFFFF";
const MARK_ACCENT = "#33CF96";

// Staavlo diamond mark, viewBox 338 265 924 1069.
function markGroup(size, scaleRatio) {
  const s = (size * scaleRatio) / 1069;
  const tx = size / 2 - (338 + 924 / 2) * s;
  const ty = size / 2 - (265 + 1069 / 2) * s;
  return `<g transform="translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${s.toFixed(4)})">
    <g fill="${MARK_FILL}">
      <path d="M672 389L757 303C806 254 882 254 932 303L1226 596C1272 643 1272 724 1226 770C1178 818 1101 818 1053 770Z"/>
      <path d="M928 1211L842 1297C794 1345 716 1345 667 1297L375 1004C327 955 327 878 375 829C423 783 499 783 547 830Z"/>
    </g>
    <path fill="${MARK_ACCENT}" d="M617 443L1070 896C1116 942 1116 1024 1070 1070L983 1157L531 704C482 655 482 577 531 529Z"/>
  </g>`;
}

const iconSvg = (size, ratio = 0.58) => `
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="${BG}"/>
  ${markGroup(size, ratio)}
</svg>`;

const roundedIconSvg = (size, ratio = 0.58) => `
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" rx="${size * 0.22}" fill="${BG}"/>
  ${markGroup(size, ratio)}
</svg>`;

async function main() {
  const files = [
    ["icon-192", 192, roundedIconSvg(192)],
    ["icon-512", 512, roundedIconSvg(512)],
    ["apple-touch-icon", 180, iconSvg(180, 0.6)],
    // Maskable: full-bleed background, mark kept inside the 80% safe zone.
    ["icon-maskable-512", 512, iconSvg(512, 0.48)],
  ];
  for (const [name, _size, svg] of files) {
    await sharp(Buffer.from(svg)).png().toFile(`${publicDir}/${name}.png`);
    console.log(name + " done");
  }
  for (const f of ["icon-192.png", "icon-512.png", "apple-touch-icon.png", "icon-maskable-512.png"]) {
    const m = await sharp(`${publicDir}/${f}`).metadata();
    console.log(f, m.width + "x" + m.height, m.format);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
