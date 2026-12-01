// Sizes for titles on the shelf and in 3D (prototype values). Pure: no React, so it can be tested in Node.
import type { ShelfItem, ShelfMediaType } from '@/lib/supabase/shelves';

export type Kind = 'film' | 'tv' | 'book';

export function kindOf(t: ShelfMediaType): Kind {
  return t === 'tv' ? 'tv' : t === 'book' ? 'book' : 'film';
}

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Book depth from its page count (prototype: 14 + pages × 0.058). Without a page count the
 *  shelf varies it a little per title so a row of books doesn't look machine-cut. */
export function bookDepth(pages: number | null, seed: string) {
  if (pages) return Math.round(14 + pages * 0.058);
  return 24 + (hash(seed) % 24); // roughly 170–700 pages' worth
}

/** Size of the title in 3D, in points at scale 1 (prototype values). */
export function objectSize(kind: Kind, pages: number | null, seed: string) {
  if (kind === 'book') return { w: 200, h: 300, d: bookDepth(pages, seed) };
  if (kind === 'tv') return { w: 204, h: 286, d: 40 };
  return { w: 196, h: 278, d: 20 };
}

/** Sizes on the shelf at density k (prototype: 118 / 112 / 108 tall; spine = depth × 0.62, 20–32 wide). */
export function shelfSize(item: ShelfItem, k: number) {
  const kind = kindOf(item.mediaType);
  const o = objectSize(kind, null, item.key);
  const h = Math.round((kind === 'book' ? 118 : kind === 'tv' ? 112 : 108) * k);
  const spineW = Math.round(Math.max(20, Math.min(32, o.d * 0.62)) * k);
  const faceW = Math.round(h * (o.w / o.h));
  return { kind, h, spineW, faceW };
}
