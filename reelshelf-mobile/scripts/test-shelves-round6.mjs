// Checks for Shelves Round 6 (iPhone): the 3D maths behind the pulled-out title, the shelf
// layout, and the cover-colour picker. Run: node -r sucrase/register/ts scripts/test-shelves-round6.mjs
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const math = require('../components/shelves/spinMath.ts');
const geo = require('../components/shelves/shelfGeometry.ts');
const sizes = require('../components/shelves/shelfSizes.ts');
const { pickSpineColor } = require('../lib/shelves/spinePick.ts');
const jpeg = require('jpeg-js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

/* ── independent reference: apply the CSS transform list to a point, step by step ── */
const rad = (d) => (d * Math.PI) / 180;
const rx = (p, d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]]; };
const ry = (p, d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]]; };
const tr = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
const sc2 = (p, s) => [p[0] * s, p[1] * s, p[2]];
// CSS applies the right-most function first.
function cssPoint(face, w, h, d, x, ty, tilt, angle, s, p) {
  let q = p;
  if (face === 'front') q = tr(q, 0, 0, d / 2);
  if (face === 'back') q = ry(tr(q, 0, 0, d / 2), 180);
  if (face === 'spine') q = ry(tr(q, 0, 0, w / 2), -90);
  if (face === 'edge') q = ry(tr(q, 0, 0, w / 2), 90);
  if (face === 'top') q = rx(tr(q, 0, 0, h / 2), 90);
  if (face === 'bottom') q = rx(tr(q, 0, 0, h / 2), -90);
  q = sc2(q, s); q = ry(q, angle); q = rx(q, tilt); q = tr(q, x, ty, 0);
  return q;
}
const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

test('every face matrix matches the CSS transform chain from the prototype', () => {
  const faces = ['front', 'back', 'spine', 'edge', 'top', 'bottom'];
  const cases = [[200, 300, 54, 0, 0, -6, 0, 1], [196, 278, 20, 12, 40, 0, -90, 0.5], [204, 286, 40, -80, 60, 17, 233, 0.45], [200, 300, 30, 5, -3, -24, 1080 + 45, 1.32]];
  for (const [w, h, d, x, ty, tilt, angle, s] of cases) {
    for (const face of faces) {
      const m = math.faceMatrix(face, w, h, d, x, ty, tilt, angle, s);
      for (const p of [[0, 0, 0], [10, -20, 0], [-33, 41, 0]]) {
        const a = apply(m, p), b = cssPoint(face, w, h, d, x, ty, tilt, angle, s, p);
        a.forEach((v, i) => near(v, b[i], 1e-6));
      }
    }
  }
});

test('the face towards you is the front at 0°, spine at 90°, back at 180°, page edge at 270°', () => {
  const expect = { 0: 'front', 90: 'spine', 180: 'back', 270: 'edge', '-90': 'edge', 360: 'front' };
  for (const [ang, face] of Object.entries(expect)) {
    const z = math.facingZ(face, 0, Number(ang));
    near(z, 1, 1e-9);
  }
  assert.ok(math.facingZ('back', 0, 0) < 0);
  assert.ok(math.facingZ('spine', 0, 0) <= 1e-9);
});

test('the resting tilt (−6°) shows a sliver of the top edge, never the bottom', () => {
  assert.ok(math.facingZ('top', -6, 0) > 0);
  assert.ok(math.facingZ('bottom', -6, 0) < 0);
});

test('the pull-out starts edge-on (−90°): only a side faces you, the cover does not', () => {
  near(math.facingZ('edge', 0, -90), 1, 1e-9);
  assert.ok(Math.abs(math.facingZ('front', 0, -90)) < 1e-9);
});

test('the face matrix carries its own perspective (React Native drops a matrix that shares the list)', () => {
  const m = math.projectedFaceMatrix('front', 200, 300, 50, 0, 0, 0, 0, 1, 1100);
  // a point on the front face, 25pt towards you, is drawn larger: w' = 1 - z/p
  const z = 25, wcomp = m[3] * 0 + m[7] * 0 + m[11] * 0 + m[15];
  near(wcomp, 1 - z / 1100, 1e-9);
  near(m[11], -1 / 1100, 1e-12);
});

/* ── shelf layout ── */
const kinds = ['movie', 'tv', 'book'];
function fakeShelf(n, withPosters = true, only = null) {
  return Array.from({ length: n }, (_, i) => ({
    key: `k${i}`, mediaId: `${i}`, mediaType: only ?? kinds[(i * 7) % 3], routeId: `film-${i}`, title: `Title ${i}`,
    poster: withPosters && i % 5 !== 3 ? `https://image.tmdb.org/t/p/w500/p${i}.jpg` : null, year: '2001', creator: null, note: null, rank: null,
  }));
}

test('titles never overlap and every title has a place, at every density', () => {
  for (const density of [0.85, 1, 1.15, 1.3]) {
    const items = fakeShelf(150);
    const g = geo.layout(items, density);
    assert.equal(g.unitOf.length, items.length);
    for (let i = 0; i < items.length; i++) assert.ok(g.units[g.unitOf[i]].idx.includes(i));
    for (let u = 1; u < g.units.length; u++) {
      const a = g.units[u - 1], b = g.units[u];
      assert.ok(b.left >= a.left + a.width, `unit ${u} overlaps`);
    }
    const last = g.units[g.units.length - 1];
    assert.ok(g.width >= last.left + last.width);
  }
});

test('covers only face out when there is a cover; flat stacks are always two books', () => {
  const items = fakeShelf(300);
  const g = geo.layout(items, 1);
  for (const u of g.units) {
    if (u.kind === 'face') assert.ok(items[u.idx[0]].poster);
    if (u.kind === 'stack') {
      assert.equal(u.idx.length, 2);
      u.idx.forEach((i) => assert.equal(items[i].mediaType, 'book'));
    }
  }
  assert.ok(g.units.some((u) => u.kind === 'face'));
  // a reading list (all books) gets the occasional flat stack
  const books = geo.layout(fakeShelf(60, true, 'book'), 1);
  assert.ok(books.units.some((u) => u.kind === 'stack'));
});

test('Arrange mode stands every title as its own spine (so drag-to-arrange still works)', () => {
  const items = fakeShelf(80);
  const g = geo.layout(items, 1, true);
  assert.equal(g.units.length, items.length);
  assert.ok(g.units.every((u) => u.kind === 'spine' && u.idx.length === 1));
});

test('film cases are slimmer than TV box sets; spines stay 20–32pt at density 1', () => {
  const film = sizes.shelfSize({ key: 'a', mediaType: 'movie' }, 1);
  const tv = sizes.shelfSize({ key: 'b', mediaType: 'tv' }, 1);
  assert.ok(film.spineW < tv.spineW);
  for (let i = 0; i < 200; i++) {
    const s = sizes.shelfSize({ key: `b${i}`, mediaType: 'book' }, 1);
    assert.ok(s.spineW >= 20 && s.spineW <= 32);
  }
  assert.equal(sizes.objectSize('book', 688, 'x').d, Math.round(14 + 688 * 0.058));
});

test('finding the first title on screen is right for 1,000 titles, and the layout is fast', () => {
  const items = fakeShelf(1000);
  const t0 = performance.now();
  const g = geo.layout(items, 1);
  const ms = performance.now() - t0;
  assert.ok(ms < 50, `layout took ${ms.toFixed(1)}ms`);
  for (const x of [0, 500, 12345, g.width - 10]) {
    const u = geo.firstUnitAfter(g, x);
    if (u > 0) assert.ok(g.units[u - 1].left + g.units[u - 1].width < x);
    if (u < g.units.length) assert.ok(g.units[u].left + g.units[u].width >= x);
  }
});

/* ── spine colours from covers ── */
function image(w, h, fill) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fill(x, y);
    const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test('a mostly orange cover with white type gets an orange spine with light text', () => {
  const img = image(92, 138, (x, y) => (y % 10 < 2 ? [250, 250, 250] : [226, 88, 42]));
  const c = pickSpineColor(img.data, img.width, img.height);
  const [r, g, b] = rgb(c.bg);
  assert.ok(r > g && g > b && r > 150, c.bg);
  assert.equal(c.fg, '#f3efe6'); // orange at this lightness reads better with light text
});

test('a pale cover gets dark text; a black cover still gets a usable dark spine', () => {
  const pale = pickSpineColor(image(40, 60, () => [233, 225, 196]).data, 40, 60);
  assert.equal(pale.fg, '#1c1612');
  const black = pickSpineColor(image(40, 60, () => [0, 0, 0]).data, 40, 60);
  assert.ok(black && black.bg !== '#000000');
  assert.equal(black.fg, '#f3efe6');
});

test('works on a real JPEG round trip (the same decoder the app uses)', () => {
  const img = image(92, 138, (x) => (x < 60 ? [40, 90, 60] : [230, 220, 200]));
  const encoded = jpeg.encode({ ...img, data: Buffer.from(img.data) }, 80).data;
  const decoded = jpeg.decode(new Uint8Array(encoded), { useTArray: true, formatAsRGBA: true });
  const c = pickSpineColor(decoded.data, decoded.width, decoded.height);
  const [r, g, b] = rgb(c.bg);
  assert.ok(g > r && g > b, `expected green, got ${c.bg}`);
});

console.log(`\n${passed} passed`);
