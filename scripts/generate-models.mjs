/**
 * SHOTRIC — placeholder GLB generator
 * ------------------------------------------------------------------
 * Generates the PLACEHOLDER 3D models used by the Design Studio.
 * These are procedural low-poly shapes, NOT final production models.
 * Replace each file in /public/models with a real Blender export that keeps
 * the same mesh names (see public/models/README.md), or upload new GLBs from
 * the Studio Admin dashboard.
 *
 * Every product is exported as one GLB with SEPARATE named meshes (one per
 * editable section), real UV coordinates, smooth normals and PBR materials.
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

/* ───────────────────────── geometry helpers ───────────────────────── */
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function deform(g, fn) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = fn(p.getX(i), p.getY(i), p.getZ(i));
    p.setXYZ(i, r[0], r[1], r[2]);
  }
  p.needsUpdate = true;
  return g;
}

function place(g, o = {}) {
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = o;
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  g.applyMatrix4(m);
  return g;
}

/** Area-weighted smooth normals that are continuous across UV seams. */
function smooth(g) {
  const p = g.attributes.position;
  const idx = g.index.array;
  const key = (i) => `${Math.round(p.getX(i) * 1e4)}_${Math.round(p.getY(i) * 1e4)}_${Math.round(p.getZ(i) * 1e4)}`;
  const acc = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i], i1 = idx[i + 1], i2 = idx[i + 2];
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
    n.subVectors(c, b); t.subVectors(a, b); n.cross(t);
    for (const v of [i0, i1, i2]) {
      const k = key(v);
      const s = acc.get(k) || new THREE.Vector3();
      s.add(n); acc.set(k, s);
    }
  }
  const nm = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const v = acc.get(key(i)).clone();
    if (v.lengthSq() === 0) v.set(0, 1, 0); else v.normalize();
    nm.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('normal', nm);
  return g;
}

/** Keep the triangles whose centroid satisfies pred(x,y,z). Re-indexes vertices. */
function split(g, pred) {
  // pred(x,y,z,u,v) receives the triangle centroid and its UV centroid
  const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, idx = g.index.array;
  const map = new Map();
  const pos = [], nor = [], uvs = [], ind = [];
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
  if (!ind.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(ind);
  return out;
}

const merge = (list) => mergeGeometries(list.map((g) => { const c = g.clone(); return c; }), false);
const tube = (g) => smooth(g);

function capsuleBetween(a, b, radius, seg = 10) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(radius, radius, len, seg, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.applyQuaternion(q);
  const mid = A.clone().add(B).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

/* ───────────────────────── model builders ───────────────────────── */
const mat = (color, o = {}) => ({ color, rough: 0.5, metal: 0, double: false, ...o });
const part = (name, geo, m) => ({ name, geo, mat: m });

function glove(kind) {
  const mma = kind === 'mma';
  const S = mma ? { rx: 0.52, ry: 0.46, rz: 0.4, curl: 0.12, cy: 0.16 } : { rx: 0.64, ry: 0.66, rz: 0.52, curl: 0.34, cy: 0.22 };
  // open at the very bottom (hidden inside the wrist) so every vertex has a defined radial direction
  const body = new THREE.SphereGeometry(1, 80, 60, 0, Math.PI * 2, 0, Math.PI - 0.12);
  deform(body, (x, y, z) => {
    // blend the sphere towards a rounded box for a glove-like silhouette
    const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1;
    let bx = lerp(x, (x / m) * 0.86, 0.32), by = lerp(y, (y / m) * 0.86, 0.32), bz = lerp(z, (z / m) * 0.86, 0.32);
    // lower part becomes a cylinder that meets the wrist
    const h = Math.hypot(bx, bz);
    if (h > 1e-6) {
      const R = lerp(h, 0.8, smoothstep(0.05, -0.85, by));
      bx = (bx / h) * R; bz = (bz / h) * R;
    }
    const lo = smoothstep(0.2, -1, by);
    const k = lerp(1, 0.8, lo);
    const up = smoothstep(-0.1, 1, by);
    const X = bx * S.rx * k * (1 + 0.06 * up);
    const Y = by * S.ry + S.cy;
    let Z = bz * S.rz * k - S.curl * up * up;
    if (Z < 0 && by < 0.2) Z *= 0.93;
    return [X, Y, Z];
  });
  smooth(body);
  // panel borders follow the sphere's grid lines (row 14 of 60, column 40 of 80) => clean edges
  const parts = [];
  const KV = 1 - 14 / 60;
  const knuckle = split(body, (x, y, z, u, v) => v > KV);
  const back = split(body, (x, y, z, u, v) => v <= KV && u < 0.5);
  const palm = split(body, (x, y, z, u, v) => v <= KV && u >= 0.5);
  const leather = { rough: 0.45, double: false };
  parts.push(part('Back', back, mat('#141414', leather)));
  parts.push(part('Palm', palm, mat('#1d1d1d', leather)));
  parts.push(part('Knuckle', knuckle, mat('#E11D48', leather)));

  if (mma) {
    const fingers = [];
    [-0.3, -0.1, 0.1, 0.3].forEach((x, i) => {
      const f = new THREE.CapsuleGeometry(0.09, 0.3 - Math.abs(x) * 0.15, 8, 20);
      place(f, { x, y: S.cy + S.ry + 0.1, z: -0.08, sz: 0.9 });
      fingers.push(smooth(f));
    });
    parts.push(part('Fingers', merge(fingers), mat('#1d1d1d', leather)));
    const thumb = new THREE.CapsuleGeometry(0.14, 0.34, 8, 20);
    place(thumb, { x: 0.43, y: 0.0, z: -0.2, rz: 0.55, sz: 0.85 });
    parts.push(part('Thumb', smooth(thumb), mat('#141414', leather)));
  } else {
    const thumb = new THREE.CapsuleGeometry(0.18, 0.52, 10, 24);
    place(thumb, { x: 0.5, y: 0.0, z: -0.27, rz: 0.38, rx: -0.1, sz: 0.9 });
    parts.push(part('Thumb', smooth(thumb), mat('#141414', leather)));
  }

  const wTop = -0.38;
  const wH = mma ? 0.45 : 0.55;
  const wrist = new THREE.CylinderGeometry(0.4, 0.38, wH, 56, 6, true);
  place(wrist, { y: wTop - wH / 2 + 0.04, sz: 0.82 });
  parts.push(part('Wrist', smooth(wrist), mat('#141414', { rough: 0.6, double: true })));

  const cTop = wTop - wH + 0.04;
  const cH = mma ? 0.5 : 0.6;
  const cuff = new THREE.CylinderGeometry(0.44, 0.48, cH, 56, 6, true);
  place(cuff, { y: cTop - cH / 2, sz: 0.84 });
  parts.push(part('Cuff', smooth(cuff), mat('#E11D48', { rough: 0.6, double: true })));

  const strap = new THREE.CylinderGeometry(0.476, 0.486, 0.18, 56, 1, true);
  place(strap, { y: cTop - cH * 0.62, sz: 0.84 });
  parts.push(part('Strap', smooth(strap), mat('#0a0a0a', { rough: 0.8, double: true })));

  const pipe = new THREE.TorusGeometry(1, 0.028, 12, 72);
  place(pipe, { rx: Math.PI / 2, y: cTop + 0.005, sx: 0.445, sy: 1, sz: 0.445 * 0.84 });
  parts.push(part('Piping', smooth(pipe), mat('#f5f5f5', { rough: 0.5 })));
  return { parts, size: 2.4 };
}

function headGuard() {
  const shell = new THREE.SphereGeometry(1, 96, 72);
  deform(shell, (x, y, z) => [x * 0.64, y * 0.7, z * 0.74]);
  smooth(shell);
  // all borders sit on grid lines of the 96x72 sphere => clean edges
  const keep = (x, y, z, u, v) => {
    if (v < 0.3889) return false;                           // neck opening (row 44)
    if (u > 0.656 && u < 0.844 && v < 0.5833) return false; // face opening (columns 63-81, down from row 30)
    return true;
  };
  const crown = split(shell, (x, y, z, u, v) => keep(x, y, z, u, v) && v > 0.75);
  const isForehead = (u, v) => v > 0.6389 && v <= 0.75 && u > 0.5;
  const forehead = split(shell, (x, y, z, u, v) => keep(x, y, z, u, v) && isForehead(u, v));
  const back = split(shell, (x, y, z, u, v) => keep(x, y, z, u, v) && v <= 0.75 && !isForehead(u, v) && u > 0.125 && u < 0.375);
  const cheeks = split(shell, (x, y, z, u, v) => keep(x, y, z, u, v) && v <= 0.75 && !isForehead(u, v) && !(u > 0.125 && u < 0.375));
  const leather = { rough: 0.45, double: true };
  const parts = [
    part('Crown', crown, mat('#141414', leather)),
    part('Forehead', forehead, mat('#E11D48', leather)),
    part('Cheeks', cheeks, mat('#1d1d1d', leather)),
    part('Back', back, mat('#141414', leather)),
  ];
  const chin = new THREE.CapsuleGeometry(0.1, 0.5, 8, 20);
  place(chin, { rz: Math.PI / 2, y: -0.34, z: -0.62 });
  parts.push(part('Chin', smooth(chin), mat('#E11D48', leather)));
  const trim = new THREE.TorusGeometry(1, 0.035, 12, 96);
  const rad = Math.sqrt(1 - Math.pow(0.24 / 0.7, 2));
  place(trim, { rx: Math.PI / 2, y: -0.24, sx: 0.64 * rad, sz: 0.74 * rad });
  parts.push(part('Trim', smooth(trim), mat('#f5f5f5')));
  return { parts, size: 2.4 };
}

function top(kind) {
  const long = kind === 'rash';
  const H = 1.7;
  const torso = new THREE.CylinderGeometry(1, 1, 1, 72, 28, true);
  deform(torso, (x, y, z) => {
    const yn = y; // -0.5..0.5
    let r;
    if (long) {
      r = lerp(0.5, 0.56, smoothstep(-0.5, 0.15, yn));
    } else {
      r = lerp(0.62, 0.68, smoothstep(-0.5, 0.15, yn));
    }
    const sh = smoothstep(0.34, 0.5, yn);
    r = lerp(r, 0.2, sh);
    const depth = long ? 0.52 : 0.58;
    return [x * r, yn * H, z * r * depth * (1 - 0.1 * sh)];
  });
  smooth(torso);
  const hemY = -0.74;
  const front = split(torso, (x, y, z) => y > hemY && z < 0);
  const back = split(torso, (x, y, z) => y > hemY && z >= 0);
  const hem = split(torso, (x, y, z) => y <= hemY);
  const fabric = { rough: 0.8, double: true };
  const parts = [
    part('Front', front, mat('#E11D48', fabric)),
    part('Back', back, mat('#E11D48', fabric)),
    part('Hem', hem, mat('#111111', fabric)),
  ];
  const sleeves = [];
  const len = long ? 1.15 : 0.5;
  const rTop = long ? 0.19 : 0.22, rBot = long ? 0.14 : 0.2;
  const ang = long ? 0.85 : 0.8;
  for (const side of [1, -1]) {
    const d = new THREE.Vector3(Math.cos(ang) * side, -Math.sin(ang), 0);
    const s = new THREE.CylinderGeometry(rTop, rBot, len, 40, 8, true);
    const phi = Math.atan2(-d.x, d.y);
    s.rotateZ(phi);
    const start = new THREE.Vector3(0.4 * side, 0.66, 0);
    const mid = start.clone().add(d.clone().multiplyScalar(len / 2));
    s.translate(mid.x, mid.y, mid.z);
    sleeves.push(smooth(s));
  }
  parts.push(part('Sleeves', merge(sleeves), mat(long ? '#111111' : '#E11D48', fabric)));
  const collar = new THREE.TorusGeometry(1, 0.035, 12, 64);
  place(collar, { rx: Math.PI / 2, y: 0.5 * H, sx: 0.2, sz: 0.2 * 0.58 });
  parts.push(part('Collar', smooth(collar), mat('#111111', fabric)));
  return { parts, size: 2.4 };
}

function shorts() {
  const waist = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true);
  place(waist, { y: 0.83, sx: 0.6, sy: 0.17, sz: 0.38 });
  const hip = new THREE.CylinderGeometry(1, 1, 1, 72, 12, true);
  deform(hip, (x, y, z) => {
    const r = lerp(1.02, 1.0, y + 0.5);
    return [x * 0.6 * r, y * 0.7 + 0.4, z * 0.41 * r];
  });
  smooth(hip);
  const front = split(hip, (x, y, z) => z < 0);
  const back = split(hip, (x, y, z) => z >= 0);
  const legs = [];
  for (const sx of [-1, 1]) {
    const l = new THREE.CylinderGeometry(0.29, 0.33, 1.05, 48, 10, true);
    place(l, { x: 0.295 * sx, y: -0.2, sz: 1.08 });
    legs.push(smooth(l));
  }
  const legAll = merge(legs);
  const legsMain = split(legAll, (x, y, z) => y > -0.62);
  const hems = split(legAll, (x, y, z) => y <= -0.62);
  const stripes = [];
  for (const sx of [-1, 1]) {
    const b = new THREE.BoxGeometry(0.05, 1.5, 0.16, 1, 8, 1);
    place(b, { x: 0.63 * sx, y: 0.02 });
    stripes.push(smooth(b));
  }
  const fabric = { rough: 0.35, double: true };
  const parts = [
    part('Waistband', smooth(waist), mat('#111111', fabric)),
    part('Front', front, mat('#E11D48', fabric)),
    part('Back', back, mat('#E11D48', fabric)),
    part('Legs', legsMain, mat('#E11D48', fabric)),
    part('Hems', hems, mat('#111111', fabric)),
    part('SideStripes', merge(stripes), mat('#f5f5f5', fabric)),
  ];
  return { parts, size: 2.4 };
}

function punchingBag() {
  const body = new THREE.CylinderGeometry(0.55, 0.55, 2.4, 72, 24, true);
  smooth(body);
  const front = split(body, (x, y, z) => z < 0);
  const back = split(body, (x, y, z) => z >= 0);
  const topCap = new THREE.SphereGeometry(0.55, 56, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  place(topCap, { y: 1.2, sy: 0.32 });
  const botCap = new THREE.CircleGeometry(0.55, 56);
  place(botCap, { rx: Math.PI / 2, y: -1.2 });
  const bands = [];
  for (const y of [0.85, -0.85, 1.08, -1.08]) {
    const b = new THREE.CylinderGeometry(0.565, 0.565, 0.1, 64, 1, true);
    place(b, { y });
    bands.push(smooth(b));
  }
  const chains = [];
  const topPt = [0, 2.15, 0];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    chains.push(capsuleBetween([Math.cos(a) * 0.42, 1.3, Math.sin(a) * 0.42], topPt, 0.025, 8));
  }
  const ring = new THREE.TorusGeometry(0.1, 0.03, 10, 28);
  place(ring, { y: 2.22 });
  const leather = { rough: 0.5, double: true };
  const parts = [
    part('Front', front, mat('#141414', leather)),
    part('Back', back, mat('#141414', leather)),
    part('TopCap', smooth(topCap), mat('#E11D48', leather)),
    part('BottomCap', smooth(botCap), mat('#E11D48', leather)),
    part('Bands', merge(bands), mat('#E11D48', leather)),
    part('Chains', merge(chains), mat('#9a9a9a', { rough: 0.35, metal: 0.9 })),
    part('Ring', smooth(ring), mat('#9a9a9a', { rough: 0.35, metal: 0.9 })),
  ];
  return { parts, size: 2.6 };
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
    asset: {
      version: '2.0',
      generator: 'Shotric placeholder model generator (scripts/generate-models.mjs)',
      extras: { placeholder: true, product, note: 'PLACEHOLDER procedural model. Replace with a production Blender export using the same mesh names.' },
    },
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
  console.log(`${path.basename(file).padEnd(22)} ${(total / 1024).toFixed(0).padStart(5)} KB  ${String(tris).padStart(6)} tris  meshes: ${model.parts.map((p) => p.name).join(', ')}`);
}

const jobs = {
  'boxing-gloves': () => glove('boxing'),
  'mma-gloves': () => glove('mma'),
  'head-guard': () => headGuard(),
  'rash-guard': () => top('rash'),
  'boxing-shorts': () => shorts(),
  't-shirt': () => top('tee'),
  'punching-bag': () => punchingBag(),
};
for (const [name, build] of Object.entries(jobs)) {
  const m = build();
  m.parts.forEach((p) => { if (!p.geo) throw new Error(`Empty mesh ${p.name} in ${name}`); });
  normalise(m);
  writeGLB(m, path.join(OUT, `${name}.glb`), name);
}
