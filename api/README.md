# Tapiz API

API privada que devuelve un fondo de pantalla ya renderizado, como descarga directa. Usa el mismo
motor que la web (`js/data.js`, `noise.js`, `render.js`, `art.js`, cargados sin cambios), así que
cualquier diseño nuevo de la app aparece también aquí.

## Uso

```
GET /wallpaper?key=TU_CLAVE&device=ip16pm&design=topografia&palette=random&theme=dark
```

| Parámetro | Valores |
|---|---|
| `key` | La clave privada (o cabecera `Authorization: Bearer …`). |
| `device` | Pantalla de la lista de la app: `ip16pm`, `ip16p`, `ip16`, `mba13x`, `5k`… Por defecto `ip16pm`. También vale `w` y `h` en píxeles. |
| `style` | `pattern`, `material`, `abstract`, `gradient` o `random`. Si das `design`, no hace falta. |
| `design` | `topografia`, `bauhaus`, `liquido`, `malla`… o `random` (dentro del estilo). |
| `palette` | `bosque`, `costa`… o `random`. `colors=1b1f3b,53489a,e85d75` crea una paleta propia. |
| `theme` | `dark`, `light` o `random`. |
| `seed` | `random` (por defecto: un fondo nuevo en cada llamada), `daily` (cambia una vez al día; zona horaria con `tz`, por defecto `America/Mexico_City`) o un número. |
| `d` | Un enlace de **Copiar enlace** de la app (completo o solo lo que va tras `#d=`): reproduce ese diseño exacto. Se puede combinar con otros parámetros, p. ej. `seed=random` para variarlo. |
| `format` | `png` (por defecto) o `jpg` (`quality` 50–100). |
| `download` | `0` para verla en el navegador en lugar de descargarla. |
| Ajustes | Cualquier control de la app: `topoChaos`, `topoLines`, `topoWidth`, `topoShade`, `fluid`, `size`, `layers`, `grain`, `tiles`, `solidRows`, `solidFade`, `solidGrad`, `solidColor`, `menubar`, `rotate`… Los rangos salen de los sliders de `index.html`. |

`GET /options` lista los valores válidos y `GET /health` sirve para despertar el servidor.
Cada respuesta trae `X-Tapiz-Link`, el enlace para abrir ese mismo fondo en la app.

## Atajo de iOS (fondo nuevo cada día)

Automatización diaria → **Obtener contenido de URL** (la URL de arriba) → **Establecer fondo de pantalla**
(pantalla de bloqueo y/o inicio, sin vista previa).

## Local

```bash
cd api && npm install && TAPIZ_KEY=algo node server.js   # http://localhost:8787
```

Sin `TAPIZ_KEY` la API queda abierta: en producción, defínela siempre.
