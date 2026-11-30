// Extracted unchanged from Pikado tools/wand.js. See LICENSE and UPSTREAM.md.
function channelDistance(d, i, r, g, b, a) {
  if (d[i + 3] === 0 && a === 0) return 0; // transparent matches transparent
  const dr = Math.abs(d[i] - r);
  const dg = Math.abs(d[i + 1] - g);
  const db = Math.abs(d[i + 2] - b);
  const da = Math.abs(d[i + 3] - a);
  let m = dr > dg ? dr : dg;
  if (db > m) m = db;
  if (da > m) m = da;
  return m;
}

/**
 * Flood/global colour selection.
 *
 * With anti-alias on, pixels whose colour distance sits inside a ramp around
 * the tolerance get partial coverage, which produces a soft edge exactly where
 * the region stops matching instead of a hard 0/255 cut.
 *
 * @param {ImageData} img
 * @param {number} sx seed x
 * @param {number} sy seed y
 * @param {number} tol 0..255
 * @param {{contiguous?:boolean, antialias?:boolean}} opts
 * @returns {Uint8ClampedArray} coverage mask
 */
export function wandMask(img, sx, sy, tol, { contiguous = true, antialias = true } = {}) {
  const w = img.width;
  const h = img.height;
  const d = img.data;
  const out = new Uint8ClampedArray(w * h);
  const seed = (sy * w + sx) * 4;
  const r0 = d[seed];
  const g0 = d[seed + 1];
  const b0 = d[seed + 2];
  const a0 = d[seed + 3];

  const ramp = antialias ? Math.max(1, tol * 0.25 + 1) : 0;
  const hi = tol + ramp;
  const lo = tol - ramp;
  const coverage = (dv) => {
    if (!ramp) return dv <= tol ? 255 : 0;
    if (dv <= lo) return 255;
    if (dv >= hi) return 0;
    return Math.round((255 * (hi - dv)) / (2 * ramp));
  };

  if (!contiguous) {
    for (let p = 0, i = 0; p < w * h; p++, i += 4) {
      out[p] = coverage(channelDistance(d, i, r0, g0, b0, a0));
    }
    return out;
  }

  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const start = sy * w + sx;
  stack[top++] = start;
  seen[start] = 1;
  while (top > 0) {
    const p = stack[--top];
    const dv = channelDistance(d, p * 4, r0, g0, b0, a0);
    const cov = coverage(dv);
    if (!cov) continue;
    out[p] = cov;
    // Ramp pixels are the soft boundary: include them, but do not grow through.
    if (dv > tol) continue;
    const x = p % w;
    const y = (p / w) | 0;
    if (x > 0 && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
    if (x < w - 1 && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
    if (y > 0 && !seen[p - w]) { seen[p - w] = 1; stack[top++] = p - w; }
    if (y < h - 1 && !seen[p + w]) { seen[p + w] = 1; stack[top++] = p + w; }
  }
  return out;
}

