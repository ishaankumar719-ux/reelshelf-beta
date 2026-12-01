// 3D maths for the pulled-out title. React Native has no `translateZ` and no
// `transform-style: preserve-3d`, so the prototype's CSS box (a parent turned in 3D with
// six faces inside it) is rebuilt as six sibling faces, each given the full matrix the
// browser would have computed for it:
//   object = translate(x, ty) · rotateX(tilt) · rotateY(angle) · scale(s, s, 1)
//   face   = object · faceLocal       (e.g. front = translateZ(depth / 2))
// Matrices are column-major, the same layout as CSS matrix3d and RN's `matrix` transform.
// Every function here is a worklet so it runs on the UI thread with the gestures.
//
// React Native's renderer only honours a `matrix` transform when it is the ONLY item in the
// transform list (react-native conversions.h), so the perspective is folded into the matrix
// here rather than passed as a separate `{ perspective }`.

export type M4 = number[];
export type FaceName = 'front' | 'back' | 'spine' | 'edge' | 'top' | 'bottom';

export function mul(a: M4, b: M4): M4 {
  'worklet';
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k];
      r[c * 4 + row] = s;
    }
  }
  return r;
}

export function translate(x: number, y: number, z: number): M4 {
  'worklet';
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

export function rotateX(deg: number): M4 {
  'worklet';
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}

export function rotateY(deg: number): M4 {
  'worklet';
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}

/** CSS `scale(s)`: x and y only, depth untouched (as in the prototype). */
export function scale2d(s: number): M4 {
  'worklet';
  return [s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** The face's own placement on the box, before the box itself is moved. */
export function faceLocal(face: FaceName, w: number, h: number, d: number): M4 {
  'worklet';
  switch (face) {
    case 'front': return translate(0, 0, d / 2);
    case 'back': return mul(rotateY(180), translate(0, 0, d / 2));
    case 'spine': return mul(rotateY(-90), translate(0, 0, w / 2));
    case 'edge': return mul(rotateY(90), translate(0, 0, w / 2));
    case 'top': return mul(rotateX(90), translate(0, 0, h / 2));
    default: return mul(rotateX(-90), translate(0, 0, h / 2));
  }
}

/** Which way each face points before the box turns. */
export function faceNormal(face: FaceName): [number, number, number] {
  'worklet';
  switch (face) {
    case 'front': return [0, 0, 1];
    case 'back': return [0, 0, -1];
    case 'spine': return [-1, 0, 0];
    case 'edge': return [1, 0, 0];
    case 'top': return [0, -1, 0];
    default: return [0, 1, 0];
  }
}

/** z of a face's normal after the box's tilt and turn: above 0 means it faces the viewer. */
export function facingZ(face: FaceName, tilt: number, angle: number): number {
  'worklet';
  const n = faceNormal(face);
  const r = mul(rotateX(tilt), rotateY(angle));
  return r[2] * n[0] + r[6] * n[1] + r[10] * n[2];
}

/** CSS `perspective(p)` as a matrix. */
export function perspective(p: number): M4 {
  'worklet';
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / p, 0, 0, 0, 1];
}

export function faceMatrix(face: FaceName, w: number, h: number, d: number, x: number, ty: number, tilt: number, angle: number, s: number): M4 {
  'worklet';
  const obj = mul(mul(mul(translate(x, ty, 0), rotateX(tilt)), rotateY(angle)), scale2d(s));
  return mul(obj, faceLocal(face, w, h, d));
}

/** Everything React Native needs for one face, as a single matrix: perspective · object · face. */
export function projectedFaceMatrix(face: FaceName, w: number, h: number, d: number, x: number, ty: number, tilt: number, angle: number, s: number, p: number): M4 {
  'worklet';
  return mul(perspective(p), faceMatrix(face, w, h, d, x, ty, tilt, angle, s));
}
