/**
 * SHOTRIC INTERNATIONAL — Sculpted Multi-Panel 3D Product Generator
 * ------------------------------------------------------------------
 * Builds anatomically contoured, multi-panel GLB models matching Shotric's
 * real product line (Boxing Gloves, MMA Gloves, Head Guards, Rash Guards,
 * Boxing Shorts, T-Shirts, Punching Bags).
 *
 * Every editable section is exported as its own named mesh with clean [0..1]
 * UVs, verified outward-facing normals, and pillowed seam edges.
 *
 * Run:  node scripts/generate-models.mjs
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/models');
fs.mkdirSync(OUT, { recursive: true });

/* ───────────────────────── math & sculpting helpers ───────────────────────── */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = (x, mu, sig) => Math.exp(-0.5 * ((x - mu) / sig) ** 2);

function superellipse(theta, rx, rz, n = 2.4) {
  const c = Math.cos(theta), s = Math.sin(theta);
  const p = 2 / n;
  return [Math.sign(c) * Math.pow(Math.abs(c), p) * rx, Math.sign(s) * Math.pow(Math.abs(s), p) * rz];
}

function flipWinding(g) {
  const idx = g.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t;
  }
  g.index.needsUpdate = true;
  return g;
}

/** Smooth normals welded by 3D position (continuous across UV seams). */
function smooth(g, creaseDeg = 82) {
  const cosMin = Math.cos((creaseDeg * Math.PI) / 180);
  const p = g.attributes.position;
  const idx = g.index.array;
  const faceN = new Float32Array((idx.length / 3) * 3);
  const byVert = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 4000)}_${Math.round(p.getY(i) * 4000)}_${Math.round(p.getZ(i) * 4000)}`;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();

  for (let f = 0; f < idx.length; f += 3) {
    const fi = f / 3;
    const i0 = idx[f], i1 = idx[f + 1], i2 = idx[f + 2];
    A.fromBufferAttribute(p, i0); B.fromBufferAttribute(p, i1); C.fromBufferAttribute(p, i2);
    e1.subVectors(B, A); e2.subVectors(C, A); fn.crossVectors(e1, e2);
    faceN[fi * 3] = fn.x; faceN[fi * 3 + 1] = fn.y; faceN[fi * 3 + 2] = fn.z;
    for (const vi of [i0, i1, i2]) {
      const k = key(vi);
      let arr = byVert.get(k);
      if (!arr) { arr = []; byVert.set(k, arr); }
      arr.push(fi);
    }
  }

  const out = new Float32Array(p.count * 3);
  const ref = new Map();
  for (const [k, faces] of byVert) {
    const r = new THREE.Vector3();
    for (const fi of faces) { r.x += faceN[fi * 3]; r.y += faceN[fi * 3 + 1]; r.z += faceN[fi * 3 + 2]; }
    if (r.lengthSq() > 1e-16) r.normalize(); else r.set(0, 1, 0);
    ref.set(k, r);
  }
  const tmp = new THREE.Vector3(), acc = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const faces = byVert.get(k) || [];
    const r = ref.get(k);
    acc.set(0, 0, 0);
    for (const fi of faces) {
      tmp.set(faceN[fi * 3], faceN[fi * 3 + 1], faceN[fi * 3 + 2]);
      const len = tmp.length();
      if (len < 1e-12) continue;
      if (tmp.dot(r) / len >= cosMin) acc.add(tmp);
    }
    if (acc.lengthSq() < 1e-16) acc.copy(r); else acc.normalize();
    out[i * 3] = acc.x; out[i * 3 + 1] = acc.y; out[i * 3 + 2] = acc.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

/**
 * Guarantee outward-pointing normals: refFn(x, y, z) returns an outward direction vector.
 * Default: radial outward from the Y-axis [x, 0, z].
 */
function orientOutward(g, refFn = (x, _y, z) => [x, 0, z]) {
  smooth(g);
  const p = g.attributes.position, n = g.attributes.normal;
  let dot = 0;
  for (let i = 0; i < p.count; i++) {
    const d = refFn(p.getX(i), p.getY(i), p.getZ(i));
    dot += n.getX(i) * d[0] + n.getY(i) * d[1] + n.getZ(i) * d[2];
  }
  if (dot < 0) { flipWinding(g); smooth(g); }
  return g;
}

/**
 * Parametric loft surface: fn(u, v) -> [x, y, z] for u,v in [0..1].
 * Automatically verifies outward orientation BEFORE applying pillowed seam grooves!
 */
function loft(uSegs, vSegs, fn, opts = {}) {
  const { ref = (x, _y, z) => [x, 0, z], inward = false, pillow = 0, pillowU = false, pillowV = false } = opts;
  const cols = uSegs + 1, rows = vSegs + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  for (let j = 0; j < rows; j++) {
    const v = j / vSegs;
    for (let i = 0; i < cols; i++) {
      const u = i / uSegs;
      const idx = j * cols + i;
      const pt = fn(u, v);
      pos[idx * 3] = pt[0]; pos[idx * 3 + 1] = pt[1]; pos[idx * 3 + 2] = pt[2];
      uvs[idx * 2] = u; uvs[idx * 2 + 1] = v;
    }
  }
  const ind = [];
  for (let j = 0; j < vSegs; j++) {
    for (let i = 0; i < uSegs; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      ind.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(ind);
  orientOutward(g, (x, y, z) => {
    const d = ref(x, y, z);
    return inward ? [-d[0], -d[1], -d[2]] : d;
  });

  if (pillow !== 0) {
    const n = g.attributes.normal;
    for (let j = 0; j < rows; j++) {
      const v = j / vSegs;
      for (let i = 0; i < cols; i++) {
        const u = i / uSegs;
        const idx = j * cols + i;
        let w = 1;
        if (pillowU) w *= Math.sin(Math.PI * u) ** 0.42;
        if (pillowV) w *= Math.sin(Math.PI * v) ** 0.42;
        const off = pillow * (w - 1); // negative at seam edges => realistic sewn tuck!
        pos[idx * 3] += n.getX(idx) * off;
        pos[idx * 3 + 1] += n.getY(idx) * off;
        pos[idx * 3 + 2] += n.getZ(idx) * off;
      }
    }
    g.attributes.position.needsUpdate = true;
    smooth(g);
  }
  return g;
}

/**
 * Sweep a 2D cross-section along a 3D Catmull-Rom curve using Bishop parallel transport,
 * with verified outward radial normals and optional rounded dome caps.
 */
function sweep(pts, tSegs, aSegs, sectionFn, opts = {}) {
  const { capStart = false, capEnd = false, upHint = [0, 0, 1] } = opts;
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const N = tSegs;
  const P = [], T = [], U = [], V = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    P.push(curve.getPoint(t));
    T.push(curve.getTangent(t).normalize());
  }
  let u0 = new THREE.Vector3(...upHint);
  u0.addScaledVector(T[0], -u0.dot(T[0]));
  if (u0.lengthSq() < 1e-6) u0.set(1, 0, 0).addScaledVector(T[0], -T[0].x);
  u0.normalize();
  U.push(u0.clone());
  V.push(new THREE.Vector3().crossVectors(T[0], u0).normalize());
  for (let i = 1; i <= N; i++) {
    const prevU = U[i - 1].clone();
    const axis = new THREE.Vector3().crossVectors(T[i - 1], T[i]);
    if (axis.lengthSq() > 1e-10) {
      const ang = Math.acos(clamp(T[i - 1].dot(T[i]), -1, 1));
      prevU.applyAxisAngle(axis.normalize(), ang);
    }
    prevU.addScaledVector(T[i], -prevU.dot(T[i])).normalize();
    U.push(prevU);
    V.push(new THREE.Vector3().crossVectors(T[i], prevU).normalize());
  }

  const rings = [];
  const capRings = 6;
  if (capStart) {
    for (let k = capRings; k >= 1; k--) {
      const a = (k / capRings) * (Math.PI / 2);
      rings.push({ p: P[0].clone().addScaledVector(T[0], -Math.sin(a) * (opts.capStartLen ?? 0.08)), center: P[0], u: U[0], v: V[0], t: 0, scale: Math.cos(a), vCoord: 0.04 * (1 - k / capRings) });
    }
  }
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    rings.push({ p: P[i], center: P[i], u: U[i], v: V[i], t, scale: 1, vCoord: lerp(capStart ? 0.04 : 0, capEnd ? 0.96 : 1, t) });
  }
  if (capEnd) {
    for (let k = 1; k <= capRings; k++) {
      const a = (k / capRings) * (Math.PI / 2);
      rings.push({ p: P[N].clone().addScaledVector(T[N], Math.sin(a) * (opts.capEndLen ?? 0.09)), center: P[N], u: U[N], v: V[N], t: 1, scale: Math.cos(a), vCoord: 0.96 + 0.04 * (k / capRings) });
    }
  }

  const cols = aSegs + 1, rows = rings.length;
  const pos = new Float32Array(cols * rows * 3);
  const radDir = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  for (let j = 0; j < rows; j++) {
    const R = rings[j];
    for (let i = 0; i < cols; i++) {
      const u = i / aSegs;
      const th = u * TAU;
      const [lx, ly] = sectionFn(th, R.t);
      const sx = lx * R.scale, sy = ly * R.scale;
      const idx = j * cols + i;
      const px = R.p.x + R.u.x * sx + R.v.x * sy;
      const py = R.p.y + R.u.y * sx + R.v.y * sy;
      const pz = R.p.z + R.u.z * sx + R.v.z * sy;
      pos[idx * 3] = px; pos[idx * 3 + 1] = py; pos[idx * 3 + 2] = pz;
      radDir[idx * 3] = px - R.center.x; radDir[idx * 3 + 1] = py - R.center.y; radDir[idx * 3 + 2] = pz - R.center.z;
      uvs[idx * 2] = u; uvs[idx * 2 + 1] = R.vCoord;
    }
  }
  const ind = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < aSegs; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      ind.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(ind);
  smooth(g);
  const n = g.attributes.normal;
  let dot = 0;
  for (let i = 0; i < pos.length / 3; i++) {
    dot += n.getX(i) * radDir[i * 3] + n.getY(i) * radDir[i * 3 + 1] + n.getZ(i) * radDir[i * 3 + 2];
  }
  if (dot < 0) { flipWinding(g); smooth(g); }
  return g;
}

function splitByPred(g, pred) {
  const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, idx = g.index.array;
  const map = new Map(), pos = [], nor = [], uvs = [], ind = [];
  for (let i = 0; i < idx.length; i += 3) {
    const v = [idx[i], idx[i + 1], idx[i + 2]];
    const cx = (p.getX(v[0]) + p.getX(v[1]) + p.getX(v[2])) / 3;
    const cy = (p.getY(v[0]) + p.getY(v[1]) + p.getY(v[2])) / 3;
    const cz = (p.getZ(v[0]) + p.getZ(v[1]) + p.getZ(v[2])) / 3;
    const cu = (uv.getX(v[0]) + uv.getX(v[1]) + uv.getX(v[2])) / 3;
    const cv = (uv.getY(v[0]) + uv.getY(v[1]) + uv.getY(v[2])) / 3;
    if (!pred(cx, cy, cz, cu, cv)) continue;
    for (const vi of v) {
      if (!map.has(vi)) {
        map.set(vi, pos.length / 3);
        pos.push(p.getX(vi), p.getY(vi), p.getZ(vi));
        nor.push(nr.getX(vi), nr.getY(vi), nr.getZ(vi));
        uvs.push(uv.getX(vi), uv.getY(vi));
      }
      ind.push(map.get(vi));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(ind);
  return out;
}

function place(g, o = {}) {
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = o;
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  ));
  if (sx * sy * sz < 0) flipWinding(g);
  return smooth(g);
}

const merge = (list) => {
  const clean = list.filter(Boolean).map((g) => {
    const c = g.clone();
    if (!c.attributes.uv) c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2));
    return c;
  });
  return mergeGeometries(clean, false);
};

const mat = (color, o = {}) => ({ color, rough: 0.44, metal: 0, double: false, ...o });
const part = (name, geo, m) => ({ name, geo, mat: m });

/* ───────────────────────── 1. BOXING GLOVES ───────────────────────── */
function boxingGlove() {
  // Seamless continuous leather sparring fist (matched to Shotric boxing-gloves-flatlay.png):
  // +Z = back of hand, -Z = palm, +X = thumb (radial), -X = pinky (ulnar)
  function bodyPoint(theta, v) {
    // v=0 at wrist join (y=-0.34), v=0.70 at rounded knuckle crown, v=1.0 curled forward to palm fingertips (y=+0.43)
    const curl = smoothstep(0.54, 1.0, v);
    // Smooth dome taper over top knuckles so left & right corners round organically like a real stuffed sparring glove!
    const domeTaper = Math.cos(smoothstep(0.52, 1.0, v) * (Math.PI * 0.36));
    const rx = lerp(0.39, 0.63, smoothstep(0.0, 0.46, v)) * domeTaper;
    const sq = lerp(2.15, 2.45, smoothstep(0.18, 0.58, v)) * lerp(1.0, 0.88, curl);
    let [x, z] = superellipse(theta, rx, 1, Math.max(1.9, sq));

    const xNorm = clamp(x / Math.max(rx, 0.08), -1, 1);
    // Plump lateral knuckle crown arch (slightly taller over index/middle knuckles, rounding down toward pinky & thumb)
    const crownArch = Math.sqrt(Math.max(0.04, 1 - 0.52 * xNorm * xNorm)) * smoothstep(0.28, 0.72, v);
    const yRise = lerp(-0.34, 0.84, Math.min(v / 0.74, 1)) + crownArch * 0.22;
    const y = lerp(yRise, 0.42 + 0.05 * (1 - xNorm * xNorm), curl * curl * 0.96);

    if (x > 0) x *= 1 + 0.05 * gauss(v, 0.28, 0.18);
    else x *= 1 + 0.04 * gauss(v, 0.48, 0.22);

    const dorsalPad = lerp(0.32, 0.46, smoothstep(0.0, 0.46, v)) * lerp(1.0, 0.72, curl);
    const palmDepth = lerp(0.30, 0.22, smoothstep(0.08, 0.52, v));
    if (z >= 0) {
      z = z * dorsalPad;
    } else {
      const hollow = smoothstep(0.10, 0.34, v) * (1 - smoothstep(0.50, 0.68, v));
      z = z * palmDepth + hollow * 0.085 * Math.cos(xNorm * 1.15);
    }

    const zShift = -0.35 * curl * curl + 0.05 * gauss(v, 0.45, 0.22);
    const tipClose = 1 - 0.86 * smoothstep(0.88, 1.0, v);
    return [x * (0.88 + 0.12 * tipClose), y, z * tipClose + zShift];
  }

  // Loft ONE seamless glove fist shell so normals across Back & Knuckle are 100% continuous (zero step ridge!),
  // then split cleanly along grid lines into Back (+Z dorsal), Knuckle (upper crown & curled finger tuck), and split Palm (-Z)!
  const fullShell = loft(80, 56, (u, v) => bodyPoint(u * TAU, v), {
    ref: (x, y, z) => [x, (y - 0.25) * 0.6, z + 0.08],
  });
  const KNUCKLE_V = 34 / 56; // clean grid row!
  const PALM_L = 58 / 80, PALM_R = 62 / 80; // exact grid columns => razor-straight palm vent slit!
  const knuckle = splitByPred(fullShell, (_x, _y, _z, _u, v) => v > KNUCKLE_V);
  const back = splitByPred(fullShell, (_x, _y, _z, u, v) => v <= KNUCKLE_V && u <= 0.5);
  const palmLeft = splitByPred(fullShell, (_x, _y, _z, u, v) => v <= KNUCKLE_V && u > 0.5 && u <= PALM_L);
  const palmRight = splitByPred(fullShell, (_x, _y, _z, u, v) => v <= KNUCKLE_V && u >= PALM_R);
  const palmVentLining = loft(12, 20, (u, v) => {
    const p = bodyPoint(lerp(1.44 * Math.PI, 1.56 * Math.PI, u), lerp(0.0, KNUCKLE_V, v));
    return [p[0] * 0.95, p[1], p[2] + 0.032];
  }, { ref: () => [0, 0, -1] });

  // Padded Grip Bar under curled fingertips
  const gripBar = sweep(
    [[-0.36, 0.37, -0.24], [-0.13, 0.40, -0.28], [0.13, 0.40, -0.28], [0.34, 0.36, -0.23]],
    20, 20,
    (th, t) => {
      const r = 0.062 * (0.85 + 0.2 * Math.sin(Math.PI * t));
      return [Math.cos(th) * r, Math.sin(th) * r * 0.88];
    },
    { capStart: true, capEnd: true, capStartLen: 0.045, capEndLen: 0.045 }
  );

  // Ergonomic curved Thumb (+X side) with red inner gusset facing the fist (matching boxing-gloves-flatlay.png!)
  const thumbFull = sweep(
    [
      [0.33, -0.24, -0.02],
      [0.54, -0.02, -0.03],
      [0.64, 0.23, -0.09],
      [0.59, 0.47, -0.20],
      [0.47, 0.62, -0.28],
    ],
    36, 36,
    (th, t) => {
      const rx = lerp(0.175, 0.128, t) * (1 + 0.12 * gauss(t, 0.30, 0.22));
      const ry = lerp(0.155, 0.120, t);
      return [Math.cos(th) * rx, Math.sin(th) * ry];
    },
    { capStart: true, capEnd: true, capStartLen: 0.06, capEndLen: 0.09, upHint: [-1, 0, -0.4] }
  );
  // With upHint pointing inward toward the fist (-X, -Z), th around 0 (u near 0 / 1) is the inner gusset!
  const isInnerGusset = (_x, _y, _z, u, v) => (u < 8 / 36 || u > 28 / 36) && v > 0.06 && v < 0.92;
  const thumbOuter = splitByPred(thumbFull, (x, y, z, u, v) => !isInnerGusset(x, y, z, u, v));
  const thumbInner = splitByPred(thumbFull, isInnerGusset);
  const thumbLock = sweep([[0.45, 0.59, -0.27], [0.36, 0.61, -0.30]], 6, 16, (th) => [Math.cos(th) * 0.05, Math.sin(th) * 0.024], { capStart: true, capEnd: true });

  // Double-quilted Wrist collar (y in [-0.54 .. -0.33])
  const wrist = loft(56, 18, (u, v) => {
    const th = lerp(-0.45 * Math.PI, 1.45 * Math.PI, u);
    const y = lerp(-0.54, -0.33, v);
    const rib = 0.015 * Math.sin(v * Math.PI * 2) ** 2;
    const [x, z] = superellipse(th, 0.395 + rib, 0.322 + rib, 2.3);
    return [x, y, z];
  }, { pillow: 0.006, pillowU: true });

  // Wide padded Cuff (y in [-1.06 .. -0.53]) + dark inner wrist tunnel
  const cuffOuter = loft(56, 22, (u, v) => {
    const slit = lerp(0.09, 0.04, v) * Math.PI;
    const th = lerp(-0.5 * Math.PI + slit, 1.5 * Math.PI - slit, u);
    const y = lerp(-1.06, -0.53, v);
    const [x, z] = superellipse(th, lerp(0.432, 0.400, v), lerp(0.352, 0.326, v), 2.35);
    return [x, y, z];
  }, { pillow: 0.010, pillowU: true, pillowV: true });

  const cuffLining = loft(48, 10, (u, v) => {
    const [x, z] = superellipse(u * TAU, lerp(0.385, 0.35, v), lerp(0.305, 0.28, v), 2.2);
    return [x, lerp(-1.05, -0.34, v), z];
  }, { inward: true });

  // Wraparound Velcro Strap with rounded tab end on +Z back
  const strap = loft(60, 18, (u, v) => {
    const th = lerp(-0.38 * Math.PI, 1.30 * Math.PI, u);
    const tabRound = u > 0.90 ? Math.sqrt(Math.max(0.02, 1 - ((u - 0.90) / 0.10) ** 2)) : 1;
    const y = -0.78 + (v - 0.5) * 0.34 * tabRound;
    const [x, z] = superellipse(th, 0.446, 0.366, 2.35);
    return [x, y, z];
  }, { pillow: 0.009, pillowU: true, pillowV: true });

  const pipeRing = (yPos, rx, rz, a0, a1) => {
    const pts = [];
    for (let i = 0; i <= 36; i++) {
      const [x, z] = superellipse(lerp(a0, a1, i / 36), rx, rz, 2.35);
      pts.push([x, yPos, z]);
    }
    return sweep(pts, 36, 10, (th) => [Math.cos(th) * 0.012, Math.sin(th) * 0.012], { capStart: true, capEnd: true, capStartLen: 0.012, capEndLen: 0.012 });
  };
  const piping = merge([
    pipeRing(-0.608, 0.447, 0.367, -0.38 * Math.PI, 1.25 * Math.PI),
    pipeRing(-0.952, 0.447, 0.367, -0.38 * Math.PI, 1.25 * Math.PI),
    pipeRing(-1.06, 0.433, 0.353, -0.41 * Math.PI, 1.41 * Math.PI),
  ]);

  const leather = { rough: 0.42, double: true };
  return {
    size: 2.4,
    parts: [
      part('Back', merge([back, cuffLining, palmVentLining]), mat('#141417', leather)),
      part('Knuckle', knuckle, mat('#141417', leather)),
      part('Palm', merge([palmLeft, palmRight, gripBar, thumbInner]), mat('#D91B38', leather)),
      part('Thumb', merge([thumbOuter, thumbLock]), mat('#141417', leather)),
      part('Wrist', wrist, mat('#1A1A1F', leather)),
      part('Cuff', cuffOuter, mat('#141417', leather)),
      part('Strap', strap, mat('#16161B', leather)),
      part('Piping', piping, mat('#D91B38', { rough: 0.45, double: true })),
    ],
  };
}

/* ───────────────────────── 2. MMA GLOVES ───────────────────────── */
function mmaGlove() {
  const handCurve = (u) => {
    const x = lerp(-0.43, 0.43, u);
    const zBase = 0.21 * Math.cos(((u - 0.5) * 2) * 0.85);
    return [x, zBase];
  };

  // Main thick Knuckle strike pad (+Z dorsal, y in [+0.08 .. +0.57])
  const knuckle = loft(44, 26, (u, v) => {
    const [x, zBase] = handCurve(u);
    const y = lerp(0.08, 0.57, v);
    const padThick = 0.135 * Math.sin(Math.PI * u) ** 0.30 * Math.sin(Math.PI * v) ** 0.32;
    return [x * lerp(0.95, 1.02, v), y, zBase + padThick];
  }, { ref: () => [0, 0, 1], pillow: 0.012, pillowU: true, pillowV: true });

  const knuckleBack = loft(24, 12, (u, v) => {
    const [x, zBase] = handCurve(u);
    return [x * lerp(0.94, 1.01, v), lerp(0.09, 0.56, v), zBase - 0.01];
  }, { ref: () => [0, 0, -1] });

  // Secondary articulated dorsal flex pad ("Back", y in [-0.29 .. +0.05]) + smooth rounded hand backing
  const backPad = loft(40, 20, (u, v) => {
    const [x, zBase] = handCurve(lerp(0.08, 0.92, u));
    const y = lerp(-0.29, 0.05, v);
    const padThick = 0.095 * Math.sin(Math.PI * u) ** 0.32 * Math.sin(Math.PI * v) ** 0.34;
    return [x * 0.94, y, zBase * 0.95 + padThick];
  }, { ref: () => [0, 0, 1], pillow: 0.010, pillowU: true, pillowV: true });

  const chassisDorsal = loft(36, 20, (u, v) => {
    const [x, zBase] = handCurve(lerp(0.04, 0.96, u));
    const y = lerp(-0.33, 0.55, v);
    return [x * lerp(0.84, 0.98, smoothstep(0, 0.5, v)), y, zBase - 0.008];
  }, { ref: () => [0, 0, 1] });

  // Open-palm leather side wings (-Z side, leaving authentic open palm center!) + finger crossbar
  const wing = (side) => loft(18, 26, (u, v) => {
    const y = lerp(-0.33, 0.54, v);
    const w = lerp(0.355, 0.425, smoothstep(0, 0.7, v));
    const th = side > 0 ? lerp(0.0, 0.36 * Math.PI, u) : lerp(0.64 * Math.PI, Math.PI, u);
    return [Math.cos(th) * w, y, -Math.sin(th) * 0.175];
  }, { ref: (x, _y, z) => [x, 0, z - 0.08], pillow: 0.006, pillowU: true });

  const fingerBar = sweep([[-0.37, 0.52, -0.11], [0, 0.54, -0.155], [0.37, 0.52, -0.11]], 18, 12, (th) => [Math.cos(th) * 0.032, Math.sin(th) * 0.016], { capStart: true, capEnd: true });

  // 4 sculpted open-finger stalls with rolled padded rims
  const fingerSpecs = [
    { x: 0.305, h: 0.31, r: 0.095, tilt: 0.018 },
    { x: 0.102, h: 0.36, r: 0.100, tilt: 0.005 },
    { x: -0.102, h: 0.33, r: 0.096, tilt: -0.008 },
    { x: -0.305, h: 0.25, r: 0.088, tilt: -0.022 },
  ];
  const fingerMeshes = [];
  for (const f of fingerSpecs) {
    const z0 = 0.21 * Math.cos((f.x / 0.43) * 0.85) + 0.015;
    // Swept padded finger stall + rolled top piping rim
    fingerMeshes.push(loft(26, 18, (u, v) => {
      const th = lerp(-0.12 * Math.PI, 1.12 * Math.PI, u);
      const y = 0.55 + v * f.h;
      const pad = 0.022 * Math.sin(Math.PI * u) ** 0.35 * Math.sin(Math.PI * v) ** 0.35;
      const cx = f.x + v * f.tilt, cz = z0 - v * 0.055;
      return [cx + Math.cos(th) * (f.r + pad * 0.5), y, cz + Math.sin(th) * (f.r * 0.92 + pad)];
    }, { ref: (x, _y, z) => [x - f.x, 0, z - z0 + 0.1], pillow: 0.008, pillowU: true, pillowV: true }));
    fingerMeshes.push(loft(20, 8, (u, v) => {
      const th = lerp(1.10 * Math.PI, 1.90 * Math.PI, u);
      const y = 0.58 + v * (f.h * 0.68);
      return [f.x + v * f.tilt + Math.cos(th) * (f.r * 0.92), y, z0 - v * 0.055 + Math.sin(th) * (f.r * 0.80)];
    }, { ref: (x, _y, z) => [x - f.x, 0, z - z0] }));
  }

  // 2-segment articulated padded Thumb
  const thumb = sweep(
    [[0.34, -0.22, 0.02], [0.49, 0.02, 0.03], [0.53, 0.26, -0.02], [0.47, 0.43, -0.08]],
    26, 22,
    (th, t) => {
      const flex = 1 - 0.14 * gauss(t, 0.55, 0.08);
      return [Math.cos(th) * lerp(0.122, 0.092, t) * flex, Math.sin(th) * lerp(0.108, 0.082, t) * flex];
    },
    { capStart: true, capEnd: true, capStartLen: 0.04, capEndLen: 0.05, upHint: [1, 0, 0] }
  );

  const wrist = loft(48, 12, (u, v) => {
    const [x, z] = superellipse(u * TAU, 0.355, 0.245, 2.4);
    return [x, lerp(-0.48, -0.31, v), z];
  });
  const cuff = loft(52, 18, (u, v) => {
    const [x, z] = superellipse(u * TAU, lerp(0.388, 0.366, v), lerp(0.272, 0.252, v), 2.4);
    return [x, lerp(-0.90, -0.47, v), z];
  }, { pillow: 0.008, pillowV: true });
  const cuffCap = loft(36, 6, (u, v) => {
    const [x, z] = superellipse(u * TAU, 0.35 * (1 - v), 0.23 * (1 - v), 2.4);
    return [x, -0.42 - v * 0.03, z];
  }, { ref: () => [0, 1, 0] });

  const strap = loft(56, 16, (u, v) => {
    const th = lerp(-0.35 * Math.PI, 1.28 * Math.PI, u);
    const tab = u > 0.88 ? Math.sqrt(Math.max(0.02, 1 - ((u - 0.88) / 0.12) ** 2)) : 1;
    const [x, z] = superellipse(th, 0.402, 0.285, 2.4);
    return [x, -0.69 + (v - 0.5) * 0.30 * tab, z];
  }, { pillow: 0.008, pillowU: true, pillowV: true });

  const pipeAt = (yPos) => {
    const pts = [];
    for (let i = 0; i <= 34; i++) {
      const [x, z] = superellipse(lerp(-0.35 * Math.PI, 1.22 * Math.PI, i / 34), 0.404, 0.287, 2.4);
      pts.push([x, yPos, z]);
    }
    return sweep(pts, 34, 10, (th) => [Math.cos(th) * 0.011, Math.sin(th) * 0.011], { capStart: true, capEnd: true });
  };
  const piping = merge([pipeAt(-0.54), pipeAt(-0.84)]);

  const leather = { rough: 0.42, double: true };
  return {
    size: 2.4,
    parts: [
      part('Knuckle', merge([knuckle, knuckleBack]), mat('#141417', leather)),
      part('Back', merge([backPad, chassisDorsal, cuffCap]), mat('#1A1A1F', leather)),
      part('Fingers', merge(fingerMeshes), mat('#141417', leather)),
      part('Palm', merge([wing(1), wing(-1), fingerBar]), mat('#D91B38', leather)),
      part('Thumb', thumb, mat('#141417', leather)),
      part('Wrist', wrist, mat('#1A1A1F', leather)),
      part('Cuff', cuff, mat('#141417', leather)),
      part('Strap', strap, mat('#16161B', leather)),
      part('Piping', piping, mat('#D91B38', { rough: 0.45, double: true })),
    ],
  };
}

/* ───────────────────────── 3. HEAD GUARDS ───────────────────────── */
function headGuard() {
  // Mexican-style cheek-protector sparring head guard (-Z = front face)
  const headScaleAt = (y) => 1 - 0.13 * ((y - 0.08) / 0.74) ** 2 - 0.07 * smoothstep(-0.15, -0.44, y);

  // 1. Thick padded Brow / Forehead shield
  const forehead = loft(52, 24, (u, v) => {
    const ang = lerp(-0.43 * Math.PI, 0.43 * Math.PI, u);
    const y = lerp(0.16, 0.55, v);
    const hs = headScaleAt(y);
    const pad = 0.052 * Math.sin(Math.PI * u) ** 0.28 * Math.sin(Math.PI * v) ** 0.36;
    return [Math.sin(ang) * (0.555 + pad) * hs, y, -Math.cos(ang) * (0.635 + pad) * hs];
  }, { pillow: 0.011, pillowU: true, pillowV: true });

  const foreheadInner = loft(36, 14, (u, v) => {
    const ang = lerp(-0.43 * Math.PI, 0.43 * Math.PI, u);
    const y = lerp(0.16, 0.55, v);
    const hs = headScaleAt(y);
    return [Math.sin(ang) * 0.485 * hs, y, -Math.cos(ang) * 0.555 * hs];
  }, { inward: true });

  // 2. Smoothly rounded Cheek & Side Guards (no sharp jump at the eye-window corner!)
  const sideCheek = (sx) => loft(46, 40, (u, v) => {
    const y = lerp(-0.42, 0.52, v);
    // Smooth cosine-bell cheek lobe projecting forward below the eye window (y in [-0.36 .. +0.06])
    const cheekBell = smoothstep(-0.42, -0.26, y) * (1 - smoothstep(-0.08, 0.10, y));
    const frontAng = lerp(0.37 * Math.PI, 0.105 * Math.PI, cheekBell);
    const ang = lerp(frontAng, 0.79 * Math.PI, u);
    const hs = headScaleAt(y);
    const cheekPuff = 0.048 * cheekBell * Math.exp(-((u / 0.32) ** 2));
    return [sx * Math.sin(ang) * (0.54 + cheekPuff) * hs, y, -Math.cos(ang) * (0.62 + cheekPuff) * hs];
  }, { pillow: 0.014, pillowU: true, pillowV: true });

  const innerLining = (sx) => loft(28, 22, (u, v) => {
    const y = lerp(-0.40, 0.50, v);
    const cheekBell = smoothstep(-0.40, -0.25, y) * (1 - smoothstep(-0.08, 0.10, y));
    const ang = lerp(lerp(0.38 * Math.PI, 0.12 * Math.PI, cheekBell), 0.78 * Math.PI, u);
    const hs = headScaleAt(y);
    return [sx * Math.sin(ang) * 0.48 * hs, y, -Math.cos(ang) * 0.55 * hs];
  }, { inward: true });

  // 3. Flush-mounted Padded Donut Ear Rings + Safety Cross-Bar ("Trim")
  const earAssembly = (sx) => {
    const ringPts = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * TAU;
      const y = -0.01 + Math.sin(a) * 0.195;
      const z = 0.05 + Math.cos(a) * 0.145;
      const hs = headScaleAt(y);
      const ang = Math.atan2(0.535, -z / hs);
      const surfaceX = Math.sin(ang) * 0.54 * hs;
      ringPts.push([sx * surfaceX, y, z]);
    }
    const ring = sweep(ringPts, 36, 16, (th) => [Math.cos(th) * 0.040, Math.sin(th) * 0.034]);
    const bar = sweep(
      [[sx * 0.535, 0.01, -0.09], [sx * 0.568, -0.01, 0.05], [sx * 0.535, -0.02, 0.19]],
      12, 14,
      (th) => [Math.cos(th) * 0.036, Math.sin(th) * 0.018],
      { capStart: true, capEnd: true }
    );
    return merge([ring, bar]);
  };

  // 4. Clean Top Crown Straps meeting smoothly at a padded central crown medallion ("Crown")
  const crownStrap = (azim) => {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const phi = lerp(0.20, 0.85, i / 16);
      pts.push([Math.sin(phi) * Math.sin(azim) * 0.51, 0.13 + Math.cos(phi) * 0.54, -Math.sin(phi) * Math.cos(azim) * 0.59]);
    }
    return sweep(pts, 16, 16, (th) => [Math.cos(th) * 0.022, Math.sin(th) * 0.068], { capStart: true, capEnd: true, upHint: [0, 1, 0] });
  };
  const crownRingPts = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * TAU;
    crownRingPts.push([Math.cos(a) * 0.115, 0.665, Math.sin(a) * 0.13]);
  }
  const crownRing = sweep(crownRingPts, 32, 14, (th) => [Math.cos(th) * 0.030, Math.sin(th) * 0.024]);
  const crown = merge([crownRing, crownStrap(0), crownStrap(0.52 * Math.PI), crownStrap(-0.52 * Math.PI), crownStrap(Math.PI)]);

  // 5. Rear Padded Closure Pad ("Back")
  const backPanel = loft(32, 24, (u, v) => {
    const ang = lerp(0.77 * Math.PI, 1.23 * Math.PI, u);
    const y = lerp(-0.32, 0.48, v);
    const hs = headScaleAt(y);
    const pad = 0.042 * Math.sin(Math.PI * u) ** 0.3 * Math.sin(Math.PI * v) ** 0.3;
    return [Math.sin(ang) * (0.535 + pad) * hs, y, -Math.cos(ang) * (0.615 + pad) * hs];
  }, { pillow: 0.010, pillowU: true, pillowV: true });

  // 6. Contoured Chin Strap ("Chin")
  const chin = sweep(
    [[-0.35, -0.37, -0.25], [-0.23, -0.51, -0.31], [0, -0.55, -0.34], [0.23, -0.51, -0.31], [0.35, -0.37, -0.25]],
    28, 16,
    (th, t) => [Math.cos(th) * 0.018, Math.sin(th) * lerp(0.034, 0.056, Math.sin(Math.PI * t))],
    { capStart: true, capEnd: true, upHint: [0, 0, -1] }
  );

  const leather = { rough: 0.42, double: true };
  return {
    size: 2.4,
    parts: [
      part('Forehead', merge([forehead, foreheadInner]), mat('#141417', leather)),
      part('Cheeks', merge([sideCheek(1), sideCheek(-1), innerLining(1), innerLining(-1)]), mat('#141417', leather)),
      part('Crown', crown, mat('#1A1A1F', leather)),
      part('Back', backPanel, mat('#141417', leather)),
      part('Trim', merge([earAssembly(1), earAssembly(-1)]), mat('#D91B38', leather)),
      part('Chin', chin, mat('#D91B38', leather)),
    ],
  };
}

/* ───────────────────────── 4 & 6. RASH GUARD & T-SHIRT ───────────────────────── */
function athleticTop(kind) {
  const rash = kind === 'rash';
  // Broad athletic shoulders with smooth shoulder-to-neck slope so sleeves nestle seamlessly with ZERO gap!
  function torsoRing(th, v) {
    const y = lerp(-0.92, 0.74, v);
    const hipW = rash ? 0.455 : 0.505;
    const waistW = rash ? 0.405 : 0.48;
    const chestW = rash ? 0.535 : 0.565;
    let rx = lerp(hipW, waistW, smoothstep(0.0, 0.34, v));
    rx = lerp(rx, chestW, smoothstep(0.34, 0.78, v));
    rx = lerp(rx, 0.195, smoothstep(0.84, 1.0, v));

    let rz = lerp(rash ? 0.265 : 0.295, rash ? 0.24 : 0.275, smoothstep(0.0, 0.36, v));
    rz = lerp(rz, rash ? 0.315 : 0.33, smoothstep(0.36, 0.74, v));
    rz = lerp(rz, 0.155, smoothstep(0.85, 1.0, v));

    const [bx, bz] = superellipse(th, rx, rz, 2.35);
    let x = bx, z = bz;
    if (z < 0) {
      const pec = gauss(v, 0.68, 0.11) * (1 - 0.32 * gauss(x, 0, 0.08)) * Math.max(0, -Math.sin(th));
      z -= pec * (rash ? 0.052 : 0.038);
    } else {
      z += 0.030 * gauss(v, 0.68, 0.14) * Math.sin(th) - 0.020 * gauss(v, 0.32, 0.14) * Math.sin(th);
    }
    const drape = !rash ? 0.005 * Math.sin(th * 7) * (1 - smoothstep(0.0, 0.45, v)) : 0;
    const neckDip = smoothstep(0.84, 1.0, v) * Math.max(0, -Math.sin(th)) * 0.075;
    return [x * (1 + drape), y - neckDip, z * (1 + drape)];
  }

  const fA0 = rash ? 1.15 * Math.PI : 1.0 * Math.PI;
  const fA1 = rash ? 1.85 * Math.PI : 2.0 * Math.PI;
  const bA0 = rash ? 0.15 * Math.PI : 0.0;
  const bA1 = rash ? 0.85 * Math.PI : Math.PI;

  const front = loft(48, 38, (u, v) => torsoRing(lerp(fA0, fA1, u), lerp(0.06, 1.0, v)), { pillow: 0.003, pillowU: rash });
  const back = loft(48, 38, (u, v) => torsoRing(lerp(bA0, bA1, u), lerp(0.06, 1.0, v)), { pillow: 0.003, pillowU: rash });

  const sidePanels = rash ? merge([
    loft(18, 34, (u, v) => torsoRing(lerp(-0.15 * Math.PI, 0.15 * Math.PI, u), lerp(0.06, 0.72, v)), { pillow: 0.004, pillowU: true }),
    loft(18, 34, (u, v) => torsoRing(lerp(0.85 * Math.PI, 1.15 * Math.PI, u), lerp(0.06, 0.72, v)), { pillow: 0.004, pillowU: true }),
  ]) : null;

  const waistHem = loft(64, 8, (u, v) => {
    const p = torsoRing(u * TAU, lerp(0, 0.062, v));
    return [p[0] * 1.005, p[1], p[2] * 1.005];
  }, { pillow: 0.003, pillowV: true });

  // Domed deltoid-capped Sleeves: capStart=true tucked neatly INSIDE the upper chest so ZERO open rim pokes above the shoulder!
  const makeSleeve = (sx) => {
    const pts = rash
      ? [
          [sx * 0.38, 0.47, 0.00],   // nestled cleanly inside upper lateral chest!
          [sx * 0.54, 0.43, 0.00],   // rounded deltoid shoulder cap
          [sx * 0.68, 0.16, -0.02],  // upper arm
          [sx * 0.79, -0.20, -0.06], // slight natural elbow bend
          [sx * 0.87, -0.58, -0.11], // wrist
        ]
      : [
          [sx * 0.40, 0.47, 0.00],   // nestled inside shoulder seam!
          [sx * 0.55, 0.43, 0.00],   // deltoid cap
          [sx * 0.67, 0.25, -0.01],  // bicep
          [sx * 0.74, 0.10, -0.02],  // short-sleeve opening
        ];
    return sweep(pts, rash ? 32 : 20, 30, (th, t) => {
      const r = rash
        ? lerp(0.185, 0.105, t) * (1 + 0.08 * gauss(t, 0.18, 0.16))
        : lerp(0.195, 0.165, t) * (1 + 0.06 * gauss(t, 0.18, 0.18));
      return [Math.cos(th) * r, Math.sin(th) * r * 0.90];
    }, { capStart: true, capStartLen: 0.12, upHint: [0, 0, 1] });
  };

  // Clean flush sleeve cuffs (slightly wider than sleeve end so zero z-fighting!)
  const makeSleeveCuff = (sx) => {
    const pts = rash
      ? [[sx * 0.865, -0.56, -0.107], [sx * 0.886, -0.63, -0.120]]
      : [[sx * 0.728, 0.128, -0.018], [sx * 0.750, 0.082, -0.022]];
    const r = rash ? 0.109 : 0.169;
    return sweep(pts, 6, 28, (th) => [Math.cos(th) * r, Math.sin(th) * r * 0.90], { upHint: [0, 0, 1] });
  };

  // Sleek low-profile ribbed Collar hugging the neckline + dark inner neck cap
  const collarPts = [];
  for (let i = 0; i <= 48; i++) {
    const p = torsoRing((i / 48) * TAU, 0.996);
    collarPts.push([p[0] * 1.01, p[1] + 0.006, p[2] * 1.01]);
  }
  const collarBand = sweep(collarPts, 48, 14, (th) => [Math.cos(th) * 0.018, Math.sin(th) * 0.024]);
  const neckCap = loft(32, 6, (u, v) => {
    const p = torsoRing(u * TAU, 0.96);
    return [p[0] * (1 - v) * 0.95, p[1] - 0.02 - v * 0.02, p[2] * (1 - v) * 0.95];
  }, { ref: () => [0, 1, 0] });

  const fabric = { rough: rash ? 0.72 : 0.84, double: true };
  const parts = [
    part('Front', front, mat('#141417', fabric)),
    part('Back', back, mat('#141417', fabric)),
  ];
  if (rash) parts.push(part('SidePanels', sidePanels, mat('#D91B38', fabric)));
  parts.push(
    part('Sleeves', merge([makeSleeve(1), makeSleeve(-1)]), mat(rash ? '#141417' : '#18181D', fabric)),
    part('Hem', merge([waistHem, makeSleeveCuff(1), makeSleeveCuff(-1)]), mat('#D91B38', fabric)),
    part('Collar', merge([collarBand, neckCap]), mat('#D91B38', fabric)),
  );
  return { size: 2.4, parts };
}

/* ───────────────────────── 5. BOXING SHORTS ───────────────────────── */
function boxingShorts() {
  // Unified continuous tailored fight-shorts surface from waistband (y=+0.56) to V-slit leg hems (y=-0.72) — ZERO step overhang!
  const waistband = loft(72, 22, (u, v) => {
    const th = u * TAU;
    const y = lerp(0.56, 0.85, v);
    const channel = 0.008 * Math.sin(v * Math.PI * 4) ** 2;
    const gather = 0.005 * Math.sin(th * 28) * Math.sin(Math.PI * v);
    const taper = lerp(1.02, 0.97, v);
    const [x, z] = superellipse(th, (0.50 + channel + gather) * taper, (0.325 + channel + gather) * taper, 2.45);
    return [x, y, z];
  }, { pillow: 0.005, pillowV: true });

  // Smooth raised front waistband label badge (-Z side) + dark inner waist cap
  const waistPatch = loft(24, 12, (u, v) => {
    const th = lerp(1.37 * Math.PI, 1.63 * Math.PI, u);
    const y = lerp(0.59, 0.82, v);
    const taper = lerp(1.02, 0.97, (y - 0.56) / 0.29);
    const lift = 0.010 * Math.sin(Math.PI * u) ** 0.25 * Math.sin(Math.PI * v) ** 0.25;
    const [x, z] = superellipse(th, (0.505 + lift) * taper, (0.330 + lift) * taper, 2.45);
    return [x, y, z];
  });
  const waistCap = loft(40, 6, (u, v) => {
    const [x, z] = superellipse(u * TAU, 0.48 * (1 - v), 0.305 * (1 - v), 2.45);
    return [x, 0.81 - v * 0.03, z];
  }, { ref: () => [0, 1, 0] });

  /**
   * Continuous bifurcating leg-to-waist surface for side sx in {-1, +1}:
   * v=0 at leg hem (y=-0.72), v=1 at waistband seam (y=+0.565).
   * th in [0..TAU]: th=0 is outer side seam, th=PI/2 is +Z back, th=PI is inner inseam/crotch, th=3PI/2 is -Z front.
   */
  function shortLegSurface(sx, th, v, extraR = 0) {
    const y = lerp(-0.72, 0.565, v);
    const tHip = smoothstep(0.56, 0.96, v); // smooth transition from two flared legs into unified hip ellipse!

    // Lower flared A-line leg cylinder (v=0..0.68)
    const legFlare = lerp(1.16, 0.92, clamp(v / 0.72, 0, 1));
    const legCx = 0.285 * lerp(1.10, 0.94, clamp(v / 0.72, 0, 1));
    const [lx, lz] = superellipse(th, 0.268 * legFlare + extraR, 0.305 * legFlare + extraR, 2.3);
    const xLeg = sx * (legCx + lx);
    const zLeg = lz;

    // Upper unified hip half-ellipse (th in [-PI/2 .. +PI/2] maps cleanly to outer half of hip!)
    const halfAng = Math.atan2(Math.sin(th), Math.max(0.0, Math.cos(th) * 0.92 + 0.08)); // clamps inner wall smoothly to center seam x=0!
    const hipFlare = lerp(1.10, 1.0, smoothstep(0.60, 1.0, v));
    const [hxRaw, hzRaw] = superellipse(halfAng, (0.502 * hipFlare) + extraR, (0.326 * hipFlare) + extraR, 2.45);
    const xHip = sx * Math.max(0.002, hxRaw);
    const zHip = hzRaw;

    const fold = 0.007 * Math.sin(th * 5 + sx) * (1 - v * 0.7);
    return [lerp(xLeg, xHip, tHip) * (1 + fold), y, lerp(zLeg, zHip, tHip) * (1 + fold)];
  }

  // Front panels (-Z side: th in [1.16*PI .. 1.84*PI], upper v in [0.58..1.0]) + Back panels (+Z side: th in [0.16*PI .. 0.84*PI])
  const frontYoke = merge([-1, 1].map((sx) =>
    loft(28, 18, (u, v) => shortLegSurface(sx, lerp(1.15 * Math.PI, 1.98 * Math.PI, u), lerp(0.58, 1.0, v)), {
      ref: (x, _y, z) => [x * 0.3, 0, z - 0.3],
    })
  ));
  const backYoke = merge([-1, 1].map((sx) =>
    loft(28, 18, (u, v) => shortLegSurface(sx, lerp(0.02 * Math.PI, 0.85 * Math.PI, u), lerp(0.58, 1.0, v)), {
      ref: (x, _y, z) => [x * 0.3, 0, z + 0.3],
    })
  ));

  // Main Leg Panels (v in [0..0.585], wrapping front, inner thigh & back, leaving outer V-slit & side-panel zone!)
  const legs = merge([-1, 1].map((sx) =>
    loft(48, 28, (u, v) => {
      const slit = (1 - smoothstep(0.0, 0.20, v)) * 0.04 * Math.PI;
      const th = lerp(0.15 * Math.PI + slit, 1.85 * Math.PI - slit, u);
      return shortLegSurface(sx, th, lerp(0.0, 0.585, v));
    }, { ref: (x, _y, z) => [x - sx * 0.28, 0, z] })
  ));

  // Flush Side Stripes (th in [-0.155*PI .. +0.155*PI], v from V-slit 0.16 all the way up to waistband 1.0!)
  const sideStripes = merge([-1, 1].map((sx) =>
    loft(20, 34, (u, v) => {
      const vv = lerp(0.14, 1.0, v);
      const vNotch = v < 0.12 ? lerp(0.35, 1.0, v / 0.12) : 1.0;
      const th = lerp(-0.155 * Math.PI, 0.155 * Math.PI, u) * vNotch;
      return shortLegSurface(sx, th, vv, 0.004);
    }, { ref: () => [sx, 0, 0], pillow: 0.004, pillowU: true })
  ));

  // V-Slit Leg Hems around bottom of each leg
  const hems = merge([-1, 1].map((sx) =>
    loft(48, 8, (u, v) => {
      const slit = lerp(0.13, 0.09, v) * Math.PI;
      const th = lerp(slit, TAU - slit, u);
      const p = shortLegSurface(sx, th, lerp(0.0, 0.055, v), 0.004);
      return [p[0], p[1] - 0.02, p[2]];
    }, { ref: (x, _y, z) => [x - sx * 0.28, 0, z], pillow: 0.003, pillowV: true })
  ));

  const satin = { rough: 0.32, double: true };
  return {
    size: 2.4,
    parts: [
      part('Waistband', merge([waistband, waistPatch, waistCap]), mat('#D91B38', satin)),
      part('Front', frontYoke, mat('#141417', satin)),
      part('Back', backYoke, mat('#141417', satin)),
      part('Legs', legs, mat('#141417', satin)),
      part('SideStripes', sideStripes, mat('#D91B38', satin)),
      part('Hems', hems, mat('#D91B38', satin)),
    ],
  };
}

/* ───────────────────────── 7. PUNCHING BAGS ───────────────────────── */
function punchingBag() {
  const bagRadius = (th, v) => {
    const settle = 0.016 * gauss(v, 0.24, 0.20);
    const seam = -0.006 * (Math.cos(th * 2) ** 16);
    const roundEnd = 1 - 0.06 * ((v < 0.08 ? ((0.08 - v) / 0.08) ** 2 : 0) + (v > 0.92 ? ((v - 0.92) / 0.08) ** 2 : 0));
    return (0.46 + settle + seam) * roundEnd;
  };

  const front = loft(48, 40, (u, v) => {
    const th = lerp(Math.PI, TAU, u);
    const r = bagRadius(th, v);
    return [Math.cos(th) * r, lerp(-1.18, 0.86, v), Math.sin(th) * r];
  });
  const back = loft(48, 40, (u, v) => {
    const th = lerp(0, Math.PI, u);
    const r = bagRadius(th, v);
    return [Math.cos(th) * r, lerp(-1.18, 0.86, v), Math.sin(th) * r];
  });
  const topCap = loft(56, 14, (u, v) => {
    const th = u * TAU;
    const rad = bagRadius(th, 1) * Math.cos((v * Math.PI) / 2);
    return [Math.cos(th) * rad, 0.86 + Math.sin((v * Math.PI) / 2) * 0.14, Math.sin(th) * rad];
  }, { ref: (x, _y, z) => [x, 0.6, z] });
  const botCap = loft(56, 12, (u, v) => {
    const th = u * TAU;
    const rad = bagRadius(th, 0) * Math.cos((v * Math.PI) / 2);
    return [Math.cos(th) * rad, -1.18 - Math.sin((v * Math.PI) / 2) * 0.11, Math.sin(th) * rad];
  }, { ref: (x, _y, z) => [x, -0.6, z] });

  const makeBand = (yCenter, h) => loft(64, 12, (u, v) => {
    const th = u * TAU;
    const y = yCenter + (v - 0.5) * h;
    const r = bagRadius(th, (y + 1.18) / 2.04) + 0.012;
    return [Math.cos(th) * r, y, Math.sin(th) * r];
  }, { pillow: 0.005, pillowV: true });

  const hangerTabs = [], dRings = [], chainMeshes = [];
  const topHookPt = new THREE.Vector3(0, 1.58, 0);
  for (let k = 0; k < 4; k++) {
    const ang = (k / 4) * TAU + Math.PI / 4;
    hangerTabs.push(loft(12, 12, (u, v) => {
      const th = ang + (u - 0.5) * 0.24;
      const y = lerp(0.66, 0.87, v);
      const r = bagRadius(th, (y + 1.18) / 2.04) + 0.016;
      return [Math.cos(th) * r, y, Math.sin(th) * r];
    }, { pillow: 0.005, pillowU: true, pillowV: true }));

    const dBase = new THREE.Vector3(Math.cos(ang) * 0.43, 0.90, Math.sin(ang) * 0.43);
    const dRing = new THREE.TorusGeometry(0.052, 0.012, 10, 22);
    place(dRing, { x: dBase.x, y: dBase.y, z: dBase.z, ry: -ang + Math.PI / 2 });
    dRings.push(dRing);

    const links = 7;
    const dir = topHookPt.clone().sub(dBase);
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    for (let li = 0; li < links; li++) {
      const mid = dBase.clone().addScaledVector(dir, (li + 0.5) / links);
      const link = new THREE.TorusGeometry(0.036, 0.0095, 8, 18);
      link.scale(0.68, 1.28, 1);
      const qTwist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (li % 2) * (Math.PI / 2));
      link.applyQuaternion(qAlign.clone().multiply(qTwist));
      link.translate(mid.x, mid.y, mid.z);
      chainMeshes.push(smooth(link));
    }
  }

  const swivelBody = new THREE.CylinderGeometry(0.048, 0.048, 0.11, 24, 1);
  place(swivelBody, { y: 1.63 });
  const topRing = new THREE.TorusGeometry(0.085, 0.020, 12, 28);
  place(topRing, { y: 1.74 });
  const lowerShackle = new THREE.TorusGeometry(0.055, 0.014, 10, 24);
  place(lowerShackle, { y: 1.56, ry: Math.PI / 2 });

  const leather = { rough: 0.45, double: true };
  const steel = { rough: 0.28, metal: 0.92 };
  return {
    size: 2.4,
    parts: [
      part('Front', front, mat('#141417', leather)),
      part('Back', back, mat('#141417', leather)),
      part('TopCap', merge([topCap, ...hangerTabs]), mat('#18181D', leather)),
      part('BottomCap', botCap, mat('#18181D', leather)),
      part('Bands', merge([makeBand(0.48, 0.16), makeBand(-0.68, 0.16)]), mat('#D91B38', leather)),
      part('Chains', merge([...dRings, ...chainMeshes]), mat('#B8BDC4', steel)),
      part('Ring', merge([swivelBody, topRing, lowerShackle]), mat('#C8CDD4', steel)),
    ],
  };
}

/* ───────────────────────── normalisation + GLB writer ───────────────────────── */
function normalise(model) {
  const box = new THREE.Box3();
  for (const p of model.parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const k = model.size / Math.max(s.x, s.y, s.z);
  for (const p of model.parts) {
    p.geo.translate(-c.x, -c.y, -c.z);
    p.geo.scale(k, k, k);
    p.geo.computeBoundingBox();
  }
}

function writeGLB(model, file, product) {
  const chunks = [];
  let offset = 0;
  const bufferViews = [], accessors = [], meshes = [], nodes = [], materials = [];
  const pushBuf = (arr, target) => {
    const bytes = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(Buffer.from(bytes), Buffer.alloc(pad));
    offset += bytes.length + pad;
    return bufferViews.length - 1;
  };
  model.parts.forEach((p, i) => {
    const g = p.geo;
    const pos = g.attributes.position;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < pos.count; v++) {
      for (let a = 0; a < 3; a++) {
        const val = pos.array[v * 3 + a];
        if (val < min[a]) min[a] = val;
        if (val > max[a]) max[a] = val;
      }
    }
    const pa = accessors.push({ bufferView: pushBuf(new Float32Array(pos.array), 34962), componentType: 5126, count: pos.count, type: 'VEC3', min, max }) - 1;
    const na = accessors.push({ bufferView: pushBuf(new Float32Array(g.attributes.normal.array), 34962), componentType: 5126, count: pos.count, type: 'VEC3' }) - 1;
    const ua = accessors.push({ bufferView: pushBuf(new Float32Array(g.attributes.uv.array), 34962), componentType: 5126, count: pos.count, type: 'VEC2' }) - 1;
    const idxArr = g.index.array;
    const big = pos.count > 65535;
    const ia = accessors.push({
      bufferView: pushBuf(big ? new Uint32Array(idxArr) : new Uint16Array(idxArr), 34963),
      componentType: big ? 5125 : 5123, count: idxArr.length, type: 'SCALAR',
    }) - 1;
    const col = new THREE.Color(p.mat.color);
    materials.push({
      name: p.name,
      pbrMetallicRoughness: { baseColorFactor: [col.r, col.g, col.b, 1], metallicFactor: p.mat.metal, roughnessFactor: p.mat.rough },
      doubleSided: !!p.mat.double,
    });
    meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: pa, NORMAL: na, TEXCOORD_0: ua }, indices: ia, material: i }] });
    nodes.push({ name: p.name, mesh: i });
  });
  const json = {
    asset: { version: '2.0', generator: 'Shotric 3D Studio Sculpted Model Generator', extras: { product } },
    scene: 0,
    scenes: [{ name: product, nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews,
    buffers: [{ byteLength: offset }],
  };
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const total = 12 + 8 + js.length + 8 + bin.length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(file, Buffer.concat([head, jh, js, bh, bin]));
  const tris = model.parts.reduce((s, p) => s + p.geo.index.count / 3, 0);
  console.log(`${path.basename(file).padEnd(22)} ${(total / 1024).toFixed(0).padStart(5)} KB  ${String(Math.round(tris)).padStart(6)} tris  meshes: ${model.parts.map((p) => p.name).join(', ')}`);
}

const jobs = {
  'boxing-gloves': boxingGlove,
  'mma-gloves': mmaGlove,
  'head-guard': headGuard,
  'rash-guard': () => athleticTop('rash'),
  'boxing-shorts': boxingShorts,
  't-shirt': () => athleticTop('tee'),
  'punching-bag': punchingBag,
};
for (const [name, build] of Object.entries(jobs)) {
  const m = build();
  m.parts.forEach((p) => { if (!p.geo || !p.geo.index.count) throw new Error(`Empty mesh ${p.name} in ${name}`); });
  normalise(m);
  writeGLB(m, path.join(OUT, `${name}.glb`), name);
}
