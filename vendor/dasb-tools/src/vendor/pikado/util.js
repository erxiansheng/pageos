// Extracted from Pikado core/util.js. See LICENSE and UPSTREAM.md.
export function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}


export function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

