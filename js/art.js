"use strict";
// Abstract and gradient styles. `view` maps the W×H wallpaper onto the canvas with scale k and
// origin (ox, oy). S is the design scale in wallpaper px. Colours always come from the palette
// (interpolated in Oklab), so nothing clips or burns.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Per-pixel renderer: fn(X, Y, out) receives wallpaper coordinates and writes RGB.
function pixels(ctx, canvas, view, fn) {
  const w = canvas.width, h = canvas.height, k = view.k ?? 1, ox = view.ox ?? 0, oy = view.oy ?? 0;
  const img = ctx.createImageData(w, h), d = img.data, out = [0, 0, 0];
  let seed = 0x2545f491;
  for (let py = 0, o = 0; py < h; py++) {
    const Y = oy + (py + 0.5) / k;
    for (let px = 0; px < w; px++, o += 4) {
      fn(ox + (px + 0.5) / k, Y, out);
      // Triangular dither of ±1 level before rounding: smooth gradients without steps.
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      const n = ((seed & 0xffff) + ((seed >>> 16) & 0xffff)) / 65535 - 1;
      d[o] = out[0] + n; d[o + 1] = out[1] + n; d[o + 2] = out[2] + n; d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function hash3(i, j, n) {
  let h = (i * 374761393 + j * 668265263 + n * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Palette lookup in Oklab (L, a, b), eased between stops: for styles that adjust lightness or mix
// colours themselves before converting to RGB with oklabInto.
function makeLabLut(cols, size = 512) {
  const labs = cols.map(rgbToOklab), n = Math.max(1, labs.length - 1), t = new Float32Array(size * 3), last = size - 1;
  for (let i = 0; i < size; i++) {
    const x = i / last * n, k = Math.min(n - 1, Math.floor(x)), a = labs[k], b = labs[Math.min(labs.length - 1, k + 1)];
    let f = x - k; f = f * f * (3 - 2 * f);
    for (let q = 0; q < 3; q++) t[i * 3 + q] = a[q] + (b[q] - a[q]) * f;
  }
  return (u, out) => {
    const x = u <= 0 ? 0 : u >= 1 ? last : u * last, i = Math.min(last - 1, x | 0), f = x - i, a = i * 3;
    out[0] = t[a] + (t[a + 3] - t[a]) * f; out[1] = t[a + 1] + (t[a + 4] - t[a + 1]) * f; out[2] = t[a + 2] + (t[a + 5] - t[a + 2]) * f;
  };
}

// Points of the editable gradient: the user's own, or four palette colours spread over the screen.
// Each point is [x, y, "#rrggbb"] with x, y as fractions of the screen.
function gradPoints(st) {
  if (Array.isArray(st.gpts) && st.gpts.length >= 2) return st.gpts;
  const r = mulberry32(st.seed * 613 + 29), spots = [[0.18, 0.14], [0.82, 0.32], [0.22, 0.68], [0.8, 0.88]];
  return spread(materialColors(st), 4).map((c, i) => [+(spots[i][0] + (r() - 0.5) * 0.16).toFixed(3), +(spots[i][1] + (r() - 0.5) * 0.12).toFixed(3), rgbToHex(c)]);
}

// Up to n colours spread evenly over the palette (the app interpolates palettes to many layers,
// and blending every in-between shade only muddies a gradient).
function spread(cols, n) {
  if (cols.length <= n) return cols.slice();
  return Array.from({ length: n }, (_, i) => cols[Math.round(i * (cols.length - 1) / (n - 1))]);
}

// Soft mesh gradient: palette colours at well-spread points, blended with Gaussian weights in Oklab.
// The blend keeps the colours' own chroma (up to double the plain mix), so where two hues meet the
// gradient passes through a clean in-between hue instead of a grey, muddy zone.
function makeMesh(rng, cols, W, H, S, o = {}) {
  const labs = spread(cols, 6).map(rgbToOklab), n = labs.length, g = Math.ceil(Math.sqrt(n));
  const cells = Array.from({ length: g * g }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const pts = labs.map((_, i) => {
    const c = cells[i], cx = c % g, cy = Math.floor(c / g);
    return [((cx + 0.2 + 0.6 * rng()) / g * 1.1 - 0.05) * W, ((cy + 0.2 + 0.6 * rng()) / g * 1.1 - 0.05) * H];
  });
  const chroma = labs.map((q) => Math.hypot(q[1], q[2]));
  const sigma = 0.5 * Math.max(W, H) / g * (o.blur ?? 1), inv = 1 / (2 * sigma * sigma);
  const wa = makeFbm(rng, 3), wb = makeFbm(rng, 3), sc = 1 / (S * 70), A = S * 14 * (o.warp ?? 1), d2 = new Float64Array(n);
  return (X, Y, out) => {
    const x = X + A * wa(X * sc, Y * sc), y = Y + A * wb(X * sc + 4.1, Y * sc - 2.3);
    let L = 0, a = 0, b = 0, C = 0, ws = 1e-12, m = Infinity;
    for (let i = 0; i < n; i++) { const dx = x - pts[i][0], dy = y - pts[i][1]; d2[i] = dx * dx + dy * dy; if (d2[i] < m) m = d2[i]; }
    for (let i = 0; i < n; i++) {
      const w = Math.exp(-(d2[i] - m) * inv); // relative to the nearest point: never all zero far away
      L += w * labs[i][0]; a += w * labs[i][1]; b += w * labs[i][2]; C += w * chroma[i]; ws += w;
    }
    a /= ws; b /= ws; const c = Math.hypot(a, b), boost = Math.min(2, C / ws / Math.max(c, 1e-9));
    oklabInto(L / ws, a * boost, b * boost, out);
  };
}

function renderArt(canvas, st, view) {
  const { W, H } = view, k = view.k ?? 1, { cx, cy } = camera(st, W, H);
  const ox = (view.ox ?? 0) + cx, oy = (view.oy ?? 0) + cy, pv = Object.assign({}, view, { ox, oy }); // design space: the screen is (cx, cy, W, H)
  const ctx = canvas.getContext("2d");
  const id = st.style === "abstract" ? st.abstract : st.gradient;
  const cols = materialColors(st), N = cols.length;
  const css = (c, a = 1) => `rgba(${c.map((v) => v.toFixed(1)).join(",")},${a})`;
  const u = Math.min(W, H) / 1080, S = st.size * u;
  const rng = mulberry32(st.seed * 7919 + 101);
  const dark = st.theme !== "light";
  const inks = N > 2 ? cols.slice(1) : cols;
  const kn = (key, lo, mid, hi) => knob(st, id, key, lo, mid, hi);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = "none"; ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0;
  const toWall = () => ctx.setTransform(k, 0, 0, k, -ox * k, -oy * k);
  // Compositions scattered over the screen: the screen's own tile uses the design's rng; when the
  // design is dragged, neighbouring screen-sized tiles that come into view get their own sequence.
  const eachTile = (margin, fn) => {
    fn(rng, 0, 0);
    if (!cx && !cy) return; // unmoved: exactly the original composition
    for (let tj = Math.floor((cy - margin) / H); tj * H < cy + H + margin; tj++)
      for (let ti = Math.floor((cx - margin) / W); ti * W < cx + W + margin; ti++)
        if (ti || tj) fn(mulberry32(st.seed * 7919 + ti * 92821 + tj * 68917 + 5), ti * W, tj * H);
  };

  // Minimal light gradients (alba, haz, eco, filo) share these. Light is laid over the ground in
  // Oklab as coverage 1 - e^(-I): in the dark theme it brightens and turns white-hot where it is
  // strongest; in the light theme it is a clean tint of the ink, never a grey shadow.
  const lightUp = (bg, I, ink, out) => {
    const a = 1 - Math.exp(-I), hot = dark ? clamp01(I - 0.9) : 0;
    const L = dark ? Math.min(0.985, Math.max(ink[0], 0.62) + 0.32 * hot) : Math.min(bg[0], Math.max(ink[0], 0.5));
    const c = dark ? 1 - 0.7 * hot : 1.1, aL = dark ? a : a * a; // light theme: a faint glow tints without darkening
    oklabInto(bg[0] + (L - bg[0]) * aL, bg[1] + (ink[1] * c - bg[1]) * a, bg[2] + (ink[2] * c - bg[2]) * a, out);
  };
  // Inks that read as light on this ground, most colourful first.
  const glowInks = () => {
    const g = rgbToOklab(cols[0]), all = inks.map(rgbToOklab), C = (q) => Math.hypot(q[1], q[2]);
    let l = all.filter((q) => Math.abs(q[0] - g[0]) > 0.22 && (dark || q[0] > 0.45)); // light theme: no muddy deep inks
    if (l.length < 2) l = all.filter((q) => Math.abs(q[0] - g[0]) > 0.22); if (l.length < 2) l = all;
    return l.sort((p, q) => C(q) - C(p));
  };
  // Calm ground: the palette's ground, a touch deeper at one end (dark) or barely shaded (light).
  const groundAt = (t, out) => {
    const g = rgbToOklab(cols[0]);
    out[0] = dark ? g[0] * (0.72 + 0.28 * t) : Math.min(0.975, g[0] + 0.015 - 0.03 * t);
    out[1] = g[1] * (dark ? 0.85 : 0.8); out[2] = g[2] * (dark ? 0.85 : 0.8);
  };

  switch (id) {
    // ---------------- gradients ----------------
    case "malla": pixels(ctx, canvas, pv, makeMesh(rng, cols, W, H, S, { warp: kn("warp", 0, 1, 2.5), blur: kn("blur", 0.55, 1, 1.7) })); break;

    case "aurora": {
      // Folded curtains of light: a sharp lower hem, colour shifting with height, rays of
      // varying length, and a starry sky. Light is added with a soft roll-off, so it never clips.
      const lin = (c) => c.map(srgbToLin);
      const skyTop = lin(dark ? mix(cols[0], [0, 0, 0], 0.8) : mix(cols[0], [255, 255, 255], 0.15));
      const skyBot = lin(dark ? mix(cols[0], [0, 0, 0], 0.4) : cols[0]);
      const nC = Math.max(1, Math.min(2, N - 2)), curt = [], aI = kn("power", 0.35, 1, 1.9), aH = kn("height", 0.2, 0, -0.25) * H;
      for (let i = 0; i < nC; i++) {
        const hem = cols[Math.max(1, N - 2 - i)], top = cols[Math.max(1, N - 4 - i)];
        curt.push({ hem: lin(hem), top: lin(top), base: H * (0.4 + 0.16 * i + rng() * 0.05) + aH, amp: H * (0.08 + rng() * 0.04),
          w: S * (2.2 + rng() * 1.2), gain: (1.5 - i * 0.5) * aI, shape: makeFbm(rng, 2), fade: makeFbm(rng, 2), rays: makeSimplex(rng), ph: rng() * 50 });
      }
      const lam = 1 / (S * 32), starCell = S * 1.2, seed = st.seed, starT = kn("stars", 1.01, 0.982, 0.94);
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const t = clamp01(Y / H);
        let r = 0, g = 0, b = 0, tot = 0;
        for (const c of curt) {
          const dy = Y - (c.base + c.amp * c.shape(X * lam + c.ph, c.ph));
          let I = dy > 0 ? 0.7 * Math.exp(-(dy * dy) / (c.w * c.w * 0.36)) + 0.3 * Math.exp(-dy / (c.w * 3.5)) : Math.exp(dy / (c.w * 6));
          I *= c.gain * (0.6 + 0.4 * clamp01(0.5 + c.fade(X / (S * 70), c.ph))) * (0.9 + 0.1 * c.rays(X / (S * 1.6), Y / (S * 60)));
          const m = clamp01(-dy / (c.w * 6)); tot += I;
          r += (c.hem[0] + (c.top[0] - c.hem[0]) * m) * I; g += (c.hem[1] + (c.top[1] - c.hem[1]) * m) * I; b += (c.hem[2] + (c.top[2] - c.hem[2]) * m) * I;
        }
        let sr = skyTop[0] + (skyBot[0] - skyTop[0]) * t, sg = skyTop[1] + (skyBot[1] - skyTop[1]) * t, sb = skyTop[2] + (skyBot[2] - skyTop[2]) * t;
        if (dark) { // sparse stars, fading towards the horizon
          const ci = Math.floor(X / starCell), cj = Math.floor(Y / starCell), h = hash3(ci, cj, seed);
          if (h > starT) {
            const sx = (ci + 0.5) * starCell, sy = (cj + 0.5) * starCell, dd = ((X - sx) ** 2 + (Y - sy) ** 2) / (S * S * 0.03);
            const s = Math.exp(-dd) * Math.min(1, (h - starT) / 0.018) * 0.5 * clamp01(1 - t * 1.4);
            sr += s; sg += s; sb += s;
          }
        }
        if (dark) {
          out[0] = linToSrgb(sr + (1 - sr) * (1 - Math.exp(-r * 1.5)));
          out[1] = linToSrgb(sg + (1 - sg) * (1 - Math.exp(-g * 1.5)));
          out[2] = linToSrgb(sb + (1 - sb) * (1 - Math.exp(-b * 1.5)));
        } else { // a pale sky can't take more light: the curtains tint it like ink instead
          const a = 1 - Math.exp(-tot * 2.4), d = tot > 1e-6 ? 1 / tot : 0;
          out[0] = linToSrgb(sr + (r * d - sr) * a); out[1] = linToSrgb(sg + (g * d - sg) * a); out[2] = linToSrgb(sb + (b * d - sb) * a);
        }
      });
      break;
    }

    case "orbes": {
      // Out-of-focus orbs. In the dark theme they add light (screen blending) so overlaps glow; in the
      // light theme they tint like watercolour (multiply). A few large soft ones, then smaller,
      // crisper bokeh discs on top.
      toWall();
      const bg = dark ? mix(cols[0], [0, 0, 0], 0.25) : cols[0];
      ctx.fillStyle = css(bg); ctx.fillRect(cx, cy, W, H);
      ctx.globalCompositeOperation = dark ? "screen" : "multiply";
      const lumi = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      // In the light theme a multiplied ink must be lighter than its colour to stay soft.
      const orbInks = inks.filter((c) => Math.abs(lumi(c) - lumi(bg)) > 30);
      const pool = orbInks.length ? orbInks : inks, oN = kn("count", 0.35, 1, 2.2), oR = kn("size", 0.5, 1, 1.8);
      eachTile(S * 40 + 0.1 * Math.max(W, H), (r, tx, ty) => {
        const count = Math.max(1, Math.round((9 + Math.floor(r() * 5)) * oN));
        for (let i = 0; i < count; i++) {
          const big = i < 5, x = tx + (r() * 1.2 - 0.1) * W, y = ty + (r() * 1.2 - 0.1) * H;
          const rad = (big ? S * (22 + r() * 22) : S * (5 + r() * 9)) * oR, c = pool[Math.floor(r() * pool.length)];
          const ink = c, a = dark ? (big ? 0.55 : 0.4) : (big ? 0.7 : 0.5), grd = ctx.createRadialGradient(x, y, 0, x, y, rad);
          // Big orbs: a Gaussian falloff. Small ones: a flat disc with a slightly brighter rim and a soft edge.
          for (let q = 0; q <= 10; q++) {
            const t = q / 10, f = big ? Math.exp(-3.2 * t * t) * (1 - t * t) : (0.75 + 0.25 * t * t) * clamp01((1 - t) / 0.12);
            grd.addColorStop(t, dark ? css(ink, a * f) : css(mix([255, 255, 255], ink, a * f)));
          }
          ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        }
      });
      ctx.globalCompositeOperation = "source-over";
      break;
    }

    case "seda": {
      // Satin: long folds draped across the screen, bent by a broad warp. Colour drifts slowly through
      // a few neighbouring palette colours; a raking light gives each fold a sheen on its crest and
      // a shaded side, applied to Oklab lightness so highlights never turn grey.
      const s0 = 1 + Math.floor(rng() * Math.max(1, N - 3)), lab = makeLabLut([cols[s0], cols[Math.min(N - 1, s0 + 1)], cols[Math.min(N - 1, s0 + 2)]]);
      const fa = makeFbm(rng, 2), fb = makeFbm(rng, 2), fc = makeFbm(rng, 1), sc = 1 / (S * 150);
      const ang = (rng() - 0.5) * 1.2 + (W > H ? Math.PI / 2 : Math.PI / 4), dx = Math.cos(ang), dy = Math.sin(ang);
      const sh2 = kn("sheen", 0.2, 1, 1.8), fq = 2 * Math.PI / (S * 46) * kn("folds", 0.45, 1, 2.2), e = S * 0.6, base = [0, 0, 0], lx = dx * 0.94 - dy * 0.34, ly = dy * 0.94 + dx * 0.34;
      const height = (X, Y) => {
        const x = X * sc, y = Y * sc, p = fq * (X * dx + Y * dy) + 2.6 * fa(x, y) + 1.2 * fb(x * 2.1, y * 2.1);
        return (Math.sin(p) + 0.3 * Math.sin(2 * p + 1.1)) * (0.65 + 0.35 * fc(x * 0.8, y * 0.8));
      };
      pixels(ctx, canvas, pv, (X, Y, out) => {
        // Light across the folds: the slope towards it (one difference along the light) brightens,
        // away from it darkens, and the crests get a sheen.
        const h = height(X, Y), sl = (height(X + e * lx, Y + e * ly) - h) / e * S * 10, lit = Math.tanh(sl), spec = Math.pow(Math.max(0, lit), 6);
        lab(clamp01(0.5 + 0.55 * fb(X * sc * 0.6 + 9.1, Y * sc * 0.6) + 0.06 * h), base);
        const Ld = (dark ? 0.15 : 0.11) * sh2, sat = 1 - 0.3 * spec + 0.15 * Math.min(0, lit);
        oklabInto(base[0] + Ld * lit + (dark ? 0.16 : 0.08) * sh2 * spec, base[1] * sat, base[2] * sat, out);
      });
      break;
    }

    case "lineal": {
      // Multi-stop gradient with eased stops, bowed gently so it doesn't look flat.
      const a = rng() * Math.PI + kn("angle", -Math.PI / 2, 0, Math.PI / 2), ca = Math.cos(a), sa = Math.sin(a), L = Math.abs(W * ca) + Math.abs(H * sa);
      const lut = makeLut(cols), bow = (0.05 + rng() * 0.06) * kn("curve", 0, 1, 3.5);
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const dx = X - W / 2, dy = Y - H / 2, along = (dx * ca + dy * sa) / L, across = (-dx * sa + dy * ca) / L;
        lut(clamp01(along + 0.5 + bow * Math.cos(across * Math.PI)), out);
      });
      break;
    }

    case "capas": {
      // Layered bands: a dark-to-light ramp of one hue (picked by the seed) in wide, smooth waves
      // flowing corner to corner. Edges are antialiased from the field's gradient.
      const nb = Math.round(kn("layers", 3, Math.max(4, Math.min(9, N)), 16)), ink = inks[Math.floor(rng() * inks.length)];
      const [, a0, b0] = rgbToOklab(ink), C = Math.min(0.14, Math.max(0.05, Math.hypot(a0, b0))), hue = Math.atan2(b0, a0);
      const L0 = dark ? 0.14 : 0.5, L1 = dark ? 0.76 : 0.95;
      const band = Array.from({ length: nb }, (_, i) => { const t = i / (nb - 1); return oklchRgb(L0 + (L1 - L0) * t, C * (dark ? 0.75 + 0.25 * t : 1 - 0.45 * t), hue); });
      // The ramp runs along a diagonal (dark corner to light corner), bent by a broad warp.
      const ang = (Math.floor(rng() * 4) + 0.5) * Math.PI / 2 + (rng() - 0.5) * 0.5, dx = Math.cos(ang), dy = Math.sin(ang);
      const span = Math.abs(W * dx) + Math.abs(H * dy), f = makeFbm(rng, 1), sc = 1 / (S * 120), amp = (0.2 + rng() * 0.1) * kn("wave", 0, 1, 2.2); // one octave: broad, clean S-curves
      const field = (X, Y) => ((X - W / 2) * dx + (Y - H / 2) * dy) / span + 0.5 + amp * f(X * sc, Y * sc);
      const e = 1 / k;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const t = field(X, Y), g = Math.hypot(field(X + e, Y) - t, field(X, Y + e) - t) * nb; // per canvas px
        const v = t * nb, i = Math.max(0, Math.min(nb - 1, Math.floor(v))), fr = v - Math.floor(v);
        const near = fr < 0.5 ? i - 1 : i + 1, w = near < 0 || near >= nb || v < 0 || v >= nb ? 0 : clamp01(0.5 - Math.min(fr, 1 - fr) / Math.max(g, 1e-9));
        const a = band[i], b = band[near] || a;
        out[0] = a[0] + (b[0] - a[0]) * w; out[1] = a[1] + (b[1] - a[1]) * w; out[2] = a[2] + (b[2] - a[2]) * w;
      });
      break;
    }

    case "granulado": {
      // Grainy gradient: a soft glow rising from the lower edge, its colours stippled into each other
      // with a fine grain (like a sprayed or risograph print) instead of blended smoothly. The grain is
      // tied to the design, so it stays put when the design is moved.
      const s0 = 1 + Math.floor(rng() * Math.max(1, N - 3));
      // An even ramp: the glow's colours ordered by how far their lightness is from the ground (so it
      // never turns back on itself and makes rings), each step given room in proportion to how
      // different its colours are, then blurred so no stop shows as a plateau or a kink.
      const g0 = rgbToOklab(cols[0]), stops = [cols[s0], cols[Math.min(N - 1, s0 + 1)], cols[Math.min(N - 1, s0 + 2)]]
        .filter((c, i, l) => l.indexOf(c) === i).map(rgbToOklab).sort((p, q) => Math.abs(p[0] - g0[0]) - Math.abs(q[0] - g0[0]));
      const labs = [g0, ...stops], pos = [0];
      for (let i = 1; i < labs.length; i++) pos.push(pos[i - 1] + 1e-4 + Math.hypot(labs[i][0] - labs[i - 1][0], labs[i][1] - labs[i - 1][1], labs[i][2] - labs[i - 1][2]));
      const LN = 1024, raw = new Float32Array(LN * 3), sm = new Float32Array(LN * 3), tot = pos[pos.length - 1];
      for (let i = 0, j = 0; i < LN; i++) {
        const x = i / (LN - 1) * tot; while (j < labs.length - 2 && x > pos[j + 1]) j++;
        const f = clamp01((x - pos[j]) / (pos[j + 1] - pos[j])); for (let q = 0; q < 3; q++) raw[i * 3 + q] = labs[j][q] + (labs[j + 1][q] - labs[j][q]) * f;
      }
      const BR = 70; // blur radius in LUT entries (~7% of the ramp), clamped at the ends
      for (let i = 0; i < LN; i++) for (let q = 0; q < 3; q++) { let acc = 0; for (let d = -BR; d <= BR; d++) acc += raw[Math.max(0, Math.min(LN - 1, i + d)) * 3 + q]; sm[i * 3 + q] = acc / (2 * BR + 1); }
      const lut = (t, out) => { const x = clamp01(t) * (LN - 1), i = Math.min(LN - 2, x | 0), f = x - i, p = i * 3;
        oklabInto(sm[p] + (sm[p + 3] - sm[p]) * f, sm[p + 1] + (sm[p + 4] - sm[p + 1]) * f, sm[p + 2] + (sm[p + 5] - sm[p + 2]) * f, out); };
      const fx = makeFbm(rng, 2), sc = 1 / (S * 110), A = S * 26, seed = st.seed; // a broad, gentle warp: no lumps in the glow
      const gx0 = W * (0.15 + 0.7 * rng()), gy0 = H * (1.02 + 0.1 * rng()), R = Math.max(W, H) * (0.62 + 0.14 * rng()), sk = (rng() - 0.5) * 0.6;
      const gx1 = W * (rng() < 0.5 ? -0.1 : 1.1), gy1 = H * (0.2 + 0.25 * rng()), R1 = Math.min(W, H) * 0.7;
      // Graininess (0–100, 50 = the original look) and grain size: 0 = one canvas pixel, up to ~6
      // wallpaper px per grain at 100, so a coarse grain looks the same in the preview and the export.
      const gv = (st.granAmt ?? 50) / 50, gAmp = 0.1 * Math.pow(gv, 1.6), gs = st.granSize ?? 0, gk = gs > 0 ? 1 / (u * (1 + gs * 0.05)) : k;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const wx = X + A * fx(X * sc, Y * sc), wy = Y + A * fx(X * sc + 3.3, Y * sc - 1.7);
        const ux = (wx - gx0) / R, uy = (wy - gy0) / (R * 0.9) + sk * ux;
        const ex = (wx - gx1) / R1, ey = (wy - gy1) / R1;
        const t = 1 - (1 - Math.exp(-1.7 * (ux * ux + uy * uy))) * (1 - 0.35 * Math.exp(-2 * (ex * ex + ey * ey)));
        const i = Math.floor(X * gk), j = Math.floor(Y * gk), n = hash3(i, j, seed) + hash3(j + 7, i - 3, seed + 1) - 1;
        lut(clamp01(0.03 + 0.97 * t + gAmp * n), out);
      });
      break;
    }

    case "halo": {
      // A ring of light, like an eclipse's corona: a crisp rim whose colour turns around it, a soft
      // bloom outside and a darker disc inside. The ring sits on the vertical axis (usually dead
      // centre) and always whole on screen. Per seed: size, rim weight, how far the bloom reaches,
      // how one-sided the light is and how many colours turn around the rim. Dark theme: light is
      // added in linear RGB with a soft roll-off; light theme: a coloured rim drawn in Oklab on a pale
      // ground, around a disc a shade brighter, like a moon on paper.
      const m = Math.min(W, H), pos = rng();
      const hx = W / 2, hy = W < H && pos > 0.6 ? H * (pos > 0.8 ? 0.4 : 0.6) : H / 2;
      const room = Math.min(W / 2, hy, H - hy), hz = kn("size", 0.55, 1, 1.45), R = Math.min(m * (0.22 + rng() * 0.16) * hz, room * Math.min(0.88, 0.74 * Math.max(1, hz)));
      const lumi = (c) => rgbToOklab(c)[0], gL = lumi(cols[0]), chroma = (q) => Math.hypot(q[1], q[2]);
      let pal = inks.filter((c) => Math.abs(lumi(c) - gL) > 0.2); if (pal.length < 2) pal = inks;
      if (!dark) { const vivid = pal.filter((c) => chroma(rgbToOklab(c)) > 0.06); if (vivid.length >= 2) pal = vivid; } // light: coloured inks, not greys
      const nc = 2 + Math.floor(rng() * 3), sp = spread(pal, nc);
      if (rng() < 0.5) sp.reverse();
      const ring = makeLabLut(sp.concat([sp[0]])), rot = rng(), th0 = -Math.PI / 2 + (rng() - 0.5) * 2.4, fz = makeFbm(rng, 2);
      const w = Math.max(S * (0.35 + rng() * 0.8) * kn("rim", 0.4, 1, 2.6), 0.7 / k), gw = w * (3 + rng() * 3); // crisp core and its glow
      const hg = kn("glow", 0.15, 1, 2.2), bl = (0.22 + rng() * 0.4) * hg, ext = R * (0.12 + rng() * 0.3) * Math.sqrt(hg), sideP = 0.5 + rng() * 1.8;
      const rc = [0, 0, 0], rgbc = [0, 0, 0];
      const lin = (c) => c.map(srgbToLin), g0 = lin(cols[0]), gIn = lin(mix(cols[0], [0, 0, 0], 0.5));
      const G = rgbToOklab(cols[0]), Gin = [Math.min(0.985, G[0] + 0.04), G[1] * 0.6, G[2] * 0.6];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const dx = X - hx, dy = Y - hy, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), d = r - R;
        let t = a / (2 * Math.PI) + rot; t -= Math.floor(t);
        ring(t, rc);
        const side = 0.18 + 0.82 * Math.pow(0.5 + 0.5 * Math.cos(a - th0), sideP), wob = 0.88 + 0.12 * fz(Math.cos(a) * 1.5, Math.sin(a) * 1.5);
        const core = Math.exp(-(d * d) / (w * w)), glow = Math.exp(-(d * d) / (gw * gw));
        const bloom = d > 0 ? Math.exp(-d / ext) + 0.25 * Math.exp(-d / (R * 0.9)) : 0.35 * Math.exp(d / (R * 0.06));
        const inside = clamp01(0.5 - d * k); // the disc edge, antialiased to the pixel
        if (dark) {
          const I = side * wob * (1.25 * core + 0.4 * glow + bl * bloom);
          oklabInto(rc[0], rc[1], rc[2], rgbc);
          for (let q = 0; q < 3; q++) {
            const bg = g0[q] + (gIn[q] - g0[q]) * inside * clamp01(0.55 - d / R), c = srgbToLin(rgbc[q]);
            out[q] = linToSrgb(bg + (1 - bg) * (1 - Math.exp(-I * c * 2.4)));
          }
        } else {
          const L = Math.max(0.42, Math.min(0.66, rc[0])), boost = 1.25;
          const aCore = 1 - Math.exp(-side * wob * (2.2 * core + 0.3 * glow)), aBloom = (1 - Math.exp(-side * bl * 0.7 * bloom)) * 0.45;
          const bL = G[0] + (Gin[0] - G[0]) * inside, ba = G[1] + (Gin[1] - G[1]) * inside, bb = G[2] + (Gin[2] - G[2]) * inside;
          // Bloom: a tint of the rim colour that never darkens the ground (no grey shadow); core: the rim colour.
          const tL = bL + Math.max(0, L + 0.25 - bL) * aBloom, ta = ba + (rc[1] * boost - ba) * aBloom, tb = bb + (rc[2] * boost - bb) * aBloom;
          oklabInto(tL + (L - tL) * aCore, ta + (rc[1] * boost - ta) * aCore, tb + (rc[2] * boost - tb) * aCore, out);
        }
      });
      break;
    }

    case "holografico": {
      // Holographic foil: iridescent colour sweeping around a point (a conic sheen), rippled by a
      // soft warp, with bands of sheen where the foil catches the light and fades back to the ground.
      const lumi = (c) => rgbToOklab(c)[0], gL = lumi(cols[0]);
      let pal = inks.filter((c) => Math.abs(lumi(c) - gL) > 0.18); if (pal.length < 2) pal = inks;
      const sp = spread(pal, 5), cyc = makeLabLut(sp.concat([sp[0]]), 1024), gl = rgbToOklab(cols[0]);
      const hf = kn("ripples", 0.5, 1, 2.2), hs = kn("sheen", 0.4, 1, 1.5), oa = rng() * Math.PI * 2, ax = W * (0.5 + 0.9 * Math.cos(oa)), ay = H * (0.5 + 0.75 * Math.sin(oa)), f = makeFbm(rng, 2), g = makeFbm(rng, 2), sc = hf / (S * 120);
      const ba = rng() * Math.PI, bx = Math.cos(ba), by = Math.sin(ba), m = Math.max(W, H), c = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc, q = f(x, y);
        const sh = 0.5 + 0.5 * Math.cos(2 * Math.PI * ((X * bx + Y * by) / (S * 150 / hf) + 0.9 * g(x * 0.8, y * 0.8))), s2 = sh * sh * (3 - 2 * sh);
        // Iridescence: the hue also shifts with the sheen, as foil changes colour with the viewing angle.
        let t = 2 * Math.atan2(Y - ay, X - ax) / (2 * Math.PI) + 0.6 * q + 2.2 * Math.hypot(X - ax, Y - ay) / m + 0.3 * s2;
        t -= Math.floor(t); cyc(t, c);
        // Foil colours are pastel: pulled towards a light tone in the light theme, kept luminous in the dark.
        const L = dark ? Math.max(c[0], 0.7) : 0.5 * c[0] + 0.5 * 0.92, C = dark ? 1.1 : 0.8;
        const a = clamp01((dark ? 0.3 + 0.7 * s2 : 0.35 + 0.65 * s2) * hs);
        oklabInto(gl[0] + (L - gl[0]) * a, gl[1] + (c[1] * C - gl[1]) * a, gl[2] + (c[2] * C - gl[2]) * a, out);
      });
      break;
    }

    case "campos": {
      // Colour fields after Rothko: two or three soft-edged rectangles stacked on a tinted ground, with
      // feathered, slightly frayed edges and a faint glow breathing inside each field. Each
      // screen-sized tile of the design holds its own composition, so moving it reveals the next one.
      const lumi = (c) => rgbToOklab(c)[0], gl = rgbToOklab(cols[0]);
      let pal = inks.filter((c) => Math.abs(lumi(c) - gl[0]) > 0.12); if (pal.length < 2) pal = inks;
      const labs = spread(pal, 6).map(rgbToOklab), nP = labs.length, fe = makeFbm(rng, 3), fg = makeFbm(rng, 2);
      const comps = new Map(), cM = kn("margin", 0.2, 1, 2.4);
      const comp = (ti, tj) => {
        const key = ti * 7919 + tj;
        let c = comps.get(key);
        if (!c) {
          const r = ti || tj ? mulberry32(st.seed * 7919 + ti * 92821 + tj * 68917 + 9) : rng;
          const n = 2 + (r() < (W < H ? 0.6 : 0.4) ? 1 : 0), mx = W * 0.075 * cM, my = Math.min(W, H) * 0.075 * cM, gap = Math.min(W, H) * 0.05 * cM;
          const wts = Array.from({ length: n }, (_, i) => (i === 0 ? 1.5 : 1) * (0.7 + 0.6 * r()));
          const tot = wts.reduce((p, v) => p + v, 0), avail = H - 2 * my - (n - 1) * gap, s0 = Math.floor(r() * nP), stp = 1 + Math.floor(r() * Math.max(1, nP - 1));
          let y = tj * H + my;
          const tint = labs[s0], ground = [gl[0], gl[1] + (tint[1] - gl[1]) * 0.25, gl[2] + (tint[2] - gl[2]) * 0.25];
          const fields = wts.map((wt, i) => {
            const h = avail * wt / tot, f = { x0: ti * W + mx, x1: ti * W + W - mx, y0: y, y1: y + h, c: labs[(s0 + i * stp) % nP] };
            y += h + gap; return f;
          });
          c = { ground, fields }; comps.set(key, c);
        }
        return c;
      };
      const fz = S * 4.5 * kn("edges", 0.25, 1, 3), rr = S * 4, lab = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const cp = comp(Math.floor(X / W), Math.floor(Y / H));
        lab[0] = cp.ground[0]; lab[1] = cp.ground[1]; lab[2] = cp.ground[2];
        let fray = NaN; // edge noise, computed only near an edge (far from all edges it can't change anything)
        for (const f of cp.fields) {
          // Signed distance to a rounded rectangle, frayed by noise, feathered over a few design px.
          const qx = Math.abs(X - (f.x0 + f.x1) / 2) - (f.x1 - f.x0) / 2 + rr, qy = Math.abs(Y - (f.y0 + f.y1) / 2) - (f.y1 - f.y0) / 2 + rr;
          let d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
          if (d > fz + S * 2.2) continue;
          if (d > -fz - S * 2.2) {
            if (Number.isNaN(fray)) fray = S * (0.3 * fe(X / (S * 3), Y / (S * 3)) + 1.8 * fe(X / (S * 50) + 5.1, Y / (S * 50)));
            d += fray;
          }
          let a = clamp01(0.5 - d / (fz * 2)); a = a * a * (3 - 2 * a);
          if (a <= 0) continue;
          const glow = 0.03 * fg(X / (S * 60), Y / (S * 60)) + 0.02 * clamp01(-d / (S * 30));
          a *= 0.95;
          lab[0] += (f.c[0] + glow - lab[0]) * a; lab[1] += (f.c[1] - lab[1]) * a; lab[2] += (f.c[2] - lab[2]) * a;
        }
        oklabInto(lab[0], lab[1], lab[2], out);
      });
      break;
    }

    case "mercurio": {
      // Liquid metal: a slow rippled surface reflecting a simple studio, all from the palette: a dark
      // floor, a bright sky and a crisp horizon between them, so the ripples read as polished chrome.
      const byL = cols.slice().sort((p, q) => rgbToOklab(p)[0] - rgbToOklab(q)[0]), n = byL.length;
      const floor = makeLabLut([byL[0], byL[Math.floor(n * 0.3)]]), sky = makeLabLut([byL[n - 1], byL[Math.floor(n * 0.7)], byL[Math.floor(n * 0.45)]]);
      const f = makeFbm(rng, 3), fw = makeFbm(rng, 2), sc = kn("ripples", 0.5, 1, 2.2) / (S * 150), e = S * 0.6, h0 = (dark ? 0.38 : 0.62) + kn("horizon", 0.2, 0, -0.2), tilt = (rng() - 0.5) * 0.6;
      const height = (X, Y) => { const x = X * sc, y = Y * sc, q = fw(x * 0.7, y * 0.7); return f(x + 1.3 * q, y - q); };
      const A = [0, 0, 0], B = [0, 0, 0], up = new Float32Array(canvas.width).fill(NaN);
      let left = NaN, lastY = NaN;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const h = height(X, Y), gx = (height(X + e, Y) - h) / e / sc, gy = (height(X, Y + e) - h) / e / sc;
        // Surface normal from the slope; the reflected ray's height picks the environment colour.
        const nx = -gx * 0.6, ny = -gy * 0.6, nn = 1 / Math.sqrt(nx * nx + ny * ny + 1), ry = 2 * ny * nn * nn, rx = 2 * nx * nn * nn;
        const t = clamp01(0.5 - 0.5 * (ry + tilt * rx) + 0.28 * (Y / H - 0.5));
        // The horizon is antialiased over the change of t between neighbouring canvas pixels (the
        // previous pixel in the row and the one above), so it stays crisp without stair-steps.
        const px = Math.round((X - pv.ox) * k - 0.5);
        if (Y !== lastY) { lastY = Y; left = NaN; }
        const dt = Math.max(Number.isNaN(left) ? 0 : Math.abs(t - left), Number.isNaN(up[px]) ? 0 : Math.abs(t - up[px]));
        left = t; up[px] = t;
        const aw = Math.max(0.003, Math.min(0.2, dt * 1.2));
        floor(clamp01((t - h0) / (1 - h0)), A); sky(clamp01((h0 - t) / h0), B);
        const m = clamp01(0.5 + (t - h0) / aw);
        oklabInto(B[0] + (A[0] - B[0]) * m, B[1] + (A[1] - B[1]) * m, B[2] + (A[2] - B[2]) * m, out);
      });
      break;
    }

    // ---------------- abstract ----------------
    case "liquido": {
      // Marbled ink from nested domain warping, through a handful of palette stops so the veins stay legible.
      const lc = kn("contrast", 0.45, 1, 1.8), f = makeFbm(rng, 3), lut = makeLut(spread(cols, 7)), sc = 1 / (S * 135), fl = st.fluid ?? 50, w = fl <= 50 ? 0.7 + 0.028 * fl : 2.1 + 0.02 * (fl - 50); // warp: calm 0.7 → 2.1 → swirling 3.1
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc;
        const qx = f(x, y), qy = f(x + 5.2, y + 1.3);
        const rx = f(x + w * qx + 1.7, y + w * qy + 9.2), ry = f(x + w * qx + 8.3, y + w * qy + 2.8);
        const v = f(x + w * rx, y + w * ry);
        lut(clamp01(0.5 + 1.45 * lc * v + 0.35 * qx), out);
      });
      break;
    }

    case "papel": {
      // Paper-cut layers: wavy sheets stacked with soft shadows.
      toWall();
      ctx.fillStyle = css(cols[0]); ctx.fillRect(cx, cy, W, H);
      const nf = makeSimplex(rng), layers = N - 1, step = Math.max(2, W / 260);
      const lam = S * (40 + rng() * 25), tilt = (rng() - 0.5) * 0.3, pW = kn("wave", 0.15, 1, 2.4), pS = kn("shadow", 0, 1, 2);
      for (let i = 1; i <= layers; i++) {
        const y0 = H * (0.1 + 0.85 * i / (layers + 0.6)), amp = (H * 0.05 + S * 2) * pW;
        ctx.save();
        ctx.shadowColor = dark ? `rgba(0,0,0,${Math.min(0.9, 0.45 * pS)})` : `rgba(40,30,60,${Math.min(0.6, 0.22 * pS)})`;
        ctx.shadowBlur = S * 1.6 * k * Math.max(0.3, pS); ctx.shadowOffsetY = -S * 0.35 * k;
        const xs = -20 + Math.floor(cx / step) * step, xe = cx + W + 20, yb = Math.max(H, cy + H) + 20;
        ctx.beginPath(); ctx.moveTo(xs, yb);
        for (let x = xs; x <= xe; x += step) {
          ctx.lineTo(x, y0 + (x - W / 2) * tilt + amp * (nf(x / lam, i * 3.7) * 0.8 + nf(x / (lam * 0.35), i * 7.1) * 0.2));
        }
        ctx.lineTo(xe, yb); ctx.closePath();
        ctx.fillStyle = css(cols[i]); ctx.fill();
        ctx.restore();
      }
      break;
    }

    case "memphis": {
      // 80s Memphis confetti: squiggles, rings, dots and triangles on a calm ground.
      toWall();
      // Inks are ranked by the dark palette's luminance in both themes, so every shape keeps its
      // colour role when the theme flips. The ground is the darkest colour, or the lightest in light.
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      const ref = dark ? cols : materialColors(Object.assign({}, st, { theme: "dark" }));
      const rank = ref.map((_, i) => i).sort((a, b) => lum(ref[a]) - lum(ref[b]));
      const gi = dark ? rank[0] : cols.reduce((m, c, i) => (lum(c) > lum(cols[m]) ? i : m), 0);
      const ground = cols[gi], memInks = rank.filter((i) => i !== gi).map((i) => cols[i]);
      ctx.fillStyle = css(ground); ctx.fillRect(cx, cy, W, H);
      const g = S * 8, mSkip = kn("density", 0.75, 0.12, 0), mSz = kn("size", 0.6, 1, 1.5), mW = kn("weight", 0.5, 1, 2);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (let j = Math.floor(cy / g) - 1; j * g < cy + H + g; j++) for (let i = Math.floor(cx / g) - 1; i * g < cx + W + g; i++) {
        const r = mulberry32(st.seed * 31 + i * 7919 + j * 104729);
        if (r() < mSkip) continue;
        const x = (i + 0.2 + r() * 0.6) * g, y = (j + 0.2 + r() * 0.6) * g, s = g * (0.3 + r() * 0.2) * mSz;
        const c = css(memInks[Math.floor(r() * memInks.length)]), type = Math.floor(r() * 7);
        ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI * 2);
        ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = s * 0.2 * mW; ctx.beginPath();
        if (type === 0) { ctx.moveTo(-s, 0); for (let q = 1; q <= 4; q++) ctx.lineTo(-s + q * s / 2, q % 2 ? -s * 0.45 : 0); ctx.stroke(); }
        else if (type === 1) { ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2); ctx.stroke(); }
        else if (type === 2) { ctx.moveTo(0, -s * 0.7); ctx.lineTo(s * 0.65, s * 0.5); ctx.lineTo(-s * 0.65, s * 0.5); ctx.closePath(); ctx.fill(); }
        else if (type === 3) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { ctx.moveTo(a * s * 0.45 + s * 0.09, b * s * 0.45); ctx.arc(a * s * 0.45, b * s * 0.45, s * 0.09, 0, Math.PI * 2); } ctx.fill(); }
        else if (type === 4) { ctx.arc(0, 0, s * 0.65, 0, Math.PI); ctx.closePath(); ctx.fill(); }
        else if (type === 5) { ctx.moveTo(-s * 0.5, 0); ctx.lineTo(s * 0.5, 0); ctx.moveTo(0, -s * 0.5); ctx.lineTo(0, s * 0.5); ctx.stroke(); }
        else { ctx.moveTo(-s, 0); for (let q = 0; q <= 20; q++) ctx.lineTo(-s + q * s / 10, Math.sin(q / 20 * Math.PI * 3) * s * 0.25); ctx.stroke(); }
        ctx.restore();
      }
      break;
    }

    case "topografia": {
      // Topographic map: a warped noise terrain with a soft glow on the high ground, thin contour
      // lines of constant pixel width, and every fifth (index) contour in an accent colour.
      const f1 = makeFbm(rng, 4), fw = makeFbm(rng, 2), lut = makeLut(cols), sc = 1 / (S * 120);
      const LV = 8 + 0.34 * (st.topoLines ?? 50), e = 0.0015, IDX = 5; // contour levels per unit of height
      const wm = 0.35 + 0.033 * (st.topoWidth ?? 40), shade = (st.topoShade ?? 70) / 100;
      // Chaos: how hard the terrain is folded. Low = broad, calm hills; high = tight, swirling ridges
      // (a stronger, finer domain warp plus a second warp pass). The default (40) is the original look.
      const ch = (st.topoChaos ?? 40) / 100;
      const wa = ch <= 0.4 ? 0.12 + 0.78 * ch / 0.4 : 0.9 + 1.3 * Math.pow((ch - 0.4) / 0.6, 1.2); // 0.9 at 40: the original warp
      const wf = 0.55 + 0.35 * (ch - 0.4), w2 = Math.max(0, ch - 0.6) * 1.5;
      let fw2 = null; // created after the light angle below, so the rest of the seed's design stays put
      const height = (x, y) => {
        const q = fw(x * wf, y * wf);
        let qx = x + wa * q + 2.3, qy = y - wa * q * 7 / 9 + 3.7;
        if (w2 > 0) { const a = fw2(qx * 1.3, qy * 1.3), b = fw2(qy * 1.3 + 5.2, qx * 1.3 - 4.1); qx += w2 * a; qy += w2 * 0.8 * b; }
        return f1(qx, qy);
      };
      const accent = cols[N - 1];
      // Background: the ground colour, turning towards mid-palette on the high ground (a glow in the
      // dark theme, a deeper tint in the light one); both themes read the palette the same way.
      const bgT = (h, light) => { const v = clamp01((h + 0.35) / 0.95); const g = v * v * (3 - 2 * v);
        return clamp01(0.02 + shade * (0.46 * g + 0.05 * light) + (1 - shade) * 0.12); };
      const lw = Math.max(0.5, 0.8 * wm * u * k), lwi = Math.max(0.7, 1.3 * wm * u * k); // line widths in canvas px
      const la = rng() * Math.PI * 2, lx = Math.cos(la), ly = Math.sin(la);
      fw2 = makeFbm(rng, 2);
      const bg = [0, 0, 0], lc = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc, h = height(x, y);
        const gx = (height(x + e, y) - h) / e, gy = (height(x, y + e) - h) / e;
        const light = Math.max(-1, Math.min(1, (gx * lx + gy * ly) * 0.25));
        const t0 = bgT(h, light);
        lut(t0, bg);
        // Distance to the nearest contour, in canvas pixels (level spacing / gradient).
        const f = (h + 1) * LV, lvl = Math.round(f), g = LV * Math.hypot(gx, gy) * sc / k;
        const dpx = Math.abs(f - lvl) / Math.max(g, 1e-9);
        const index = lvl % IDX === 0, half = (index ? lwi : lw) / 2;
        const cov = clamp01(half + 0.5 - dpx) * (index ? 0.78 : dark ? 0.7 : 0.85);
        if (cov > 0) {
          if (index) { lc[0] = accent[0]; lc[1] = accent[1]; lc[2] = accent[2]; }
          else lut(clamp01(t0 + 0.42), lc);
          out[0] = bg[0] + (lc[0] - bg[0]) * cov; out[1] = bg[1] + (lc[1] - bg[1]) * cov; out[2] = bg[2] + (lc[2] - bg[2]) * cov;
        } else { out[0] = bg[0]; out[1] = bg[1]; out[2] = bg[2]; }
      });
      break;
    }


    case "curvas": {
      // Relief map plotted in silver: dense hairline contours in one ink on a near-black ground,
      // brighter on the high ground, with the highest peaks filled in. Each seed surveys its own
      // land: rolling hills, sharp ridges, pitted basins or islands in a still sea, at its own scale
      // and line density, with or without filled peaks and accent index lines.
      const labs = cols.map(rgbToOklab), byL = labs.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]);
      const lo = labs[byL[0]], hi = labs[byL[N - 1]], chroma = (q) => Math.hypot(q[1], q[2]);
      const il = inks.map(rgbToOklab), vivid = il.reduce((m, q) => (chroma(q) > chroma(m) ? q : m));
      const g0 = dark ? [Math.min(0.17, lo[0] * 0.45), lo[1] * 0.5, lo[2] * 0.5] : [Math.max(0.93, Math.min(0.97, hi[0] + 0.03)), hi[1] * 0.5, hi[2] * 0.5];
      // Line ink: plain silver, the palette's own pale tint, or a two-ink ramp that warms with height.
      const im = rng(), far = dark ? hi : lo;
      const silver = dark ? [Math.max(0.92, hi[0]), hi[1] * 0.25, hi[2] * 0.25] : [Math.min(0.28, lo[0]), lo[1] * 0.4, lo[2] * 0.4];
      const tint = dark ? [Math.max(0.86, hi[0]), hi[1], hi[2]] : [Math.min(0.32, lo[0]), lo[1], lo[2]];
      const vv = [dark ? Math.max(0.62, vivid[0]) : Math.min(0.5, vivid[0]), vivid[1], vivid[2]];
      const inkLo = im < 0.45 ? silver : im < 0.75 ? tint : vv, inkHi = im < 0.75 ? inkLo : tint;
      const accent = chroma(vivid) > 0.05 ? vv : far.map((v, i) => (i ? v : dark ? 1 : 0.15));
      const kind = Math.floor(rng() * 4); // 0 rolling, 1 ridges, 2 basins, 3 islands
      const sc = kn("terrain", 1.8, 1, 0.5) / (S * (kind === 1 ? 60 + rng() * 50 : 38 + rng() * 52)), e = 0.0015, seed = st.seed;
      const LV = (kind === 2 ? 16 + rng() * 16 : 18 + rng() * 24) * kn("density", 0.45, 1, 1.8), warp = 0.15 + rng() * 0.4;
      const f1 = makeFbm(rng, 3), fw = makeFbm(rng, 2);
      const rngH = [[-0.65, 0.65], [-0.75, 0.6], [-0.45, 0.85], [-0.65, 0.65]][kind];
      const sea = kind === 3 ? -0.12 + rng() * 0.2 : -9;
      const height = (x, y) => {
        const q = fw(x * 0.6, y * 0.6), b = f1(x + warp * q + 1.7, y - warp * q + 2.9);
        return kind === 1 ? 0.6 - 2 * Math.sqrt(b * b + 0.0015) : kind === 2 ? 2 * Math.sqrt(b * b + 0.002) - 0.5 : b;
      };
      const peaks = rng() < 0.65, peak = rngH[1] - (kind === 1 ? 0.07 : 0.12 + rng() * 0.08), peakInk = rng() < 0.5 ? accent : inkHi;
      const IDX = rng() < 0.55 ? 4 + Math.floor(rng() * 3) : 0, lw0 = (1.1 + rng() * 0.9) * u * k * kn("weight", 0.5, 1, 2.4), lw = Math.max(0.6, lw0), lwi = lw * 1.8;
      const shade = rng() < 0.5; // faint hill shading of the ground
      const lc = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc, h = height(x, y);
        const gx = (height(x + e, y) - h) / e, gy = (height(x, y + e) - h) / e, gr = Math.max(Math.hypot(gx, gy) * sc / k, 1e-9); // height per canvas px
        const up = clamp01((h - rngH[0]) / (rngH[1] - rngH[0]));
        let L0 = g0[0] + (dark ? 0.035 : -0.025) * up + (shade ? (gx - gy) * (dark ? 0.008 : 0.004) : 0);
        const land = clamp01((h - sea) / gr + 0.5); // coast antialiased
        // Distance to the nearest contour in canvas px; packed lines blend to their mean coverage
        // (a tone, not a shimmer) when they come closer than a few pixels, as in small previews.
        const f = (h + 1) * LV, lvl = Math.round(f), gap = 1 / (LV * gr), dpx = Math.abs(f - lvl) * gap;
        const index = IDX && lvl % IDX === 0, w = index ? lwi : lw;
        const sharp = clamp01(w / 2 + 0.5 - dpx), mean = Math.min(1, lw0 * (index ? 1.8 : 1) / gap), blend = clamp01((gap - 2) / 3);
        const bright = (0.4 + 0.6 * up) * (0.55 + 0.45 * hash3(lvl, 7, seed));
        let a = (mean + (sharp - mean) * blend) * Math.min(1, bright + (index ? 0.35 : 0)) * land;
        if (kind === 3) a = Math.max(a, clamp01(1.2 / 2 + 0.5 - Math.abs(h - sea) / gr) * 0.9); // shoreline
        const t = up;
        for (let i = 0; i < 3; i++) lc[i] = index && im >= 0.45 ? accent[i] : inkLo[i] + (inkHi[i] - inkLo[i]) * t;
        if (peaks) { // filled peaks; in the light theme a tint, not a blot
          const pk = clamp01((h - peak) / gr + 0.5) * (dark ? 0.92 : 0.5);
          if (pk > a) { a = pk; for (let i = 0; i < 3; i++) lc[i] = peakInk[i]; }
        }
        oklabInto(L0 + (lc[0] - L0) * a, g0[1] + (lc[1] - g0[1]) * a, g0[2] + (lc[2] - g0[2]) * a, out);
      });
      break;
    }

    case "textil": {
      // Woven fret motifs on a lattice (square spirals, rings, hooks, keys, stepped crosses),
      // printed as a halftone of fine dots with uneven ink: each motif its own tone, worn patches,
      // wobbly hand-cut edges. Each seed weaves its own cloth: lattice angle and scale, a small
      // vocabulary of motifs from the library, how they repeat and turn, dot size, ink and wear.
      const LIB = [
        ["1111111", "0000001", "1111101", "1000101", "1011101", "1000001", "1111111"], // square spiral
        ["1111111", "1111111", "1100011", "1101011", "1100011", "1111111", "1111111"], // ring and dot
        ["1111111", "1111111", "1100000", "1100110", "1100000", "1111111", "1111111"], // hook
        ["1111111", "1000001", "1011101", "1010101", "1011101", "1000001", "1111111"], // nested squares
        ["1111100", "1000100", "1010100", "1010101", "0010101", "0010001", "0011111"], // interlocked S-key
        ["0001000", "0011100", "0110110", "1100011", "0110110", "0011100", "0001000"], // stepped diamond
        ["0011100", "0011100", "1110111", "1101011", "1110111", "0011100", "0011100"], // stepped cross
        ["1111111", "1000000", "1011111", "1010000", "1011111", "1000000", "1111111"], // comb key
        ["1110000", "1110000", "1111100", "0011100", "0011111", "0000111", "0000111"], // stair
        ["1111111", "1000001", "1011101", "1010001", "1011111", "1000000", "1111111"], // greek key
      ];
      const nV = 2 + Math.floor(rng() * 3), voc = [], bag = LIB.map((_, i) => i);
      for (let i = 0; i < nV; i++) voc.push(bag.splice(Math.floor(rng() * bag.length), 1)[0]);
      const BM = voc.map((i) => LIB[i].map((r) => Array.from(r, (c) => c === "1")));
      const labs = cols.map(rgbToOklab), byL = labs.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]);
      const lo = labs[byL[0]], hi = labs[byL[N - 1]];
      const g0 = dark ? [Math.min(0.16, lo[0] * 0.35), lo[1] * 0.4, lo[2] * 0.4] : [Math.max(0.93, Math.min(0.96, hi[0] + 0.02)), hi[1] * 0.6, hi[2] * 0.6];
      const base = dark ? [Math.max(0.86, hi[0]), hi[1], hi[2]] : [Math.min(0.3, lo[0]), lo[1], lo[2]], inkLab = inks.map(rgbToOklab);
      // Ink: worn silver (a hint of each motif's ink), two inks alternating, or every motif its own.
      const cm = rng(), tintA = cm < 0.45 ? 0.3 : cm < 0.75 ? 0.7 : 0.6;
      const duo = [Math.floor(rng() * inkLab.length), Math.floor(rng() * inkLab.length)];
      const th = [Math.PI / 4, Math.PI / 4, 0, Math.atan2(1, 2), Math.PI / 4 + (rng() - 0.5) * 0.25][Math.floor(rng() * 5)];
      const ca = Math.cos(th), sa = Math.sin(th), G = rng() < 0.75 ? 8 : 9; // 7 modules of motif and 1 or 2 of gap
      const M = S * (1.15 + rng() * 0.6) * kn("motif", 0.6, 1, 1.7), C = M * G, p = S * (0.26 + rng() * 0.2) * kn("dot", 0.6, 1, 1.8), rh = p * 0.866, seed = st.seed;
      const arr = Math.floor(rng() * 5), turn = Math.floor(rng() * 4);
      const fs = makeFbm(rng, 3), fd = makeFbm(rng, 2), ws = 1 / (S * (22 + rng() * 20)), wd = 1 / (S * 4), wob = M * (0.15 + rng() * 0.25);
      const wear = kn("wear", 0, 0.15 + rng() * 0.4, 0.95), cut = wear < 0.01 ? -9 : -0.55 + wear * 0.35; // worn patches: how many, how pale
      const lod = clamp01((p * k - 1.6) / 2); // dots under ~2 canvas px turn into their mean tone
      const ink = [0, 0, 0], mod = (a, n) => ((a % n) + n) % n;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const r = Math.round(Y / rh), xo = r & 1 ? p / 2 : 0, c = Math.round((X - xo) / p);
        const x = lod > 0 ? c * p + xo : X, y = lod > 0 ? r * rh : Y; // each dot takes one tone, whole
        const U = x * ca + y * sa + wob * fd(x * wd, y * wd), V = y * ca - x * sa + wob * fd(x * wd + 7.3, y * wd - 2.1);
        const ci = Math.floor(U / C), cj = Math.floor(V / C);
        let m = Math.floor((U / C - ci) * G), n = Math.floor((V / C - cj) * G), on = false;
        const hc = hash3(ci, cj, seed);
        if (m < 7 && n < 7) {
          const type = arr === 0 ? mod(ci - cj, nV) : arr === 1 ? mod(cj, nV) : arr === 2 ? mod(ci + cj, nV)
            : arr === 3 ? Math.floor(hash3(ci, cj, seed + 5) * nV) : mod((ci >> 1) + (cj >> 1), nV);
          const rot = turn === 0 ? mod(ci + cj, 4) : turn === 1 ? 0 : turn === 2 ? mod(ci, 2) * 2 : Math.floor(hash3(ci, cj, seed + 9) * 4);
          if (turn !== 1 && hc < 0.5) m = 6 - m;
          for (let q = 0; q < rot; q++) { const t = m; m = 6 - n; n = t; }
          on = BM[type][n][m];
        }
        let tone = 0;
        if (on) {
          const lvl = Math.floor(hash3(ci, cj, seed + 1) * 3), stain = fs(x * ws, y * ws);
          tone = (0.55 + 0.2 * lvl) * clamp01(1 - (0.1 - 0.6 * stain) * Math.min(1, wear / 0.15)) * (stain < cut ? 0.3 : 1) * (0.88 + 0.24 * hash3(c, r, seed + 3));
        }
        const rad = p * 0.5 * Math.sqrt(tone), d = Math.hypot(X - x, Y - y);
        const dot = clamp01((rad - d) * k + 0.5), meanCov = tone * 0.9069; // a full dot covers π/(2√3) of its cell
        const cov = lod > 0 ? meanCov + (dot - meanCov) * lod : meanCov;
        const qi = cm < 0.45 || cm >= 0.75 ? Math.floor(hc * inkLab.length) : duo[mod(ci + cj, 2)], q = inkLab[qi];
        const a = cov * (0.62 + 0.38 * tone);
        for (let i = 0; i < 3; i++) ink[i] = base[i] + (q[i] - base[i]) * tintA;
        ink[0] = dark ? Math.max(ink[0], 0.62) : Math.min(ink[0], 0.55); // every ink reads against the ground
        oklabInto(g0[0] + (ink[0] - g0[0]) * a, g0[1] + (ink[1] - g0[1]) * a, g0[2] + (ink[2] - g0[2]) * a, out);
      });
      break;
    }

    case "pinceladas": {
      // Oil-paint strokes in overlapping rows, like scales: each a broad curved swipe of loaded paint
      // with ragged bristle streaks, painted in zones of colour whose cloudy edges overlap. Each seed
      // paints its own canvas: a horizon, a diagonal sweep, a swirl or drifting clouds; the stroke
      // direction, size and curl; and how many of the palette's colours make the zones.
      const labs = cols.map(rgbToOklab), sorted = cols.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]).map((i) => cols[i]);
      // Zone colours: neighbours in lightness, so zones read as light and shade of one painting
      // rather than camouflage; more zones may span more of the palette.
      const nz = Math.min(N, 2 + Math.floor(rng() * 4)), Ls = sorted.map((c) => rgbToOklab(c)[0]), wins = [];
      for (let m = nz; m <= N; m++) for (let s0 = 0; s0 + m <= N; s0++) if (Ls[s0 + m - 1] - Ls[s0] <= 0.14 + 0.1 * nz) wins.push([s0, m]);
      const [w0, wm] = wins.length ? wins[Math.floor(rng() * wins.length)] : [Math.floor(rng() * (N - 1)), 2];
      const zc = spread(sorted.slice(w0, w0 + wm), nz);
      const ramp = makeLabLut(zc), lab = [0, 0, 0], rgb = [0, 0, 0];
      const shade = (t, dL) => { ramp(t, lab); oklabInto(lab[0] + dL, lab[1], lab[2], rgb); return css(rgb); };
      const cr = rng(), comp = cr < 0.3 ? 0 : cr < 0.58 ? 1 : cr < 0.82 ? 2 : 3; // horizon, diagonal sweep, swirl, clouds
      const fz = makeFbm(rng, 2), fa = makeFbm(rng, 2), sz = 1 / (S * (30 + rng() * 20)), seed = st.seed, M = Math.min(W, H);
      const pp = (v) => { const m = ((v % 2) + 2) % 2; return m <= 1 ? m : 2 - m; };
      const sweep = (rng() < 0.5 ? 1 : -1) * (0.45 + rng() * 0.6), sdx = Math.cos(sweep), sdy = Math.sin(sweep);
      const vcx = W * (0.25 + rng() * 0.5), vcy = H * (0.3 + rng() * 0.4), spin = rng() < 0.5 ? 1 : -1;
      const reps = 0.8 + rng() * 0.7, rough = 0.18 + rng() * 0.2;
      const field = (x, y) => { // 0..1 before zoning
        const n = rough * fz(x * sz, y * sz);
        if (comp === 0) return pp(y / H * reps + 0.1 + n);
        if (comp === 1) return pp(((x - W / 2) * -sdy + (y - H / 2) * sdx) / Math.hypot(W, H) * 1.6 * reps + 0.5 + n);
        if (comp === 2) return pp(Math.hypot(x - vcx, y - vcy) / M * reps + n * 1.2);
        return clamp01(0.5 + 1.3 * fa(x * sz * 0.3, y * sz * 0.3) + n * 0.5);
      };
      const hard = 0.55 + rng() * 0.35, flip = rng() < 0.5;
      const tone = (x, y) => { // zones: the field snapped towards the palette stops, with soft transitions
        let v = field(x, y); v = v * v * (3 - 2 * v); if (flip) v = 1 - v;
        const q = v * (nz - 1), qi = Math.round(q); return (qi + (q - qi) * (1 - hard)) / (nz - 1);
      };
      // Stroke direction: down the canvas, along or across the sweep, round the swirl, or with the drift.
      const base = comp === 1 ? sweep + (rng() < 0.5 ? 0 : Math.PI / 2) + Math.PI * (rng() < 0.5 ? 1 : 0)
        : Math.PI / 2 + (rng() - 0.5) * 1.1 + (rng() < 0.2 ? Math.PI : 0);
      const dirAt = (x, y) => comp === 2 ? Math.atan2(y - vcy, x - vcx) + spin * (Math.PI / 2 - 0.35)
        : comp === 3 ? base + 0.9 * fa(x * sz * 0.3 + 5.2, y * sz * 0.3) : base;
      const bg = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => { ramp(tone(X, Y), bg); oklabInto(bg[0] - 0.03, bg[1], bg[2], out); });
      toWall();
      const sizeF = (0.7 + rng() * 0.75) * kn("brush", 0.55, 1, 1.7), curl = rng() * 0.8 * kn("curl", 0, 1, 2.2), curlBias = (rng() - 0.5) * curl;
      const rowH = S * 4.4 * sizeF, colW = S * 5.4 * sizeF, reach = S * 30 * sizeF;
      const gx = Math.cos(base), gy = Math.sin(base); // the rows run across the main stroke direction
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [qx, qy] of [[cx, cy], [cx + W, cy], [cx, cy + H], [cx + W, cy + H]]) {
        const a = qx * gx + qy * gy, b = -qx * gy + qy * gx;
        a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
      }
      const strokes = [], lightTop = rng() < 0.7;
      for (let j = Math.floor((a0 - reach) / rowH); j * rowH < a1 + rowH; j++) {
        for (let i = Math.floor((b0 - reach) / colW); i * colW < b1 + reach; i++) {
          const r = mulberry32(seed * 977 + Math.imul(i, 7919) + Math.imul(j, 104729));
          const a = (j + r() * 0.6) * rowH, b = (i + (j & 1) * 0.5 + (r() - 0.5) * 0.7) * colW;
          const x = a * gx - b * gy, y = a * gy + b * gx, t0 = tone(x, y), t = clamp01(t0 + (r() - 0.5) * 0.12 / nz);
          strokes.push({ x, y, t, r, j, z: Math.round(t0 * (nz - 1)), dl: (r() - 0.5) * 0.06 });
        }
      }
      // Zone by zone (the lighter ones over the darker, as a cloudy rim), row after row within a zone.
      strokes.sort((p, q) => (p.z - q.z) * (lightTop ? 1 : -1) || p.j - q.j);
      // Texture: how dry the brush runs (broken bristle tails) and how thick the paint sits (ridges
      // catching the light); canvas: the weave showing through. 50 is the design's own look.
      const tx = kn("texture", 0, 1, 2), dry = Math.min(1, tx), weave = kn("canvas", 0, 0.28, 0.85);
      const la = -2.3, lgx = Math.cos(la), lgy = Math.sin(la); // light from the upper left
      const shadeRgb = (t, dL) => { ramp(t, lab); const o = [0, 0, 0]; oklabInto(lab[0] + dL, lab[1], lab[2], o); return o; };
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const P = new Float64Array(22);
      // Pressure: the brush lands, swells a little, then lifts and narrows towards the tail.
      const env = (q) => (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, q * 1.5))) * (1 - 0.32 * q * q);
      for (const { x, y, t, r, dl } of strokes) {
        const L = S * (14 + r() * 10) * sizeF, w = S * (5 + r() * 3.5) * sizeF;
        const ang = dirAt(x, y) + (r() - 0.5) * 0.45, bend = curlBias + (r() - 0.5) * curl;
        const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
        for (let s = 0; s <= 10; s++) { const q = s / 10, bb = bend * L * q * q * 0.6;
          P[s * 2] = x + dx * L * q + nx * bb; P[s * 2 + 1] = y + dy * L * q + ny * bb; }
        const at = (q, o) => { // point at fraction q along the stroke, offset o across it (scaled by the pressure)
          const x = Math.min(9.999, q * 10), i = x | 0, f = x - i, e = o * env(q);
          return [P[i * 2] + (P[i * 2 + 2] - P[i * 2]) * f + nx * e, P[i * 2 + 1] + (P[i * 2 + 3] - P[i * 2 + 1]) * f + ny * e];
        };
        const path = (o, s0, s1) => {
          ctx.beginPath(); let p = at(s0, o); ctx.moveTo(p[0], p[1]);
          for (let s = Math.floor(s0 * 10) + 1; s < s1 * 10; s++) { p = at(s / 10, o); ctx.lineTo(p[0], p[1]); }
          p = at(s1, o); ctx.lineTo(p[0], p[1]); ctx.stroke();
        };
        const [hx, hy] = at(0, 0), [ex, ey] = at(1, 0);
        const grad = (c, stops) => { const g = ctx.createLinearGradient(hx, hy, ex, ey); for (const [q, al] of stops) g.addColorStop(q, css(c, al)); return g; };
        // Loaded paint: an opaque body that thins out along the stroke, under the bristles.
        const bodyEnd = 0.5 + r() * 0.3;
        ctx.globalAlpha = 1; ctx.fillStyle = grad(shadeRgb(t, dl - 0.01), [[0, 0.85], [bodyEnd * 0.55, 0.85], [bodyEnd, 0], [1, 0]]);
        // Its outline: a rounded head and slightly ragged sides, not a slab.
        const cap = (q) => Math.sqrt(Math.min(1, (q + 0.005) / 0.08)), jag = () => 0.94 + r() * 0.1;
        ctx.beginPath();
        for (let s = 0; s <= 20; s++) { const p = at(s / 20, w * 0.42 * cap(s / 20) * jag()); s ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
        for (let s = 20; s >= 0; s--) { const p = at(s / 20, -w * 0.42 * cap(s / 20) * jag()); ctx.lineTo(p[0], p[1]); }
        ctx.closePath(); ctx.fill();
        // Bristles in three tones of the stroke's colour, each fading as the brush runs out of paint;
        // a dry brush breaks their tails into skips. A few carry a neighbouring colour picked up on the brush.
        const tail = 0.75 - 0.4 * dry;
        const tones = [-0.06, 0, 0.06].map((d) => grad(shadeRgb(t, dl + d), [[0, 1], [0.45, 1], [1, tail]]));
        const nb = Math.max(10, Math.min(34, Math.round(w * k / 1.4))), lw = w / nb, head = w / L * 0.5, nz1 = Math.max(1, nz - 1);
        for (let q = 0; q < nb; q++) {
          const o = q / (nb - 1) - 0.5 + (r() - 0.5) * 0.04, s0 = head * (1 - Math.sqrt(Math.max(0, 1 - 4 * o * o))) + r() * 0.05;
          const e = 1 - r() * r() * 0.65, pick = r() < 0.1;
          ctx.globalAlpha = pick ? 0.25 + r() * 0.3 : 0.35 + r() * 0.6;
          ctx.strokeStyle = pick ? css(shadeRgb(clamp01(t + (r() < 0.5 ? -0.6 : 0.6) / nz1), dl)) : tones[Math.floor(r() * 3)];
          ctx.lineWidth = lw * (0.7 + r() * 1.4);
          const sd = dry > 0 ? Math.max(s0 + 0.1, e - (0.15 + 0.4 * r()) * dry - (r() < 0.15 * dry ? 0.4 : 0)) : e;
          if (sd >= e) { path(o * w, s0, e); continue; }
          path(o * w, s0, sd);
          ctx.lineCap = "butt"; ctx.setLineDash([L * (0.05 + 0.12 * r()), L * (0.01 + 0.035 * r()) * tx, L * (0.02 + 0.05 * r()), L * (0.01 + 0.03 * r()) * tx]);
          path(o * w, sd, e); ctx.setLineDash([]); ctx.lineCap = "round";
        }
        // Thick paint: ridges along the bristles catch the light on one side and shade the other,
        // and the stroke's far edge casts a hairline shadow.
        if (tx > 0) {
          const sg = nx * lgx + ny * lgy >= 0 ? 1 : -1, hl = css(shadeRgb(t, dl + 0.11)), sh = css(shadeRgb(t, dl - 0.12));
          ctx.lineWidth = lw * 0.55;
          for (let q = 2 + Math.floor(r() * 3); q > 0; q--) {
            const o = (r() - 0.5) * 0.8 * w, s1 = 0.3 + r() * 0.4;
            ctx.globalAlpha = 0.3 * dry; ctx.strokeStyle = hl; path(o, 0.04, s1);
            ctx.globalAlpha = 0.22 * dry; ctx.strokeStyle = sh; path(o - sg * lw * 0.9, 0.04, s1);
          }
          ctx.globalAlpha = 0.2 * dry; ctx.strokeStyle = sh; ctx.lineWidth = lw * 0.8; path(-sg * w * 0.46, 0.06, bodyEnd);
        }
      }
      ctx.globalAlpha = 1;
      // Canvas weave: a fine over-and-under texture laid over everything in soft light, tied to the
      // design so it moves with it; dropped when its threads would be smaller than ~2 canvas px.
      const per = S * 0.9 * k;
      if (weave > 0.001 && per >= 2) {
        const T = 16, tc = document.createElement("canvas"); tc.width = tc.height = T;
        const tg = tc.getContext("2d"), im = tg.createImageData(T, T);
        for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
          const over = ((i >> 3) + (j >> 3)) & 1, a = over ? Math.sin(Math.PI * ((i & 7) + 0.5) / 8) : Math.sin(Math.PI * ((j & 7) + 0.5) / 8);
          const v = 128 + 70 * (a - 0.64) + 14 * (hash3(i, j, seed) - 0.5), p = (j * T + i) * 4;
          im.data[p] = im.data[p + 1] = im.data[p + 2] = v; im.data[p + 3] = 255;
        }
        tg.putImageData(im, 0, 0);
        const pat = ctx.createPattern(tc, "repeat");
        pat.setTransform(new DOMMatrix().translate(-ox * k, -oy * k).scale(per / 8));
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "soft-light"; ctx.globalAlpha = Math.min(1, weave * Math.min(1, per / 4));
        ctx.fillStyle = pat; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; toWall();
      }
      break;
    }

    case "alba": {
      // A single sun disc on the vertical axis: low on the screen and crisp, or huge, soft and half
      // risen from the bottom edge. Its face shades from one ink to the next; the sky warms towards it.
      const gi = glowInks(), A = gi[0], B = gi[Math.min(gi.length - 1, 1 + Math.floor(rng() * (gi.length - 1)))];
      const m = Math.min(W, H), rise = rng() < 0.4, hx = W / 2;
      const aG = kn("glow", 0.2, 1, 2), R = (rise ? m * (0.55 + rng() * 0.2) : m * (0.2 + rng() * 0.12)) * kn("size", 0.6, 1, 1.45);
      const hy = (rise ? H + R * (0.05 - rng() * 0.45) : W < H ? H * (0.6 + rng() * 0.12) : H * (0.55 + rng() * 0.08)) + kn("height", 0.15, 0, -0.25) * H;
      const soft = rise ? R * (0.06 + rng() * 0.12) : Math.max(R * rng() * 0.03, 0.6 / k), halo = R * (0.5 + rng() * 0.7) * aG, hs = (0.25 + rng() * 0.3) * aG;
      const flipFace = rng() < 0.5, bg = [0, 0, 0], ink = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const t = clamp01((Y - cy) / H); groundAt(dark ? t : 1 - t, bg);
        const d = Math.hypot(X - hx, Y - hy) - R, f = clamp01((Y - (hy - R)) / (2 * R)), u = flipFace ? 1 - f : f;
        for (let q = 0; q < 3; q++) ink[q] = A[q] + (B[q] - A[q]) * u;
        let disc = clamp01(0.5 - d / Math.max(soft, 1 / k)); disc = disc * disc * (3 - 2 * disc); // crisp, or a soft limb
        const I = (d > 0 ? hs * Math.exp(-d / halo) : hs) + 0.12 * clamp01(t * 1.2 - 0.2) * (rise ? 1 : 0.5);
        lightUp(bg, I, ink, out); // the sky's glow first, then the disc laid over it in its own inks
        if (disc > 0) {
          const L = dark ? Math.max(ink[0], 0.7) : Math.max(0.5, Math.min(ink[0], 0.72)), o = [0, 0, 0];
          oklabInto(L, ink[1], ink[2], o);
          for (let q = 0; q < 3; q++) out[q] += (o[q] - out[q]) * disc;
        }
      });
      break;
    }

    case "haz": {
      // A vertical beam of light on the centre line: a full-height shaft fading towards one end, or
      // a floating pill. A soft body, a brighter core and sometimes a hairline at its heart; its
      // colour drifts from one ink to another along its length.
      const gi = glowInks(), A = gi[0], B = gi[Math.min(gi.length - 1, 1 + Math.floor(rng() * (gi.length - 1)))];
      const m = Math.min(W, H), pill = rng() < 0.5, hx = W / 2, hy = pill ? (W < H ? H * (0.42 + rng() * 0.16) : H / 2) : H / 2;
      const half = pill ? H * (0.12 + rng() * 0.16) : H * 4, wb = m * (0.06 + rng() * 0.14) * kn("width", 0.4, 1, 2.2), wc = wb * (0.12 + rng() * 0.15);
      const hP = kn("power", 0.35, 1, 1.8), line = rng() < 0.5, lw = Math.max(S * 0.25, 0.6 / k), fadeTop = rng() < 0.5, spread2 = 0.6 + rng() * 0.8;
      const bg = [0, 0, 0], ink = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const t = clamp01((Y - cy) / H); groundAt(dark ? t : 1 - t, bg);
        const dx = X - hx, dy = Math.max(0, Math.abs(Y - hy) - half), dd = Math.hypot(dx, dy * spread2);
        const env = pill ? 1 : 0.25 + 0.75 * (fadeTop ? t : 1 - t) ** 1.4; // a shaft fades towards one end
        let I = hP * env * (1.1 * Math.exp(-(dd * dd) / (wb * wb)) + 0.25 * Math.exp(-Math.abs(dd) / (wb * 2.5)) + 1.6 * Math.exp(-(dd * dd) / (wc * wc)));
        if (line && !pill) I += env * 2 * clamp01(lw * k / 2 + 0.5 - Math.abs(dx) * k) * Math.min(1, lw * k); // hairline, antialiased
        const u = clamp01((Y - (hy - (pill ? half + wb : H / 2))) / (2 * (pill ? half + wb : H / 2)));
        for (let q = 0; q < 3; q++) ink[q] = A[q] + (B[q] - A[q]) * u;
        lightUp(bg, I, ink, out);
      });
      break;
    }

    case "eco": {
      // Concentric rings of light around a point on the vertical axis, like ripples spreading on
      // still water: each ring softer and fainter than the last, the colour stepping outward
      // through the palette. Per seed: crisp hairlines or soft bands, spacing, count and centre.
      const gi = glowInks(), m = Math.min(W, H), hx = W / 2, hy = W < H ? H * [0.5, 0.5, 0.62, 0.38][Math.floor(rng() * 4)] : H / 2;
      const n = 3 + Math.floor(rng() * 4), r0 = m * (0.08 + rng() * 0.07), grow = 1 + (0.3 + rng() * 0.3) * kn("spacing", 0.4, 1, 1.8), crisp = rng() < 0.55;
      const A = gi[0], B = gi[Math.min(gi.length - 1, 1 + Math.floor(rng() * (gi.length - 1)))], rings = [], eW = kn("weight", 0.5, 1, 3);
      const room = Math.min(W / 2, hy, H - hy) * 0.92; // every ring whole on screen
      for (let i = 0, r = r0; i < n && r < room; i++, r *= grow) {
        const f = n > 1 ? i / (n - 1) : 0, c = A.map((v, q) => v + (B[q] - v) * f); // the colour turns from one ink to the next outward
        rings.push({ r, w: (crisp ? Math.max(S * 0.28, 0.7 / k) : r * 0.035) * eW, a: (crisp ? 2 : 1.3) * Math.pow(0.72, i), c });
      }
      const core = rng() < 0.6, bg = [0, 0, 0], ink = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const t = clamp01((Y - cy) / H); groundAt(dark ? t : 1 - t, bg);
        const r = Math.hypot(X - hx, Y - hy);
        let I = core ? 1.4 * Math.exp(-(r * r) / (r0 * r0 * 0.15)) : 0, ws = 1e-9; ink[0] = ink[1] = ink[2] = 0;
        if (core) { const w = I + 1e-9; for (let q = 0; q < 3; q++) ink[q] += gi[0][q] * w; ws += w; }
        for (const g of rings) {
          const d = (r - g.r) / g.w, v = g.a * Math.exp(-d * d) + g.a * 0.08 * Math.exp(-Math.abs(r - g.r) / (g.r * 0.2));
          I += v; for (let q = 0; q < 3; q++) ink[q] += g.c[q] * v; ws += v;
        }
        for (let q = 0; q < 3; q++) ink[q] /= ws;
        lightUp(bg, I, ink, out);
      });
      break;
    }

    case "filo": {
      // A thin line of light across the screen, as if from a slit: a crisp horizontal hairline at
      // the centre or a golden height, its glow spilling more to one side and fading towards the edges.
      const gi = glowInks(), A = gi[0], B = gi[Math.min(gi.length - 1, 1 + Math.floor(rng() * (gi.length - 1)))];
      const hy = H * Math.max(0.08, Math.min(0.92, [0.5, 0.5, 0.382, 0.618][Math.floor(rng() * 4)] + kn("height", 0.3, 0, -0.3))), lw = Math.max(S * (0.2 + rng() * 0.35) * kn("weight", 0.4, 1, 3), 0.6 / k);
      const fG = kn("glow", 0.25, 1, 2.4), up = S * (8 + rng() * 30) * fG, dn = up * (0.25 + rng() * 0.6), below = rng() < 0.4, ex = W * (0.35 + rng() * 0.6), bloom = (0.35 + rng() * 0.4) * Math.min(1.6, fG);
      const bg = [0, 0, 0], ink = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const t = clamp01((Y - cy) / H); groundAt(dark ? t : 1 - t, bg);
        const dy = Y - hy, dx = (X - W / 2) / ex, env = Math.exp(-dx * dx), side = (dy < 0) !== below ? up : dn;
        const lineCov = clamp01(lw * k / 2 + 0.5 - Math.abs(dy) * k) * Math.min(1, lw * k);
        const I = 2.4 * lineCov * (0.35 + 0.65 * env) + env * (bloom * Math.exp(-Math.abs(dy) / side) + 0.6 * Math.exp(-(dy * dy) / (lw * lw * 9)));
        const u = clamp01(Math.abs(dx) * 0.8);
        for (let q = 0; q < 3; q++) ink[q] = A[q] + (B[q] - A[q]) * u;
        lightUp(bg, I, ink, out);
      });
      break;
    }

    case "puntos": {
      // Editable gradient: colour points the user places and recolours (screen fractions, so they
      // stay where they were put whatever the screen), blended in one of five ways, with optional
      // warping and posterised steps. Blends happen in Oklab.
      const M = Math.min(W, H), soft = (st.gsoft ?? 50) / 100, steps = Math.max(0, Math.min(12, st.gsteps | 0)), mode = st.gmode || "suave";
      const pts = gradPoints(st).map(([x, y, c]) => ({ x: cx + x * W, y: cy + y * H, lab: rgbToOklab(hexToRgb(c)) }));
      const n = pts.length, chroma = pts.map((p) => Math.hypot(p.lab[1], p.lab[2]));
      const A = (st.gwarp ?? 0) / 100 * M * 0.16, fw = makeFbm(mulberry32(st.seed * 31 + 3), 2), sc = 1 / (M * 0.4);
      const Ls = pts.map((p) => p.lab[0]), Lmin = Math.min(...Ls), Lmax = Math.max(...Ls);
      const post = (lab) => { if (steps >= 2 && Lmax - Lmin > 1e-3) { const v = clamp01((lab[0] - Lmin) / (Lmax - Lmin)); lab[0] = Lmin + (Math.min(steps - 1, Math.floor(v * steps)) / (steps - 1)) * (Lmax - Lmin); } };
      const p0 = pts[0], pl = pts[n - 1], ax = pl.x - p0.x, ay = pl.y - p0.y, al2 = Math.max(ax * ax + ay * ay, 1);
      const TAU = Math.PI * 2;
      const param = mode === "lineal" ? (x, y) => ((x - p0.x) * ax + (y - p0.y) * ay) / al2
        : mode === "radial" ? (x, y) => Math.hypot(x - p0.x, y - p0.y) / M
        : mode === "conico" ? (x, y) => { const a = Math.atan2(y - p0.y, x - p0.x) / TAU; return a < 0 ? a + 1 : a; } : null;
      let stops = null;
      if (param) {
        const src = mode === "conico" && n > 2 ? pts.slice(1) : pts;
        stops = src.map((p) => ({ t: p === p0 && mode !== "conico" ? 0 : param(p.x, p.y), lab: p.lab })).sort((a, b) => a.t - b.t);
      }
      const ease = (f) => f + (f * f * (3 - 2 * f) - f) * soft;
      const lab = [0, 0, 0], d2 = new Float64Array(n);
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = A ? X + A * fw(X * sc, Y * sc) : X, y = A ? Y + A * fw(X * sc + 5.2, Y * sc - 1.3) : Y;
        if (stops) {
          let t = param(x, y);
          const m = stops.length, wrap = mode === "conico";
          if (steps >= 2) { const t0 = wrap ? 0 : stops[0].t, t1 = wrap ? 1 : stops[m - 1].t; if (t1 > t0) t = t0 + (Math.floor(clamp01((t - t0) / (t1 - t0)) * steps - 1e-9) + 0.5) / steps * (t1 - t0); }
          let a, b, f;
          if (wrap) {
            let i = 0; while (i < m && stops[i].t <= t) i++;
            a = stops[(i - 1 + m) % m]; b = stops[i % m];
            const ta = a.t, tb = b.t <= ta ? b.t + 1 : b.t, tt = t < ta ? t + 1 : t;
            f = (tt - ta) / Math.max(tb - ta, 1e-9);
          } else if (t <= stops[0].t) { a = b = stops[0]; f = 0; }
          else if (t >= stops[m - 1].t) { a = b = stops[m - 1]; f = 0; }
          else { let i = 1; while (stops[i].t < t) i++; a = stops[i - 1]; b = stops[i]; f = (t - a.t) / Math.max(b.t - a.t, 1e-9); }
          f = ease(clamp01(f));
          for (let q = 0; q < 3; q++) lab[q] = a.lab[q] + (b.lab[q] - a.lab[q]) * f;
          if (wrap && n > 2) { const dc = Math.hypot(x - p0.x, y - p0.y) / (M * (0.04 + 0.2 * soft)), w = Math.exp(-dc * dc); for (let q = 0; q < 3; q++) lab[q] += (p0.lab[q] - lab[q]) * w; }
        } else if (mode === "facetas") {
          let i1 = 0, i2 = 1, e1 = Infinity, e2 = Infinity;
          for (let i = 0; i < n; i++) { const dx = x - pts[i].x, dy = y - pts[i].y, d = dx * dx + dy * dy; if (d < e1) { e2 = e1; i2 = i1; e1 = d; i1 = i; } else if (d < e2) { e2 = d; i2 = i; } }
          const P = pts[i1], Q = pts[i2], edge = (e2 - e1) / (2 * Math.max(Math.hypot(P.x - Q.x, P.y - Q.y), 1e-6));
          const bw = 1 / k + soft * M * 0.12, w = 0.5 * Math.max(0, 1 - edge / bw);
          for (let q = 0; q < 3; q++) lab[q] = P.lab[q] + (Q.lab[q] - P.lab[q]) * w;
        } else {
          // Inverse-distance blend relative to the nearest point; softness lowers the power.
          const pw = (1.5 + 10 * (1 - soft) * (1 - soft)) / 2; // soft 0: almost facets, 100: one broad wash
          let m = Infinity;
          for (let i = 0; i < n; i++) { const dx = x - pts[i].x, dy = y - pts[i].y; d2[i] = dx * dx + dy * dy + 1; if (d2[i] < m) m = d2[i]; }
          let L = 0, a = 0, b = 0, C = 0, ws = 0;
          for (let i = 0; i < n; i++) { const w = Math.pow(m / d2[i], pw); L += w * pts[i].lab[0]; a += w * pts[i].lab[1]; b += w * pts[i].lab[2]; C += w * chroma[i]; ws += w; }
          a /= ws; b /= ws; const c = Math.hypot(a, b), boost = Math.min(2, C / ws / Math.max(c, 1e-9));
          lab[0] = L / ws; lab[1] = a * boost; lab[2] = b * boost;
        }
        if (mode === "suave" || mode === "facetas") post(lab);
        oklabInto(lab[0], lab[1], lab[2], out);
      });
      break;
    }

    default: pixels(ctx, canvas, pv, makeMesh(rng, cols, W, H, S));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.shadowColor = "transparent";
  // Smooth styles get a finer grain than the textured ones.
  addGrain(ctx, canvas.width, canvas.height, st.grain * 0.5, view.grainScale ?? 1);
}
