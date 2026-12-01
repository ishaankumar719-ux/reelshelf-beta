// Spine colours taken from each title's own cover, so a shelf of real titles looks like the
// Round 5 prototype (solid cloth-coloured spines) without anyone picking colours by hand.
//
// How: fetch the smallest poster size (TMDB w92, a few KB), decode it in JS with jpeg-js,
// and pick the most common reasonably-coloured tone. Pure JS — no native module, so it
// needs nothing beyond the existing binary. Results are cached in memory and on device;
// until a colour is ready (or if the image isn't a JPEG), a stable colour from a muted
// book-cloth palette is used instead.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decode } from 'jpeg-js';

import { pickSpineColor, type SpineColor } from './spinePick';

export type { SpineColor };

const STORE_KEY = 'reelshelf.shelves.spineColors.v1';
const MAX_STORED = 600;
const CONCURRENCY = 3;

// Muted cloth colours (sampled from the prototype's hand-picked spines).
const PALETTE: SpineColor[] = [
  { bg: '#1b1d22', fg: '#e8e6df' }, { bg: '#e7d7c3', fg: '#2b2420' }, { bg: '#9fc2d6', fg: '#13202a' },
  { bg: '#e2582a', fg: '#fdf1ea' }, { bg: '#2f5a4a', fg: '#efe9d6' }, { bg: '#6e746f', fg: '#f3f3ee' },
  { bg: '#79b35a', fg: '#101010' }, { bg: '#0e1a33', fg: '#a9cdf5' }, { bg: '#cfc7a0', fg: '#2a2a22' },
  { bg: '#c47a2c', fg: '#1d1208' }, { bg: '#d9cfb8', fg: '#3b2f22' }, { bg: '#3f6f86', fg: '#eef4f6' },
  { bg: '#2f4a2a', fg: '#f1e6a8' }, { bg: '#3fb7c6', fg: '#24170a' }, { bg: '#a63a2b', fg: '#f6ead8' },
  { bg: '#e9e1c4', fg: '#33502a' },
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function fallbackSpineColor(seed: string): SpineColor {
  return PALETTE[hash(seed) % PALETTE.length];
}

const memory = new Map<string, SpineColor>();
const listeners = new Map<string, Set<(c: SpineColor) => void>>();
const queue: string[] = [];
const queued = new Set<string>();
let running = 0;
let loaded = false;
let loading: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function loadStore(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (!loading) {
    loading = AsyncStorage.getItem(STORE_KEY)
      .then((raw) => {
        if (!raw) return;
        const obj = JSON.parse(raw) as Record<string, SpineColor>;
        for (const [k, v] of Object.entries(obj)) if (!memory.has(k)) memory.set(k, v);
      })
      .catch(() => {})
      .finally(() => { loaded = true; });
  }
  return loading;
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const entries = [...memory.entries()].slice(-MAX_STORED);
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(entries))).catch(() => {});
  }, 1500);
}

function smallPoster(url: string) {
  return url.replace(/\/t\/p\/(w\d+|original)\//, '/t/p/w92/');
}

async function extract(url: string): Promise<SpineColor | null> {
  const res = await fetch(smallPoster(url));
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null; // not a JPEG
  const img = decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 2, maxMemoryUsageInMB: 16 });
  return pickSpineColor(img.data, img.width, img.height);
}

function pump() {
  while (running < CONCURRENCY && queue.length) {
    const url = queue.shift()!;
    running += 1;
    extract(url)
      .then((c) => {
        if (!c) return;
        memory.set(url, c);
        scheduleSave();
        listeners.get(url)?.forEach((l) => l(c));
      })
      .catch(() => {})
      .finally(() => {
        running -= 1;
        queued.delete(url);
        pump();
      });
  }
}

export function getSpineColor(poster: string | null): SpineColor | null {
  return poster ? memory.get(poster) ?? null : null;
}

/** Subscribe to a poster's colour; starts extraction if needed. Returns an unsubscribe. */
export function watchSpineColor(poster: string | null, cb: (c: SpineColor) => void): () => void {
  if (!poster) return () => {};
  let set = listeners.get(poster);
  if (!set) { set = new Set(); listeners.set(poster, set); }
  set.add(cb);
  loadStore().then(() => {
    const hit = memory.get(poster);
    if (hit) { cb(hit); return; }
    if (!queued.has(poster)) { queued.add(poster); queue.push(poster); pump(); }
  });
  return () => { set?.delete(cb); };
}
