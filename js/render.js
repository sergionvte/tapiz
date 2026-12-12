"use strict";
// ---------- color helpers ----------
const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (rgb) => "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h, s, l) {
  s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

function palette(st) {
  const [h, s, l] = rgbToHsl(hexToRgb(st.base));
  const g = st.grad / 100;
  let top, bottomAuto, dot;
  if (st.theme === "dark") {
    top = hslToRgb(h, s, l);
    bottomAuto = hslToRgb(h, s, l * (1 - 0.63 * g));
    dot = hslToRgb(h, Math.min(1, s * 1.65), l * 0.18);
  } else {
    top = hslToRgb(h, s * 0.5, 0.95);
    bottomAuto = hslToRgb(h, s * 0.55, 0.95 - 0.15 * g);
    dot = hslToRgb(h, Math.min(1, s * 0.75), 0.66);
  }
  const bottom = st.bottomAuto ? bottomAuto : mix(top, hexToRgb(st.bottom), g);
  if (!st.dotAuto) dot = hexToRgb(st.dot);
  // Contrast pulls the pattern colour towards the plate colour.
  const plateMid = mix(top, bottom, 0.5);
  dot = mix(plateMid, dot, st.contrast / 100);
  return { top, mid: mix(top, bottom, 0.6), bottom, dot, autoDot: st.dotAuto, bottomAutoColor: bottomAuto };
}

// ---------- renderer ----------
// The wallpaper lives in its own W×H pixel space; `k` scales it onto the canvas and (ox, oy)
// is the wallpaper point drawn at the canvas origin. Pattern sizes are in "design pixels" of a
// 1080-px-wide phone, scaled by the short side, so the look is the same on every screen.
// Drag-to-move: st.panX/panY slide the design under the screen. They are in units of the design
// scale, so a moved design keeps its framing when the scale changes. Returns the offset in wallpaper
// px of the design point shown at the screen's top-left corner.
// Per-design settings (DESIGN_PARAMS in data.js): sliders from 0 to 100, 50 being the design's
// own look. knob() maps 0 → lo, 50 → mid and 100 → hi.
function knob(st, id, key, lo, mid, hi) {
  const raw = st.dp && st.dp[id] && st.dp[id][key], v = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) / 100 : 0.5;
  return v < 0.5 ? lo + (mid - lo) * v * 2 : mid + (hi - mid) * (v - 0.5) * 2;
}

// A discrete per-design choice (options list in DESIGN_PARAMS): 0 = automatic, 1.. = option.
function choice(st, id, key) {
  const v = st.dp && st.dp[id] && st.dp[id][key];
  return Number.isInteger(v) && v > 0 ? v : 0;
}

function camera(st, W, H) {
  const S = st.size * Math.min(W, H) / 1080;
  return { cx: (+st.panX || 0) * S, cy: (+st.panY || 0) * S };
}
// Material shapes that can be moved; grid shapes keep whole tiles in place.
const PAN_SHAPES = ["pastillas", "eclipses", "oleaje", "cubos", "trama"];

function render(canvas, st, view) {
  if (st.style === "material") return renderMaterial(canvas, st, view);
  if (st.style === "abstract" || st.style === "gradient") return renderArt(canvas, st, view);
  const { W, H } = view, k = view.k ?? 1, { cx, cy } = camera(st, W, H);
  const ox = (view.ox ?? 0) + cx, oy = (view.oy ?? 0) + cy; // design space: the screen is (cx, cy, W, H)
  const ctx = canvas.getContext("2d");
  const pal = palette(st);
  const css = (c) => `rgb(${c.map((v) => v.toFixed(1)).join(",")})`;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = "none"; ctx.globalAlpha = 1;
  ditheredPlate(ctx, canvas.width, canvas.height, pal, H, k, oy - cy); // the plate stays on the screen
  ctx.setTransform(k, 0, 0, k, -ox * k, -oy * k);

  const u = Math.min(W, H) / 1080;
  const c = st.size * u, r = c * st.dotSize / 200;
  const vis = { x0: Math.max(cx, ox), y0: Math.max(cy, oy),
                x1: Math.min(cx + W, ox + canvas.width / k), y1: Math.min(cy + H, oy + canvas.height / k) };
  const p = { W, H, c, r, vis };
  ctx.save();
  ctx.beginPath(); ctx.rect(cx, cy, W, H); ctx.clip();
  if (st.soft > 0 && "filter" in ctx) ctx.filter = `blur(${(st.soft / 100) * r * 0.9 * k}px)`;
  // Relief: an offset copy under the pattern, lighter for holes (a lit lower rim), darker for
  // raised marks (a cast shadow), so the plate reads as pressed or embossed.
  const rel = (st.relief || 0) / 100;
  if (rel > 0) {
    const lum = (q) => 0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2];
    const hole = lum(pal.dot) < lum(pal.mid);
    const d = Math.max(0.6, r * 0.42) * rel;
    const rim = hole ? mix(pal.mid, [255, 255, 255], st.theme === "dark" ? 0.32 : 0.7) : mix(pal.mid, [0, 0, 0], 0.55);
    ctx.save();
    ctx.translate(d * 0.35, d); ctx.globalAlpha = Math.min(1, 0.35 + 0.55 * rel);
    ctx.fillStyle = css(rim); ctx.strokeStyle = css(rim);
    drawPattern(ctx, st.pattern, p);
    ctx.restore();
  }
  ctx.fillStyle = css(pal.dot); ctx.strokeStyle = css(pal.dot);
  drawPattern(ctx, st.pattern, p);
  ctx.restore();

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  addGrain(ctx, canvas.width, canvas.height, st.grain, view.grainScale ?? 1);
}

// The plate gradient is computed per pixel row and dithered, so dark gradients show no bands.
function ditheredPlate(ctx, cw, ch, pal, H, k, oy) {
  const img = ctx.createImageData(cw, ch), d = img.data, row = new Float32Array(3);
  let s = 0x9e3779b9;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  for (let y = 0; y < ch; y++) {
    const t = Math.max(0, Math.min(1, (oy + (y + 0.5) / k) / H));
    const a = t < 0.5 ? pal.top : pal.mid, b = t < 0.5 ? pal.mid : pal.bottom, f = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    row[0] = a[0] + (b[0] - a[0]) * f; row[1] = a[1] + (b[1] - a[1]) * f; row[2] = a[2] + (b[2] - a[2]) * f;
    for (let x = 0, i = y * cw * 4; x < cw; x++, i += 4) {
      const n = rnd() - rnd(); // triangular, ±1 LSB
      d[i] = row[0] + n + 0.5; d[i + 1] = row[1] + n + 0.5; d[i + 2] = row[2] + n + 0.5; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Iterate lattice positions covering the visible rect (plus one cell of margin).
function* lattice(vis, step, origin, m) {
  const s = (v, o) => o + Math.floor((v - o) / step) * step - step * (m || 1);
  for (let y = s(vis.y0, origin.y); y < vis.y1 + step * (m || 1); y += step)
    for (let x = s(vis.x0, origin.x); x < vis.x1 + step * (m || 1); x += step) yield [x, y];
}
const hash2 = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

function drawPattern(ctx, id, p) {
  const { W, H, r, vis } = p;
  const TAU = Math.PI * 2;
  // Every lattice step is stretched (by under half a step) to fit a whole number of times across
  // the screen, and phased so the pattern is mirror-symmetric: equal margins at both edges.
  const fit = (s) => W / Math.max(1, Math.round(W / s));
  const ph = (s, alt) => { const v = (W / 2 - (alt ? s / 4 : s / 2)) % s; return v < 0 ? v + s : v; };
  const c = fit(p.c);
  const circle = (x, y, rr) => { ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU); };
  const diag = (fn) => { for (const [x, y] of lattice(vis, c, { x: ph(c, true), y: c / 4 })) { fn(x, y, 0); fn(x + c / 2, y + c / 2, 1); } };
  const hex = (s, fn) => { // hexagonal lattice with spacing s
    const dy = s * Math.sqrt(3) / 2, p0 = ph(s, true);
    const j0 = Math.floor(vis.y0 / dy) - 2;
    for (let j = j0; j * dy < vis.y1 + dy * 2; j++) {
      const off = (j & 1) ? s / 2 : 0, y = j * dy + dy / 2;
      for (let x = p0 + off + Math.floor((vis.x0 - s * 2 - p0) / s) * s; x < vis.x1 + s * 2; x += s) fn(x, y, j);
    }
  };
  ctx.beginPath();
  switch (id) {
    case "rejilla": { const s = fit(c / Math.SQRT2); for (const [x, y] of lattice(vis, s, { x: ph(s), y: s / 2 })) circle(x, y, r); ctx.fill(); break; }
    case "panal": { hex(fit(c / Math.pow(3, 0.25)), (x, y) => circle(x, y, r)); ctx.fill(); break; }
    case "semitono": {
      const s = fit(c / Math.SQRT2);
      for (const [x, y] of lattice(vis, s, { x: ph(s), y: s / 2 })) {
        const t = Math.max(0, Math.min(1, y / H));
        const rr = Math.min(s * 0.62, r * (0.15 + 1.75 * t * t));
        if (rr > 0.2) circle(x, y, rr);
      }
      ctx.fill(); break;
    }
    case "anillos": {
      ctx.lineWidth = Math.max(0.6, r * 0.42);
      diag((x, y) => circle(x, y, r * 1.15)); ctx.stroke(); break;
    }
    case "rombos": {
      const d = r * 1.3;
      diag((x, y) => { ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y); ctx.closePath(); });
      ctx.fill(); break;
    }
    case "placa": { // diamond tread plate: alternating slanted lozenges
      diag((x, y, alt) => { ctx.moveTo(x, y); ctx.ellipse(x, y, r * 1.9, r * 0.5, alt ? Math.PI / 4 : -Math.PI / 4, 0, TAU); });
      ctx.fill(); break;
    }
    case "cruces": {
      const a = r * 1.4, t = r * 0.62;
      diag((x, y) => { ctx.rect(x - a, y - t / 2, 2 * a, t); ctx.rect(x - t / 2, y - a, t, 2 * a); });
      ctx.fill("nonzero"); break;
    }
    case "triangulos": {
      const s = fit(c / Math.pow(3, 0.25)), t = r * 1.55;
      hex(s, (x, y, j) => {
        const up = (j & 1) ? -1 : 1;
        ctx.moveTo(x, y - t * up); ctx.lineTo(x + t * 0.866, y + t * 0.5 * up); ctx.lineTo(x - t * 0.866, y + t * 0.5 * up); ctx.closePath();
      });
      ctx.fill(); break;
    }
    case "escamas": {
      const s = fit(c * 0.9), rr = s / 2, p0 = ph(s, true);
      ctx.lineWidth = Math.max(0.6, r * 0.38);
      const dy = s * 0.5;
      for (let j = Math.floor(vis.y0 / dy) - 2; j * dy < vis.y1 + s; j++) {
        const y = j * dy, off = (j & 1) ? rr : 0;
        for (let x = p0 + off + Math.floor((vis.x0 - s * 2 - p0) / s) * s; x < vis.x1 + s; x += s) {
          ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, Math.PI);
        }
      }
      ctx.stroke(); break;
    }
    case "ondas": {
      const pY = c * 0.75, amp = c * 0.2, lam = fit(c * 1.6);
      ctx.lineWidth = Math.max(0.6, r * 0.7); ctx.lineJoin = "round";
      const step = Math.max(1, c / 10), wave = (x) => Math.cos((x - W / 2) / lam * TAU) * amp;
      for (let y = Math.floor(vis.y0 / pY) * pY - pY + pY / 2; y < vis.y1 + pY; y += pY) {
        ctx.moveTo(vis.x0 - step, y + wave(vis.x0 - step));
        for (let x = vis.x0; x <= vis.x1 + step; x += step) ctx.lineTo(x, y + wave(x));
      }
      ctx.stroke(); break;
    }
    case "chevron": {
      const pY = c * 0.7, w = fit(c * 0.7), a = c * 0.3;
      ctx.lineWidth = Math.max(0.6, r * 0.7); ctx.lineJoin = "miter";
      const x0 = (W / 2) % w + Math.floor((vis.x0 - w * 2) / w) * w;
      for (let y = Math.floor(vis.y0 / pY) * pY - pY; y < vis.y1 + pY; y += pY) {
        ctx.moveTo(x0, y + a);
        for (let x = x0, i = 1; x < vis.x1 + w; x += w / 2, i++) ctx.lineTo(x + w / 2, y + ((i & 1) ? 0 : a));
      }
      ctx.stroke(); break;
    }
    case "rayas": {
      const pp = c / Math.SQRT2;
      ctx.lineWidth = r * 0.9;
      const k0 = Math.floor((vis.x0 - vis.y1) / pp) - 2, k1 = Math.ceil((vis.x1 - vis.y0) / pp) + 2;
      for (let kk = k0; kk <= k1; kk++) { const x0 = kk * pp + ph(pp); ctx.moveTo(x0 + vis.y0 - pp, vis.y0 - pp); ctx.lineTo(x0 + vis.y1 + pp, vis.y1 + pp); }
      ctx.stroke(); break;
    }
    case "cuadricula": {
      const pp = fit(c / Math.SQRT2), t = Math.max(0.8, r * 0.35), p0 = ph(pp);
      for (let x = p0 + Math.floor((vis.x0 - pp - p0) / pp) * pp; x < vis.x1 + pp; x += pp) ctx.rect(x - t / 2, vis.y0, t, vis.y1 - vis.y0);
      for (let y = pp / 2 + Math.floor((vis.y0 - pp) / pp) * pp; y < vis.y1 + pp; y += pp) ctx.rect(vis.x0, y - t / 2, vis.x1 - vis.x0, t);
      ctx.fill("nonzero"); break;
    }
    case "ladrillo": {
      const bw = fit(c * 1.4), bh = c * 0.7, t = Math.max(0.8, r * 0.38), p0 = ph(bw, true);
      for (let j = Math.floor(vis.y0 / bh) - 1; j * bh < vis.y1 + bh; j++) {
        const y = j * bh;
        ctx.rect(vis.x0, y - t / 2, vis.x1 - vis.x0, t);
        const off = (j & 1) ? bw / 2 : 0;
        for (let x = p0 + off + Math.floor((vis.x0 - bw * 2 - p0) / bw) * bw; x < vis.x1 + bw; x += bw) ctx.rect(x - t / 2, y, t, bh);
      }
      ctx.fill("nonzero"); break;
    }
    case "fibra": {
      const half = fit(c / 2), t = half * Math.min(0.46, 0.12 + r / c), gap = (half - 2 * t) / 3, ga = ctx.globalAlpha;
      ctx.globalAlpha = ga * 0.85;
      for (const [x, y] of lattice(vis, half, { x: 0, y: 0 })) {
        const i = Math.round(x / half), j = Math.round(y / half);
        if ((i + j) & 1) { ctx.rect(x + 0.5, y + gap, half - 1, t); ctx.rect(x + 0.5, y + 2 * gap + t, half - 1, t); }
        else { ctx.rect(x + gap, y + 0.5, t, half - 1); ctx.rect(x + 2 * gap + t, y + 0.5, t, half - 1); }
      }
      ctx.fill("nonzero"); ctx.globalAlpha = ga; break;
    }
    case "hexagonos": {
      const s = fit(c * 1.1), R = s / Math.sqrt(3);
      ctx.lineWidth = Math.max(0.6, r * 0.38); ctx.lineJoin = "round";
      hex(s, (x, y) => {
        for (let i = 0; i < 6; i++) {
          const a = Math.PI / 6 + i * Math.PI / 3, px = x + R * Math.cos(a), py = y + R * Math.sin(a);
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.closePath();
      });
      ctx.stroke(); break;
    }
    case "damero": { const a = r * 0.95; diag((x, y) => ctx.rect(x - a, y - a, 2 * a, 2 * a)); ctx.fill(); break; }
    case "lunares": { diag((x, y, alt) => circle(x, y, alt ? r * 0.5 : r * 1.25)); ctx.fill(); break; }
    case "confeti": { // deterministic scatter: one dot per cell, position/size from a hash
      const s = fit(c * 0.8);
      for (const [x, y] of lattice(vis, s, { x: 0, y: 0 })) {
        const i = Math.round(x / s), j = Math.round(y / s);
        circle(x + (0.15 + 0.7 * hash2(i, j)) * s, y + (0.15 + 0.7 * hash2(j + 7919, i)) * s, r * (0.35 + 0.9 * hash2(i + 104729, j + 31)));
      }
      ctx.fill(); break;
    }
    case "destellos": { // four-point sparkles, large and small alternating
      const star = (x, y, a) => {
        const q = a * 0.1;
        ctx.moveTo(x, y - a);
        ctx.quadraticCurveTo(x + q, y - q, x + a, y); ctx.quadraticCurveTo(x + q, y + q, x, y + a);
        ctx.quadraticCurveTo(x - q, y + q, x - a, y); ctx.quadraticCurveTo(x - q, y - q, x, y - a); ctx.closePath();
      };
      const big = Math.min(r * 2.4, c * 0.34);
      diag((x, y, alt) => star(x, y, alt ? big * 0.45 : big)); ctx.fill(); break;
    }
    case "laberinto": { // one diagonal per cell, chosen by a hash: a random maze
      const s = fit(c * 0.75);
      ctx.lineWidth = Math.max(0.6, r * 0.45); ctx.lineCap = "round";
      for (const [x, y] of lattice(vis, s, { x: 0, y: 0 })) {
        if (hash2(Math.round(x / s), Math.round(y / s)) < 0.5) { ctx.moveTo(x, y); ctx.lineTo(x + s, y + s); }
        else { ctx.moveTo(x + s, y); ctx.lineTo(x, y + s); }
      }
      ctx.stroke(); ctx.lineCap = "butt"; break;
    }
    case "meandro": { // Truchet quarter arcs that join into continuous winding lines
      const s = fit(c * 0.9), h = s / 2;
      ctx.lineWidth = Math.max(0.6, r * 0.42);
      for (const [x, y] of lattice(vis, s, { x: 0, y: 0 })) {
        if (hash2(Math.round(x / s) + 31, Math.round(y / s) - 17) < 0.5) {
          ctx.moveTo(x + h, y); ctx.arc(x, y, h, 0, Math.PI / 2);
          ctx.moveTo(x + h, y + s); ctx.arc(x + s, y + s, h, Math.PI, Math.PI * 1.5);
        } else {
          ctx.moveTo(x + s, y + h); ctx.arc(x + s, y, h, Math.PI / 2, Math.PI);
          ctx.moveTo(x, y + h); ctx.arc(x, y + s, h, -Math.PI / 2, 0);
        }
      }
      ctx.stroke(); break;
    }
    case "terrazo": { // stone chips: irregular polygons scattered on a jittered lattice
      const s = fit(c * 1.1);
      for (const [x, y] of lattice(vis, s, { x: 0, y: 0 })) {
        const i = Math.round(x / s), j = Math.round(y / s);
        for (let m = 0; m < 2; m++) {
          const hh = (q) => hash2(i * 3 + m * 977 + q * 131, j * 5 - m * 613 + q * 71);
          const cx = x + (m ? hh(1) : 0.2 + 0.6 * hh(1)) * s, cy = y + (m ? hh(2) : 0.2 + 0.6 * hh(2)) * s, R = r * (m ? 0.45 + 0.5 * hh(3) : 0.9 + 1.1 * hh(3));
          const n = 4 + Math.floor(hh(4) * 3), rot = hh(5) * TAU;
          for (let v = 0; v < n; v++) {
            const a = rot + v / n * TAU, rr = R * (0.65 + 0.45 * hh(10 + v));
            v ? ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
          }
          ctx.closePath();
        }
      }
      ctx.fill(); break;
    }
    default: diag((x, y) => circle(x, y, r)); ctx.fill();
  }
}

// ---------- material styles: big layered multicolour shapes ----------
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Palette colours interpolated to st.layers stops. The light theme uses the palette's designed
// light version (PALETTES entry [3]: same length, same roles and order, index 0 = ground), so
// the light and dark wallpapers of one design are the same picture in two keys. Palettes without
// one (mono, custom) get the algorithmic fallback below.
function materialColors(st) {
  const entry = PALETTES.find(([id]) => id === st.palette) || PALETTES[0], light = st.theme === "light";
  let base;
  if (st.palette === "custom") base = (st.custom || DEFAULT_CUSTOM).map(hexToRgb);
  else if (entry[2]) base = (light && entry[3] ? entry[3] : entry[2]).map(hexToRgb);
  else { const [h, s] = rgbToHsl(hexToRgb(st.base)); base = [0, 1, 2, 3, 4, 5, 6].map((i) => hslToRgb(h, Math.max(0.15, s) * (1 - i * 0.06), 0.08 + i * 0.12)); }
  if (light && !(entry[3] && st.palette !== "custom")) base = lightPalette(base);
  const n = Math.max(2, st.layers || base.length), out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * (base.length - 1), j = Math.min(base.length - 2, Math.floor(t));
    out.push(mix(base[j], base[j + 1], t - j));
  }
  return out;
}

// Light theme fallback, the same recipe the designed light palettes start from: the ground
// becomes a light tint of its own hue (coloured, never white), and every other colour keeps its
// hue and the contrast it had against the dark ground (a little softened), so each role reads
// the same in both themes — the dark ground's near tones become soft tints, mid accents deepen
// slightly and the light creams turn into deep inks.
const relLum = (c) => 0.2126 * srgbToLin(c[0]) + 0.7152 * srgbToLin(c[1]) + 0.0722 * srgbToLin(c[2]);
function oklchRgb(L, C, h) { // shrinks chroma until the colour fits in sRGB
  const ca = Math.cos(h), sa = Math.sin(h), out = [0, 0, 0];
  for (let c = C; ; c *= 0.94) {
    const A = c * ca, B = c * sa;
    let l = L + 0.3963377774 * A + 0.2158037573 * B, m = L - 0.1055613458 * A - 0.0638541728 * B, s = L - 0.0894841775 * A - 1.2914855480 * B;
    l = l * l * l; m = m * m * m; s = s * s * s;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
          bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s, e = 1e-4;
    if ((r >= -e && r <= 1 + e && g >= -e && g <= 1 + e && bl >= -e && bl <= 1 + e) || c < 0.002) { oklabInto(L, A, B, out); return out; }
  }
}
function lightPalette(cols) {
  const labs = cols.map(rgbToOklab), [, a0, b0] = labs[0], C0 = Math.hypot(a0, b0), h0 = Math.atan2(b0, a0);
  const ground = oklchRgb(0.9, Math.min(0.06, Math.max(0.03, C0 * 0.8)), h0);
  const Yg = relLum(ground), Y0 = relLum(cols[0]);
  return cols.map((c, i) => {
    if (i === 0) return ground;
    // The deepest inks stop at about L 0.37: rich colour rather than near black, so the light
    // version stays light overall.
    const Y = relLum(c), ratio = Math.pow((Math.max(Y, Y0) + 0.05) / (Math.min(Y, Y0) + 0.05), 0.8);
    const target = Math.max(0.05, (Yg + 0.05) / ratio - 0.05);
    // Creams and other highlights would deepen into brown or olive: like a designer swapping
    // ground and text, they become deep inks of the ground's hue instead.
    const [L, a, b] = labs[i], C = Math.hypot(a, b), w = Math.max(clamp01((0.07 - C) / 0.04), clamp01((L - 0.74) / 0.12)) * clamp01(C0 / 0.02); // a grey ground has no hue to lend
    const ha = a * (1 - w) + Math.cos(h0) * C0 * w, hb = b * (1 - w) + Math.sin(h0) * C0 * w;
    const Cn = Math.max(C, w * C0 * 1.3), h = Math.atan2(hb, ha);
    let lo = 0.05, hi = 0.9, rgb = ground; // lightness with that luminance, by bisection
    for (let k = 0; k < 24; k++) {
      const m = (lo + hi) / 2; rgb = oklchRgb(m, Cn * (m > 0.75 ? 0.8 : 1.15), h);
      if (relLum(rgb) > target) hi = m; else lo = m;
    }
    return rgb;
  });
}

function renderMaterial(canvas, st, view) {
  const { W, H } = view, k = view.k ?? 1, { cx, cy } = PAN_SHAPES.includes(st.shape) ? camera(st, W, H) : { cx: 0, cy: 0 };
  const ox = (view.ox ?? 0) + cx, oy = (view.oy ?? 0) + cy; // design space: the screen is (cx, cy, W, H)
  const ctx = canvas.getContext("2d");
  const cols = materialColors(st), N = cols.length;
  const css = (c) => `rgb(${c.map((v) => v.toFixed(1)).join(",")})`;
  const u = Math.min(W, H) / 1080, S = st.size * u, TAU = Math.PI * 2, ov = 0.5;
  // Grid: a whole number of square-ish tiles across the short side (st.tiles) and down the long
  // side. The app only offers tile counts whose cells stay square to within ~1.5 %.
  // On a landscape screen st.band (the menu bar height) can be left out of the fit: the grid then
  // fits exactly below it and the strip behind the menu bar shows a cut-off extra row.
  const band = W > H ? Math.max(0, Math.min(H * 0.25, st.band || 0)) : 0, Hu = H - band;
  const shortSide = Math.min(W, Hu), longSide = Math.max(W, Hu);
  const nS = Math.max(1, Math.round(st.tiles || shortSide / (S * 9)));
  const g = shortSide / nS, nL = Math.max(1, Math.round(longSide / g));
  // st.tilesCut: square tiles that don't divide the long side; they are centred and the long
  // side gets equal cut-off cells at both ends instead of stretching.
  const cut = !!st.tilesCut, nLc = cut ? Math.ceil(longSide / g - 1e-6) : nL; // edge cells show over half a tile
  const nx = W <= Hu ? nS : nLc, ny = W <= Hu ? nLc : nS;
  const gx = cut && W > Hu ? g : W / nx, gy = cut && W <= Hu ? g : Hu / ny;
  const offX = (W - nx * gx) / 2, offY = (Hu - ny * gy) / 2; // zero unless cut
  const rng = mulberry32(st.seed * 9973 + 17);
  const inks = N > 2 ? cols.slice(1) : cols;
  const cellRng = (i, j) => mulberry32(st.seed * 131 + i * 7919 + j * 104729);
  const pick = (r, not) => { let c, t = 0; do { c = inks[Math.floor(r() * inks.length)]; } while (c === not && ++t < 8); return c; };
  const rrect = (x, y, w, h, r) => {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };
  // Each tile is clipped to whole canvas pixels, so neighbouring tiles never leave a hairline seam.
  const eachCell = (fn) => {
    const cw = canvas.width, ch = canvas.height;
    const top = Math.round(-oy * k); // wallpaper top edge in canvas pixels
    for (let j = band > 0 ? -1 : 0; j < ny; j++) {
      const y0 = Math.round((band + offY + j * gy - oy) * k), y1 = Math.round((band + offY + (j + 1) * gy - oy) * k);
      const yc = Math.max(y0, top); // the band row is clipped at the top edge, drawn full size
      if (y1 <= 0 || yc >= ch || y1 <= yc) continue;
      for (let i = 0; i < nx; i++) {
        const x0 = Math.round((offX + i * gx - ox) * k), x1 = Math.round((offX + (i + 1) * gx - ox) * k);
        if (x1 <= 0 || x0 >= cw || x1 <= x0) continue;
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath(); ctx.rect(x0, yc, x1 - x0, y1 - yc); ctx.clip();
        ctx.translate(x0, y0); ctx.scale((x1 - x0) / g, (y1 - y0) / g);
        fn(0, 0, cellRng(i, j), i, j);
        ctx.restore();
      }
    }
  };
  const clipCell = (x, y) => { ctx.save(); ctx.beginPath(); ctx.rect(x, y, g + ov, g + ov); ctx.clip(); };

  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = "none"; ctx.globalAlpha = 1; ctx.shadowColor = "transparent";
  ctx.setTransform(k, 0, 0, k, -ox * k, -oy * k);
  ctx.fillStyle = css(cols[0]); ctx.fillRect(cx, cy, W, H);

  switch (st.shape) {
    case "pastillas": {
      // Diagonal lanes of rounded capsules with random lengths.
      const h = S * 4.2, gap = h * 0.38, D = Math.hypot(W, H);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-Math.PI / 6);
      // The screen's centre in the lanes' rotated frame (it moves when the design is dragged).
      const uc = cx * Math.cos(Math.PI / 6) - cy * 0.5, vc = cx * 0.5 + cy * Math.cos(Math.PI / 6);
      for (let lane = Math.floor(vc / (h + gap)); ; lane++) {
        const y = -D / 2 - h + lane * (h + gap);
        if (y >= vc + D / 2 + h) break;
        const r = mulberry32(st.seed * 977 + lane * 15485863);
        const x0 = -D / 2 - r() * h * 6;
        let x = x0;
        while (x < uc + D / 2 + h) {
          const len = h * (1.5 + r() * 6), c = pick(r);
          if (x + len > uc - D / 2 - h) { ctx.beginPath(); rrect(x, y, len, h, h / 2); ctx.fillStyle = css(c); ctx.fill(); }
          x += len + gap;
        }
        if (uc - D / 2 - h < x0) { // dragged right: the lane continues to the left with its own sequence
          const rl = mulberry32(st.seed * 977 + lane * 15485863 + 0x5bd1e995);
          for (let e = x0 - gap; e > uc - D / 2 - h;) {
            const len = h * (1.5 + rl() * 6);
            ctx.beginPath(); rrect(e - len, y, len, h, h / 2);
            ctx.fillStyle = css(pick(rl)); ctx.fill();
            e -= len + gap;
          }
        }
      }
      ctx.restore();
      break;
    }
    case "bloques": {
      // Rounded tiles from recursive splits, some carrying a circle motif, like a widget board.
      const gap = g * 0.1, minS = g * 0.85;
      const block = (x, y, w, h) => {
        const c = pick(rng);
        ctx.beginPath(); rrect(x + gap / 2, y + gap / 2, w - gap, h - gap, g * 0.22); ctx.fillStyle = css(c); ctx.fill();
        const m = rng();
        if (m < 0.5) {
          ctx.save(); ctx.beginPath(); rrect(x + gap / 2, y + gap / 2, w - gap, h - gap, g * 0.22); ctx.clip();
          ctx.beginPath(); ctx.fillStyle = css(pick(rng, c));
          const s = Math.min(w, h);
          if (m < 0.2) ctx.arc(x + w / 2, y + h / 2, s * 0.28, 0, TAU);
          else if (m < 0.35) { ctx.moveTo(x + w, y + h); ctx.arc(x + w, y + h, s * 0.62, Math.PI, Math.PI * 1.5); }
          else ctx.arc(x + w / 2, y + h, s * 0.42, Math.PI, 0);
          ctx.fill(); ctx.restore();
        }
      };
      const split = (x, y, w, h, depth) => {
        const canV = w >= 2 * minS, canH = h >= 2 * minS;
        if ((!canV && !canH) || (depth > 2 && rng() < 0.22)) { block(x, y, w, h); return; }
        const vert = canV && (!canH || (w > h ? rng() < 0.75 : rng() < 0.25));
        const L = vert ? w : h, a = Math.max(minS, Math.min(L - minS, L * (0.3 + rng() * 0.4)));
        if (vert) { split(x, y, a, h, depth + 1); split(x + a, y, w - a, h, depth + 1); }
        else { split(x, y, w, a, depth + 1); split(x, y + a, w, h - a, depth + 1); }
      };
      // An outer margin equal to the gap between blocks on all four sides. The top margin starts
      // where the grid does: below the menu-bar strip and below any solid rows, so the strip and
      // the solid area are plain and no block is ever cut. Blocks don't snap to grid cells, so
      // cut tiles (st.tilesCut) change nothing here.
      const sr = Math.min(ny - 1, Math.max(0, Math.round(st.solidRows || 0)));
      const top = band + (sr > 0 ? offY + sr * gy : 0);
      split(gap / 2, top + gap / 2, W - gap, H - top - gap, 0);
      break;
    }
    case "truchet": {
      // Truchet tiles: quarter-circle bands that join into meandering paths.
      ctx.lineWidth = g * 0.26; ctx.lineCap = "butt";
      eachCell((x, y, r) => {
        ctx.beginPath();
        if (r() < 0.5) { ctx.moveTo(x + g / 2, y); ctx.arc(x, y, g / 2, 0, Math.PI / 2); ctx.moveTo(x + g / 2, y + g); ctx.arc(x + g, y + g, g / 2, Math.PI, Math.PI * 1.5); }
        else { ctx.moveTo(x + g, y + g / 2); ctx.arc(x + g, y, g / 2, Math.PI / 2, Math.PI); ctx.moveTo(x, y + g / 2); ctx.arc(x, y + g, g / 2, Math.PI * 1.5, TAU); }
        ctx.strokeStyle = css(pick(r)); ctx.stroke();
      });
      break;
    }
    case "dianas": {
      // Concentric targets, some full and some cut in half at the tile edge.
      eachCell((x, y, r) => {
        const bg = pick(r), a = pick(r, bg), b = pick(r, a);
        ctx.fillStyle = css(bg); ctx.fillRect(x, y, g + ov, g + ov);
        clipCell(x, y);
        const half = r() < 0.4, side = Math.floor(r() * 4);
        const cx = half ? [x + g / 2, x + g, x + g / 2, x][side] : x + g / 2, cy = half ? [y, y + g / 2, y + g, y + g / 2][side] : y + g / 2;
        const R = half ? g * 0.48 : g * 0.42;
        for (let q = 0; q < 4; q++) {
          ctx.beginPath(); ctx.arc(cx, cy, R * (1 - q * 0.26), 0, TAU);
          ctx.fillStyle = css(q === 3 ? bg : q % 2 ? b : a); ctx.fill();
        }
        ctx.restore();
      });
      break;
    }
    case "tejido": {
      // Basket weave of capsules: pairs alternate horizontal and vertical.
      const t = g * 0.34, gap = (g - 2 * t) / 3, inset = g * 0.07;
      eachCell((x, y, r, i, j) => {
        ctx.beginPath(); ctx.fillStyle = css(pick(r));
        if ((i + j) % 2 === 0) rrect(x + inset, y + gap, g - 2 * inset, t, t / 2); else rrect(x + gap, y + inset, t, g - 2 * inset, t / 2);
        ctx.fill();
        ctx.beginPath(); ctx.fillStyle = css(pick(r));
        if ((i + j) % 2 === 0) rrect(x + inset, y + 2 * gap + t, g - 2 * inset, t, t / 2); else rrect(x + 2 * gap + t, y + inset, t, g - 2 * inset, t / 2);
        ctx.fill();
      });
      break;
    }
    case "colcha": {
      // Quilt of half-square triangles, with the odd button on top.
      eachCell((x, y, r) => {
        const a = pick(r), b = pick(r, a);
        ctx.fillStyle = css(a); ctx.fillRect(x, y, g + ov, g + ov);
        ctx.beginPath();
        if (r() < 0.5) { ctx.moveTo(x, y); ctx.lineTo(x + g + ov, y); ctx.lineTo(x, y + g + ov); }
        else { ctx.moveTo(x + g + ov, y); ctx.lineTo(x + g + ov, y + g + ov); ctx.lineTo(x, y); }
        ctx.closePath(); ctx.fillStyle = css(b); ctx.fill();
        if (r() < 0.25) { ctx.beginPath(); ctx.arc(x + g / 2, y + g / 2, g * 0.15, 0, TAU); ctx.fillStyle = css(pick(r, b)); ctx.fill(); }
      });
      break;
    }
    case "abanicos": {
      // Quarter-circle fans growing from a corner of each tile.
      eachCell((x, y, r) => {
        const bg = pick(r), c1 = pick(r, bg), c2 = pick(r, c1);
        ctx.fillStyle = css(bg); ctx.fillRect(x, y, g + ov, g + ov);
        clipCell(x, y);
        const corner = Math.floor(r() * 4), cx = corner % 2 ? x + g : x, cy = corner > 1 ? y + g : y;
        for (let q = 0; q < 4; q++) {
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, g * (0.95 - q * 0.22), 0, TAU);
          ctx.fillStyle = css(q === 3 ? bg : q % 2 ? c2 : c1); ctx.fill();
        }
        ctx.restore();
      });
      break;
    }
    case "petalos": {
      // Mid-century petals: four-petal flowers on every other grid vertex, their petals meeting
      // tip to tip at the tile centres, and a small dot on the remaining vertices. Colours come
      // from a random stream per vertex, so a flower stays whole across the four tiles it spans.
      const L = g * Math.SQRT1_2 * 0.93, s = L * 0.28, dd = (L * L / 4 - s * s) / (2 * s), R = s + dd;
      const vr = (x, y) => mulberry32(st.seed * 7907 + x * 15731 + y * 789221);
      const petal = (px, py, a) => {
        ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.beginPath();
        ctx.arc(L / 2, dd, R, Math.atan2(-dd, -L / 2), Math.atan2(-dd, L / 2));
        ctx.arc(L / 2, -dd, R, Math.atan2(dd, L / 2), Math.atan2(dd, -L / 2));
        ctx.closePath(); ctx.fill(); ctx.restore();
      };
      eachCell((x, y, r, i, j) => {
        for (let q = 0; q < 4; q++) {
          const cx = q & 1, cy = q >> 1, vx = i + cx, vy = j + cy, px = cx * g, py = cy * g, f = vr(vx, vy);
          if ((((vx + vy) % 2) + 2) % 2 === 0) {
            if (f() < 0.12) continue; // the odd missing flower lets the ground breathe
            const p = pick(f), c = pick(f, p);
            ctx.fillStyle = css(p); petal(px, py, Math.atan2(g / 2 - py, g / 2 - px));
            ctx.beginPath(); ctx.arc(px, py, g * 0.1, 0, TAU); ctx.fillStyle = css(c); ctx.fill();
          } else {
            ctx.beginPath(); ctx.arc(px, py, g * 0.055, 0, TAU); ctx.fillStyle = css(pick(f)); ctx.fill();
          }
        }
      });
      break;
    }
    case "azulejo": {
      // Glazed tiles: eight-point stars (two squares, one turned 45°) in two inks laid as a
      // checkerboard, each with a smaller star inside, and a small diamond where four tiles meet. A few
      // tiles swap their two colours, the way a hand-laid floor has its odd tile.
      const Ro = g * 0.43, Ri = Ro * 0.7654, A = pick(rng), B = pick(rng, A), D = pick(rng, B);
      eachCell((x, y, r, i, j) => {
        let sc = (i + j) % 2 ? B : A, bc = pick(r, sc);
        if (r() < 0.12) [sc, bc] = [bc, sc];
        ctx.beginPath();
        for (let v = 0; v < 16; v++) { const a = v * Math.PI / 8 - Math.PI / 2, rr = v % 2 ? Ri : Ro; ctx.lineTo(g / 2 + Math.cos(a) * rr, g / 2 + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fillStyle = css(sc); ctx.fill();
        ctx.beginPath(); // a smaller star turned 22.5° inside, and a ground-coloured centre
        for (let v = 0; v < 16; v++) { const a = v * Math.PI / 8 - Math.PI / 2 + Math.PI / 8, rr = (v % 2 ? Ri : Ro) * 0.5; ctx.lineTo(g / 2 + Math.cos(a) * rr, g / 2 + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fillStyle = css(bc); ctx.fill();
        ctx.beginPath(); ctx.arc(g / 2, g / 2, g * 0.06, 0, TAU); ctx.fillStyle = css(cols[0]); ctx.fill();
        ctx.beginPath(); ctx.fillStyle = css(D);
        for (let q = 0; q < 4; q++) {
          const cx = (q & 1) * g, cy = (q >> 1) * g, d = g * 0.13;
          ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy); ctx.closePath();
        }
        ctx.fill();
      });
      break;
    }
    case "eclipses": {
      // Chains of overlapping discs: each row alternates two inks and every overlap takes a third,
      // as if two inks were overprinted. Alternate rows shift half a step, with ground between.
      const R = S * 5, dx = R * 1.5, dy = R * 2.75, rows = Math.ceil(H / dy) + 1, y0 = (H - (rows - 1) * dy) / 2;
      const nx = Math.ceil(W / dx) + 2, x0 = (W - (nx - 1) * dx) / 2;
      const disc = (x, y) => { ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); };
      const rowLo = Math.floor((cy - R - y0) / dy), rowHi = Math.ceil((cy + H + R - y0) / dy); // rows that reach the screen
      for (let row = rowLo; row <= rowHi; row++) {
        const r = mulberry32(st.seed * 613 + row * 7919), y = y0 + row * dy, sh = row % 2 ? dx / 2 : 0;
        const a = pick(r), b = pick(r, a);
        let lc, t = 0; do { lc = pick(r, a); } while (lc === b && ++t < 8);
        const qLo = Math.floor((cx - R - x0 - sh) / dx), qHi = Math.ceil((cx + W + R - x0 - sh) / dx);
        for (let q = qLo; q <= qHi; q++) {
          const x = x0 + sh + q * dx;
          disc(x, y); ctx.fillStyle = css(q % 2 ? b : a); ctx.fill();
          if (q > qLo) { ctx.save(); disc(x, y); ctx.clip(); disc(x - dx, y); ctx.fillStyle = css(lc); ctx.fill(); ctx.restore(); }
        }
      }
      break;
    }
    case "oleaje": {
      // Layered swell, like stacked paper cut-outs: S-curved bands stepping through a ramp from dark
      // to light, each lighter layer casting a soft shadow on the one below. Every seed composes its
      // own swell: direction, straight or arcing layers, wave form and frequency, the number and
      // rhythm of the layers, and which stretch of the palette the ramp runs through. Dragging past
      // the last band runs the ramp back, so the swell never ends.
      const labs = cols.map(rgbToOklab), sorted = cols.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]).map((i) => cols[i]);
      const chroma = (q) => Math.hypot(q[1], q[2]), rm = rng();
      let stops;
      // Stops that differ most from each other (Oklab, hue weighted over lightness), from the darkest
      // and lightest outwards: the ramp keeps the palette's range and its distinct hues instead of
      // several near-identical greys or one crowd of light accents.
      const distinct = (list, n) => {
        if (list.length <= n) return list.slice();
        const q = list.map(rgbToOklab), d = (i, j) => Math.hypot(q[i][0] - q[j][0], 1.6 * (q[i][1] - q[j][1]), 1.6 * (q[i][2] - q[j][2]));
        const used = [0, list.length - 1];
        while (used.length < n) {
          let bi = -1, bd = -1;
          for (let i = 0; i < list.length; i++) if (!used.includes(i)) { const m = Math.min(...used.map((j) => d(i, j))); if (m > bd) { bd = m; bi = i; } }
          used.push(bi);
        }
        return used.sort((x, y) => x - y).map((i) => list[i]);
      };
      if (rm < 0.6 || N < 4) stops = distinct(sorted, 6); // the whole palette, dark to light
      else if (rm < 0.88) { // one stretch of it: a closer, calmer harmony
        const m = Math.max(3, Math.ceil(N * (0.6 + rng() * 0.25))), s0 = Math.floor(rng() * (N - m + 1));
        const sl = sorted.slice(s0, s0 + m); // anchored to the theme's end, so the ground still leads
        if (st.theme === "light") { if (s0 + m < N) sl.push(sorted[N - 1]); } else if (s0 > 0) sl.unshift(sorted[0]);
        stops = distinct(sl, 5);
      } else { // tonal, now and then: one ink from deep to pale, its hue drifting a little (navy to periwinkle)
        const il = inks.map(rgbToOklab), best = il.reduce((m, q) => (chroma(q) > chroma(m) ? q : m));
        const q = rng() < 0.6 ? best : il[Math.floor(rng() * il.length)], h0 = Math.atan2(q[2], q[1]), C = Math.max(0.02, chroma(q));
        const L0 = Math.min(rgbToOklab(sorted[0])[0], 0.3), L1 = Math.max(rgbToOklab(sorted[N - 1])[0], 0.82), hs = (rng() - 0.5) * 0.6;
        stops = [0, 0.25, 0.5, 0.75, 1].map((t) => oklchRgb(L0 + (L1 - L0) * t, C * (0.45 + 0.75 * Math.sin(Math.PI * (0.15 + 0.7 * t))), h0 + hs * (t - 0.5)));
      }
      const ramp = makeLabLut(stops);
      // Every seed draws the same raw choices in the same order, so "auto" keeps its old look;
      // a chosen Forma or Orientación then overrides only the geometry.
      const mirror = rng() < 0.25; // the screen spans the ramp there and back (dark-light-dark)
      const nbR = rng();
      const nb0 = mirror ? 4 + Math.floor(nbR * 3) : 5 + Math.floor(nbR * 8);
      let ang = rng() < 0.7 ? (Math.floor(rng() * 4) + 0.5) * TAU / 4 + (rng() - 0.5) * 0.5 : rng() * TAU; // mostly diagonal
      let radial = rng() < 0.3; const dR = rng(); // arcs around a centre beyond the screen
      const form = Math.floor(rng() * 4); // sine, cresting, double, organic
      const lR = rng(), aR = rng();
      const p1 = rng() * TAU, p2 = rng() * TAU, mA = rng() * 0.3, drift = rng() * 0.14, sk = 0.5 + rng() * 0.4;
      const fo = form === 3 ? makeFbm(rng, 2) : null;
      const aw = rng() * 0.55, nWR = rng(), pw = rng() * TAU, sdR = rng();
      // Forma and Orientación (DESIGN_PARAMS) pin the geometry; the seed still picks the palette
      // stretch, the number and rhythm of the layers and the wave. geo: 1 straight, 2 rings from an
      // edge or corner (semicircle / quarter circle), 3 rings from the centre.
      const shape = choice(st, "oleaje", "shape"), ori = choice(st, "oleaje", "orient");
      const OR = [-TAU / 4, TAU / 4, TAU / 2, 0, -3 * TAU / 8, -TAU / 8, 3 * TAU / 8, TAU / 8]; // up, down, left, right, up-left, up-right, down-left, down-right
      let geo = 0;
      if (shape === 1) radial = false; // waves
      else if (shape === 2) { radial = false; geo = 1; } // straight
      else if (shape === 3) radial = true; // arcs
      else if (shape === 4) { geo = 2; if (!ori) ang = OR[Math.floor(mulberry32(st.seed * 977)() * 8)]; } // semicircle
      else if (shape === 5) geo = 3; // circles
      else if (shape === 6) { radial = false; geo = 4; } // even waves: straight bands with one regular sine
      if (ori) ang = OR[ori - 1];
      const nb = Math.max(3, Math.round(knob(st, "oleaje", "layers", 0.5, 1, 2) * nb0)), period = 2 * nb - 2;
      const dx = Math.cos(ang), dy = Math.sin(ang), M = Math.max(W, H);
      const span = Math.abs(W * dx) + Math.abs(H * dy);
      const ax = geo === 2 ? W / 2 * (1 + Math.round(dx)) : W / 2, ay = geo === 2 ? H / 2 * (1 + Math.round(dy)) : H / 2;
      const maxR = Math.max(Math.hypot(ax, ay), Math.hypot(W - ax, ay), Math.hypot(ax, H - ay), Math.hypot(W - ax, H - ay));
      const bw = ((geo === 2 || geo === 3) ? maxR : span) / (mirror ? period : nb);
      const D = span * (0.75 + dR * 0.7);
      const ccx = W / 2 - dx * D, ccy = H / 2 - dy * D;
      const L = M * (0.7 + lR * 1.1), A1 = Math.min(bw * (0.5 + aR * 1.7), L * 0.3) * knob(st, "oleaje", "wave", 0.1, 1, 1.2); // slope at most ~1.9: no folds
      const mr = Math.max(1, Math.round(TAU * D / L));
      const eL = bw * (4 + lR * 4), eA = bw * (0.45 + aR * 0.4) * knob(st, "oleaje", "wave", 0.1, 1, 1.6); // even waves: slope stays gentle
      const wave = (th, a, s) => form === 0 ? Math.sin(th) : form === 1 ? Math.sin(th + sk * Math.sin(th))
        : form === 2 ? 0.8 * Math.sin(th) + 0.3 * Math.sin(2 * th + p2) : 1.5 * fo(a / L * 1.6, s / span * 0.3);
      // Layer rhythm: a gentle warp of the band index makes some layers broad and others thin.
      const nW = nb * (0.7 + nWR * 0.9);
      const field = (X, Y) => {
        let s, a, th, f;
        if ((geo === 2 || geo === 3)) f = Math.hypot(X - ax, Y - ay) / bw; // rings out from the anchor
        else if (geo === 1) f = ((X - W / 2) * dx + (Y - H / 2) * dy) / bw + (mirror ? period / 2 : nb / 2);
        else if (geo === 4) {
          const x = X - W / 2, y = Y - H / 2;
          return (x * dx + y * dy + eA * Math.sin((y * dx - x * dy) / eL * TAU + p1)) / bw + (mirror ? period / 2 : nb / 2);
        }
        else if (radial) {
          const x = X - ccx, y = Y - ccy, r = Math.hypot(x, y), t = Math.atan2(y, x);
          s = r - D; a = t * D; th = mr * t + p1 + drift * s / span * TAU;
          s += A1 * Math.min(1, r / D) * (1 + mA * Math.sin(s / span * Math.PI + p2)) * wave(th, a, s);
        } else {
          const x = X - W / 2, y = Y - H / 2;
          s = x * dx + y * dy; a = y * dx - x * dy; th = a / L * TAU + p1 + drift * s / span * TAU;
          s += A1 * (1 + mA * Math.sin(s / span * Math.PI + p2)) * wave(th, a, s);
        }
        if (!geo) f = s / bw + (mirror ? period / 2 : nb / 2);
        return f + ((geo === 2 || geo === 3) ? 0.4 : 1) * aw * Math.sin(TAU * f / nW + pw) * nW / TAU; // rings: gentler, so the centre stays round
      };
      // The theme sets which end of the ramp fills most of the screen: dark grounds keep most layers
      // dark and save the light ones for a few accents (rings put them at the centre), light grounds
      // the other way round. The steps stay monotonic, so the lighter layer is still the one on top.
      const light = st.theme === "light", inv = mirror ? light : (geo === 2 || geo === 3) && !light; // edges of the screen take the ground's end
      const tone = (i) => {
        const m = ((i % period) + period) % period; let t = (m < nb ? m : period - m) / (nb - 1);
        if (inv) t = 1 - t;
        return light ? 1 - Math.pow(1 - t, 1.3) : Math.pow(t, 1.3);
      };
      const sd = S * (1 + sdR * 1.6), sh = (st.theme === "light" ? 0.04 : 0.065) * knob(st, "oleaje", "shadow", 0, 1, 2.5), c = [0, 0, 0], n = [0, 0, 0], e = 0.5;
      pixels(ctx, canvas, { k, ox, oy }, (X, Y, out) => {
        const f = field(X, Y), g = Math.hypot(field(X + e, Y) - f, field(X, Y + e) - f) / e; // bands per design px
        const i = Math.floor(f), fr = f - i, up = 1 / Math.max(g, 1e-9); // design px per band, across
        const t = tone(i), tUp = tone(i + 1), tDn = tone(i - 1);
        ramp(t, c);
        // The lighter neighbour sits on top and shades this band near their shared edge.
        const dTop = (1 - fr) * up, dBot = fr * up, dShade = tUp > t ? dTop : tDn > t ? dBot : Infinity;
        c[0] -= sh * Math.exp(-dShade / sd);
        // Antialias the nearest edge against the neighbouring band.
        const near = dTop < dBot, dpx = (near ? dTop : dBot) * k, w = clamp01(0.5 - dpx);
        if (w > 0) {
          ramp(near ? tUp : tDn, n);
          for (let q = 0; q < 3; q++) c[q] += (n[q] - c[q]) * w;
        }
        oklabInto(c[0], c[1], c[2], out);
      });
      break;
    }
    case "pistas":
    case "groovy": {
      // Nested round-capped strokes of one centre line, drawn from the widest in: Pistas stacks them
      // as paper capsules casting soft shadows; Groovy alternates inks with thin ground gaps, retro.
      // Forma picks the arrangement, Orientación turns it; the seed varies sizes, rings and colours.
      const id = st.shape, gv = id === "groovy", r = rng;
      const OR = [-TAU / 4, TAU / 4, TAU / 2, 0, -3 * TAU / 8, -TAU / 8, 3 * TAU / 8, TAU / 8];
      const ori = choice(st, id, "orient"), oriAuto = Math.floor(r() * 8), jit = (r() - 0.5) * 0.3;
      // Pistas on auto is always the reference composition, turned only by Orientación (default: bodies run right).
      const shp = gv ? choice(st, id, "shape") || 1 + Math.floor(r() * 4) : 1 + choice(st, id, "shape"); // Pistas: 0 is the original
      const ang = ori ? OR[ori - 1] : !gv && shp === 1 ? (H > W ? TAU / 4 : 0) : OR[oriAuto] + (gv ? 0 : jit); // portrait: the original turned to run down the screen
      const ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang));
      const hw = (W * ca + H * sa) / 2, hh = (W * sa + H * ca) / 2, far = Math.hypot(W, H) * 1.5; // the screen's half extents, turned
      const light = st.theme === "light", L0 = rgbToOklab(cols[0])[0];
      const byContrast = inks.slice().sort((a, b) => Math.abs(rgbToOklab(b)[0] - L0) - Math.abs(rgbToOklab(a)[0] - L0));
      const pickN = (n) => Array.from({ length: n }, (_, i) => byContrast[Math.round(i * (byContrast.length - 1) / Math.max(1, n - 1)) % byContrast.length]);
      const stroke = (pts, w, c) => {
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        if (pts.length === 4) ctx.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
        else ctx.lineTo(pts[1][0], pts[1][1]);
        ctx.lineWidth = w; ctx.strokeStyle = css(c); ctx.stroke();
      };
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(ang); ctx.lineCap = "round"; ctx.lineJoin = "round";
      if (!gv) {
        // Colour: through the palette (outer rings nearest the ground, the core the strongest ink),
        // or now and then tonal, ground to one ink, like a monochrome paper cut.
        const tonal = r() < 0.3, ink = byContrast[Math.floor(r() * Math.min(3, byContrast.length))];
        const lut = makeLabLut(tonal ? [cols[0], mix(cols[0], ink, 0.3 + r() * 0.35)] : [cols[0], ...pickN(Math.min(5, byContrast.length)).reverse()]);
        const ramp = (t) => { const o = [0, 0, 0], c = [0, 0, 0]; lut(t, o); oklabInto(o[0], o[1], o[2], c); return c; };
        const sh = (light ? 0.22 : 0.55) * knob(st, id, "shadow", 0, 1, 2), kR = knob(st, id, "rings", 0.5, 1, 2);
        const groups = []; // {x, y, core, K, bw, a}: cap centre, core radius, rings, ring width, body direction
        if (shp === 1) {
          // The reference: a 740×493 picture scaled to the screen. A long run of thin rings
          // round a slim core heading up-right, overlapped by a broad capsule heading down-right.
          // Between cover and contain: very wide or tall screens crop less and still show both groups.
          const cov = Math.max(2 * hw / 740, 2 * hh / 493), con = Math.min(2 * hw / 740, 2 * hh / 493), sc = Math.pow(cov, 0.6) * Math.pow(con, 0.4);
          const ring = (n) => Math.max(2, Math.round(n * kR));
          const K1 = ring(11), K2 = ring(6);
          groups.push({ x: -262 * sc, y: -41.5 * sc, core: 11 * sc, K: K1, bw: 24 * 11 / K1 * sc, a: -TAU / 8 });
          groups.push({ x: 155 * sc, y: 83.5 * sc, core: 132 * sc, K: K2, bw: 23 * 6 / K2 * sc, a: TAU / 8 });
        } else {
          const list = shp === 2 ? [[-hw * (0.1 + r() * 0.4), (r() - 0.5) * hh * 0.4, hh * (0.6 + r() * 0.35)]] : [];
          if (shp === 3) {
            const n = 3 + Math.floor(r() * 3), R = hh * 2 / n * 0.62, x0 = -hw * (0.55 + r() * 0.2), step = hw * (0.2 + r() * 0.2) / n;
            for (let q = 0; q < n; q++) list.push([x0 + q * step + (r() - 0.5) * step * 0.6, -hh + (q + 0.5) * hh * 2 / n, R]);
          }
          for (const [x, y, R] of list) {
            const K = Math.max(2, Math.round(kR * (shp === 3 ? 2 + r() * 3 : 4 + r() * 6))), core = 0.6 + r() * 3.5, bw = R / (K + core);
            groups.push({ x, y, core: core * bw, K, bw, a: 0 });
          }
        }
        // Light from the top right, in screen space whichever way the design turns: shadows fall down
        // and left, and every layer keeps a hairline of light on its upper edge.
        const toLocal = (vx, vy) => [vx * Math.cos(ang) + vy * Math.sin(ang), -vx * Math.sin(ang) + vy * Math.cos(ang)];
        const [rx, ry] = toLocal(0.9 / k, -0.9 / k);
        for (const g of groups) {
          const pts = [[g.x, g.y], [g.x + Math.cos(g.a) * far, g.y + Math.sin(g.a) * far]];
          for (let i = g.K; i >= 0; i--) {
            const c = ramp((g.K - i + 1) / (g.K + 1)), w = 2 * (g.core + i * g.bw);
            ctx.shadowColor = "transparent";
            ctx.save(); ctx.translate(rx, ry); stroke(pts, w, mix(c, light ? [255, 255, 255] : [255, 255, 255], light ? 0.5 : 0.14)); ctx.restore();
            ctx.shadowColor = `rgba(0,0,0,${sh})`; ctx.shadowBlur = Math.max(1, g.bw * 1.1 * k);
            ctx.shadowOffsetX = -g.bw * 0.18 * k; ctx.shadowOffsetY = g.bw * 0.32 * k;
            stroke(pts, w, c);
          }
        }
        ctx.shadowColor = "transparent";
      } else {
        const K = Math.max(2, Math.round(knob(st, id, "bands", 0.5, 1, 1.8) * (4 + Math.floor(r() * 3))));
        const gapF = (0.22 + r() * 0.14) * knob(st, id, "gap", 0.2, 1, 2), curv = knob(st, id, "curve", 0.2, 1, 1.8);
        const bandCols = pickN(K), j = () => (r() - 0.5);
        const paths = []; // [points, outer radius]
        if (shp === 1 || shp === 2) {
          // A hook: in from the left edge heading right, bending down to a round end near the middle.
          const one = shp === 2, R = hh * (one ? 0.6 + r() * 0.2 : 0.5 + r() * 0.12);
          const P = one ? [hw * (0.1 + j() * 0.3), hh * (0.15 + j() * 0.2)] : [-R * (1.05 + r() * 0.15), hh * (0.2 + r() * 0.2)];
          const E = [-hw - R * 1.2, -hh * (0.15 + r() * 0.35)];
          const hook = [E, [E[0] + (P[0] - E[0]) * (0.55 + 0.35 * curv), E[1]], [P[0], P[1] - (P[1] - E[1]) * (0.3 + 0.5 * curv)], P];
          paths.push([hook, R]);
          if (!one) paths.push([hook.map(([x, y]) => [-x, -y]), R * (0.9 + r() * 0.25)]); // point-mirrored partner
        } else if (shp === 3) { // rainbow arch rising from the edge
          const R = hh * (0.75 + r() * 0.3), x0 = hw * j() * 0.6;
          paths.push([[[x0, hh + R * 1.2], [x0, hh - R * (0.35 + r() * 0.5) * curv - hh * 0.3]], R]);
        } else { // a wave across the screen, both ends beyond it
          const R = hh * (0.4 + r() * 0.2), y0 = hh * j() * 0.5, b = hh * (0.5 + r() * 0.4) * curv;
          paths.push([[[-hw - R * 1.5, y0 + b * 0.3], [-hw * 0.2, y0 - b], [hw * 0.2, y0 + b], [hw + R * 1.5, y0 - b * 0.3]], R]);
        }
        for (const [pts, R] of paths) {
          const unit = R / (K + 0.6), gap = unit * Math.min(0.8, gapF);
          for (let i = K; i >= 1; i--) {
            stroke(pts, 2 * (unit * (i + 0.6)), bandCols[K - i]);
            stroke(pts, 2 * (unit * (i + 0.6) - (unit - gap)), cols[0]);
          }
        }
        // Worn print: tiny flecks of the ground scattered over the bands.
        const wear = knob(st, id, "wear", 0, 0.5, 1.5);
        if (wear > 0) {
          ctx.restore(); ctx.save();
          const wr = mulberry32(st.seed * 31 + 5), n = Math.round(W * H / (S * S) * 0.5 * wear), fs = S * 0.12;
          ctx.fillStyle = css(cols[0]);
          for (let q = 0; q < n; q++) {
            const x = wr() * W, y = wr() * H, a = fs * (0.3 + wr() * wr() * 2.2);
            ctx.globalAlpha = 0.5 + wr() * 0.5; ctx.beginPath(); ctx.ellipse(x, y, a, a * (0.3 + wr() * 0.5), wr() * TAU, 0, TAU); ctx.fill();
          }
        }
      }
      ctx.restore();
      break;
    }
    case "cubos": {
      // Isometric blocks: a calm tone-on-tone field of cubes (ground and its nearest tone), with
      // a few cubes picked out in three inks. Faces take inks by their rank in the dark palette,
      // so each face keeps its colour role when the theme flips.
      const a = S * 3.4, w = a * Math.sqrt(3), hs = a * 1.5, c30 = w / 2;
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      const ref = st.theme === "light" ? materialColors(Object.assign({}, st, { theme: "dark" })) : cols;
      const rank = ref.map((_, i) => i).filter((i) => i > 0).sort((p, q) => lum(ref[p]) - lum(ref[q])).map((i) => cols[i]);
      // The tone field uses the ink nearest the ground in the dark palette (usually index 1).
      const ti = ref.reduce((m, c, i) => (i > 0 && Math.abs(lum(c) - lum(ref[0])) < Math.abs(lum(ref[m]) - lum(ref[0])) ? i : m), Math.min(1, N - 1));
      const tone = [cols[0], mix(cols[0], cols[ti], 0.5), cols[ti]];
      const face = (cx, cy, pts, c) => { ctx.beginPath(); ctx.moveTo(cx, cy); for (const [px, py] of pts) ctx.lineTo(cx + px, cy + py); ctx.closePath(); ctx.fillStyle = ctx.strokeStyle = css(c); ctx.fill(); ctx.stroke(); };
      ctx.lineWidth = 1 / k; ctx.lineJoin = "round"; // each face's own-colour hairline covers the antialiased seam to its neighbour
      for (let row = Math.floor((cy - a) / hs); row * hs < cy + H + a; row++) {
        for (let col = Math.floor((cx - w) / w); col * w < cx + W + w; col++) {
          const r = mulberry32((st.seed * 271) ^ Math.imul(row, 0x9e3779b1) ^ Math.imul(col, 0x85ebca6b)); // decorrelated per cube
          const cx = col * w + (row & 1 ? c30 : 0), cy = row * hs;
          let f = tone;
          if (rank.length >= 3 && r() < 0.16) { const s0 = Math.floor(r() * (rank.length - 2)); f = [rank[s0 + 2], rank[s0 + 1], rank[s0]]; }
          // Faces overlap their neighbours by half a pixel's worth so no seam shows.
          const e = 0.5 / k;
          face(cx, cy, [[-c30 - e, -a / 2 - e], [0, -a - e], [c30 + e, -a / 2 - e]], f[0]);   // top
          face(cx, cy, [[0, a + e], [-c30 - e, a / 2 + e], [-c30 - e, -a / 2]], f[1]);         // left
          face(cx, cy, [[c30 + e, -a / 2], [c30 + e, a / 2 + e], [0, a + e]], f[2]);          // right
        }
      }
      break;
    }
    case "trama": {
      // Op-art line screen: thin horizontal rules in a quiet ink, and two or three discs
      // drawn only by thickening the rules inside them (in a bold ink), so the discs emerge from
      // the screen. Where discs overlap, the rules take a third ink, like overprinted screens.
      const p = S * 1.3, lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      const ref = st.theme === "light" ? materialColors(Object.assign({}, st, { theme: "dark" })) : cols;
      // Quiet rules: the ink nearest the ground in the dark palette (by role, as in Cubos).
      const qi = ref.reduce((m, c, i) => (i > 0 && Math.abs(lum(c) - lum(ref[0])) < Math.abs(lum(ref[m]) - lum(ref[0])) ? i : m), Math.min(1, N - 1));
      const quiet = cols[qi], M = Math.min(W, H), discs = [];
      // A big disc, a second one overlapping it on purpose, and sometimes a small one far away.
      const R1 = M * (0.34 + rng() * 0.1), d1 = { x: W * (0.25 + rng() * 0.5), y: H * (0.3 + rng() * 0.4), R: R1, c: pick(rng, quiet) };
      const R2 = M * (0.2 + rng() * 0.1), a2 = rng() * TAU, o2 = (R1 + R2) * (0.55 + rng() * 0.2);
      discs.push(d1, { x: Math.max(0, Math.min(W, d1.x + Math.cos(a2) * o2)), y: Math.max(0, Math.min(H, d1.y + Math.sin(a2) * o2)), R: R2, c: pick(rng, d1.c) });
      if (rng() < 0.6) {
        let best = null, bd = -Infinity;
        for (let q = 0; q < 6; q++) {
          const x = W * (0.1 + rng() * 0.8), y = H * (0.1 + rng() * 0.8), d = Math.min(...discs.map((e) => Math.hypot(x - e.x, y - e.y) - e.R));
          if (d > bd) { bd = d; best = { x, y }; }
        }
        discs.push({ x: best.x, y: best.y, R: M * (0.08 + rng() * 0.06), c: pick(rng, quiet) });
      }
      // Rules snap to whole canvas pixels, so they stay crisp and don't shimmer in small previews.
      const snap = (v) => Math.round((v - oy) * k) / k + oy, y0 = ((H / 2) % p) - p;
      const ys = y0 + (Math.floor((cy - y0) / p) - 1) * p; // first rule above the screen
      const rules = (t) => { const tt = Math.max(1, Math.round(t * k)) / k; ctx.beginPath(); for (let y = ys; y < cy + H + p; y += p) ctx.rect(cx - 1, snap(y + (p - t) / 2), W + 2, tt); };
      const clipDisc = (d) => { ctx.beginPath(); ctx.arc(d.x, d.y, d.R, 0, TAU); ctx.clip(); };
      ctx.fillStyle = css(quiet); rules(p * 0.16); ctx.fill();
      discs.forEach((d, q) => {
        ctx.save(); clipDisc(d); ctx.fillStyle = css(cols[0]); rules(p * 0.9); ctx.fill(); // clear the quiet rules
        ctx.fillStyle = css(d.c); rules(p * 0.56); ctx.fill(); ctx.restore();
        for (let e = 0; e < q; e++) { // overlap with an earlier disc: a third ink
          let c, t = 0; do { c = pick(rng, d.c); } while (c === discs[e].c && ++t < 8);
          ctx.save(); clipDisc(d); clipDisc(discs[e]); ctx.fillStyle = css(c); rules(p * 0.56); ctx.fill(); ctx.restore();
        }
      });
      break;
    }
    default: { // bauhaus: each tile gets a background and one geometric motif
      eachCell((x, y, r) => {
        const bg = pick(r), fg = pick(r, bg), m = Math.floor(r() * 6), rot = Math.floor(r() * 4);
        ctx.fillStyle = css(bg); ctx.fillRect(x, y, g + ov, g + ov);
        ctx.save(); ctx.translate(x + g / 2, y + g / 2); ctx.rotate(rot * Math.PI / 2); ctx.translate(-g / 2, -g / 2);
        ctx.beginPath(); ctx.fillStyle = css(fg);
        if (m === 0) { ctx.moveTo(0, 0); ctx.arc(0, 0, g, 0, Math.PI / 2); }
        else if (m === 1) { ctx.arc(g / 2, 0, g / 2, 0, Math.PI); }
        else if (m === 2) { ctx.arc(g / 2, g / 2, g * 0.36, 0, TAU); }
        else if (m === 3) { ctx.moveTo(0, 0); ctx.lineTo(g, 0); ctx.lineTo(0, g); ctx.closePath(); }
        else if (m === 4) { ctx.moveTo(0, 0); ctx.arc(0, 0, g / 2, 0, Math.PI / 2); ctx.moveTo(g, g); ctx.arc(g, g, g / 2, Math.PI, Math.PI * 1.5); }
        else { for (let b = 0; b < 3; b++) ctx.rect(-ov, (2 * b + 1) * g / 7, g + 2 * ov, g / 7); } // 7 equal bands
        ctx.fill();
        if (m === 2 && r() < 0.5) { ctx.beginPath(); ctx.fillStyle = css(bg); ctx.arc(g / 2, g / 2, g * 0.15, 0, TAU); ctx.fill(); }
        ctx.restore();
      });
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Solid top rows (plus the menu-bar strip): a plain area for a phone's clock, ending on a grid line.
  const sr = Math.min(ny - 1, Math.max(0, Math.round(st.solidRows || 0)));
  if (sr > 0) {
    const y = Math.round((band + offY + sr * gy - oy) * k);
    const c = st.solidAuto === false ? hexToRgb(st.solidColor) : cols[0], rgba = (v, a) => `rgba(${v.map((x) => x.toFixed(1)).join(",")},${a})`;
    if (y > 0) {
      if (st.solidGrad) { // subtle: the top is only a little lighter (dark theme) or deeper (light theme)
        const top = mix(c, st.theme === "light" ? [0, 0, 0] : [255, 255, 255], 0.09), y0 = Math.round(-oy * k);
        const gr = ctx.createLinearGradient(0, y0, 0, y); gr.addColorStop(0, css(top)); gr.addColorStop(1, css(c));
        ctx.fillStyle = gr;
      } else ctx.fillStyle = css(c);
      ctx.fillRect(0, 0, canvas.width, y);
    }
    if (st.solidFade) { // the solid colour dissolves into the tiles over about a row and a half
      const len = 1.5 * gy * k, gr = ctx.createLinearGradient(0, y, 0, y + len);
      for (let i = 0; i <= 8; i++) { const t = i / 8, a = 1 - t * t * (3 - 2 * t); gr.addColorStop(t, rgba(c, a.toFixed(3))); }
      ctx.fillStyle = gr; ctx.fillRect(0, Math.max(0, y), canvas.width, len + 1);
    }
  }
  addGrain(ctx, canvas.width, canvas.height, st.grain, view.grainScale ?? 1);
}

// Monochrome film grain (std up to ~6.5 levels) plus a ±0.5 dither that prevents gradient banding.
function addGrain(ctx, w, h, amount, scale) {
  const std = (amount / 100) * 6.5 * scale;
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  let seed = 0x9e3779b9;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const k = std / 0.408;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() + rnd() - 1) * k + (rnd() - 0.5);
    d[i] += n; d[i + 1] += n; d[i + 2] += n * 1.12;
  }
  ctx.putImageData(img, 0, 0);
}

