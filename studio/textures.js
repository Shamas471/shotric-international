import * as THREE from 'three';

/* Procedural surface textures (no external files, tiny, generated once). */
const cache = new Map();

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function bumpCanvas(kind) {
  const r = rng(7);
  if (kind === 'grain') {
    // pebbled cowhide grain: many soft round bumps + creases
    const c = makeCanvas(512); const g = c.getContext('2d');
    g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5200; i++) {
      const x = r() * 512, y = r() * 512, rad = 3 + r() * 5;
      for (const [ox, oy] of [[0, 0], [-512, 0], [512, 0], [0, -512], [0, 512]]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, rad, 0, 7); g.fill();
      }
    }
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
    for (let i = 0; i < 220; i++) {
      g.beginPath(); let x = r() * 512, y = r() * 512; g.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 26; y += (r() - 0.5) * 26; g.lineTo(x, y); }
      g.stroke();
    }
    return c;
  }
  if (kind === 'micro') {
    const c = makeCanvas(256); const g = c.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 14000; i++) {
      const v = 110 + Math.floor(r() * 50);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(r() * 256, r() * 256, 1.5, 1.5);
    }
    return c;
  }
  if (kind === 'weave') {
    const c = makeCanvas(64); const g = c.getContext('2d');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const over = (x + y) % 2 === 0;
      const gr = over ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
      gr.addColorStop(0, '#444'); gr.addColorStop(0.5, '#cfcfcf'); gr.addColorStop(1, '#444');
      g.fillStyle = gr; g.fillRect(x * 8, y * 8, 8, 8);
    }
    return c;
  }
  return null;
}

export function getBumpTexture(kind, repeat = 6) {
  if (!kind || kind === 'none') return null;
  const key = `${kind}:${repeat}`;
  if (cache.has(key)) return cache.get(key);
  const canvas = bumpCanvas(kind);
  if (!canvas) return null;
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  cache.set(key, t);
  return t;
}

/** Render a text layer to a transparent canvas texture. Returns { texture, aspect }. */
export function makeTextTexture(layer) {
  const size = 220;
  const font = `${layer.weight || 700} ${size}px "${layer.font || 'Inter'}", sans-serif`;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = font;
  const lines = String(layer.text || ' ').split('\n').slice(0, 4);
  const lineH = size * 1.15;
  const stroke = layer.outline ? Math.max(6, size * 0.06) : 0;
  const width = Math.ceil(Math.max(...lines.map((l) => measure.measureText(l).width), 20) + stroke * 2 + 40);
  const height = Math.ceil(lineH * lines.length + stroke * 2 + 20);
  const c = document.createElement('canvas');
  c.width = Math.min(4096, width); c.height = Math.min(2048, height);
  const k = Math.min(c.width / width, c.height / height);
  const g = c.getContext('2d');
  g.scale(k, k);
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  lines.forEach((l, i) => {
    const y = 10 + stroke + lineH * (i + 0.5);
    if (stroke) { g.lineWidth = stroke; g.strokeStyle = layer.outlineColor || '#000000'; g.strokeText(l, width / 2, y); }
    g.fillStyle = layer.color || '#ffffff'; g.fillText(l, width / 2, y);
  });
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, aspect: width / height };
}
