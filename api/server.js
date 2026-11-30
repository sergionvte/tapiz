"use strict";
// Tapiz API: GET /wallpaper?… returns a wallpaper image, rendered by the web app's own engine.
// Private by default: set TAPIZ_KEY and pass it as ?key=… or "Authorization: Bearer …".
const http = require("http");
const crypto = require("crypto");
const { resolve, renderImage, options, BadRequest, DESIGN_KEY } = require("./engine");

const PORT = +process.env.PORT || 8787;
const KEY = process.env.TAPIZ_KEY || "";
const APP_URL = "https://sergionvte.github.io/tapiz/";

const authorized = (req, q) => {
  if (!KEY) return true;
  const given = q.key || (/^Bearer (.+)$/.exec(req.headers.authorization || "") || [])[1] || "";
  const a = crypto.createHash("sha256").update(given).digest(), b = crypto.createHash("sha256").update(KEY).digest();
  return crypto.timingSafeEqual(a, b);
};

// Rendering is CPU-bound and synchronous: one at a time keeps memory flat on a small instance.
let queue = Promise.resolve();
const serial = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };

// The same "#d=" link the app's "Copiar enlace" makes, so any API wallpaper can be opened and tweaked in the app.
const DESIGN_FIELDS = ["tiles", "style", "theme", "base", "bottomAuto", "bottom", "dotAuto", "dot", "pattern", "shape", "abstract", "gradient",
  "palette", "layers", "seed", "custom", "size", "dotSize", "contrast", "grad", "grain", "soft", "relief", "menubar", "menuPx", "tilesCut",
  "topoWidth", "topoLines", "topoShade", "topoChaos", "fluid", "solidRows", "solidAuto", "solidColor", "solidFade", "solidGrad"];
const appLink = (st) => APP_URL + "#d=" + Buffer.from(JSON.stringify(Object.fromEntries(DESIGN_FIELDS.filter((k) => k in st).map((k) => [k, st[k]]))))
  .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const send = (res, code, type, body, headers = {}) => {
  res.writeHead(code, Object.assign({ "Content-Type": type, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "X-Tapiz-Link, Content-Disposition" }, headers));
  res.end(body);
};
const json = (res, code, obj) => send(res, code, "application/json; charset=utf-8", JSON.stringify(obj, null, 2));

const USAGE = `Tapiz API

GET /wallpaper           devuelve la imagen (descarga directa)
GET /options             estilos, diseños, paletas, pantallas y ajustes válidos
GET /health              comprobación de que está despierta

Parámetros de /wallpaper (todos opcionales):
  key       tu clave privada (o cabecera Authorization: Bearer …)
  device    pantalla: ip16pm, ip16p, mba13x… (por defecto ip16pm)   · o w y h en píxeles
  style     pattern | material | abstract | gradient | random
  design    p. ej. topografia, bauhaus, liquido, malla… o random
  palette   p. ej. bosque, costa… o random       · colors=hex,hex,… para una paleta propia
  theme     dark | light | random
  seed      random (por defecto: uno nuevo cada vez) | daily (cambia una vez al día) | número
  d         un enlace de "Copiar enlace" de la app: reproduce ese diseño
  format    png (por defecto) | jpg           · download=0 para verla en vez de descargarla
  y cualquier ajuste de la app: topoChaos, topoLines, topoWidth, topoShade, fluid, size, layers,
  grain, tiles, solidRows, solidFade, solidGrad, solidColor, menubar, rotate…

Ejemplo: /wallpaper?key=…&device=ip16pm&design=topografia&palette=random&theme=dark&topoChaos=70
`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const q = Object.fromEntries(url.searchParams);
  const route = url.pathname.replace(/\/+$/, "") || "/";
  try {
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "text/plain; charset=utf-8", "Solo GET\n");
    if (route === "/health") return json(res, 200, { ok: true });
    if (route === "/") return send(res, 200, "text/plain; charset=utf-8", USAGE);
    if (!authorized(req, q)) return json(res, 401, { error: "Falta la clave o no es correcta (?key=…)" });
    if (route === "/options") return json(res, 200, options());
    const m = /^\/wallpaper(?:\.(png|jpg))?$/.exec(route);
    if (!m) return json(res, 404, { error: "No existe. Usa /wallpaper, /options o /health" });

    const format = (m[1] || q.format || "png").replace("jpeg", "jpg");
    if (format !== "png" && format !== "jpg") throw new BadRequest("format: png o jpg");
    const { st, w, h } = resolve(q);
    const t0 = Date.now();
    const img = await serial(() => renderImage(st, w, h, format, +q.quality || 92));
    const name = `tapiz-${st[DESIGN_KEY[st.style]]}-${st.palette}-${st.theme}-${w}x${h}.${format}`;
    const inline = /^(0|false|no)$/i.test(q.download || "");
    send(res, 200, format === "jpg" ? "image/jpeg" : "image/png", req.method === "HEAD" ? undefined : img, {
      "Content-Length": img.length,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "X-Tapiz-Link": appLink(st),
      "X-Render-Ms": String(Date.now() - t0),
    });
  } catch (e) {
    if (e instanceof BadRequest) return json(res, 400, { error: e.message });
    console.error(e);
    return json(res, 500, { error: "No se pudo generar la imagen" });
  }
});

server.listen(PORT, () => console.log(`Tapiz API en http://localhost:${PORT}${KEY ? " (con clave)" : " (SIN clave: abierta)"}`));
