// Renders the wallpaper packs defined in tools/packs/packs.json with the app's own renderer.
// Usage (from the repo root, with the repo served on :8765, e.g. `python3 -m http.server 8765`):
//   node tools/packs/build.js <outDir> [packId ...]
// Writes <outDir>/<Pack>/<Device>/<name>-<theme>.png; tools/packs/finish.py turns them into JPG + ZIP.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "packs.json"), "utf8"));
const [outDir, ...only] = process.argv.slice(2);
const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto("http://localhost:8765/tools/packs/render.html");
  for (const pack of cfg.packs.filter((p) => !only.length || only.includes(p.id))) {
    const t0 = Date.now();
    for (const dev of cfg.devices) {
      const dir = path.join(outDir, `Tapiz ${pack.title}`, dev.folder);
      fs.mkdirSync(dir, { recursive: true });
      // THEME=dark|light renders only that theme (e.g. to redo light versions after a palette change).
      for (const d of pack.designs) for (const theme of pack.themes.filter((t) => !process.env.THEME || t === process.env.THEME)) {
        const file = path.join(dir, `${slug(pack.title)}-${slug(d.name)}-${theme}.png`);
        if (fs.existsSync(file) || fs.existsSync(file.replace(/\.png$/, ".jpg"))) continue;
        const b64 = await page.evaluate(([des, w, h]) => renderPng(des, w, h), [Object.assign({}, d.design, { theme }), dev.w, dev.h]);
        fs.writeFileSync(file, Buffer.from(b64, "base64"));
      }
    }
    console.log(`${pack.id}: ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  await browser.close();
})();
