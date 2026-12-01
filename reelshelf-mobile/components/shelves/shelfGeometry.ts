// Where each title stands on a shelf: spine, cover facing out, or two books lying flat.
// Pure functions (tested in scripts/test-shelves-round6.mjs).
import type { ShelfItem } from '@/lib/supabase/shelves';
import { hash, kindOf, shelfSize } from './shelfSizes';

export const PAD_X = 10;
const GAP = 2;
const FACE_MARGIN = 6;
const TOP_GAP = 14;

export const rowHeight = (k: number) => Math.round(132 * k) + TOP_GAP;

/** How a title stands on the shelf. Arrange mode (`plain`) stands everything as a spine. */
export type UnitKind = 'spine' | 'face' | 'stack';
export type Unit = { kind: UnitKind; idx: number[]; left: number; width: number };
export type Geo = { units: Unit[]; unitOf: number[]; lefts: number[]; widths: number[]; width: number };

export function unitKindAt(items: ShelfItem[], i: number, plain: boolean): UnitKind {
  if (plain) return 'spine';
  const it = items[i];
  // A cover faces out at the start of a shelf and every so often after; the prototype's rhythm.
  if (it.poster && (i === 0 || (i % 7 === 0 && hash(it.key) % 3 !== 0))) return 'face';
  // Now and then two books lie flat on top of each other.
  const next = items[i + 1];
  if (i % 11 === 5 && next && kindOf(it.mediaType) === 'book' && kindOf(next.mediaType) === 'book') return 'stack';
  return 'spine';
}

export function layout(items: ShelfItem[], density: number, plain = false): Geo {
  const units: Unit[] = [];
  const unitOf: number[] = new Array(items.length);
  const lefts: number[] = new Array(items.length);
  const widths: number[] = new Array(items.length);
  let x = PAD_X;
  let i = 0;
  while (i < items.length) {
    const kind = unitKindAt(items, i, plain);
    const s = shelfSize(items[i], density);
    let unit: Unit;
    if (kind === 'face') {
      unit = { kind, idx: [i], left: x + FACE_MARGIN, width: s.faceW };
      x += s.faceW + FACE_MARGIN * 2 + GAP;
    } else if (kind === 'stack') {
      const w = Math.max(s.h, shelfSize(items[i + 1], density).h);
      unit = { kind, idx: [i, i + 1], left: x + FACE_MARGIN, width: w };
      x += w + FACE_MARGIN * 2 + GAP;
    } else {
      unit = { kind, idx: [i], left: x, width: s.spineW };
      x += s.spineW + GAP;
    }
    for (const j of unit.idx) {
      unitOf[j] = units.length;
      lefts[j] = unit.left;
      widths[j] = unit.width;
    }
    units.push(unit);
    i += unit.idx.length;
  }
  return { units, unitOf, lefts, widths, width: x - GAP + PAD_X };
}
/** First unit whose right edge is past x. */
export function firstUnitAfter(geo: Geo, x: number) {
  let lo = 0;
  let hi = geo.units.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (geo.units[mid].left + geo.units[mid].width < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
