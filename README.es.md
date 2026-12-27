<p align="center"><img src="icon.svg" width="96" alt="Icono de Tapiz"></p>

<h1 align="center">Tapiz</h1>

<p align="center">Fondos de pantalla a la medida exacta de tu pantalla.</p>

<p align="center"><a href="https://sergionvte.github.io/tapiz/"><b>Abrir Tapiz</b></a> · <a href="README.md">English</a> · Español</p>

<p align="center"><img src="cover.webp" width="760" alt="Seis fondos de Tapiz: pinceladas, halo, oleaje, aurora, topográfico y holográfico"></p>

Tapiz es una web que dibuja fondos de pantalla a la resolución exacta de tu teléfono, tableta, Mac o monitor. Todo se genera en el navegador: no hay servidor ni nada que instalar. Está en español e inglés, y sigue el idioma del sistema.

## Qué hace

### Estilos

| Estilo | Diseños |
|---|---|
| **Patrón** | 24 texturas, como perforado, panal, semitono, laberinto o terrazo |
| **Material** | 16 formas por capas, como Bauhaus, Truchet, oleaje, pistas, groovy o cubos |
| **Abstracto** | Líquido, papel, Memphis, topográfico, curvas, textil y pinceladas |
| **Degradado** | 16, entre ellos malla, aurora, seda, halo, holográfico y mercurio. En *Puntos* mueves y coloreas los puntos a mano |
| **Tipografía** | 6 composiciones en las que tu texto es el fondo |

### A tu gusto

- **Color:** 35 paletas, cada una con versión oscura y clara, además de monocromo y tu propia paleta.
- **Ajustes de cada diseño:** tamaño, grosor, sombra, orientación y más. La posición central es el aspecto original.
- **Texto** sobre cualquier fondo, con 20 tipografías.
- **Variar** crea otra versión del mismo diseño; **Sorpréndeme** lo elige todo al azar.
- **Posición:** arrastra el diseño para encuadrarlo (salvo en las cuadrículas).

### Tu pantalla

- Detecta las medidas de tu pantalla, o eliges entre 22 tamaños de teléfono, tableta, Mac y monitor, o escribes el tuyo, hasta 8192 px.
- En el Mac puede dejar sitio a la barra de menús.
- Puedes verlo como pantalla de bloqueo o escritorio, y revisar el detalle a tamaño real.

### Guardar y compartir

| Formato | Para qué |
|---|---|
| **PNG** | La máxima calidad. En el móvil abre el menú de compartir, para guardarlo en Fotos |
| **WebP** | Archivos mucho más ligeros. No disponible en Safari ni en iPhone y iPad |
| **HEIC dinámico** | Un solo archivo con la versión clara y la oscura; macOS cambia entre ellas |
| **Claro + oscuro** | Las dos imágenes, para alternarlas con Atajos en el teléfono |

También puedes guardar favoritos y copiar un enlace que abre el mismo diseño.

## Privacidad

Los diseños, favoritos y ajustes se quedan en tu navegador. La página solo descarga las tipografías de Google Fonts. Un enlace compartido contiene el diseño, incluido el texto que hayas escrito.

## Límites conocidos

- El HEIC dinámico necesita un navegador que codifique HEVC, como Safari o Chrome en un Mac.
- Brave oculta el tamaño real de la pantalla: elige tu modelo a mano.
- Los favoritos no se sincronizan entre dispositivos.

## Desarrollo

HTML, CSS y JavaScript, sin dependencias ni compilación.

```bash
python3 -m http.server 8765
```

Después, abre <http://localhost:8765>.

| Archivo | Qué hace |
|---|---|
| `js/data.js` | Catálogos: pantallas, paletas, diseños, tipografías y ajustes |
| `js/render.js` | Patrones, Material y el texto sobre los fondos |
| `js/art.js` | Abstracto y Degradado |
| `js/type.js` | Tipografía |
| `js/noise.js` | Ruido que usan los diseños |
| `js/heic.js` | Fondo dinámico para macOS |
| `js/app.js` | Interfaz, favoritos, enlaces y exportación |
| `js/i18n.js` | Español e inglés |
| `tools/packs/` | Genera paquetes de fondos (necesita Playwright) |

Al cambiar un archivo JS o CSS, sube el número `?v=` en `index.html` para que los navegadores no usen la copia antigua. Cada subida a `main` se publica con GitHub Pages.

[Silueta](https://github.com/sergionvte/silueta) usa una copia del dibujo de Tapiz, que se actualiza a mano.

## Licencia

Todavía no se ha elegido una. Mientras no haya un archivo `LICENSE`, se reservan todos los derechos.

---

Una de [mis herramientas](https://github.com/sergionvte/tools/blob/main/README.es.md).
