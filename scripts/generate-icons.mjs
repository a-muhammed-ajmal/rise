/**
 * RISE derived icon pipeline.
 *
 *   node scripts/generate-icons.mjs
 *
 * Every other app/PWA icon is a supplied brand asset copied in verbatim from
 * the RISE logo package — do not regenerate those here. Three are derived:
 *
 * - The two maskable PWA tiles, because Android crops a maskable icon to a
 *   circle or squircle and a transparent source would lose its ground. The mark
 *   is placed on a white plate at 62% (inside the maskable safe zone); white is
 *   used because both the navy leaves and the golden leaf read against it.
 * - The notification badge, because Android paints only the shape of it (the
 *   status-bar silhouette): any opaque icon there becomes a plain white square.
 *
 * Source of truth: public/icon-1024.png (supplied RISE-logo-1024x1024.png), and
 * public/rise-logo.svg for the badge.
 * Outputs:
 *
 *   public/icon-maskable-192.png   192  white plate, mark at 62%
 *   public/icon-maskable-512.png   512  white plate, mark at 62%
 *   public/badge-96.png             96  white mark on transparent
 */
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "public", "icon-1024.png");

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const SAFE_ZONE = 0.62;

/** The supplied PNGs carry their own clear space; trim to the true bounding
 *  box first so the safe-zone percentage is measured against the mark. */
const mark = await sharp(SRC)
  .ensureAlpha()
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 10 })
  .png()
  .toBuffer();

/** Square white plate with the mark centered at `scale` of the plate size. */
async function plate(size, scale, outPath) {
  const inner = Math.round(size * scale);
  const resized = await sharp(mark)
    .resize(inner, inner, { fit: "inside" })
    .png()
    .toBuffer();
  const meta = await sharp(resized).metadata();

  await sharp({
    create: { width: size, height: size, channels: 4, background: WHITE },
  })
    .composite([
      {
        input: resized,
        left: Math.round((size - meta.width) / 2),
        top: Math.round((size - meta.height) / 2),
      },
    ])
    .png()
    .toFile(outPath);
  console.log(`✓ ${path.relative(root, outPath)} (${size}x${size})`);
}

await plate(192, SAFE_ZONE, path.join(root, "public", "icon-maskable-192.png"));
await plate(512, SAFE_ZONE, path.join(root, "public", "icon-maskable-512.png"));

/** The three leaves in solid white, 4px clear space, no background. */
async function badge(size, outPath) {
  const svg = await readFile(path.join(root, "public", "rise-logo.svg"), "utf8");
  const white = svg.replace(/fill="#[0-9A-Fa-f]{6}"/g, 'fill="#FFFFFF"');
  const clear = { r: 255, g: 255, b: 255, alpha: 0 };
  await sharp(Buffer.from(white), { density: 72 })
    .trim({ background: clear, threshold: 1 })
    .resize(size - 8, size - 8, { fit: "contain", background: clear })
    .extend({ top: 4, bottom: 4, left: 4, right: 4, background: clear })
    .png()
    .toFile(outPath);
  console.log(`✓ ${path.relative(root, outPath)} (${size}x${size})`);
}

await badge(96, path.join(root, "public", "badge-96.png"));

console.log("Done.");
