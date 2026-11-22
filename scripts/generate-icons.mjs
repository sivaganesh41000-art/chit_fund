// Renders the app icon (a white "C" on navy) to the PNG sizes Android needs.
// Run: npm run icons
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const OUT = new URL("../public/icons/", import.meta.url);

/** @param {{ size: number, padding: number, rounded: boolean }} opts */
function iconSvg({ size, padding, rounded }) {
  const c = size / 2;
  const scale = (size - padding * 2) / 512;
  const r = 170 * scale;
  const k = Math.SQRT1_2 * r;
  const radius = rounded ? size * 0.22 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="#0f2a5c"/>
  <path d="M ${c + k} ${c - k} A ${r} ${r} 0 1 0 ${c + k} ${c + k}" fill="none" stroke="#fff" stroke-width="${84 * scale}" stroke-linecap="round"/>
</svg>`;
}

const targets = [
  { file: "icon-192.png", size: 192, padding: 24, rounded: true },
  { file: "icon-512.png", size: 512, padding: 64, rounded: true },
  // Maskable icons get cropped to a circle/squircle by Android, so keep art inside the safe zone.
  { file: "maskable-512.png", size: 512, padding: 110, rounded: false },
  { file: "apple-touch-icon.png", size: 180, padding: 22, rounded: false },
];

await mkdir(OUT, { recursive: true });
for (const t of targets) {
  await sharp(Buffer.from(iconSvg(t))).png().toFile(fileURLToPath(new URL(t.file, OUT)));
  console.log("✓", t.file);
}
