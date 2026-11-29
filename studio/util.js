// Small shared helpers for the Design Studio

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));

/** Layers keep the original uploaded File here (not serialisable, not part of undo history). */
export const artworkFiles = new Map();

export function dataUrlToBlob(dataUrl) {
  const [head, b64] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const safeName = (s) => String(s || 'file').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60);

export const ACCEPTED_ART = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
export const MAX_ART_BYTES = 10 * 1024 * 1024;

/**
 * Read an uploaded image and downscale it to a web-friendly size for the 3D preview.
 * Returns { src: dataURL, aspect, width, height }.  PNG keeps transparency.
 */
export function prepareArtwork(file, maxDim = 1024) {
  return new Promise((resolve, reject) => {
    if (!ACCEPTED_ART.includes(file.type)) return reject(new Error('Unsupported file type. Please upload PNG, JPG, WebP or SVG.'));
    if (file.size > MAX_ART_BYTES) return reject(new Error('File is larger than 10 MB.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth || 512, h = img.naturalHeight || 512;
      if (!w || !h) { w = 512; h = 512; }
      const k = Math.min(1, maxDim / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      c.getContext('2d').drawImage(img, 0, 0, cw, ch);
      URL.revokeObjectURL(url);
      const keepAlpha = file.type !== 'image/jpeg';
      resolve({ src: c.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.9), aspect: cw / ch, width: w, height: h });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this image.')); };
    img.src = url;
  });
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function formatDate(s) {
  try { return new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return s; }
}

const KEY = 'shotric-studio-v3';
export const local = {
  get(k, fb) { try { const v = JSON.parse(localStorage.getItem(KEY + ':' + k)); return v ?? fb; } catch { return fb; } },
  set(k, v) { try { localStorage.setItem(KEY + ':' + k, JSON.stringify(v)); } catch { /* storage full / private mode */ } },
};
