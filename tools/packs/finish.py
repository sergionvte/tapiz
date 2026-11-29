"""Turns rendered packs into sellable ZIPs.

Usage: python3 tools/packs/finish.py <stageDir> <distDir> [packTitle ...]
For every "Tapiz <Title>" folder in stageDir: converts each PNG to JPEG (quality 95, no chroma
subsampling, progressive), deletes the PNG, adds README.txt (install guide + licence) and zips
the folder into distDir/Tapiz-<Title>.zip.
"""
import json, os, sys, zipfile
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(os.path.join(HERE, "packs.json"), encoding="utf-8"))

README = """TAPIZ · {title}
{count} wallpapers · {themes}

WHAT'S INSIDE
{devices}

Every wallpaper is rendered natively at each size (not upscaled or cropped from one master),
so patterns stay crisp and grids fit the screen.

HOW TO SET IT
- iPhone / iPad: save the image to Photos › Settings › Wallpaper › Add New Wallpaper › Photos.
- Android: open the image › ⋮ › Set as wallpaper.
- Mac: System Settings › Wallpaper › Add Photo… (choose "Fill Screen").
- Windows: right-click the image › Set as desktop background.
{pair_tip}
LICENCE
Personal use on your own devices. You may not resell, redistribute, share the files, or use them
in products or commercial projects. © 2026 Tapiz. All rights reserved.

---------------------------------------------------------------------------------------------

TAPIZ · {title} (español)
{count} fondos de pantalla · {themes_es}

Cada fondo está generado de forma nativa en cada tamaño, no escalado ni recortado.

CÓMO PONERLO
- iPhone / iPad: guarda la imagen en Fotos › Ajustes › Fondo de pantalla › Añadir fondo › Fotos.
- Android: abre la imagen › ⋮ › Establecer como fondo.
- Mac: Ajustes del Sistema › Fondo de pantalla › Añadir foto… («Llenar pantalla»).
- Windows: clic derecho en la imagen › Establecer como fondo de escritorio.

LICENCIA
Uso personal en tus propios dispositivos. No se permite revender, redistribuir, compartir los
archivos ni usarlos en productos o proyectos comerciales. © 2026 Tapiz.
"""

PAIR_TIP = """
LIGHT + DARK
Each design comes in a dark and a light version. On iPhone you can switch them automatically
with a Shortcuts automation at sunrise/sunset ("Set Wallpaper").
"""


def finish(stage, dist, pack):
    title = pack["title"]
    src = os.path.join(stage, f"Tapiz {title}")
    if not os.path.isdir(src):
        print("missing", src); return
    for root, _, files in os.walk(src):
        for f in sorted(files):
            if not f.endswith(".png"):
                continue
            p = os.path.join(root, f)
            Image.open(p).convert("RGB").save(p[:-4] + ".jpg", "JPEG", quality=95, subsampling=0, optimize=True, progressive=True)
            os.remove(p)
    themes = pack["themes"]
    devices = "\n".join(f"- {d['folder']}/  {d['label']}" for d in CFG["devices"])
    with open(os.path.join(src, "README.txt"), "w", encoding="utf-8") as fh:
        fh.write(README.format(
            title=title, count=len(pack["designs"]), devices=devices,
            themes="dark + light versions" if len(themes) > 1 else "dark versions",
            themes_es="versión oscura y clara" if len(themes) > 1 else "versión oscura",
            pair_tip=PAIR_TIP if len(themes) > 1 else ""))
    os.makedirs(dist, exist_ok=True)
    out = os.path.join(dist, f"Tapiz-{title.replace(' ', '-')}.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:  # JPEGs don't compress further
        for root, _, files in os.walk(src):
            for f in sorted(files):
                p = os.path.join(root, f)
                z.write(p, os.path.relpath(p, stage))
    print(f"{out}: {os.path.getsize(out) / 1e6:.0f} MB")


if __name__ == "__main__":
    stage, dist, *only = sys.argv[1:]
    for pack in CFG["packs"]:
        if not only or pack["title"] in only or pack["id"] in only:
            finish(stage, dist, pack)
