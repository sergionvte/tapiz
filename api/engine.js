"use strict";
// Runs Tapiz's own renderer (js/data.js, noise.js, render.js, art.js) in Node, on @napi-rs/canvas.
// The browser files are loaded unchanged, so the API always draws exactly what the web app draws.
// They are joined into one function body (sharing scope, like <script> tags) rather than run in a
// vm context: global lookups through a vm context made the per-pixel styles ~8× slower.
const fs = require("fs");
const path = require("path");
const { createCanvas } = require("@napi-rs/canvas");

const ROOT = path.join(__dirname, "..");
const SOURCE = ["js/data.js", "js/noise.js", "js/render.js", "js/art.js"]
  .map((f) => `// ---- ${f} ----\n` + fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n;\n");
const T = new Function(`${SOURCE}
return { PRESETS, PATTERNS, SHAPES, ABSTRACTS, GRADIENTS, DESIGNS, PALETTES, STYLES, ORIGINAL, DEFAULT_CUSTOM, MAX_SIDE, render };`)();

// Same defaults as the app (js/app.js) and tools/packs/render.html.
const BASE_STATE = Object.assign({
  style: "pattern", shape: "bauhaus", abstract: "liquido", gradient: "malla", palette: "costa", layers: 10, seed: 7,
  custom: T.DEFAULT_CUSTOM.slice(), menubar: false, band: 0, topoWidth: 40, topoLines: 50, topoShade: 70, topoChaos: 40, fluid: 50,
  solidRows: 0, solidAuto: true, solidColor: "#1b1f3b", solidFade: false, solidGrad: false, tiles: 0, tilesCut: false,
}, T.ORIGINAL);

// Numeric settings and their ranges, read from the app's own sliders so they never drift apart.
const RANGES = {};
for (const m of fs.readFileSync(path.join(ROOT, "index.html"), "utf8").matchAll(/<input type="range" id="([a-zA-Z]+)" min="([\d.]+)" max="([\d.]+)"/g)) {
  RANGES[m[1]] = [+m[2], +m[3]];
}
RANGES.solidRows = [0, 200]; // the app limits it per screen; the renderer clamps it to the grid
RANGES.tiles = [0, 40];
RANGES.menuPx = [0, 400];
const BOOLS = ["bottomAuto", "dotAuto", "menubar", "tilesCut", "solidAuto", "solidFade", "solidGrad"];
const COLORS = ["base", "bottom", "dot", "solidColor"];
const DESIGN_KEY = { pattern: "pattern", material: "shape", abstract: "abstract", gradient: "gradient" };
const LISTS = { pattern: T.PATTERNS, material: T.SHAPES, abstract: T.ABSTRACTS, gradient: T.GRADIENTS };
const MAX_PIXELS = 26e6; // ~ 6K; keeps memory in check on a small server

const ids = (list) => list.map(([id]) => id);
const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];
class BadRequest extends Error {}

// The app's "Copiar enlace" link carries the design as base64url JSON after #d=.
function decodeLink(s) {
  const m = /(?:#d=|^)([A-Za-z0-9_-]{8,})$/.exec(String(s).trim());
  if (!m) throw new BadRequest("d: no es un enlace de diseño de Tapiz");
  try { return JSON.parse(Buffer.from(m[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")); }
  catch (e) { throw new BadRequest("d: enlace de diseño dañado"); }
}

function daySeed(tz) {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return +d.replace(/-/g, "") % 100000;
}

// Turns query parameters into a full renderer state plus output size. Unknown values are refused
// with a clear message instead of silently falling back, so a typo in a Shortcut is easy to spot.
function resolve(q) {
  const rnd = Math.random;
  const st = Object.assign({}, BASE_STATE);
  if (q.d) {
    const raw = decodeLink(q.d);
    for (const k of Object.keys(raw)) if (k in BASE_STATE || k === "tiles" || k === "menuPx") st[k] = raw[k];
  }

  // Style and design. "design" alone is enough: its style is looked up.
  let style = q.style;
  if (style === "random") style = pick(ids(T.STYLES), rnd);
  if (q.design && q.design !== "random" && !style) {
    style = Object.keys(LISTS).find((s) => ids(LISTS[s]).includes(q.design));
    if (!style) throw new BadRequest(`design: "${q.design}" no existe (mira /options)`);
  }
  if (style) {
    if (!LISTS[style]) throw new BadRequest(`style: usa ${ids(T.STYLES).join(", ")} o random`);
    st.style = style;
  }
  if (q.design) {
    const list = ids(LISTS[st.style]);
    const d = q.design === "random" ? pick(list, rnd) : q.design;
    if (!list.includes(d)) throw new BadRequest(`design: "${d}" no es un diseño de ${st.style} (mira /options)`);
    st[DESIGN_KEY[st.style]] = d;
  } else if (style && q.style === "random") {
    st[DESIGN_KEY[st.style]] = pick(ids(LISTS[st.style]), rnd);
  }

  if (q.palette) {
    const list = ids(T.PALETTES).filter((p) => p !== "custom");
    const p = q.palette === "random" ? pick(list.filter((x) => x !== "mono"), rnd) : q.palette;
    if (!list.includes(p)) throw new BadRequest(`palette: "${p}" no existe (mira /options)`);
    st.palette = p;
  }
  if (q.colors) { // custom palette: colors=1b1f3b,53489a,e85d75
    const c = String(q.colors).split(",").map((x) => "#" + x.replace(/^#/, "").toLowerCase());
    if (c.length < 2 || c.length > 10 || !c.every((x) => /^#[0-9a-f]{6}$/.test(x))) throw new BadRequest("colors: de 2 a 10 colores hex separados por comas");
    st.custom = c; st.palette = "custom";
  }
  if (q.theme) {
    const t = q.theme === "random" ? pick(["dark", "light"], rnd) : q.theme;
    if (t !== "dark" && t !== "light") throw new BadRequest("theme: dark, light o random");
    st.theme = t;
  }

  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    if (q[k] === undefined) continue;
    const v = Number(q[k]);
    if (!Number.isFinite(v)) throw new BadRequest(`${k}: tiene que ser un número entre ${lo} y ${hi}`);
    st[k] = Math.max(lo, Math.min(hi, v));
  }
  for (const k of BOOLS) if (q[k] !== undefined) st[k] = /^(1|true|si|sí|yes|on)$/i.test(q[k]);
  for (const k of COLORS) if (q[k] !== undefined) {
    const c = "#" + String(q[k]).replace(/^#/, "").toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(c)) throw new BadRequest(`${k}: color hex de 6 dígitos`);
    st[k] = c;
    if (k === "bottom") st.bottomAuto = false;
    if (k === "dot") st.dotAuto = false;
    if (k === "solidColor") st.solidAuto = false;
  }

  // Seed: a new wallpaper on every call by default; "daily" changes once a day; a number repeats one.
  const seed = q.seed ?? (q.d ? undefined : "random");
  if (seed === "random") st.seed = Math.floor(rnd() * 100000);
  else if (seed === "daily") st.seed = daySeed(q.tz);
  else if (seed !== undefined) {
    if (!/^\d{1,6}$/.test(seed)) throw new BadRequest("seed: un número, random o daily");
    st.seed = +seed;
  }

  // Size: a device preset or explicit w/h.
  let w = +q.w, h = +q.h, preset = null;
  if (q.device) {
    preset = T.PRESETS.find((p) => p.id === q.device && p.w);
    if (!preset) throw new BadRequest(`device: "${q.device}" no existe (mira /options)`);
    w = preset.w; h = preset.h;
  }
  if (!q.device && (q.w === undefined || q.h === undefined)) { preset = T.PRESETS.find((p) => p.id === "ip16pm"); w = preset.w; h = preset.h; }
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 200 || h < 200 || w > T.MAX_SIDE || h > T.MAX_SIDE) {
    throw new BadRequest(`w y h: enteros entre 200 y ${T.MAX_SIDE}`);
  }
  if (w * h > MAX_PIXELS) throw new BadRequest(`w×h: como máximo ${MAX_PIXELS / 1e6} megapíxeles`);
  if (/^(1|true|landscape)$/i.test(q.rotate || "")) [w, h] = [h, w];
  // Menu-bar strip for grid designs on landscape screens, as in the app.
  st.band = st.menubar && w > h ? (st.menuPx > 0 ? st.menuPx : (preset && preset.menu) || Math.round(h * 0.034)) : 0;
  return { st, w, h };
}

function renderImage(st, w, h, format = "png", quality = 92) {
  const cv = createCanvas(w, h);
  T.render(cv, st, { W: w, H: h });
  return format === "jpg" ? cv.toBuffer("image/jpeg", Math.max(50, Math.min(100, quality))) : cv.toBuffer("image/png");
}

const options = () => ({
  styles: ids(T.STYLES),
  designs: Object.fromEntries(Object.entries(LISTS).map(([s, l]) => [s, ids(l)])),
  palettes: ids(T.PALETTES).filter((p) => p !== "custom"),
  devices: T.PRESETS.filter((p) => p.w).map((p) => ({ id: p.id, name: p.name, w: p.w, h: p.h })),
  themes: ["dark", "light", "random"],
  numbers: RANGES, booleans: BOOLS, colors: COLORS,
});

module.exports = { resolve, renderImage, options, BadRequest, DESIGN_KEY };
