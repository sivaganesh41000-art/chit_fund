// Renders the app icon (ring of members around the pot) to the PNG sizes Android needs.
// Run: npm run icons
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const OUT = new URL("../public/icons/", import.meta.url);

/** @param {{ size: number, padding: number, rounded: boolean }} opts */
function iconSvg({ size, padding, rounded }) {
  const c = size / 2;
  const scale = (size - padding * 2) / 512;
  const ringR = 150 * scale;
  const dotR = 26 * scale;
  const potR = 64 * scale;
  const dots = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    return `<circle cx="${c + Math.cos(a) * ringR}" cy="${c + Math.sin(a) * ringR}" r="${dotR}" fill="#fff" opacity="${i === 0 ? 1 : 0.85}"/>`;
  }).join("");
  const radius = rounded ? size * 0.22 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#6366f1"/>
      <stop offset="50%" stop-color="#8b5cf6"/>
      <stop offset="100%" stop-color="#ec4899"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.3" cy="0.2" r="0.8">
      <stop offset="0%" stop-color="#fff" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#glow)"/>
  ${dots}
  <circle cx="${c}" cy="${c}" r="${potR}" fill="#fff"/>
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
