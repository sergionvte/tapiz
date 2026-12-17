"use strict";
(() => {
  const $ = (id) => document.getElementById(id);

  // Everything that defines a design (shared by favourites and links).
  const DESIGN_KEYS = ["tiles", "style", "theme", "base", "bottomAuto", "bottom", "dotAuto", "dot", "pattern", "shape", "abstract",
    "gradient", "palette", "layers", "seed", "custom", "size", "dotSize", "contrast", "grad", "grain", "soft", "relief", "menubar", "menuPx", "tilesCut", "topoWidth", "topoLines", "topoShade", "topoChaos", "fluid", "solidRows", "solidAuto", "solidColor", "solidFade", "solidGrad", "panX", "panY", "gpts", "gmode", "gsoft", "gwarp", "gsteps", "granAmt", "granSize", "dp", "text", "textFont", "textSize", "textY", "textTrack", "textAlign", "textUpper", "textBox", "textColorAuto", "textColor", "textEdge", "typo"];

  // Designs saved before drag-to-move existed carry no offset: they open unmoved.
  // Text came later too: designs without it open with none (thumbnails never show it either).
  const UNMOVED = { panX: 0, panY: 0, text: "" };

  // ---------- state ----------
  let state = Object.assign({
    preset: "auto", rotated: false, cw: 1320, ch: 2868, view: "full", tab: "design", mock: false,
    style: "pattern", shape: "bauhaus", abstract: "liquido", gradient: "malla", typo: "bloque",
    palette: "costa", lastPalette: "costa", layers: 10, seed: 7, custom: DEFAULT_CUSTOM.slice(), menubar: false,
    topoWidth: 40, topoLines: 50, topoShade: 70, topoChaos: 40, fluid: 50, solidRows: 0, solidAuto: true, solidColor: "#1b1f3b", solidFade: false, solidGrad: false,
    gpts: null, gmode: "suave", gsoft: 50, gwarp: 0, gsteps: 0, granAmt: 50, granSize: 0, dp: {},
    text: "", textFont: "grotesk", textSize: 45, textY: 50, textTrack: 20, textAlign: "center", textUpper: false, textColorAuto: true, textColor: "#ffffff", textEdge: "skip",
  }, ORIGINAL);
  try {
    const saved = JSON.parse(localStorage.getItem("tapiz-state") || localStorage.getItem("perforado-state") || "null");
    if (saved && typeof saved === "object") state = Object.assign(state, saved);
  } catch (e) { /* storage unavailable */ }
  const fromHash = readHash();
  if (fromHash) Object.assign(state, UNMOVED, fromHash, { tab: "design" });
  sanitize();
  let persistTimer = 0;
  const persist = () => {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => { try { localStorage.setItem("tapiz-state", JSON.stringify(state)); } catch (e) {} }, 300);
  };
  const pan = { x: 0.5, y: 0.35 };

  function sanitize() {
    const has = (list, id) => list.some(([x]) => x === id);
    if (state.format !== "webp") state.format = "png";
    state.text = typeof state.text === "string" ? state.text.slice(0, 240) : "";
    if (!TEXT_FONTS.some(([id]) => id === state.textFont)) state.textFont = "grotesk";
    for (const [k, d] of [["textSize", 45], ["textY", 50], ["textTrack", 20]]) state[k] = Number.isFinite(+state[k]) ? Math.max(0, Math.min(100, +state[k])) : d;
    if (!["left", "center", "right"].includes(state.textAlign)) state.textAlign = "center";
    if (state.textEdge !== "round") state.textEdge = "skip";
    state.textUpper = !!state.textUpper; state.textColorAuto = state.textColorAuto !== false;
    if (typeof state.textBox !== "boolean") delete state.textBox; // unset: on for Material, off elsewhere
    if (!/^#[0-9a-f]{6}$/i.test(state.textColor)) state.textColor = "#ffffff";
    if (!has(STYLES, state.style)) state.style = "pattern";
    if (!has(PATTERNS, state.pattern)) state.pattern = "perforado";
    if (!has(SHAPES, state.shape)) state.shape = "bauhaus";
    if (!has(ABSTRACTS, state.abstract)) state.abstract = "liquido";
    if (!has(GRADIENTS, state.gradient)) state.gradient = "malla";
    if (!has(TYPES, state.typo)) state.typo = "bloque";
    if (!has(PALETTES, state.palette)) state.palette = "costa";
    if (!Array.isArray(state.custom) || state.custom.length < 2 || !state.custom.every((c) => /^#[0-9a-f]{6}$/i.test(c))) state.custom = DEFAULT_CUSTOM.slice();
    state.layers = Math.max(3, Math.min(10, +state.layers || 6));
    state.relief = Math.max(0, Math.min(100, +state.relief || 0));
    state.menubar = !!state.menubar;
    for (const [k, d] of [["topoWidth", 40], ["topoLines", 50], ["topoShade", 70], ["topoChaos", 40], ["fluid", 50], ["gsoft", 50], ["gwarp", 0], ["granAmt", 50], ["granSize", 0]]) state[k] = Number.isFinite(+state[k]) ? Math.max(0, Math.min(100, +state[k])) : d;
    // Per-design settings: only known designs and keys, each 0–100; the default (50) isn't stored.
    const dp = {};
    if (state.dp && typeof state.dp === "object") for (const [id, list] of Object.entries(DESIGN_PARAMS)) {
      const src = state.dp[id]; if (!src || typeof src !== "object") continue;
      for (const [key, , , opts] of list) {
        const v = Math.round(+src[key]);
        if (opts) { if (v > 0 && v < opts.length) (dp[id] ||= {})[key] = v; }
        else if (Number.isFinite(v) && v !== 50) (dp[id] ||= {})[key] = Math.max(0, Math.min(100, v));
      }
    }
    state.dp = dp;
    state.menuPx = Math.max(0, Math.min(400, Math.round(+state.menuPx || 0)));
    state.solidRows = Math.max(0, Math.min(200, Math.round(+state.solidRows || 0)));
    state.solidAuto = state.solidAuto !== false;
    state.solidFade = !!state.solidFade; state.solidGrad = !!state.solidGrad;
    if (!/^#[0-9a-f]{6}$/i.test(state.solidColor)) state.solidColor = "#1b1f3b";
    state.gsteps = Math.max(0, Math.min(12, Math.round(+state.gsteps || 0)));
    if (!["suave", "facetas", "lineal", "radial", "conico"].includes(state.gmode)) state.gmode = "suave";
    const okPt = (p) => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) && /^#[0-9a-f]{6}$/i.test(p[2]);
    state.gpts = Array.isArray(state.gpts) && state.gpts.length >= 2 && state.gpts.length <= 8 && state.gpts.every(okPt)
      ? state.gpts.map((p) => [Math.max(0, Math.min(1, +p[0])), Math.max(0, Math.min(1, +p[1])), p[2]]) : null;
    for (const k of ["panX", "panY"]) state[k] = Number.isFinite(+state[k]) ? Math.max(-400, Math.min(400, +state[k])) : 0;
  }

  // Grid-based Material designs choose a tile count instead of a free scale.
  const GRID_SHAPES = ["bauhaus", "bloques", "truchet", "dianas", "tejido", "colcha", "abanicos", "petalos", "azulejo"];
  const isGrid = () => state.style === "material" && GRID_SHAPES.includes(state.shape);
  // Tile counts (across the short side) whose cells stay square to within tol on this screen.
  // Menu bar height in wallpaper pixels for the current screen (landscape only).
  // Menu bar height in wallpaper pixels for the current screen (landscape only). Notched
  // MacBooks use 37.5 pt (75 px at 2x), other Macs 24 pt. state.menuPx overrides it.
  function autoMenuPx() {
    const d = dims();
    const p = PRESETS.find((x) => x.id === state.preset) || PRESETS[0];
    if (p.menu) return p.menu;
    if (p.id === "auto") {
      const t = screen.availTop || 0; // Chrome/Safari report the menu bar here (points); Brave hides it
      if (t > 0 && t < 60) return Math.round((Math.abs(t - 37.5) <= 1 ? 37.5 : t) * detected.dpr); // availTop rounds 37.5 pt
      const r = detected.cw / detected.ch; // notched MacBooks are ~1.54:1, other Macs 16:10 or wider
      return Math.round((r > 1.52 && r < 1.56 ? 37.5 : 24) * detected.dpr);
    }
    const r = d.w / d.h, s = d.h >= 1600 ? 2 : 1;
    return Math.round((r > 1.52 && r < 1.56 ? 37.5 : 24) * s);
  }
  function menuBarPx() {
    const d = dims();
    if (d.w <= d.h) return 0;
    return state.menuPx > 0 ? Math.min(Math.round(d.h / 4), state.menuPx) : autoMenuPx();
  }
  const bandPx = () => state.menubar && isGrid() ? menuBarPx() : 0;
  const renderState = () => Object.assign({}, state, { band: bandPx(), solidRows: isGrid() ? state.solidRows : 0 });
  // Tile counts across the short side, from huge tiles to tiny ones. Counts whose square cells
  // divide the long side (within 2 %) fit exactly; the rest keep square cells, centred, with equal
  // cut-off cells at both ends of the long side.
  function tileOptions() {
    const d = dims(), w = d.w, h = d.h - bandPx(), sh = Math.min(w, h), lo = Math.max(w, h), opts = [];
    for (let n = 1; n <= 40; n++) {
      const cell = sh / n;
      if (cell < 24) break;
      let m = Math.max(1, Math.round(lo / cell)), cut = Math.abs(lo / m - cell) / cell > 0.02;
      if (cut) m = Math.ceil(lo / cell - 1e-6);
      const label = t("tiles", w <= h ? `${n} × ${m}` : `${m} × ${n}`, cut);
      opts.push({ n, m, cut, label });
    }
    return opts.reverse(); // left = many small tiles
  }
  function snapTiles(opts) {
    const want = state.tiles || Math.round(1080 / (state.size * 9));
    let best = opts[0];
    for (const o of opts) if (Math.abs(o.n - want) < Math.abs(best.n - want)) best = o;
    state.tiles = best.n; state.tilesCut = best.cut;
    return opts.indexOf(best);
  }

  const designState = (st = state) => JSON.parse(JSON.stringify(Object.fromEntries(DESIGN_KEYS.map((k) => [k, st[k]])))); // a copy: points and colours are arrays
  const currentDesign = () => state.style === "material" ? state.shape : state.style === "abstract" ? state.abstract : state.style === "gradient" ? state.gradient : state.style === "type" ? state.typo : state.pattern;
  const paletteLength = (id) => { const p = PALETTES.find(([x]) => x === id); return id === "custom" ? state.custom.length : p && p[2] ? p[2].length : 7; };

  // ---------- screen ----------
  function detectScreen() {
    const dpr = window.devicePixelRatio || 1;
    let cw = screen.width, ch = screen.height;
    const touch = (navigator.maxTouchPoints || 0) > 0 && Math.min(cw, ch) < 1100;
    if (touch && cw > ch) [cw, ch] = [ch, cw];
    return { w: Math.round(cw * dpr), h: Math.round(ch * dpr), cw, ch, dpr };
  }
  const detected = detectScreen();

  function dims() {
    let w, h;
    const p = PRESETS.find((x) => x.id === state.preset) || PRESETS[0];
    if (p.id === "auto") { w = detected.w; h = detected.h; }
    else if (p.id === "custom") { w = state.cw; h = state.ch; }
    else { w = p.w; h = p.h; }
    w = Math.max(200, Math.min(MAX_SIDE, Math.round(w) || 1080));
    h = Math.max(200, Math.min(MAX_SIDE, Math.round(h) || 1920));
    if (state.rotated && p.id !== "custom") [w, h] = [h, w];
    return { w, h, name: p.id === "auto" ? t("thisScreen") : p.id === "custom" ? t("custom") : tn(p.id, p.name) };
  }

  // ---------- preview ----------
  const preview = $("preview"), device = $("device"), viewport = $("viewport");
  // Per-pixel styles are costly, so their live preview uses fewer canvas pixels.
  // While a slider, colour picker or pan is being dragged the preview renders at half resolution
  // (a quarter of the pixels) and sharpens again once the input settles.
  let lowRes = false, settleTimer = 0;
  const previewDpr = () => {
    const full = Math.min(window.devicePixelRatio || 1, state.style === "pattern" || state.style === "type" ? 2 : 1.25);
    return lowRes ? Math.max(0.5, full * 0.5) : full;
  };

  // Same query as the phone layout in styles.css.
  const PHONE_MQ = matchMedia("(max-width: 899px) and (orientation: portrait), (max-width: 599px)");
  let bigPreview = false;
  function fitPreview() {
    const { w, h } = dims();
    const pad = 16;
    let bw, bh;
    if (PHONE_MQ.matches) {
      // Compact preview so the controls stay on screen; the expand button gives it most of the height.
      const maxH = bigPreview ? Math.max(260, innerHeight * 0.52)
        : innerWidth >= 600 ? Math.min(520, innerHeight * 0.38) : Math.min(340, Math.max(170, innerHeight * 0.30));
      viewport.style.height = Math.round(Math.min(maxH, viewport.clientWidth * h / w + pad)) + "px";
      const box = viewport.getBoundingClientRect();
      bw = box.width; bh = box.height;
    } else {
      // The grid sizes the viewport; cap it so huge monitors don't paint an oversized preview.
      viewport.style.height = "";
      const box = viewport.getBoundingClientRect();
      bw = Math.min(box.width, 1800); bh = Math.min(box.height, 1100);
    }
    const scale = Math.min((bw - pad) / w, (bh - pad) / h);
    const cssW = Math.max(60, Math.floor(w * scale)), cssH = Math.max(60, Math.floor(h * scale));
    const dpr = previewDpr();
    preview.style.width = cssW + "px"; preview.style.height = cssH + "px";
    preview.width = Math.round(cssW * dpr); preview.height = Math.round(cssH * dpr);
    const wide = w > h;
    device.classList.toggle("is-wide", wide);
    device.classList.toggle("is-detail", state.view === "detail");
    device.style.setProperty("--mw", cssW + "px");
    if (wide) device.style.setProperty("--mbh", (menuBarPx() * cssH / h).toFixed(2) + "px");
    if (!wide) {
      device.style.borderRadius = Math.round(cssW * 0.14) + "px";
      preview.style.borderRadius = Math.round(cssW * 0.12) + "px";
    } else { device.style.borderRadius = ""; preview.style.borderRadius = ""; }
    const showMock = state.mock && state.view === "full";
    $("mockLock").hidden = !showMock || wide;
    $("mockDesk").hidden = !showMock || !wide;
    return { w, h };
  }

  function previewView(w, h) {
    if (state.view === "detail") {
      const k = previewDpr() / (window.devicePixelRatio || 1); // 1 wallpaper px per device px
      const vw = preview.width / k, vh = preview.height / k;
      const ox = Math.max(0, Math.min(w - vw, pan.x * w - vw / 2));
      const oy = Math.max(0, Math.min(h - vh, pan.y * h - vh / 2));
      return { W: w, H: h, k, ox, oy, grainScale: 1 };
    }
    const k = preview.width / w;
    return { W: w, H: h, k, grainScale: Math.min(1, Math.sqrt(k) * 1.2) };
  }

  function updateClock() {
    const now = new Date();
    const hm = now.toLocaleTimeString(t("locale"), { hour: "2-digit", minute: "2-digit" });
    $("lockTime").textContent = hm; $("deskTime").textContent = hm;
    $("lockDate").textContent = now.toLocaleDateString(t("locale"), { weekday: "long", day: "numeric", month: "long" });
  }

  // Thumbnails only live in the Design tab: changes elsewhere just mark them stale, and they are
  // redrawn (a few per frame) when that tab is showing and nothing is being dragged.
  let pending = 0, thumbsDirty = true;
  // The canvas only draws a web font once it has loaded: ask for it, draw now with the fallback and
  // again when it arrives. Exports wait for it (fontReady).
  const loadedFonts = new Set();
  const drawsText = (st) => hasText(st) || st.style === "type";
  const fontReady = (st = state) => {
    if (!drawsText(st)) return Promise.resolve();
    const [, fam, wt] = textFont(st);
    return document.fonts.load(`${wt} 40px "${fam}"`, (st.text || "") + "ABCDEFGHIJKLMNOPQRSTUVWXYZ'·•—").catch(() => {});
  };
  function needFont() {
    if (!drawsText(state)) return;
    const key = textFont(state)[0] + "|" + state.text;
    if (loadedFonts.has(key)) return;
    loadedFonts.add(key);
    fontReady().then(() => draw(false));
  }
  function draw(thumbs = true) {
    needFont();
    cancelAnimationFrame(pending);
    if (thumbs) thumbsDirty = true;
    pending = requestAnimationFrame(() => {
      const { w, h } = fitPreview();
      render(preview, renderState(), previewView(w, h));
      const d = dims();
      $("meta").textContent = `${d.w} × ${d.h} px · ${d.name}`;
      $("badge").hidden = state.view !== "detail";
      syncMove(); syncPoints();
      if (thumbsDirty && !lowRes && state.tab === "design") { thumbsDirty = false; drawThumbs(); }
      persist();
    });
  }
  // For continuous input (dragging): fast low-resolution frames, then one sharp frame.
  function drawLive(thumbs = true) {
    lowRes = true;
    if (thumbs) thumbsDirty = true;
    draw(false);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => { lowRes = false; draw(false); }, 220);
  }

  // Thumbnails are drawn in small batches across frames so the page never freezes.
  let thumbJob = 0;
  function drawThumbs() {
    cancelAnimationFrame(thumbJob);
    const jobs = [];
    if (state.style === "pattern") {
      const st = Object.assign({}, state, UNMOVED, { grad: 0, bottomAuto: true });
      document.querySelectorAll("#patterns canvas").forEach((cv) => jobs.push(() =>
        render(cv, Object.assign({}, st, { pattern: cv.dataset.id }), { W: 1080, H: 1080, k: cv.width / 130, ox: 400, oy: 400, grainScale: 0.4 })));
    } else {
      const key = { material: "shape", abstract: "abstract", gradient: "gradient", type: "typo" }[state.style], st = Object.assign({}, state, UNMOVED);
      document.querySelectorAll(`#grid-${state.style} canvas`).forEach((cv) => jobs.push(() =>
        render(cv, Object.assign({}, st, { [key]: cv.dataset.id }), { W: 1080, H: 1080, k: cv.width / 1080, grainScale: 0.4 })));
    }
    jobs.unshift(drawStyleCards);
    const step = () => {
      const t0 = performance.now();
      while (jobs.length && performance.now() - t0 < 12) jobs.shift()();
      if (jobs.length) thumbJob = requestAnimationFrame(step);
    };
    step();
  }

  // Style cards show each family with the current colours.
  function drawStyleCards() {
    const pal = state.palette;
    const looks = {
      pattern: { style: "pattern", grad: 0 },
      material: { style: "material", shape: state.shape, palette: pal },
      abstract: { style: "abstract", abstract: state.abstract, palette: pal },
      gradient: { style: "gradient", gradient: state.gradient, palette: pal },
      type: { style: "type", typo: state.typo, palette: pal },
    };
    document.querySelectorAll("#styles canvas").forEach((cv) => {
      const zoom = cv.dataset.id === "pattern" ? { k: cv.width / 150, ox: 400, oy: 400 } : { k: cv.width / 1080 };
      render(cv, Object.assign({}, state, UNMOVED, looks[cv.dataset.id]), Object.assign({ W: 1080, H: 1440, grainScale: 0.4 }, zoom));
    });
  }

  // Drag in detail view looks around the wallpaper at 1:1. Drag in the full view moves the design
  // itself (except grid shapes, whose whole tiles stay put): the saved wallpaper is what's shown.
  const canMove = () => !isGrid() && state.style !== "type" && !(state.style === "gradient" && state.gradient === "puntos");
  const isMoved = () => canMove() && (state.panX !== 0 || state.panY !== 0);
  function syncMove() {
    device.classList.toggle("can-move", state.view !== "detail" && canMove());
    $("recenter").hidden = state.view === "detail" || !isMoved();
    $("recenter").classList.toggle("compact", preview.clientWidth < 220);
  }
  let drag = null;
  preview.addEventListener("pointerdown", (e) => {
    if (state.view !== "detail" && !canMove()) return;
    drag = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, mx: state.panX, my: state.panY, moved: false };
    preview.setPointerCapture(e.pointerId);
  });
  preview.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const { w, h } = dims();
    if (state.view === "detail") {
      const dpr = window.devicePixelRatio || 1;
      pan.x = Math.max(0, Math.min(1, drag.px - (e.clientX - drag.x) * dpr / w));
      pan.y = Math.max(0, Math.min(1, drag.py - (e.clientY - drag.y) * dpr / h));
    } else {
      if (!drag.moved) { checkpoint(); drag.moved = true; }
      // CSS px → wallpaper px → design-scale units (the renderer's camera, see camera() in render.js).
      const f = w / preview.clientWidth / (state.size * Math.min(w, h) / 1080);
      state.panX = Math.max(-400, Math.min(400, drag.mx - (e.clientX - drag.x) * f));
      state.panY = Math.max(-400, Math.min(400, drag.my - (e.clientY - drag.y) * f));
      syncMove();
    }
    drawLive(false);
  });
  // Release the capture explicitly so the next tap (e.g. on "Original position") reaches its target.
  const endDrag = (e) => { drag = null; if (preview.hasPointerCapture && preview.hasPointerCapture(e.pointerId)) preview.releasePointerCapture(e.pointerId); };
  preview.addEventListener("dblclick", () => { if (isMoved()) recenter(); });
  function recenter() {
    checkpoint(); state.panX = 0; state.panY = 0; syncMove(); draw(false);
    setStatus(t("recentered"), { undo: true });
  }
  $("recenter").addEventListener("click", recenter);
  // ---------- editable gradient ("Puntos") ----------
  // Colour points live in state.gpts as [x, y, "#rrggbb"] with x, y as screen fractions; until the
  // user edits them the renderer derives four from the palette (gradPoints in art.js).
  const isPoints = () => state.style === "gradient" && state.gradient === "puntos";
  let gpSel = 0, gpDrag = null;
  const ensurePoints = () => { if (!state.gpts) state.gpts = gradPoints(renderState()).map((p) => p.slice()); return state.gpts; };
  function syncPoints() {
    const box = $("gpHandles"), show = isPoints() && state.view !== "detail";
    box.hidden = !show;
    if (!show) return;
    const pts = gradPoints(renderState());
    Object.assign(box.style, { left: preview.offsetLeft + "px", top: preview.offsetTop + "px", width: preview.clientWidth + "px", height: preview.clientHeight + "px" });
    if (box.children.length !== pts.length) {
      box.replaceChildren(...pts.map((_, i) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "gp-dot"; b.dataset.i = i;
        b.addEventListener("pointerdown", (e) => {
          e.stopPropagation(); e.preventDefault();
          gpDrag = { i, x: e.clientX, y: e.clientY, moved: false };
          b.setPointerCapture(e.pointerId);
        });
        b.addEventListener("pointermove", (e) => {
          if (!gpDrag || gpDrag.i !== i) return;
          if (!gpDrag.moved && Math.hypot(e.clientX - gpDrag.x, e.clientY - gpDrag.y) < 3) return;
          if (!gpDrag.moved) { checkpoint(); ensurePoints(); gpDrag.moved = true; }
          const r = preview.getBoundingClientRect(), p = state.gpts[i];
          p[0] = +Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)).toFixed(4);
          p[1] = +Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)).toFixed(4);
          gpSel = i; drawLive();
        });
        const end = (e) => {
          if (!gpDrag || gpDrag.i !== i) return;
          const clicked = !gpDrag.moved; gpDrag = null;
          if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
          gpSel = i; renderPointList();
          if (clicked && e.type === "pointerup") { const inp = $("gp" + i); if (inp) inp.click(); } // a tap opens its colour
          else draw();
        };
        b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end);
        return b;
      }));
    }
    pts.forEach(([x, y, c], i) => {
      const b = box.children[i];
      b.style.left = x * 100 + "%"; b.style.top = y * 100 + "%"; b.style.background = c;
      b.classList.toggle("sel", i === gpSel);
      b.setAttribute("aria-label", t("gradPoint", i + 1));
    });
  }
  function renderPointList() {
    if (!isPoints()) return;
    const pts = gradPoints(renderState());
    if (gpSel >= pts.length) gpSel = pts.length - 1;
    $("gpList").replaceChildren(...pts.map(([, , c], i) => {
      const item = document.createElement("span"); item.className = "gp-item" + (i === gpSel ? " sel" : "");
      const inp = document.createElement("input"); inp.type = "color"; inp.value = c; inp.id = "gp" + i; inp.setAttribute("aria-label", t("gradPoint", i + 1));
      let marked = false;
      inp.addEventListener("input", (e) => { if (!marked) { checkpoint(); marked = true; } ensurePoints()[i][2] = e.target.value; gpSel = i; drawLive(); });
      inp.addEventListener("change", () => { marked = false; renderPointList(); draw(); });
      item.append(inp);
      if (pts.length > 2) {
        const x = document.createElement("button"); x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", t("removePoint", i + 1));
        x.addEventListener("click", () => { checkpoint(); ensurePoints().splice(i, 1); gpSel = Math.max(0, i - 1); $("gpHandles").replaceChildren(); renderPointList(); draw(); });
        item.append(x);
      }
      return item;
    }));
    $("gpAdd").disabled = pts.length >= 8;
  }
  function addPoint(x, y) {
    const pts = ensurePoints();
    if (pts.length >= 8) return;
    checkpoint();
    const cols = materialColors(renderState()), used = new Set(pts.map((p) => p[2]));
    const c = cols.map(rgbToHex).find((h) => !used.has(h)) || rgbToHex(cols[pts.length % cols.length]);
    pts.push([+x.toFixed(4), +y.toFixed(4), c]); gpSel = pts.length - 1;
    $("gpHandles").replaceChildren(); renderPointList(); draw();
  }
  $("gpAdd").addEventListener("click", () => addPoint(0.5, 0.5));
  $("gpReset").addEventListener("click", () => { checkpoint(); state.gpts = null; gpSel = 0; $("gpHandles").replaceChildren(); renderPointList(); draw(); });
  $("gmode").addEventListener("change", (e) => { checkpoint(); state.gmode = e.target.value; draw(); });
  preview.addEventListener("dblclick", (e) => {
    if (!isPoints() || state.view === "detail") return;
    const r = preview.getBoundingClientRect();
    addPoint((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  });

  preview.addEventListener("pointerup", endDrag);
  preview.addEventListener("pointercancel", endDrag);

  // ---------- UI ----------
  function tile(container, cls, name, id, label, w, h, onChange) {
    const lab = document.createElement("label"); lab.className = cls;
    const inp = document.createElement("input"); inp.type = "radio"; inp.name = name; inp.value = id; inp.id = `${name}-${id}`;
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.dataset.id = id;
    const sp = document.createElement("span"); sp.textContent = tn(id, label);
    inp.addEventListener("change", onChange);
    lab.append(inp, cv, sp); container.append(lab);
  }

  function buildUI() {
    const det = $("detected");
    det.append(t("detected"));
    const b = document.createElement("b"); b.textContent = `${detected.w} × ${detected.h} px`; det.append(b);
    det.append(` (${detected.cw}×${detected.ch} pt @${+detected.dpr.toFixed(2)}x)`);
    if (navigator.brave) {
      const n = document.createElement("span"); n.className = "hint warn";
      n.textContent = t("brave");
      det.append(document.createElement("br"), n);
    }

    const sel = $("preset");
    const groups = t("groups");
    const kind = (p) => p.id === "auto" || p.id === "custom" ? null : /^ipad/.test(p.id) ? "tablet"
      : /^(mb|imac)/.test(p.id) ? "mac" : /^(fhd|qhd|uw|4k|5k)$/.test(p.id) ? "monitor" : "phone";
    const og = {};
    PRESETS.forEach((p) => {
      const o = document.createElement("option");
      o.value = p.id;
      const pn = p.id === "custom" ? (EN ? "Custom…" : p.name) : tn(p.id, p.name);
      o.textContent = p.id === "auto" ? `${pn} — ${detected.w} × ${detected.h}` : p.w ? `${pn} — ${p.w} × ${p.h}` : pn;
      const kd = kind(p);
      if (kd) {
        if (!og[kd]) { og[kd] = document.createElement("optgroup"); og[kd].label = groups[kd]; sel.append(og[kd]); }
        og[kd].append(o);
      } else sel.append(o);
    });

    STYLES.forEach(([id, name]) => tile($("styles"), "style", "style", id, name, 120, 160, () => {
      state.style = id; syncInputs(); draw();
    }));
    PATTERNS.forEach(([id, name]) => tile($("patterns"), "pat", "pattern", id, name, 168, 168, () => { state.pattern = id; syncInputs(); draw(false); }));
    SHAPES.forEach(([id, name]) => tile($("grid-material"), "pat", "shape", id, name, 168, 168, () => { state.shape = id; syncScale(); draw(false); drawStyleCards(); }));
    ABSTRACTS.forEach(([id, name]) => tile($("grid-abstract"), "pat", "abstract", id, name, 168, 168, () => { state.abstract = id; syncInputs(); draw(false); drawStyleCards(); }));
    TYPES.forEach(([id, name]) => tile($("grid-type"), "pat", "typo", id, name, 168, 168, () => { state.typo = id; syncInputs(); draw(false); drawStyleCards(); }));
    GRADIENTS.forEach(([id, name]) => tile($("grid-gradient"), "pat", "gradient", id, name, 168, 168, () => { state.gradient = id; syncPoints(); draw(false); drawStyleCards(); }));

    const sw = $("swatches");
    SWATCHES.forEach(([name, hex]) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "swatch"; btn.style.background = hex;
      btn.title = tsw(name); btn.setAttribute("aria-label", tsw(name)); btn.dataset.hex = hex;
      btn.addEventListener("click", () => { state.base = hex; syncInputs(); draw(); });
      sw.append(btn);
    });

    const fb = $("fonts");
    TEXT_FONTS.forEach(([id, fam, wt]) => {
      const lab = document.createElement("label"); lab.className = "font-chip";
      const inp = document.createElement("input"); inp.type = "radio"; inp.name = "textFont"; inp.value = id; inp.id = "font-" + id;
      const sample = document.createElement("span"); sample.className = "sample"; sample.textContent = "Aa";
      sample.style.fontFamily = `"${fam}", sans-serif`; sample.style.fontWeight = wt;
      const nm = document.createElement("span"); nm.className = "name"; nm.textContent = t("fontNames")[id];
      inp.addEventListener("change", () => { state.textFont = id; syncInputs(); draw(false); });
      lab.append(inp, sample, nm); fb.append(lab);
    });

    const pl = $("palettes");
    PALETTES.forEach(([id, name]) => {
      const lab = document.createElement("label"); lab.className = "pal";
      const inp = document.createElement("input"); inp.type = "radio"; inp.name = "palette"; inp.value = id; inp.id = "pal-" + id;
      const strip = document.createElement("div"); strip.className = "strip"; strip.dataset.palette = id;
      const sp = document.createElement("span"); sp.textContent = tn(id, name);
      inp.addEventListener("change", () => {
        if (state.palette !== "custom") state.lastPalette = state.palette;
        state.palette = id; state.layers = Math.min(10, paletteLength(id)); syncInputs(); draw();
      });
      lab.append(inp, strip, sp); pl.append(lab);
    });
    buildCustom();
  }

  function buildCustom() {
    const box = $("customCols");
    box.replaceChildren(...state.custom.map((hex, i) => {
      const inp = document.createElement("input");
      inp.type = "color"; inp.value = hex; inp.id = "custom" + i; inp.setAttribute("aria-label", t("paletteColor", i + 1));
      inp.addEventListener("input", (e) => { state.custom[i] = e.target.value; paintStrips(); drawLive(); });
      return inp;
    }));
    $("customAdd").disabled = state.custom.length >= 10;
    $("customRemove").disabled = state.custom.length <= 2;
  }

  function paintStrips() {
    document.querySelectorAll(".pal .strip").forEach((el) => {
      const cols = materialColors(Object.assign({}, state, { palette: el.dataset.palette, layers: 0 }));
      el.replaceChildren(...cols.map((c) => { const i = document.createElement("i"); i.style.background = rgbToHex(c); return i; }));
    });
  }

  const sliders = {
    size: (v) => `${(+v).toFixed(1)} px`, dotSize: (v) => `${v}%`, contrast: (v) => `${v}%`, grad: (v) => `${v}%`,
    layers: (v) => `${v}`, grain: (v) => `${v}%`, soft: (v) => (+v === 0 ? t("sharp") : `${v}%`), relief: (v) => (+v === 0 ? t("flat") : `${v}%`),
    fluid: (v) => `${v}%`, topoWidth: (v) => `${v}%`, topoLines: (v) => `${v}%`, topoChaos: (v) => `${v}%`, topoShade: (v) => (+v === 0 ? t("plain") : `${v}%`),
    granAmt: (v) => `${v}%`, textSize: (v) => `${v}%`, textY: (v) => `${v}%`, textTrack: (v) => `${(+v - 20) * 5 / 10}%`, granSize: (v) => (+v === 0 ? t("fine") : `${v}%`),
    gsoft: (v) => `${v}%`, gwarp: (v) => (+v === 0 ? t("none") : `${v}%`), gsteps: (v) => (+v < 2 ? t("continuous") : `${v}`),
  };

  // Sliders for the current design's own settings (DESIGN_PARAMS), rebuilt when the design changes.
  let dpFor = null;
  function renderDesignParams() {
    const id = currentDesign(), list = DESIGN_PARAMS[id] || [], box = $("dpBox"), vals = state.dp[id] || {};
    box.hidden = !list.length || state.tab !== "adjust";
    if (dpFor !== id + (EN ? ":en" : "")) {
      dpFor = id + (EN ? ":en" : "");
      box.replaceChildren(...list.map(([key, es, en, opts]) => {
        if (opts) { // a choice: 0 (automatic, the seed decides) is stored as absent
          const row = document.createElement("div"), lab = document.createElement("label"), sel = document.createElement("select");
          row.className = "row"; sel.id = "dp-" + key; sel.dataset.key = key; lab.htmlFor = sel.id; lab.textContent = EN ? en : es;
          opts.forEach(([oes, oen], i) => sel.add(new Option(EN ? oen : oes, i)));
          sel.addEventListener("change", () => {
            checkpoint();
            const v = +sel.value, cur = (state.dp[id] ||= {});
            if (v) cur[key] = v; else delete cur[key];
            if (!Object.keys(cur).length) delete state.dp[id];
            $("dpReset").hidden = !state.dp[id]; draw();
          });
          row.append(lab, sel); return row;
        }
        const wrap = document.createElement("div"), lab = document.createElement("label"), out = document.createElement("output"), inp = document.createElement("input");
        wrap.className = "slider"; inp.type = "range"; inp.min = 0; inp.max = 100; inp.step = 1; inp.id = "dp-" + key; inp.dataset.key = key;
        lab.htmlFor = inp.id; lab.textContent = EN ? en : es; out.htmlFor = inp.id; out.id = inp.id + "Out";
        inp.addEventListener("input", () => {
          const v = +inp.value, cur = (state.dp[id] ||= {});
          if (v === 50) delete cur[key]; else cur[key] = v;
          if (!Object.keys(cur).length) delete state.dp[id];
          out.textContent = dpLabel(v); $("dpReset").hidden = !state.dp[id]; drawLive();
        });
        inp.addEventListener("dblclick", () => { inp.value = 50; inp.dispatchEvent(new Event("input", { bubbles: true })); });
        wrap.append(lab, out, inp); return wrap;
      }));
      const reset = document.createElement("button");
      reset.type = "button"; reset.className = "ghost small"; reset.id = "dpReset"; reset.textContent = t("resetSettings");
      reset.addEventListener("click", () => { checkpoint(); delete state.dp[id]; syncInputs(); draw(); });
      const row = document.createElement("div"); row.className = "btns"; row.append(reset); box.append(row);
    }
    box.querySelectorAll("select").forEach((sel) => { sel.value = vals[sel.dataset.key] || 0; });
    box.querySelectorAll("input[type=range]").forEach((inp) => { const v = vals[inp.dataset.key] ?? 50; inp.value = v; $(inp.id + "Out").textContent = dpLabel(v); paintRange(inp); });
    const rb = $("dpReset"); if (rb) rb.hidden = !state.dp[id];
  }
  const dpLabel = (v) => (v === 50 ? t("auto") : `${v > 50 ? "+" : "−"}${Math.abs(v - 50) * 2}%`);

  function syncInputs() {
    const d = dims(), pal = palette(Object.assign({}, state, { contrast: 100 }));
    const mat = state.style !== "pattern";
    // Tabs + per-style sections.
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === state.tab)));
    document.querySelectorAll("#panel [data-tab], #panel [data-only], #panel [data-design]").forEach((el) => {
      const okTab = !el.dataset.tab || el.dataset.tab === state.tab;
      const okStyle = !el.dataset.only || el.dataset.only.split(" ").includes(state.style);
      const okDesign = !el.dataset.design || el.dataset.design === currentDesign();
      el.hidden = !(okTab && okStyle && okDesign);
    });
    $("colorGroup").hidden = state.tab !== "color" || (mat && state.palette !== "mono");
    $("customGroup").hidden = state.tab !== "color" || !mat || state.palette !== "custom";

    $("preset").value = state.preset;
    $("customDims").hidden = state.tab !== "screen" || state.preset !== "custom";
    $("cw").value = d.w; $("ch").value = d.h;
    $("viewFull").checked = state.view !== "detail";
    $("viewDetail").checked = state.view === "detail";
    $("mock").checked = !!state.mock;
    $("themeDark").checked = state.theme === "dark";
    $("themeLight").checked = state.theme === "light";
    $("base").value = state.base;
    $("bottomAuto").checked = state.bottomAuto;
    $("bottom").disabled = state.bottomAuto;
    $("bottom").value = state.bottomAuto ? rgbToHex(pal.bottomAutoColor) : state.bottom;
    $("dotAuto").checked = state.dotAuto;
    $("dot").disabled = state.dotAuto;
    $("dot").value = state.dotAuto ? rgbToHex(pal.dot) : state.dot;
    document.querySelectorAll(".swatch").forEach((s) => s.setAttribute("aria-pressed", String(s.dataset.hex === state.base)));
    const check = (id) => { const el = $(id); if (el) el.checked = true; };
    check("style-" + state.style); check("pattern-" + state.pattern); check("shape-" + state.shape);
    check("abstract-" + state.abstract); check("gradient-" + state.gradient); check("pal-" + state.palette);
    $("gmode").value = state.gmode; renderPointList(); syncPoints();
    renderDesignParams();
    Object.keys(sliders).forEach((k) => { if (k !== "size") { $(k).value = state[k]; $(k + "Out").textContent = sliders[k](state[k]); } });
    syncScale();
    $("seedOut").textContent = t("variation", state.seed);
    $("newShape3").title = state.style === "pattern" ? t("otherTitle") : t("varyTitle");
    const f = fmt();
    $("fmtPng").checked = f.ext === "png"; $("fmtWebp").checked = f.ext === "webp";
    $("fmtWebp").disabled = !WEBP;
    $("formatHint").textContent = !WEBP ? t("webpNo") : f.ext === "webp" ? t("fmtWebp") : t("fmtPng");
    $("saveLabel").textContent = t("saveAs", f.label);
    if (document.activeElement !== $("text")) $("text").value = state.text;
    const fc = $("font-" + state.textFont); if (fc) fc.checked = true;
    const ac = $("align" + state.textAlign[0].toUpperCase() + state.textAlign.slice(1)); if (ac) ac.checked = true;
    $("textUpper").checked = state.textUpper; $("textBox").checked = textPlateOn(state);
    $("edgeSkip").checked = state.textEdge !== "round"; $("edgeRound").checked = state.textEdge === "round";
    if (!textPlateOn(state) || state.style === "type") { $("textEdgeRow").hidden = true; $("textBoxHint").hidden = true; }
    $("textBoxRow").hidden = state.style === "type";
    $("textBoxHint").textContent = state.textEdge === "round" ? t("edgeRound") : t("edgeSkip");
    $("textColorAuto").checked = state.textColorAuto; $("textColor").disabled = state.textColorAuto; $("textColor").value = state.textColor;
    $("shareLabel").textContent = canShareFiles ? t("shareBtn") : t("copyBtn");
    document.querySelectorAll(".tabs button").forEach((b) => { b.tabIndex = b.dataset.tab === state.tab ? 0 : -1; });
    $("panel").setAttribute("aria-labelledby", "tab-" + state.tab);
    paintStrips();
    document.querySelectorAll("#panel input[type=range]").forEach(paintRange);
  }
  // Filled part of a slider track (WebKit has no ::range-progress).
  function paintRange(el) {
    const span = el.max - el.min;
    el.style.setProperty("--p", (span > 0 ? (el.value - el.min) / span * 100 : 0) + "%");
  }

  function syncScale() {
    const el = $("size"), d = dims();
    $("menubarRow").hidden = state.tab !== "adjust" || !isGrid() || d.w <= d.h;
    $("solidRow").hidden = state.tab !== "adjust" || !isGrid();
    $("solidColorRow").hidden = $("solidFxRow").hidden = $("solidRow").hidden || !state.solidRows;
    $("solidFade").checked = state.solidFade; $("solidGrad").checked = state.solidGrad;
    $("solidAuto").checked = state.solidAuto;
    $("solidColor").disabled = state.solidAuto;
    $("solidColor").value = state.solidAuto ? rgbToHex(materialColors(state)[0]) : state.solidColor;
    $("menubar").checked = state.menubar;
    $("menubarPx").hidden = !state.menubar;
    $("menubarPx").placeholder = String(autoMenuPx());
    if (document.activeElement !== $("menubarPx")) $("menubarPx").value = state.menuPx > 0 ? state.menuPx : "";
    $("menubarHint").textContent = state.menubar ? (state.menuPx > 0 ? t("menuManual") : t("menuAuto")) : "";
    if (isGrid()) {
      const opts = tileOptions(), idx = snapTiles(opts);
      el.min = 0; el.max = opts.length - 1; el.step = 1; el.value = idx;
      $("sizeOut").textContent = opts[idx].label;
      // Rows run down the screen: the long side in portrait, the short side in landscape.
      const o = opts[idx], rows = d.w <= d.h - bandPx() ? o.m : o.n, max = Math.max(0, rows - 1);
      state.solidRows = Math.min(state.solidRows, max);
      const sl = $("solidRows"); sl.max = max; sl.value = state.solidRows;
      $("solidRowsOut").textContent = t("solidRows", state.solidRows, rows);
    } else {
      el.min = 8; el.max = 80; el.step = 0.1; el.value = state.size;
      $("sizeOut").textContent = sliders.size(state.size);
    }
    paintRange(el); paintRange($("solidRows"));
  }

  function setTab(tab) { state.tab = tab; $("panel").scrollTop = 0; syncInputs(); renderFavs(); draw(false); }

  function wire() {
    const tabs = [...document.querySelectorAll(".tabs button")];
    tabs.forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
    document.querySelector(".tabs").addEventListener("keydown", (e) => {
      const i = tabs.findIndex((b) => b.dataset.tab === state.tab);
      const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      const b = tabs[(j + tabs.length) % tabs.length];
      setTab(b.dataset.tab); b.focus();
    });
    $("panel").addEventListener("input", (e) => { if (e.target.type === "range") paintRange(e.target); });
    $("expand").addEventListener("click", () => {
      bigPreview = !bigPreview;
      $("expand").setAttribute("aria-pressed", String(bigPreview));
      $("expand").setAttribute("aria-label", bigPreview ? t("shrink") : t("enlarge"));
      draw(false);
    });
    PHONE_MQ.addEventListener && PHONE_MQ.addEventListener("change", () => draw(false));
    $("undo").addEventListener("click", undo);
    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) && undoStack.length) {
        e.preventDefault(); undo();
      }
    });
    $("preset").addEventListener("change", (e) => {
      const d = dims();
      if (e.target.value === "custom") { state.cw = d.w; state.ch = d.h; }
      state.preset = e.target.value; state.rotated = false; syncInputs(); draw(false);
    });
    ["cw", "ch"].forEach((id) => $(id).addEventListener("input", (e) => {
      const v = parseInt(e.target.value, 10);
      if (v >= 200 && v <= MAX_SIDE) { state[id] = v; syncScale(); draw(false); }
    }));
    $("rotate").addEventListener("click", () => {
      if (state.preset === "custom") [state.cw, state.ch] = [state.ch, state.cw];
      else state.rotated = !state.rotated;
      syncInputs(); draw(false);
    });
    document.querySelectorAll('input[name="view"]').forEach((r) => r.addEventListener("change", (e) => { state.view = e.target.value; draw(false); }));
    $("solidRows").addEventListener("input", (e) => { state.solidRows = +e.target.value; syncScale(); drawLive(false); });
    $("solidAuto").addEventListener("change", (e) => {
      if (!e.target.checked) state.solidColor = rgbToHex(materialColors(state)[0]);
      state.solidAuto = e.target.checked; syncScale(); draw();
    });
    for (const id of ["solidFade", "solidGrad"]) $(id).addEventListener("change", (e) => { state[id] = e.target.checked; draw(false); });
    $("solidColor").addEventListener("input", (e) => { state.solidColor = e.target.value; drawLive(false); });
    $("menubar").addEventListener("change", (e) => { state.menubar = e.target.checked; syncScale(); draw(false); });
    $("menubarPx").addEventListener("input", (e) => {
      const v = parseInt(e.target.value, 10);
      state.menuPx = v > 0 && v <= 400 ? v : 0; syncScale(); draw(false);
    });
    $("mock").addEventListener("change", (e) => { state.mock = e.target.checked; updateClock(); draw(false); });
    document.querySelectorAll('input[name="theme"]').forEach((r) => r.addEventListener("change", (e) => { state.theme = e.target.value; syncInputs(); draw(); }));
    $("text").addEventListener("input", (e) => { state.text = e.target.value.slice(0, 240); drawLive(false); });
    document.querySelectorAll('input[name="textAlign"]').forEach((r) => r.addEventListener("change", (e) => { state.textAlign = e.target.value; draw(false); }));
    $("textUpper").addEventListener("change", (e) => { state.textUpper = e.target.checked; draw(false); });
    $("textBox").addEventListener("change", (e) => { state.textBox = e.target.checked; syncInputs(); draw(false); });
    document.querySelectorAll('input[name="textEdge"]').forEach((r) => r.addEventListener("change", (e) => { state.textEdge = e.target.value; syncInputs(); draw(false); }));
    $("textColorAuto").addEventListener("change", (e) => {
      if (!e.target.checked) state.textColor = state.theme === "light" ? "#1a1a1a" : "#ffffff";
      state.textColorAuto = e.target.checked; syncInputs(); draw(false);
    });
    $("textColor").addEventListener("input", (e) => { state.textColor = e.target.value; drawLive(false); });
    $("base").addEventListener("input", (e) => { state.base = e.target.value; syncInputs(); drawLive(); });
    $("bottomAuto").addEventListener("change", (e) => {
      if (!e.target.checked) state.bottom = rgbToHex(palette(state).bottomAutoColor);
      state.bottomAuto = e.target.checked; syncInputs(); draw();
    });
    $("bottom").addEventListener("input", (e) => { state.bottom = e.target.value; drawLive(false); });
    $("dotAuto").addEventListener("change", (e) => {
      if (!e.target.checked) state.dot = rgbToHex(palette(Object.assign({}, state, { contrast: 100 })).dot);
      state.dotAuto = e.target.checked; syncInputs(); draw();
    });
    $("dot").addEventListener("input", (e) => { state.dot = e.target.value; drawLive(); });
    $("size").addEventListener("input", (e) => {
      if (isGrid()) { const o = tileOptions()[+e.target.value]; if (o) { state.tiles = o.n; state.tilesCut = o.cut; $("sizeOut").textContent = o.label; } }
      else { state.size = +e.target.value; $("sizeOut").textContent = sliders.size(state.size); }
      drawLive();
    });
    Object.keys(sliders).filter((k) => k !== "size").forEach((k) => $(k).addEventListener("input", (e) => {
      state[k] = +e.target.value; $(k + "Out").textContent = sliders[k](state[k]);
      drawLive(k !== "grad" && k !== "grain");
    }));
    const vary = () => {
      checkpoint();
      if (state.style === "pattern") {
        const pick = (l) => l[Math.floor(Math.random() * l.length)];
        state.pattern = pick(PATTERNS)[0]; state.base = pick(SWATCHES)[1]; syncInputs(); draw();
        setStatus(tn(state.pattern, PATTERNS.find(([x]) => x === state.pattern)[1]), { undo: true }); return;
      }
      state.seed = (state.seed * 31 + 7) % 100003; syncInputs(); draw();
      setStatus(t("variation", state.seed), { undo: true });
    };
    $("newShape3").addEventListener("click", vary);
    $("customAdd").addEventListener("click", () => {
      const last = hexToRgb(state.custom[state.custom.length - 1]);
      state.custom.push(rgbToHex(mix(last, [255, 255, 255], 0.35)));
      state.layers = Math.min(10, state.custom.length); buildCustom(); syncInputs(); draw();
    });
    $("customRemove").addEventListener("click", () => {
      state.custom.pop(); state.layers = Math.min(10, Math.max(3, state.custom.length)); buildCustom(); syncInputs(); draw();
    });
    $("customFrom").addEventListener("click", () => {
      const src = materialColors(Object.assign({}, state, { palette: state.lastPalette || "costa", layers: 0, theme: "dark" }));
      state.custom = src.slice(0, 10).map(rgbToHex); state.layers = Math.min(10, state.custom.length);
      buildCustom(); syncInputs(); draw();
    });
    $("reset").addEventListener("click", () => {
      checkpoint();
      Object.assign(state, ORIGINAL, { style: "pattern" }); syncInputs(); draw();
      setStatus(t("restored"), { undo: true });
    });
    $("random").addEventListener("click", randomize);
    $("save").addEventListener("click", save);
    $("saveDynamic").addEventListener("click", saveDynamic);
    // Only offered where it's useful (a desktop) and possible (an HEVC encoder).
    $("savePair").addEventListener("click", savePair);
    $("pairRow").hidden = !isTouch;
    if (!isTouch) heicSupported(3840, 2160).then((ok) => { $("dynRow").hidden = !ok; });
    $("favAdd").addEventListener("click", addFav);
    document.querySelectorAll('input[name="format"]').forEach((r) => r.addEventListener("change", (e) => { state.format = e.target.value; syncInputs(); persist(); }));
    $("share").addEventListener("click", share);
    $("sheetClose").addEventListener("click", closeSheet);
    $("sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });
    $("panel").addEventListener("submit", (e) => e.preventDefault());
    if ("ResizeObserver" in window) new ResizeObserver(() => draw(false)).observe(document.querySelector(".stage"));
    else window.addEventListener("resize", () => draw(false));
    window.addEventListener("hashchange", () => { const h = readHash(); if (h) { Object.assign(state, UNMOVED, h); sanitize(); syncInputs(); draw(); } });
    setInterval(() => { if (state.mock) updateClock(); }, 20000);
  }

  function randomize() {
    checkpoint();
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const style = pick(["pattern", "material", "material", "abstract", "abstract", "gradient", "gradient", "type"]);
    const pal = pick(PALETTES.filter(([id]) => id !== "custom"))[0];
    Object.assign(state, {
      style, theme: Math.random() < 0.75 ? "dark" : "light", seed: Math.floor(Math.random() * 100000),
      base: pick(SWATCHES)[1], pattern: pick(PATTERNS)[0], shape: pick(SHAPES)[0], abstract: pick(ABSTRACTS)[0], gradient: pick(GRADIENTS)[0], typo: pick(TYPES)[0],
      palette: pal, layers: Math.min(10, paletteLength(pal)), bottomAuto: true, dotAuto: true, tiles: 0, tilesCut: false,
      size: style === "pattern" ? Math.round(14 + Math.random() * 26) : Math.round(15 + Math.random() * 15),
      dotSize: Math.round(25 + Math.random() * 30), contrast: Math.round(60 + Math.random() * 40),
      relief: Math.random() < 0.35 ? Math.round(40 + Math.random() * 50) : 0, panX: 0, panY: 0,
    });
    syncInputs(); draw();
    setStatus(t("randomized"), { undo: true });
  }

  // ---------- status toast & undo ----------
  // Messages show in a toast over the action bar. Destructive changes (vary, surprise, restore,
  // open favourite) push the previous design so the toast can offer "Undo" (also Ctrl/Cmd+Z).
  const undoStack = [];
  const checkpoint = () => { undoStack.push(designState()); if (undoStack.length > 30) undoStack.shift(); };
  function undo() {
    const prev = undoStack.pop();
    if (!prev) return;
    Object.assign(state, prev); sanitize(); syncInputs(); draw();
    setStatus(t("undone"), { undo: undoStack.length > 0 });
  }
  let toastTimer = 0;
  function setStatus(msg, { ms = 3500, undo: canUndo = false } = {}) {
    $("status").textContent = msg;
    $("undo").hidden = !canUndo;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => $("toast").classList.remove("show"), canUndo ? Math.max(ms, 6000) : ms);
  }

  // ---------- favourites & links ----------
  function loadFavs() { try { const f = JSON.parse(localStorage.getItem("tapiz-favs") || "[]"); return Array.isArray(f) ? f : []; } catch (e) { return []; } }
  function storeFavs(f) { try { localStorage.setItem("tapiz-favs", JSON.stringify(f)); return true; } catch (e) { return false; } }

  function addFav() {
    const cv = document.createElement("canvas"); cv.width = 120; cv.height = 160;
    render(cv, state, { W: 1080, H: 1440, k: 120 / 1080, grainScale: 0.4 });
    const favs = loadFavs();
    favs.unshift({ s: designState(), t: cv.toDataURL("image/jpeg", 0.82) });
    if (storeFavs(favs.slice(0, 30))) { renderFavs(); setStatus(t("favSaved")); }
    else setStatus(t("favFail"));
  }

  function renderFavs() {
    const favs = loadFavs(), box = $("favs");
    $("favEmpty").hidden = state.tab !== "fav" || favs.length > 0;
    box.replaceChildren(...favs.map((f, i) => {
      const wrap = document.createElement("div"); wrap.className = "fav";
      const open = document.createElement("button"); open.type = "button"; open.className = "open"; open.setAttribute("aria-label", t("favOpen", i + 1));
      const img = document.createElement("img"); img.src = typeof f.t === "string" && f.t.startsWith("data:image/") ? f.t : ""; img.alt = "";
      open.append(img);
      open.addEventListener("click", () => { checkpoint(); Object.assign(state, UNMOVED, f.s); sanitize(); syncInputs(); draw(); setStatus(t("favApplied"), { undo: true }); });
      const del = document.createElement("button"); del.type = "button"; del.className = "del"; del.textContent = "×"; del.setAttribute("aria-label", t("favDel", i + 1));
      del.addEventListener("click", () => { const all = loadFavs(); all.splice(i, 1); storeFavs(all); renderFavs(); });
      wrap.append(open, del); return wrap;
    }));
  }

  function encode(obj) { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function readHash() {
    const m = /^#d=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return null;
    try {
      const raw = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
      return raw && typeof raw === "object" ? Object.fromEntries(DESIGN_KEYS.filter((k) => k in raw).map((k) => [k, raw[k]])) : null;
    } catch (e) { return null; }
  }
  // Share: where the system share sheet takes files, it gets the wallpaper (in the chosen format)
  // plus the design link; elsewhere the link is copied. Link previews can't show the design
  // itself: crawlers never see the #d=… part of the URL.
  async function copyLink(url) {
    try { await navigator.clipboard.writeText(url); setStatus(t("linkCopied")); }
    catch (e) { setStatus(t("linkManual")); }
  }
  async function share() {
    const url = location.origin + location.pathname + "#d=" + encode(designState());
    history.replaceState(null, "", url);
    if (!canShareFiles) return copyLink(url);
    const btn = $("share"), { w, h } = dims();
    btn.disabled = true; $("busy").hidden = false; setStatus(t("generating", w, h), { ms: 0 });
    await new Promise((r) => setTimeout(r, 40));
    try {
      const { blob, filename, f } = await exportImage();
      const data = { files: [new File([blob], filename, { type: f.mime })], title: "Tapiz", url };
      if (!navigator.canShare(data)) return await copyLink(url);
      try { await navigator.share(data); setStatus(t("sharedLink")); }
      catch (err) {
        if (err && err.name === "AbortError") { setStatus(t("cancelled")); return; }
        await copyLink(url); openSheet(blob); // share sheet refused (e.g. activation expired): link copied + image to save
      }
    } catch (e) {
      setStatus(t("failed"), { ms: 6000 });
    } finally { btn.disabled = false; $("busy").hidden = true; }
  }

  // ---------- export ----------
  let sheetUrl = null;
  const isTouch = (navigator.maxTouchPoints || 0) > 0 && matchMedia("(pointer: coarse)").matches;
  // WebP export needs canvas WebP encoding: Chrome, Edge and Firefox have it; Safari (and so every
  // iPhone/iPad browser) silently returns PNG instead, so the option is disabled there.
  const WEBP = (() => { try { const c = document.createElement("canvas"); c.width = c.height = 2; return c.toDataURL("image/webp").startsWith("data:image/webp"); } catch (e) { return false; } })();
  const FORMATS = { png: { mime: "image/png", ext: "png", label: "PNG" }, webp: { mime: "image/webp", ext: "webp", label: "WebP", q: 0.95 } };
  function fmt() { return FORMATS[state.format === "webp" && WEBP ? "webp" : "png"]; }
  const toBlobAs = (cv, f) => new Promise((res, rej) => cv.toBlob((b) => (b && b.type === f.mime ? res(b) : rej(new Error("toBlob"))), f.mime, f.q));
  const canShareFiles = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(["x"], "t.png", { type: "image/png" })] })); } catch (e) { return false; } })();
  const designTag = () => state.style === "pattern" ? state.pattern : `${currentDesign()}-${state.palette}`;
  // Full-resolution render of the current design (optionally in the other theme) in the chosen format.
  async function exportImage(theme = state.theme) {
    await fontReady();
    const { w, h } = dims(), f = fmt();
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    render(cv, Object.assign(renderState(), { theme }), { W: w, H: h });
    const blob = await toBlobAs(cv, f);
    return { blob, f, filename: `tapiz-${designTag()}-${theme === "dark" ? t("dark") : t("light")}-${w}x${h}.${f.ext}` };
  }

  async function save() {
    const btn = $("save");
    const { w, h } = dims();
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); $("busy").hidden = false; setStatus(t("generating", w, h), { ms: 0 });
    await new Promise((r) => setTimeout(r, 40));
    try {
      const { blob, filename, f } = await exportImage();
      if (isTouch && navigator.canShare) {
        const file = new File([blob], filename, { type: f.mime });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file] });
            setStatus(t("shared"));
            return;
          } catch (err) {
            if (err && err.name === "AbortError") { setStatus(t("cancelled")); return; }
          }
        }
        openSheet(blob);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setStatus(t("downloaded", filename));
    } catch (e) {
      setStatus(t("failed"), { ms: 6000 });
    } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); $("busy").hidden = true; }
  }

  // Dynamic HEIC: the same design rendered light and dark, for macOS to switch with the appearance.
  async function saveDynamic() {
    const btn = $("saveDynamic");
    const { w, h } = dims();
    btn.disabled = true; $("busy").hidden = false; setStatus(t("dynGenerating", w, h), { ms: 0 });
    await new Promise((r) => setTimeout(r, 40));
    try {
      await fontReady();
      const shot = (theme) => {
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        render(cv, Object.assign(renderState(), { theme }), { W: w, H: h }); return cv;
      };
      const blob = await makeDynamicHeic(shot("light"), shot("dark"));
      const tag = designTag();
      const filename = `tapiz-${tag}-${EN ? "dynamic" : "dinamico"}-${w}x${h}.heic`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setStatus(t("dynDone", filename), { ms: 9000 });
    } catch (e) {
      setStatus(t("dynFail"), { ms: 6000 });
    } finally { btn.disabled = false; $("busy").hidden = true; }
  }

  // Light + dark versions of the same design (PNG or WebP): shared together on phones (one "Save 2 images"), downloaded elsewhere.
  async function savePair() {
    const btn = $("savePair");
    const { w, h } = dims();
    btn.disabled = true; $("busy").hidden = false; setStatus(t("pairGenerating", w, h), { ms: 0 });
    await new Promise((r) => setTimeout(r, 40));
    try {
      const files = [];
      for (const theme of ["light", "dark"]) {
        const { blob, filename, f } = await exportImage(theme);
        files.push(new File([blob], filename, { type: f.mime }));
      }
      if (navigator.canShare && navigator.canShare({ files })) {
        try { await navigator.share({ files }); setStatus(t("shared")); return; }
        catch (err) { if (err && err.name === "AbortError") { setStatus(t("cancelled")); return; } }
      }
      for (const f of files) {
        const url = URL.createObjectURL(f), a = document.createElement("a");
        a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      setStatus(t("pairDone"));
    } catch (e) {
      setStatus(t("failed"));
    } finally { btn.disabled = false; $("busy").hidden = true; }
  }

  function openSheet(blob) {
    if (sheetUrl) URL.revokeObjectURL(sheetUrl);
    sheetUrl = URL.createObjectURL(blob);
    $("sheetImg").src = sheetUrl;
    $("sheet").hidden = false;
    setStatus(t("sheetReady"), { ms: 5000 });
    $("sheetClose").focus();
  }
  function closeSheet() { $("sheet").hidden = true; }

  translatePage();
  buildUI();
  syncInputs();
  renderFavs();
  wire();
  updateClock();
  draw();
  if (fromHash) setStatus(t("fromLink"));
})();
