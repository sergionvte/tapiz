// Store images for each pack, from the finished JPEGs in the stage folder.
// Usage (repo served on :8765): node tools/packs/covers.js <stageDir> <outDir> <fontsDir> [packId ...]
//   cover.png      1280×720 @2x  — Gumroad cover
//   thumb.png       600×600 @2x  — Gumroad thumbnail
//   phones.png     1280×720 @2x  — every design on phone
//   desktops.png   1280×720 @2x  — every design on desktop
//   pairs.png      1280×720 @2x  — dark/light pairs (packs with both themes)
// fontsDir holds the @fontsource packages for Space Grotesk and Instrument Sans (npm pack).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "packs.json"), "utf8"));
const [stage, outDir, fontsDir, ...only] = process.argv.slice(2);
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const font = (pkg, w) => "data:font/woff2;base64," + fs.readFileSync(path.join(fontsDir, pkg, "files", `${pkg.replace(/^fontsource-|-\d.*$/g, "")}-latin-${w}-normal.woff2`)).toString("base64");

function fontsCss() {
  const sg = fs.readdirSync(fontsDir).find((d) => d.startsWith("fontsource-space-grotesk"));
  const is = fs.readdirSync(fontsDir).find((d) => d.startsWith("fontsource-instrument-sans"));
  const f = (pkg, fam, w) => `@font-face{font-family:"${fam}";font-weight:${w};src:url(${font(pkg, w)}) format("woff2")}`;
  return [f(sg, "Space Grotesk", 700), f(is, "Instrument Sans", 400), f(is, "Instrument Sans", 500), f(is, "Instrument Sans", 600)].join("");
}

const BASE_CSS = `*{box-sizing:border-box}html,body{margin:0}
body{width:1280px;height:720px;overflow:hidden;position:relative;font-family:"Instrument Sans",sans-serif;color:#ecedf5;background:#0b0c14}
.bg{position:absolute;inset:-60px;background-size:cover;background-position:center;filter:blur(50px) saturate(1.2);opacity:.55}
.shade{position:absolute;inset:0;background:radial-gradient(120% 90% at 30% 50%,rgba(11,12,20,.15),rgba(11,12,20,.85))}
.phone{position:absolute;background:#05060a;padding:7px;border-radius:44px;box-shadow:0 40px 80px -20px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.08)}
.phone img{display:block;width:100%;border-radius:37px}
.phone::after{content:"";position:absolute;top:16px;left:50%;width:31%;height:20px;margin-left:-15.5%;border-radius:12px;background:#05060a}
.laptop{position:absolute}
.laptop .scr{background:#05060a;padding:9px 9px 12px;border-radius:18px 18px 4px 4px;box-shadow:0 0 0 1px rgba(255,255,255,.08)}
.laptop .scr img{display:block;width:100%;border-radius:8px}
.laptop .base{height:16px;margin:0 -7%;background:linear-gradient(#3a3d4a,#1b1d26);border-radius:0 0 18px 18px;box-shadow:0 30px 60px -10px rgba(0,0,0,.7)}
.mark{display:inline-grid;grid-template-columns:repeat(2,12px);gap:3px;vertical-align:middle;margin-right:10px}
.mark i{width:12px;height:12px;background:#8f93ff;border-radius:4px}.mark i:nth-child(2),.mark i:nth-child(3){border-radius:50%;opacity:.55}
.brand{font:600 15px "Instrument Sans";letter-spacing:.18em;text-transform:uppercase;color:#c9cbe0;display:flex;align-items:center}
h1{font:700 84px/0.95 "Space Grotesk";letter-spacing:-.03em;margin:18px 0 14px}
.sub{font:500 22px/1.35 "Instrument Sans";color:#d5d7e8;margin:0 0 26px}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chips span{font:600 14px "Instrument Sans";padding:8px 13px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14)}`;

function img(pack, folder, d, theme) {
  return `/${stage}/Tapiz ${pack.title}/${folder}/${slug(pack.title)}-${slug(d.name)}-${theme}.jpg`;
}

function coverHtml(pack) {
  const ds = pack.designs, both = pack.themes.length > 1;
  const p1 = img(pack, "Phone", ds[0], "dark"), p2 = both ? img(pack, "Phone", ds[0], "light") : img(pack, "Phone", ds[1], "dark");
  const desk = img(pack, "MacBook 16x10", ds[2] || ds[0], "dark");
  return `<div class="bg" style="background-image:url('${desk}')"></div><div class="shade"></div>
  <div class="laptop" style="left:40px;top:150px;width:560px"><div class="scr"><img src="${desk}"></div><div class="base"></div></div>
  <div class="phone" style="left:470px;top:130px;width:200px"><img src="${p1}"></div>
  <div class="phone" style="left:560px;top:210px;width:200px;transform:rotate(6deg)"><img src="${p2}"></div>
  <div style="position:absolute;left:820px;top:0;bottom:0;width:420px;display:flex;flex-direction:column;justify-content:center">
    <div class="brand"><span class="mark"><i></i><i></i><i></i><i></i></span>Tapiz · Wallpaper pack</div>
    <h1>${pack.title}</h1>
    <p class="sub">${ds.length} designs${both ? " · dark &amp; light" : ""}<br>${ds.length * pack.themes.length * cfg.devices.length} files, natively rendered</p>
    <div class="chips"><span>Phone</span><span>Tablet</span><span>Desktop 5K</span><span>MacBook</span></div>
  </div>`;
}

function thumbHtml(pack) {
  const ds = pack.designs, both = pack.themes.length > 1;
  const p1 = img(pack, "Phone", ds[0], "dark"), p2 = both ? img(pack, "Phone", ds[0], "light") : img(pack, "Phone", ds[1], "dark");
  return `<style>body{width:600px;height:600px}</style>
  <div class="bg" style="background-image:url('${p1}')"></div><div class="shade"></div>
  <div class="phone" style="left:70px;top:60px;width:190px;transform:rotate(-5deg)"><img src="${p1}"></div>
  <div class="phone" style="left:200px;top:90px;width:190px;transform:rotate(5deg)"><img src="${p2}"></div>
  <div style="position:absolute;left:40px;right:40px;bottom:34px;display:flex;align-items:end;justify-content:space-between">
    <h1 style="font-size:64px;margin:0">${pack.title}</h1>
    <div class="brand" style="font-size:13px;margin-bottom:8px"><span class="mark"><i></i><i></i><i></i><i></i></span>Tapiz</div>
  </div>`;
}

function gridHtml(pack, kind) {
  const ds = pack.designs;
  if (kind === "phones") {
    const cells = ds.map((d) => `<div class="phone" style="position:relative;width:100%;padding:4px;border-radius:22px"><img src="${img(pack, "Phone", d, "dark")}" style="border-radius:18px"></div>`).join("");
    // Two rows of phones (≈2.17:1) must fit in 720 px: fixed 138 px columns.
    return `<div style="position:absolute;inset:0;display:grid;grid-template-columns:repeat(${Math.ceil(ds.length / 2)},138px);gap:24px 22px;align-content:center;justify-content:center">${cells}</div>`;
  }
  if (kind === "desktops") {
    const cells = ds.map((d) => `<img src="${img(pack, "Desktop 16x9", d, "dark")}" style="width:100%;display:block;border-radius:8px;box-shadow:0 0 0 1px rgba(255,255,255,.08)">`).join("");
    return `<div style="position:absolute;inset:0;padding:44px 60px;display:grid;grid-template-columns:repeat(4,1fr);gap:16px;align-content:center">${cells}</div>`;
  }
  // pairs: dark / light side by side for the first 4 designs
  const cells = ds.slice(0, 4).map((d) => `<div style="display:flex;gap:10px">${["dark", "light"].map((t) =>
    `<div class="phone" style="position:relative;width:118px;padding:4px;border-radius:22px"><img src="${img(pack, "Phone", d, t)}" style="border-radius:18px"></div>`).join("")}</div>`).join("");
  return `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px">
    <div class="brand">Every design · dark &amp; light</div><div style="display:flex;gap:34px">${cells}</div></div>`;
}

(async () => {
  const css = BASE_CSS + fontsCss();
  const browser = await chromium.launch();
  for (const pack of cfg.packs.filter((p) => !only.length || only.includes(p.id))) {
    const dir = path.join(outDir, `Tapiz ${pack.title}`);
    fs.mkdirSync(dir, { recursive: true });
    const shots = [["cover", coverHtml(pack), 1280, 720], ["thumb", thumbHtml(pack), 600, 600],
      ["phones", gridHtml(pack, "phones"), 1280, 720], ["desktops", gridHtml(pack, "desktops"), 1280, 720]];
    if (pack.themes.length > 1) shots.push(["pairs", gridHtml(pack, "pairs"), 1280, 720]);
    for (const [name, body, w, h] of shots) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
      await page.goto("http://localhost:8765/tools/packs/render.html");
      await page.setContent(`<!doctype html><html><head><base href="http://localhost:8765/"><style>${css}</style></head><body>${body}</body></html>`, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(dir, `${name}.png`) });
      await page.close();
    }
    console.log("covers:", pack.id);
  }
  await browser.close();
})();
