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

// Soft mesh gradient: palette colours at well-spread points, blended with Gaussian weights in Oklab.
function makeMesh(rng, cols, W, H, S) {
  const labs = cols.map(rgbToOklab), n = labs.length, g = Math.ceil(Math.sqrt(n));
  const cells = Array.from({ length: g * g }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const pts = labs.map((_, i) => {
    const c = cells[i], cx = c % g, cy = Math.floor(c / g);
    return [((cx + 0.2 + 0.6 * rng()) / g * 1.1 - 0.05) * W, ((cy + 0.2 + 0.6 * rng()) / g * 1.1 - 0.05) * H];
  });
  const sigma = 0.62 * Math.max(W, H) / g, inv = 1 / (2 * sigma * sigma);
  const wa = makeFbm(rng, 3), wb = makeFbm(rng, 3), sc = 1 / (S * 70), A = S * 14, d2 = new Float64Array(n);
  return (X, Y, out) => {
    const x = X + A * wa(X * sc, Y * sc), y = Y + A * wb(X * sc + 4.1, Y * sc - 2.3);
    let L = 0, a = 0, b = 0, ws = 1e-12, m = Infinity;
    for (let i = 0; i < n; i++) { const dx = x - pts[i][0], dy = y - pts[i][1]; d2[i] = dx * dx + dy * dy; if (d2[i] < m) m = d2[i]; }
    for (let i = 0; i < n; i++) {
      const w = Math.exp(-(d2[i] - m) * inv); // relative to the nearest point: never all zero far away
      L += w * labs[i][0]; a += w * labs[i][1]; b += w * labs[i][2]; ws += w;
    }
    oklabInto(L / ws, a / ws, b / ws, out);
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
          let I = dy > 0 ? Math.exp(-(dy * dy) / (c.w * c.w * 0.36)) : Math.exp(dy / (c.w * 6));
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
      // Soft out-of-focus orbs blended normally (no additive burn).
      toWall();
      const bg = dark ? mix(cols[0], [0, 0, 0], 0.25) : cols[0];
      ctx.fillStyle = css(bg); ctx.fillRect(cx, cy, W, H);
      eachTile(S * 40 + 0.1 * Math.max(W, H), (r, tx, ty) => {
        const count = 8 + Math.floor(r() * 5);
        for (let i = 0; i < count; i++) {
          const x = tx + (r() * 1.2 - 0.1) * W, y = ty + (r() * 1.2 - 0.1) * H, rad = S * (14 + r() * 26);
          const c = inks[Math.floor(r() * inks.length)], grd = ctx.createRadialGradient(x, y, 0, x, y, rad);
          for (let q = 0; q <= 8; q++) { const t = q / 8; grd.addColorStop(t, css(c, 0.82 * Math.exp(-3 * t * t) * (1 - t * t))); }
          ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        }
      });
      break;
    }

    case "seda": {
      // Silk: a smooth folded surface. Colour follows the height of the folds and a raking
      // light adds sheen on the crests and shade in the troughs.
      const fa = makeFbm(rng, 2), fb = makeFbm(rng, 2), lut = makeLut(cols), sc = 1 / (S * 150);
      const la = rng() * Math.PI * 2, lx = Math.cos(la), ly = Math.sin(la), e = 0.01;
      const height = (x, y) => { const qx = fa(x, y), qy = fb(x + 3.1, y - 1.7); return fa(x + 0.9 * qx + 7.2, y + 0.9 * qy + 1.3) + 0.35 * qx; };
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const x = X * sc, y = Y * sc, h = height(x, y);
        const gx = (height(x + e, y) - h) / e, gy = (height(x, y + e) - h) / e;
        const light = Math.max(-1, Math.min(1, (gx * lx + gy * ly) * 0.3));
        // Light moves the colour along the palette itself, so sheen never turns grey.
        lut(clamp01(0.5 + 1.4 * h + 0.28 * light), out);
      });
      break;
    }

    case "horizonte": {
      // Sky gradient with a sun glow, and layered hills in silhouette. The palette runs in the same
      // order in both themes, so every band keeps its colour role when the theme flips.
      const lut = makeLut(cols), sx = W * (0.2 + rng() * 0.6), sy = H * (0.56 + rng() * 0.08), R = S * 26;
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const d2 = ((X - sx) ** 2 + (Y - sy) ** 2) / (R * R);
        lut(clamp01(Math.pow(Math.max(0, Y / H), 0.85) * 0.78 + 0.32 * Math.exp(-d2) + 0.12 * Math.exp(-d2 / 9)), out);
      });
      toWall();
      const sun = [0, 0, 0]; lut(1, sun);
      ctx.beginPath(); ctx.arc(sx, sy, R * 0.42, 0, Math.PI * 2); ctx.fillStyle = css(sun, 0.9); ctx.fill();
      const hf = makeFbm(rng, 3), base = dark ? mix(cols[0], [0, 0, 0], 0.3) : mix(cols[0], [0, 0, 0], 0.15);
      for (let i = 0; i < 3; i++) {
        const y0 = H * (0.66 + i * 0.1), amp = H * (0.07 - i * 0.012), step = Math.max(2, W / 300);
        const xs = -10 + Math.floor(cx / step) * step, xe = cx + W + 10, yb = Math.max(H, cy + H) + 10;
        ctx.beginPath(); ctx.moveTo(xs, yb);
        for (let x = xs; x <= xe; x += step) ctx.lineTo(x, y0 - amp * (0.6 + hf(x / (S * 40), i * 5.3)));
        ctx.lineTo(xe, yb); ctx.closePath();
        ctx.fillStyle = css(mix(base, cols[Math.min(N - 1, 1)], 0.45 - i * 0.2)); ctx.fill();
      }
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

    // ---------------- abstract ----------------
    case "liquido": {
      // Marbled ink from nested domain warping.
      const f = makeFbm(rng, 3), lut = makeLut(cols), sc = 1 / (S * 115), fl = st.fluid ?? 50, w = fl <= 50 ? 0.7 + 0.028 * fl : 2.1 + 0.02 * (fl - 50); // warp: calm 0.7 → 2.1 → swirling 3.1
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

    case "trazos": {
      // Flow-field strokes, like a generative pen plotter.
      toWall();
      ctx.fillStyle = css(cols[0]); ctx.fillRect(cx, cy, W, H);
      const f = makeFbm(rng, 3), sc = 1 / (S * 48), count = Math.round(W * H / (S * S * 10)), step = S * 0.6;
      ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.globalAlpha = 0.88;
      eachTile(S * 100, (r, tx, ty) => {
        for (let i = 0; i < count; i++) {
          let x = tx + r() * W, y = ty + r() * H;
          const len = 50 + Math.floor(r() * 110);
          ctx.beginPath(); ctx.moveTo(x, y);
          for (let s = 0; s < len; s++) {
            const a = f(x * sc, y * sc) * Math.PI * 3.2;
            x += Math.cos(a) * step; y += Math.sin(a) * step; ctx.lineTo(x, y);
          }
          ctx.lineWidth = S * (0.3 + r() * 0.9);
          ctx.strokeStyle = css(inks[Math.floor(r() * inks.length)]); ctx.stroke();
        }
      });
      ctx.globalAlpha = 1;
      break;
    }

    case "vitral": {
      // Stained glass: Voronoi cells with lead lines and a glow towards each cell's centre.
      const g = S * 7.5, lead = S * 0.55, px = 1 / k, lc = dark ? mix(cols[0], [0, 0, 0], 0.4) : cols[0];
      const seed = st.seed;
      const site = (i, j) => [(i + 0.15 + 0.7 * hash3(i, j, seed)) * g, (j + 0.15 + 0.7 * hash3(j, i, seed + 7)) * g];
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const ci = Math.floor(X / g), cj = Math.floor(Y / g);
        let d1 = 1e18, d2 = 1e18, s1 = null, s2 = null, id1 = 0;
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
          const s = site(i, j), dx = X - s[0], dy = Y - s[1], d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; s2 = s1; d1 = d; s1 = s; id1 = i * 92821 + j; }
          else if (d < d2) { d2 = d; s2 = s; }
        }
        const e = (d2 - d1) / (2 * Math.hypot(s1[0] - s2[0], s1[1] - s2[1]));
        const c = inks[Math.floor(hash3(id1, 3, seed) * inks.length)];
        const glow = 1.08 - 0.22 * Math.sqrt(d1) / g, sh = 0.92 + 0.14 * hash3(id1, 5, seed);
        const t = clamp01((e - lead / 2) / px + 0.5);
        for (let q = 0; q < 3; q++) out[q] = lc[q] + (Math.min(255, c[q] * glow * sh) - lc[q]) * t;
      });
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

    case "pulsar": {
      // Stacked ridge lines rising in the middle, each hiding the ones behind it.
      toWall();
      ctx.fillStyle = css(cols[0]); ctx.fillRect(cx, cy, W, H);
      const lut = makeLut(inks.length > 1 ? inks : cols), f = makeFbm(rng, 3);
      const sp = S * 2.4, stepX = Math.max(1, S * 0.5), y0 = H * 0.1, rows = Math.ceil((H * 0.98 - y0) / sp);
      ctx.lineWidth = Math.max(1 / k, S * 0.38); ctx.lineJoin = "round";
      const lc = [0, 0, 0], xs = -10 + Math.floor(cx / stepX) * stepX, xe = cx + W + 10, yb = Math.max(H, cy + H) + 10;
      for (let row = 0; row < rows; row++) {
        const y = y0 + row * sp;
        ctx.beginPath(); ctx.moveTo(xs, y);
        for (let x = xs; x <= xe; x += stepX) {
          const env = Math.exp(-Math.pow((x - W / 2) / (W * 0.27), 2));
          const n = f(x / (S * 9), y / (S * 22)) * 1.7;
          ctx.lineTo(x, y - env * (0.12 + Math.max(0, n)) * S * 14);
        }
        ctx.lineTo(xe, y); ctx.lineTo(xe, yb); ctx.lineTo(xs, yb); ctx.closePath();
        ctx.fillStyle = css(cols[0]); ctx.fill();
        lut(row / Math.max(1, rows - 1), lc);
        ctx.strokeStyle = css(lc); ctx.stroke();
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


    case "manchas": {
      // Lava-lamp terrain: soft round hills (a sum of Gaussian bumps, so close ones melt together)
      // on a gently warped plane, cut into wide flat rings. Each hill takes one ink; its rings get
      // darker and richer towards the centre. The ground fills the valleys between hill groups.
      const fw = makeFbm(rng, 2), fn = makeFbm(rng, 2), fz = makeFbm(rng, 2), seed = st.seed;
      const G = S * 44, A = G * 0.45, sw = 1 / (G * 1.15), sn = 1 / G, sz = 1 / (G * 2.2);
      const step = 0.22, t0 = 0.3, gut = S * 4, rad = S * 6, nI = inks.length;
      const ground = cols[0], gl = rgbToOklab(ground), inkLab = inks.map(rgbToOklab), hills = new Map(), shades = new Map();
      const hill = (i, j) => {
        const key = i * 100003 + j;
        let H = hills.get(key);
        if (H === undefined) {
          const r = (q) => hash3(i * 7 + q, j * 13 - q, seed);
          const x = (i + 0.15 + 0.7 * r(1)) * G, y = (j + 0.15 + 0.7 * r(2)) * G, R = G * (0.42 + 0.4 * r(3));
          // Ink from a slow field sampled at the hill, so neighbours that melt together usually share it.
          const ink = Math.min(nI - 1, Math.floor(clamp01(0.5 + 0.9 * fz(x * sz, y * sz)) * nI));
          H = r(0) < 0.1 ? null : { x, y, inv: 2 / (R * R), ink };
          hills.set(key, H);
        }
        return H;
      };
      const dark = gl[0] < 0.5;
      const shade = (ink, n) => { // ring n (0 = outer): darker (lighter on a light ground) and richer inwards
        n = Math.min(n, 3); // at most four rings: the centre stays a broad flat blob
        const key = ink * 4 + n;
        let c = shades.get(key);
        if (!c) {
          const q = inkLab[ink], C = Math.hypot(q[1], q[2]);
          const Lc = dark ? Math.max(gl[0] + 0.05, q[0] - 0.085 * n) : Math.min(gl[0] - 0.04, q[0] + 0.06 * n);
          c = oklchRgb(Lc, Math.min(0.2, C * (1 + 0.12 * n)), Math.atan2(q[2], q[1])); shades.set(key, c);
        }
        return c;
      };
      pixels(ctx, canvas, pv, (X, Y, out) => {
        const wx = X + A * fw(X * sw, Y * sw), wy = Y + A * fw(X * sw + 5.2, Y * sw - 3.1);
        const ci = Math.floor(wx / G), cj = Math.floor(wy / G);
        let h = 0.07 * fn(wx * sn, wy * sn), gx = 0, gy = 0, b1 = 0, b2 = 0, H1 = null, H2 = null;
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
          const H = hill(i, j);
          if (!H) continue;
          const dx = wx - H.x, dy = wy - H.y, b = Math.exp(-(dx * dx + dy * dy) * H.inv);
          h += b; gx -= 2 * b * dx * H.inv; gy -= 2 * b * dy * H.inv;
          if (b > b1) { b2 = b1; H2 = H1; b1 = b; H1 = H; } else if (b > b2) { b2 = b; H2 = H; }
        }
        if (!H1) { out[0] = ground[0]; out[1] = ground[1]; out[2] = ground[2]; return; }
        const gh = Math.hypot(gx, gy);
        // Distance (wallpaper px) to the valley edge, and to the channel between hills of different
        // inks (where their bumps are equal: ln b1 = ln b2), joined with a smooth min: round corners.
        const dE = (h - t0) / Math.max(gh, 1e-12);
        let dG = 1e9;
        if (H2 && H2.ink !== H1.ink && b2 > 1e-6) {
          const ax = -2 * H1.inv * (wx - H1.x) + 2 * H2.inv * (wx - H2.x), ay = -2 * H1.inv * (wy - H1.y) + 2 * H2.inv * (wy - H2.y);
          dG = Math.log(b1 / b2) / Math.max(Math.hypot(ax, ay), 1e-12) - gut / 2;
        }
        const hm = Math.max(rad - Math.abs(dE - dG), 0) / rad, D = Math.min(dE, dG) - hm * hm * rad / 4;
        const cover = clamp01(D * k + 0.5); // inside the blob
        // Rings: flat steps of the height, antialiased with its slope.
        const v = Math.max(0, (h - t0) / step), L = Math.floor(v), fr = v - L, near = fr < 0.5 ? L - 1 : L + 1;
        const g = gh / step / k, w = near < 0 || (L >= 3 && near > 3) ? 0 : clamp01(0.5 - Math.min(fr, 1 - fr) / Math.max(g, 1e-9));
        const a = shade(H1.ink, L), c2 = shade(H1.ink, Math.max(0, near));
        for (let q = 0; q < 3; q++) { const c = a[q] + (c2[q] - a[q]) * w; out[q] = ground[q] + (c - ground[q]) * cover; }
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
