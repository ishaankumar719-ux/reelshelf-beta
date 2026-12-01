// Picks a spine colour from a cover's pixels. Pure (tested in scripts/test-shelves-round6.mjs).
export type SpineColor = { bg: string; fg: string };

function toHex(r: number, g: number, b: number) {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Most common tone, preferring pixels that are neither near-black, near-white nor grey. */
export function pickSpineColor(rgba: Uint8Array, width: number, height: number): SpineColor | null {
  const bins = new Map<number, { n: number; r: number; g: number; b: number; w: number }>();
  const step = Math.max(1, Math.floor((width * height) / 2500));
  for (let p = 0; p < width * height; p += step) {
    const i = p * 4;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const light = (max + min) / 510;
    const sat = max === 0 ? 0 : (max - min) / max;
    // weight: colourful mid-tones count most, but dark/plain covers still get a colour
    const weight = 0.25 + sat * 1.5 * (1 - Math.abs(light - 0.5) * 1.4);
    if (weight <= 0) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0, w: 0 };
    bin.n += 1; bin.r += r; bin.g += g; bin.b += b; bin.w += weight;
    bins.set(key, bin);
  }
  let best: { n: number; r: number; g: number; b: number; w: number } | null = null;
  for (const bin of bins.values()) if (!best || bin.w > best.w) best = bin;
  if (!best) return null;
  let r = best.r / best.n, g = best.g / best.n, b = best.b / best.n;
  // keep spines in a printable range so titles stay readable
  const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
  const target = Math.max(0.1, Math.min(0.85, l));
  if (l > 0.004) { const k = target / l; r *= k; g *= k; b *= k; }
  else { r = g = b = target * 255; } // an all-black cover: a near-black cloth, not pure black
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return { bg: toHex(r, g, b), fg: lum > 0.55 ? '#1c1612' : '#f3efe6' };
}

