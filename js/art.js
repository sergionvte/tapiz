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

// Up to n colours spread evenly over the palette (the app interpolates palettes to many layers,
// and blending every in-between shade only muddies a gradient).
function spread(cols, n) {
  if (cols.length <= n) return cols.slice();
  return Array.from({ length: n }, (_, i) => cols[Math.round(i * (cols.length - 1) / (n - 1))]);
}

// Soft mesh gradient: palette colours at well-spread points, blended with Gaussian weights in Oklab.
// The blend keeps the colours' own chroma (up to double the plain mix), so where two hues meet the
// gradient passes through a clean in-between hue instead of a grey, muddy zone.
function makeMesh(rng, cols, W, H, S) {
  const labs = spread(cols, 6).map(rgbToOklab), n = labs.length, g = Math.ceil(Math.sqrt(n));
  const cells = Array.from({ length: g * g }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const pts = labs.map((_, i) => {
    const c = cells[i], cx = c % g, cy = Math.floor(c / g);
    return [((cx + 0.2 + 0.6 * rng()) / g * 1.1 - 0.05) * W, ((cy + 0.2 + 0.6 * rng()) / g * 1.1 - 0.05) * H];
  });
  const chroma = labs.map((q) => Math.hypot(q[1], q[2]));
  const sigma = 0.5 * Math.max(W, H) / g, inv = 1 / (2 * sigma * sigma);
  const wa = makeFbm(rng, 3), wb = makeFbm(rng, 3), sc = 1 / (S * 70), A = S * 14, d2 = new Float64Array(n);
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

  switch (id) {
    // ---------------- gradients ----------------
    case "malla": pixels(ctx, canvas, pv, makeMesh(rng, cols, W, H, S)); break;

    case "aurora": {
      // Folded curtains of light: a sharp lower hem, colour shifting with height, rays of
      // varying length, and a starry sky. Light is added with a soft roll-off, so it never clips.
      const lin = (c) => c.map(srgbToLin);
      const skyTop = lin(dark ? mix(cols[0], [0, 0, 0], 0.8) : mix(cols[0], [255, 255, 255], 0.15));
      const skyBot = lin(dark ? mix(cols[0], [0, 0, 0], 0.4) : cols[0]);
      const nC = Math.max(1, Math.min(2, N - 2)), curt = [];
      for (let i = 0; i < nC; i++) {
        const hem = cols[Math.max(1, N - 2 - i)], top = cols[Math.max(1, N - 4 - i)];
        curt.push({ hem: lin(hem), top: lin(top), base: H * (0.4 + 0.16 * i + rng() * 0.05), amp: H * (0.08 + rng() * 0.04),
          w: S * (2.2 + rng() * 1.2), gain: 1.5 - i * 0.5, shape: makeFbm(rng, 2), fade: makeFbm(rng, 2), rays: makeSimplex(rng), ph: rng() * 50 });
      }
      const lam = 1 / (S * 32), starCell = S * 1.2, seed = st.seed;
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
          if (h > 0.982) {
            const sx = (ci + 0.5) * starCell, sy = (cj + 0.5) * starCell, dd = ((X - sx) ** 2 + (Y - sy) ** 2) / (S * S * 0.03);
            const s = Math.exp(-dd) * (h - 0.982) / 0.018 * 0.5 * clamp01(1 - t * 1.4);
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
      const pool = orbInks.length ? orbInks : inks;
      eachTile(S * 40 + 0.1 * Math.max(W, H), (r, tx, ty) => {
        const count = 9 + Math.floor(r() * 5);
        for (let i = 0; i < count; i++) {
          const big = i < 5, x = tx + (r() * 1.2 - 0.1) * W, y = ty + (r() * 1.2 - 0.1) * H;
          const rad = big ? S * (22 + r() * 22) : S * (5 + r() * 9), c = pool[Math.floor(r() * pool.length)];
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
      const fq = 2 * Math.PI / (S * 46), e = S * 0.6, base = [0, 0, 0], lx = dx * 0.94 - dy * 0.34, ly = dy * 0.94 + dx * 0.34;
      const height = (X, Y) => {
        const x = X * sc, y = Y * sc, p = fq * (X * dx + Y * dy) + 2.6 * fa(x, y) + 1.2 * fb(x * 2.1, y * 2.1);
        return (Math.sin(p) + 0.3 * Math.sin(2 * p + 1.1)) * (0.65 + 0.35 * fc(x * 0.8, y * 0.8));
      };
      pixels(ctx, canvas, pv, (X, Y, out) => {
        // Light across the folds: the slope towards it (one difference along the light) brightens,
        // away from it darkens, and the crests get a sheen.
        const h = height(X, Y), sl = (height(X + e * lx, Y + e * ly) - h) / e * S * 10, lit = Math.tanh(sl), spec = Math.pow(Math.max(0, lit), 6);
        lab(clamp01(0.5 + 0.55 * fb(X * sc * 0.6 + 9.1, Y * sc * 0.6) + 0.06 * h), base);
        const Ld = dark ? 0.15 : 0.11, sat = 1 - 0.3 * spec + 0.15 * Math.min(0, lit);
        oklabInto(base[0] + Ld * lit + (dark ? 0.16 : 0.08) * spec, base[1] * sat, base[2] * sat, out);
      });
      break;
    }

    case "lineal": {
      // Multi-stop gradient with eased stops, bowed gently so it doesn't look flat.
      const a = rng() * Math.PI, ca = Math.cos(a), sa = Math.sin(a), L = Math.abs(W * ca) + Math.abs(H * sa);
      const lut = makeLut(cols), bow = 0.05 + rng() * 0.06;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const dx = X - W / 2, dy = Y - H / 2, along = (dx * ca + dy * sa) / L, across = (-dx * sa + dy * ca) / L;
        lut(clamp01(along + 0.5 + bow * Math.cos(across * Math.PI)), out);
      });
      break;
    }

    case "capas": {
      // Layered bands: a dark-to-light ramp of one hue (picked by the seed) in wide, smooth waves
      // flowing corner to corner. Edges are antialiased from the field's gradient.
      const nb = Math.max(4, Math.min(9, N)), ink = inks[Math.floor(rng() * inks.length)];
      const [, a0, b0] = rgbToOklab(ink), C = Math.min(0.14, Math.max(0.05, Math.hypot(a0, b0))), hue = Math.atan2(b0, a0);
      const L0 = dark ? 0.14 : 0.5, L1 = dark ? 0.76 : 0.95;
      const band = Array.from({ length: nb }, (_, i) => { const t = i / (nb - 1); return oklchRgb(L0 + (L1 - L0) * t, C * (dark ? 0.75 + 0.25 * t : 1 - 0.45 * t), hue); });
      // The ramp runs along a diagonal (dark corner to light corner), bent by a broad warp.
      const ang = (Math.floor(rng() * 4) + 0.5) * Math.PI / 2 + (rng() - 0.5) * 0.5, dx = Math.cos(ang), dy = Math.sin(ang);
      const span = Math.abs(W * dx) + Math.abs(H * dy), f = makeFbm(rng, 1), sc = 1 / (S * 120), amp = 0.2 + rng() * 0.1; // one octave: broad, clean S-curves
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
      const lut = makeLut([cols[0], cols[s0], cols[Math.min(N - 1, s0 + 1)], cols[Math.min(N - 1, s0 + 2)]]);
      const fx = makeFbm(rng, 2), sc = 1 / (S * 95), A = S * 34, seed = st.seed;
      const gx0 = W * (0.15 + 0.7 * rng()), gy0 = H * (1.02 + 0.1 * rng()), R = Math.max(W, H) * (0.62 + 0.14 * rng()), sk = (rng() - 0.5) * 0.6;
      const gx1 = W * (rng() < 0.5 ? -0.1 : 1.1), gy1 = H * (0.2 + 0.25 * rng()), R1 = Math.min(W, H) * 0.7;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const wx = X + A * fx(X * sc, Y * sc), wy = Y + A * fx(X * sc + 3.3, Y * sc - 1.7);
        const ux = (wx - gx0) / R, uy = (wy - gy0) / (R * 0.9) + sk * ux;
        const ex = (wx - gx1) / R1, ey = (wy - gy1) / R1;
        const t = 1 - (1 - Math.exp(-1.7 * (ux * ux + uy * uy))) * (1 - 0.35 * Math.exp(-2 * (ex * ex + ey * ey)));
        const i = Math.floor(X * k), j = Math.floor(Y * k), n = hash3(i, j, seed) + hash3(j + 7, i - 3, seed + 1) - 1;
        lut(clamp01(0.03 + 0.97 * t + 0.1 * n), out);
      });
      break;
    }

    case "halo": {
      // A ring of light, like an eclipse's corona: a thin bright rim whose colour turns around it, a
      // broad bloom outside and a darker disc inside. Light is added in linear RGB with a soft roll-off
      // (dark theme) or laid on like ink (light theme), so nothing clips.
      const m = Math.min(W, H), R = m * (0.34 + 0.07 * rng()), hx = W * (0.5 + (rng() - 0.5) * 0.24);
      const hy = W < H ? H * (0.58 + 0.08 * rng()) : H * (0.52 + 0.08 * rng());
      const lumi = (c) => rgbToOklab(c)[0], gL = lumi(cols[0]);
      let pal = inks.filter((c) => Math.abs(lumi(c) - gL) > 0.2); if (pal.length < 2) pal = inks;
      if (!dark) { const vivid = pal.filter((c) => { const q = rgbToOklab(c); return Math.hypot(q[1], q[2]) > 0.06; }); if (vivid.length >= 2) pal = vivid; } // light: coloured inks, not greys
      const ring = makeLut(spread(pal, 4).concat([spread(pal, 4)[0]])), rot = rng(), th0 = rng() * Math.PI * 2, fz = makeFbm(rng, 2);
      const lin = (c) => c.map(srgbToLin), g0 = lin(cols[0]), gIn = lin(dark ? mix(cols[0], [0, 0, 0], 0.45) : cols[0]);
      // In the light theme the ring is a wider band of colour with a fuller bloom: thin ink lines read as a button.
      const w = Math.max(S * (dark ? 0.9 : 2.2), 1.1 / k), bl = dark ? 0.4 : 0.6, rc = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const dx = X - hx, dy = Y - hy, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), d = r - R;
        let t = a / (2 * Math.PI) + rot; t -= Math.floor(t);
        ring(t, rc);
        const side = Math.pow(0.5 + 0.5 * Math.cos(a - th0), dark ? 1.6 : 0.8), wob = 0.85 + 0.15 * fz(Math.cos(a) * 1.5, Math.sin(a) * 1.5);
        const I = (0.2 + 0.8 * side) * wob * (Math.exp(-(d * d) / (w * w)) * 1.1 + (d > 0 ? bl * Math.exp(-d / (R * (dark ? 0.2 : 0.3))) + 0.12 * Math.exp(-d / R) : 0.25 * Math.exp(d / (R * 0.04))));
        const inside = clamp01(0.5 - d / Math.max(w, 1 / k)), soft = clamp01(-d / (R * 0.5));
        for (let q = 0; q < 3; q++) {
          const bg = g0[q] + (gIn[q] - g0[q]) * inside * (0.6 + 0.4 * soft), c = srgbToLin(rc[q]);
          out[q] = linToSrgb(dark ? bg + (1 - bg) * (1 - Math.exp(-I * c * 2.2)) : bg + (c - bg) * (1 - Math.exp(-I * 2.4)));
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
      const oa = rng() * Math.PI * 2, ax = W * (0.5 + 0.9 * Math.cos(oa)), ay = H * (0.5 + 0.75 * Math.sin(oa)), f = makeFbm(rng, 2), g = makeFbm(rng, 2), sc = 1 / (S * 120);
      const ba = rng() * Math.PI, bx = Math.cos(ba), by = Math.sin(ba), m = Math.max(W, H), c = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc, q = f(x, y);
        const sh = 0.5 + 0.5 * Math.cos(2 * Math.PI * ((X * bx + Y * by) / (S * 150) + 0.9 * g(x * 0.8, y * 0.8))), s2 = sh * sh * (3 - 2 * sh);
        // Iridescence: the hue also shifts with the sheen, as foil changes colour with the viewing angle.
        let t = 2 * Math.atan2(Y - ay, X - ax) / (2 * Math.PI) + 0.6 * q + 2.2 * Math.hypot(X - ax, Y - ay) / m + 0.3 * s2;
        t -= Math.floor(t); cyc(t, c);
        // Foil colours are pastel: pulled towards a light tone in the light theme, kept luminous in the dark.
        const L = dark ? Math.max(c[0], 0.7) : 0.5 * c[0] + 0.5 * 0.92, C = dark ? 1.1 : 0.8;
        const a = dark ? 0.3 + 0.7 * s2 : 0.35 + 0.65 * s2;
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
      const comps = new Map();
      const comp = (ti, tj) => {
        const key = ti * 7919 + tj;
        let c = comps.get(key);
        if (!c) {
          const r = ti || tj ? mulberry32(st.seed * 7919 + ti * 92821 + tj * 68917 + 9) : rng;
          const n = 2 + (r() < (W < H ? 0.6 : 0.4) ? 1 : 0), mx = W * 0.075, my = Math.min(W, H) * 0.075, gap = Math.min(W, H) * 0.05;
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
      const fz = S * 4.5, rr = S * 4, lab = [0, 0, 0];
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
      const f = makeFbm(rng, 3), fw = makeFbm(rng, 2), sc = 1 / (S * 150), e = S * 0.6, h0 = dark ? 0.38 : 0.62, tilt = (rng() - 0.5) * 0.6;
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
      const f = makeFbm(rng, 3), lut = makeLut(spread(cols, 7)), sc = 1 / (S * 135), fl = st.fluid ?? 50, w = fl <= 50 ? 0.7 + 0.028 * fl : 2.1 + 0.02 * (fl - 50); // warp: calm 0.7 → 2.1 → swirling 3.1
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc;
        const qx = f(x, y), qy = f(x + 5.2, y + 1.3);
        const rx = f(x + w * qx + 1.7, y + w * qy + 9.2), ry = f(x + w * qx + 8.3, y + w * qy + 2.8);
        const v = f(x + w * rx, y + w * ry);
        lut(clamp01(0.5 + 1.45 * v + 0.35 * qx), out);
      });
      break;
    }

    case "papel": {
      // Paper-cut layers: wavy sheets stacked with soft shadows.
      toWall();
      ctx.fillStyle = css(cols[0]); ctx.fillRect(cx, cy, W, H);
      const nf = makeSimplex(rng), layers = N - 1, step = Math.max(2, W / 260);
      const lam = S * (40 + rng() * 25), tilt = (rng() - 0.5) * 0.3;
      for (let i = 1; i <= layers; i++) {
        const y0 = H * (0.1 + 0.85 * i / (layers + 0.6)), amp = H * 0.05 + S * 2;
        ctx.save();
        ctx.shadowColor = dark ? "rgba(0,0,0,0.45)" : "rgba(40,30,60,0.22)";
        ctx.shadowBlur = S * 1.6 * k; ctx.shadowOffsetY = -S * 0.35 * k;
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
      const g = S * 8;
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (let j = Math.floor(cy / g) - 1; j * g < cy + H + g; j++) for (let i = Math.floor(cx / g) - 1; i * g < cx + W + g; i++) {
        const r = mulberry32(st.seed * 31 + i * 7919 + j * 104729);
        if (r() < 0.12) continue;
        const x = (i + 0.2 + r() * 0.6) * g, y = (j + 0.2 + r() * 0.6) * g, s = g * (0.3 + r() * 0.2);
        const c = css(memInks[Math.floor(r() * memInks.length)]), type = Math.floor(r() * 7);
        ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI * 2);
        ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = s * 0.2; ctx.beginPath();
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
      // brighter on the high ground, with the highest peaks filled in.
      const labs = cols.map(rgbToOklab), byL = labs.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]);
      const lo = labs[byL[0]], hi = labs[byL[N - 1]];
      const g0 = dark ? [lo[0] * 0.45, lo[1] * 0.5, lo[2] * 0.5] : [Math.min(0.97, hi[0] + 0.03), hi[1] * 0.6, hi[2] * 0.6];
      const ink = dark ? [Math.max(0.9, hi[0]), hi[1] * 0.5, hi[2] * 0.5] : [Math.min(0.3, lo[0]), lo[1], lo[2]];
      const f1 = makeFbm(rng, 3), fw = makeFbm(rng, 2), sc = 1 / (S * 48), e = 0.0015, LV = 34, seed = st.seed;
      const height = (x, y) => { const q = fw(x * 0.6, y * 0.6); return f1(x + 0.55 * q + 1.7, y - 0.45 * q + 2.9); };
      const lw = Math.max(0.6, 1.7 * u * k), peak = 0.6;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc, h = height(x, y);
        const gx = (height(x + e, y) - h) / e, gy = (height(x, y + e) - h) / e, gr = Math.hypot(gx, gy) * sc / k; // height per canvas px
        const f = (h + 1) * LV, lvl = Math.round(f), dpx = Math.abs(f - lvl) / Math.max(LV * gr, 1e-9);
        const up = clamp01((h + 0.7) / 1.3), bright = Math.min(1, (0.45 + 0.55 * up) * (0.5 + 0.5 * hash3(lvl, 7, seed)) + (lvl % 5 === 0 ? 0.3 : 0));
        const gap = 1 / Math.max(LV * gr, 1e-9); // canvas px between neighbouring contours
        let a = clamp01(lw / 2 + 0.5 - dpx) * bright * (0.3 + 0.7 * clamp01((gap - 1.5) / 3)); // packed lines fade instead of shimmering
        a = Math.max(a, clamp01((h - peak) / Math.max(gr, 1e-9) + 0.5) * 0.9); // filled peaks
        oklabInto(g0[0] + (ink[0] - g0[0]) * a, g0[1] + (ink[1] - g0[1]) * a, g0[2] + (ink[2] - g0[2]) * a, out);
      });
      break;
    }

    case "textil": {
      // Woven fret motifs on a diamond lattice (square spirals, rings, hooks), printed as a halftone
      // of fine dots with uneven ink: each motif its own tone, worn patches, wobbly hand-cut edges.
      const BM = [
        ["1111111", "0000001", "1111101", "1000101", "1011101", "1000001", "1111111"], // square spiral
        ["1111111", "1111111", "1100011", "1101011", "1100011", "1111111", "1111111"], // ring and dot
        ["1111111", "1111111", "1100000", "1100110", "1100000", "1111111", "1111111"], // hook
      ];
      const labs = cols.map(rgbToOklab), byL = labs.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]);
      const lo = labs[byL[0]], hi = labs[byL[N - 1]];
      const g0 = dark ? [lo[0] * 0.35, lo[1] * 0.4, lo[2] * 0.4] : [Math.min(0.96, hi[0] + 0.02), hi[1], hi[2]];
      const base = dark ? hi : lo, inkLab = inks.map(rgbToOklab);
      const M = S * 1.45, C = M * 8, R = Math.SQRT1_2, p = S * 0.36, rh = p * 0.866, seed = st.seed;
      const fs = makeFbm(rng, 3), fd = makeFbm(rng, 2), ws = 1 / (S * 30), wd = 1 / (S * 4), wob = M * 0.3;
      const ink = [0, 0, 0];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const r = Math.round(Y / rh), xo = r & 1 ? p / 2 : 0, c = Math.round((X - xo) / p);
        const x = c * p + xo, y = r * rh; // this pixel's dot centre: each dot takes one tone, whole
        let U = (x + y) * R + wob * fd(x * wd, y * wd), V = (y - x) * R + wob * fd(x * wd + 7.3, y * wd - 2.1);
        const ci = Math.floor(U / C), cj = Math.floor(V / C);
        let m = Math.floor((U / C - ci) * 8), n = Math.floor((V / C - cj) * 8), on = 0;
        const hc = hash3(ci, cj, seed);
        if (m < 7 && n < 7) {
          const type = (((ci - cj) % 3) + 3) % 3, rot = (((ci + cj) % 4) + 4) % 4;
          if (hc < 0.5) m = 6 - m;
          for (let q = 0; q < rot; q++) { const t = m; m = 6 - n; n = t; }
          on = BM[type][n].charCodeAt(m) === 49 ? 1 : 0;
        }
        let tone = 0;
        if (on) {
          const lvl = Math.floor(hash3(ci, cj, seed + 1) * 3), stain = fs(x * ws, y * ws);
          tone = (0.5 + 0.25 * lvl) * clamp01(0.85 + 0.5 * stain) * (stain < -0.42 ? 0.35 : 1);
        }
        const rad = p * 0.5 * Math.sqrt(tone), d = Math.hypot(X - x, Y - y), cov = clamp01((rad - d) * k + 0.5);
        const q = inkLab[Math.floor(hc * inkLab.length)], a = cov * (0.6 + 0.4 * tone);
        for (let i = 0; i < 3; i++) ink[i] = base[i] + (q[i] - base[i]) * 0.3;
        oklabInto(g0[0] + (ink[0] - g0[0]) * a, g0[1] + (ink[1] - g0[1]) * a, g0[2] + (ink[2] - g0[2]) * a, out);
      });
      break;
    }

    case "pinceladas": {
      // Dry-brush strokes in overlapping rows, like scales: each a broad curved swipe of loaded
      // paint with ragged bristle streaks, the palette deepening from one end of the screen to the other.
      toWall();
      const labs = cols.map(rgbToOklab), byL = cols.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]);
      const ramp = makeLabLut(spread(byL.map((i) => cols[i]), 4)), lab = [0, 0, 0], rgb = [0, 0, 0];
      const shade = (t, dL) => { ramp(t, lab); oklabInto(lab[0] + dL, lab[1], lab[2], rgb); return css(rgb); };
      const flip = rng() < 0.5, fz = makeFbm(rng, 2), sz = 1 / (S * 38), seed = st.seed;
      const pp = (v) => { const m = ((v % 2) + 2) % 2; return m <= 1 ? m : 2 - m; };
      const tone = (x, y) => { let v = pp(y / H + 0.28 * fz(x * sz, y * sz)); v = v * v * (3 - 2 * v); return flip ? 1 - v : v; };
      const bgG = ctx.createLinearGradient(0, cy, 0, cy + H);
      for (let q = 0; q <= 8; q++) bgG.addColorStop(q / 8, shade(tone(cx + W / 2, cy + H * q / 8), -0.02));
      ctx.fillStyle = bgG; ctx.fillRect(cx, cy, W, H);
      const rowH = S * 4.6, colW = S * 5.6, reach = S * 28, slant = (rng() - 0.5) * 0.9;
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      const P = new Float64Array(22);
      for (let j = Math.floor((cy - reach) / rowH); j * rowH < cy + H + rowH; j++) {
        for (let i = Math.floor((cx - reach) / colW); i * colW < cx + W + reach; i++) {
          const r = mulberry32(seed * 977 + Math.imul(i, 7919) + Math.imul(j, 104729));
          const x = (i + (j & 1) * 0.5 + (r() - 0.5) * 0.7) * colW, y = (j + r() * 0.6) * rowH;
          const t = clamp01(tone(x, y) + (r() - 0.5) * 0.1), L = S * (14 + r() * 10), w = S * (5 + r() * 3.5);
          const ang = Math.PI / 2 + slant + (r() - 0.5) * 0.5, bend = (r() - 0.5) * 0.7;
          const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
          for (let s = 0; s <= 10; s++) { const q = s / 10, b = bend * L * 4 * q * (1 - q) * 0.25;
            P[s * 2] = x + dx * L * q + nx * b; P[s * 2 + 1] = y + dy * L * q + ny * b; }
          const line = (o, s0, s1, taper) => {
            ctx.beginPath();
            for (let s = Math.ceil(s0 * 10); s <= Math.floor(s1 * 10); s++) {
              const q = s / 10, oo = o * (1 - taper * q);
              const px = P[s * 2] + nx * oo, py = P[s * 2 + 1] + ny * oo;
              s === Math.ceil(s0 * 10) ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
            }
            ctx.stroke();
          };
          ctx.lineCap = "round"; ctx.globalAlpha = 0.9; ctx.strokeStyle = shade(t, 0); ctx.lineWidth = w * 0.72; line(0, 0.04, 0.6 + r() * 0.2, 0);
          ctx.lineCap = "butt"; const nb = 34, lw = w / nb;
          for (let b = 0; b < nb; b++) {
            ctx.globalAlpha = 0.25 + r() * 0.65; ctx.strokeStyle = shade(t, (r() - 0.4) * 0.12); ctx.lineWidth = lw * (0.6 + r() * 1.6);
            line((b / (nb - 1) - 0.5 + (r() - 0.5) * 0.04) * w, r() * 0.1, 1 - r() * r() * 0.6, 0.2);
          }
        }
      }
      ctx.globalAlpha = 1;
      break;
    }

    default: pixels(ctx, canvas, pv, makeMesh(rng, cols, W, H, S));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.shadowColor = "transparent";
  // Smooth styles get a finer grain than the textured ones.
  addGrain(ctx, canvas.width, canvas.height, st.grain * 0.5, view.grainScale ?? 1);
}
