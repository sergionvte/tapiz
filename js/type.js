"use strict";
// ---------- Tipografía: the text is the wallpaper ----------
// The words come from the Text tab (or a sample phrase), in its font, upper case and spacing; the
// palette colours them (index 0 is the ground). Each composition sets them differently:
//   bloque   words stacked and justified to one width, each line in its own ink (poster lettering)
//   eco      the phrase repeated row after row, outlines with the odd row filled in
//   cascada  stacked words with a stepped shadow in several inks, like 70s signage
//   franjas  each word knocked out of its own full-width band of colour
//   circulo  the phrase running round concentric rings, like a seal
//   cinta    diagonal ribbons of colour with the phrase repeated along them
// The composition depends only on the text, the seed and the screen, so the light and dark
// versions are the same picture (the dynamic HEIC stays coherent).

function typeText(st) {
  const raw = hasText(st) ? st.text : (typeof EN !== "undefined" && EN ? "DON'T STOP UNTIL YOU'RE PROUD" : "NO PARES HASTA SENTIRTE ORGULLOSO");
  const txt = (st.textUpper || !hasText(st) ? raw.toLocaleUpperCase() : raw).replace(/\r/g, "").slice(0, 240);
  const lines = txt.split("\n").map((l) => l.trim()).filter(Boolean);
  const words = lines.join(" ").split(/\s+/).filter(Boolean);
  // One word per line, unless the text was written in lines. Short words (≤ 3 letters: "NO", "IT",
  // "DE") ride with the next word (the last one with the previous), or a justified stack would blow
  // them up to giant size. Very long texts pair their words.
  const short = (w) => w.replace(/[^\p{L}\p{N}]/gu, "").length <= 3;
  let stack = lines.length > 1 ? lines.slice(0, 8) : [];
  if (!stack.length) {
    let carry = "";
    for (const w of words) { if (short(w)) carry += (carry ? " " : "") + w; else { stack.push(carry ? carry + " " + w : w); carry = ""; } }
    if (carry) stack.length ? (stack[stack.length - 1] += " " + carry) : stack.push(carry);
  }
  while (stack.length > 8) { const s = []; for (let i = 0; i < stack.length; i += 2) s.push(stack.slice(i, i + 2).join(" ")); stack = s; }
  return { stack, phrase: words.join(" ") };
}

function renderType(canvas, st, view) {
  const { W, H } = view, k = view.k ?? 1, ox = view.ox ?? 0, oy = view.oy ?? 0;
  const ctx = canvas.getContext("2d");
  const cols = materialColors(st), N = cols.length, ground = cols[0];
  const rng = mulberry32(st.seed * 4241 + 7);
  const [, fam, wt] = textFont(st), short = Math.min(W, H), TAU = Math.PI * 2;
  const css = (c) => `rgb(${c.map((v) => Math.round(v)).join(",")})`;
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const font = (px) => `${wt} ${px}px "${fam}", sans-serif`;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = "none"; ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.setTransform(k, 0, 0, k, -ox * k, -oy * k);
  ctx.fillStyle = css(ground); ctx.fillRect(0, 0, W, H);

  // Inks that read against the ground, in an order the seed shuffles; a custom text colour wins.
  let inks = (N > 1 ? cols.slice(1) : cols).filter((c) => Math.abs(lum(c) - lum(ground)) > 55);
  if (inks.length < 2) inks = (N > 1 ? cols.slice(1) : cols).slice().sort((a, b) => Math.abs(lum(b) - lum(ground)) - Math.abs(lum(a) - lum(ground))).slice(0, 3);
  for (let i = inks.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [inks[i], inks[j]] = [inks[j], inks[i]]; }
  if (st.textColorAuto === false && /^#[0-9a-f]{6}$/i.test(st.textColor || "")) inks = [hexToRgb(st.textColor)];
  const ink = (i) => inks[((i % inks.length) + inks.length) % inks.length];

  // Metrics at 100 px, scaled: width of a string (with tracking) and cap height.
  ctx.font = font(100);
  const capR = (ctx.measureText("H").actualBoundingBoxAscent || 70) / 100, trackEm = (((st.textTrack ?? 20) / 100) * 0.5 - 0.1);
  const widthAt = (s, px) => { ctx.font = font(100); const ls = trackEm * 100; return (trackEm ? Array.from(s).reduce((w, ch) => w + ctx.measureText(ch).width + ls, -ls) : ctx.measureText(s).width) * px / 100; };
  const put = (s, x, y, px, mode = "fill") => { // draws a string with the tracking, left-aligned at its baseline
    ctx.font = font(px);
    const go = (t, xx) => (mode === "fill" ? ctx.fillText(t, xx, y) : ctx.strokeText(t, xx, y));
    if (!trackEm) return go(s, x);
    for (const ch of s) { go(ch, x); x += ctx.measureText(ch).width + trackEm * px; }
  };
  const { stack, phrase } = typeText(st);
  // Dynamic lettering (Ajustes › Letras dinámicas): some round capitals (O, U, A, E, Q, 0) shrink and
  // ride the top or the bottom of their line, and a bar fills the space they leave, so the word
  // stays a solid block, as in hand-drawn poster lettering. Never the first or last letter, never
  // two in a row, at most two per line; the seed decides which. 0 = plain type.
  const dyn = knob(st, st.typo, "dyn", 0, 0.8, 1);
  const plan = (s, li) => {
    const rr = mulberry32(st.seed * 733 + li * 977 + 5), chars = Array.from(s);
    ctx.font = font(100);
    const g = chars.map((ch) => ({ ch, w: ctx.measureText(ch).width / 100, sc: 1, up: false }));
    let n = 0;
    for (let i = 1; i < g.length - 1 && n < 2; i++) {
      const c = g[i].ch, p = /[O0Q]/.test(c) ? 0.85 : /[UAE]/.test(c) ? 0.45 : 0;
      if (!p || g[i - 1].sc < 1 || /\s/.test(g[i - 1].ch) || /\s/.test(g[i + 1].ch)) continue;
      if (rr() < p * dyn) { g[i].sc = 0.6; g[i].up = rr() < 0.6; n++; }
    }
    return g;
  };
  const planWidth = (g) => g.reduce((w, q) => w + q.w * q.sc, 0) + trackEm * (g.length - 1); // at 1 px
  // Draws a planned line left-aligned at baseline y: whole string when plain (keeps the font's
  // kerning), letter by letter with bars when it has small letters.
  const drawRow = (r, x, y) => {
    if (!r.g || r.g.every((q) => q.sc === 1)) return put(r.s, x, y, r.px);
    for (const q of r.g) {
      const fs = r.px * q.sc, adv = q.w * fs, sp = trackEm * r.px;
      ctx.font = font(fs);
      if (q.sc === 1) { ctx.fillText(q.ch, x, y); x += adv + sp; continue; }
      const free = r.cap * (1 - q.sc), barH = free * 0.62, by = q.up ? y - r.cap + r.cap * q.sc : y;
      // A shrunk letter loses stroke weight: a stroke of its own colour brings it back to the
      // weight of its neighbours, as in drawn lettering.
      ctx.fillText(q.ch, x, by);
      ctx.lineWidth = fs * 0.2 * (1 - q.sc) * 0.5; ctx.lineJoin = "round"; ctx.strokeStyle = ctx.fillStyle; ctx.strokeText(q.ch, x, by);
      // the bar spans the small letter and reaches halfway into the spacing on each side
      ctx.fillRect(x - sp * 0.5, q.up ? y - barH : y - r.cap, adv + sp, barH);
      x += adv + sp;
    }
  };
  const size = (st.textSize ?? 45) / 100, cy0 = H * (0.08 + 0.84 * (st.textY ?? 50) / 100), align = st.textAlign || "center";
  const margin = short * 0.08;
  const placeX = (w) => (align === "left" ? margin : align === "right" ? W - margin - w : (W - w) / 2);

  // Lines of a justified stack: each sized so it spans width colW; then fitted to maxH.
  const justify = (lines, colW, maxH, gapEm, dynamic = false) => {
    let rows = lines.map((s, li) => {
      const g = dynamic && dyn > 0 ? plan(s, li) : null, wide = g && g.some((q) => q.sc < 1) ? planWidth(g) : widthAt(s, 1);
      const px = colW / Math.max(1e-6, wide); return { s, g, px, cap: px * capR };
    });
    const total = () => rows.reduce((h, r) => h + r.cap, 0) + gapEm * (rows.length - 1) * rows.reduce((m, r) => m + r.cap, 0) / rows.length;
    const t = total(); if (t > maxH) { const f = maxH / t; rows = rows.map((r) => ({ s: r.s, g: r.g, px: r.px * f, cap: r.cap * f })); colW *= f; }
    return { rows, colW, height: total() };
  };

  switch (st.typo) {
    case "eco": {
      // The phrase as a running line, repeated in rows: outlines in a quiet ink, a few rows filled.
      const px = short * (0.07 + 0.13 * size), cap = px * capR, lh = cap * 1.42, unit = phrase + "  ·  ", uw = widthAt(unit, px);
      const rows = Math.ceil(H / lh) + 1, top = (H - (rows - 1) * lh) / 2 + cap / 2;
      const hot = new Set(); for (let i = 0; i < Math.max(1, Math.round(rows / 5)); i++) hot.add(Math.floor(rng() * rows));
      ctx.lineWidth = Math.max(1 / k, px * 0.028); ctx.lineJoin = "round";
      for (let r = 0; r < rows; r++) {
        const y = top + r * lh, shift = -((r * 0.37 + rng() * 0.2) % 1) * uw;
        const filled = hot.has(r);
        ctx.fillStyle = ctx.strokeStyle = css(filled ? ink(r) : ink(0));
        if (!filled) ctx.globalAlpha = 0.55;
        for (let x = shift; x < W; x += uw) put(unit, x, y, px, filled ? "fill" : "stroke");
        ctx.globalAlpha = 1;
      }
      break;
    }
    case "cascada": {
      // Stacked words with a stepped shadow: copies offset down-right, back to front, each in an ink.
      const colW = (W - 2 * margin) * (0.55 + 0.4 * size), depth = 4;
      const J = justify(stack, colW, H * 0.6, 0.32, true), step = J.rows.reduce((m, r) => m + r.cap, 0) / J.rows.length * 0.055;
      const x0 = placeX(J.colW + depth * step);
      let y = cy0 - (J.height + depth * step) / 2;
      const ang = rng() < 0.5 ? 1 : -1, back = [ink(1), ink(2), ink(3), ink(1)];
      for (const r of J.rows) {
        y += r.cap;
        for (let d = depth; d >= 0; d--) {
          ctx.fillStyle = css(d === 0 ? ink(0) : back[(d - 1) % back.length]);
          const dx = ang > 0 ? d * step : (depth - d) * step;
          drawRow(r, x0 + dx, y + d * step);
        }
        y += r.cap * 0.32;
      }
      break;
    }
    case "franjas": {
      // Each word knocked out of a full-width band; all words at one size so the bands match.
      const fitW = (W - 2 * margin) * (0.6 + 0.35 * size);
      let px = Math.min(...stack.map((s) => fitW / Math.max(1e-6, widthAt(s, 1))));
      const maxCap = (H * 0.72) / (stack.length * 1.75);
      px = Math.min(px, maxCap / capR);
      const cap = px * capR, bh = cap * 1.55, gap = cap * 0.22, total = stack.length * bh + (stack.length - 1) * gap;
      let y = Math.max(0, Math.min(H - total, cy0 - total / 2));
      stack.forEach((s, i) => {
        ctx.fillStyle = css(ink(i)); ctx.fillRect(0, y, W, bh);
        ctx.fillStyle = css(ground); put(s, placeX(widthAt(s, px)), y + (bh + cap) / 2, px);
        y += bh + gap;
      });
      break;
    }
    case "circulo": {
      // The phrase round concentric rings, each ring its ink and its own turn; letters spaced so
      // the phrase repeats a whole number of times round each ring.
      const px = short * (0.035 + 0.06 * size), cap = px * capR, ringGap = cap * 1.75, unit = phrase + " • ";
      const cx = W / 2, cy = cy0, rMax = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + cap;
      ctx.font = font(px);
      const glyphs = Array.from(unit).map((ch) => [ch, ctx.measureText(ch).width + trackEm * px]), uw = glyphs.reduce((w, g) => w + g[1], 0);
      ctx.fillStyle = css(ink(0)); ctx.beginPath(); ctx.arc(cx, cy, ringGap * 0.9, 0, TAU); ctx.fill();
      for (let ring = 0, r = ringGap * 2; r < rMax; ring++, r += ringGap) {
        const reps = Math.max(1, Math.floor((TAU * r) / uw)), sc = (TAU * r) / (reps * uw); // stretch the spacing to close the ring
        let a = rng() * TAU;
        ctx.fillStyle = css(ink(ring + 1));
        for (let q = 0; q < reps; q++) for (const [ch, w] of glyphs) {
          const da = (w * sc) / r;
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(a + da / 2); ctx.fillText(ch, -w / 2 + trackEm * px / 2, -r + cap / 2); ctx.restore();
          a += da;
        }
      }
      break;
    }
    case "cinta": {
      // Diagonal ribbons in the palette's inks, the phrase repeated along each in the ground colour.
      const px = short * (0.05 + 0.09 * size), cap = px * capR, bh = cap * 1.9, gap = cap * (0.5 + rng() * 0.9);
      const ang = (rng() < 0.5 ? -1 : 1) * (0.28 + rng() * 0.22), D = Math.hypot(W, H), unit = phrase + "  —  ", uw = widthAt(unit, px);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(ang);
      for (let i = 0, y = -D / 2; y < D / 2; i++, y += bh + gap) {
        ctx.fillStyle = css(ink(i)); ctx.fillRect(-D / 2, y, D, bh);
        ctx.fillStyle = css(ground);
        for (let x = -D / 2 - rng() * uw; x < D / 2; x += uw) put(unit, x, y + (bh + cap) / 2, px);
      }
      ctx.restore();
      break;
    }
    default: { // bloque: justified poster stack
      const colW = (W - 2 * margin) * (0.5 + 0.5 * size);
      const gapEm = dyn > 0 ? 0.11 : 0.14, J = justify(stack, colW, H * 0.62, gapEm, true), x0 = placeX(J.colW);
      let y = Math.max(0, Math.min(H - J.height, cy0 - J.height / 2));
      J.rows.forEach((r, i) => { y += r.cap; ctx.fillStyle = css(ink(i)); drawRow(r, x0, y); y += r.cap * gapEm; });
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  addGrain(ctx, canvas.width, canvas.height, st.grain, view.grainScale ?? 1);
}
