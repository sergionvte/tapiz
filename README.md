<p align="center"><img src="icon.svg" width="96" alt="Tapiz icon"></p>

<h1 align="center">Tapiz</h1>

<p align="center">Wallpapers made to fit your screen exactly.</p>

<p align="center"><a href="https://sergionvte.github.io/tapiz/"><b>Open Tapiz</b></a> · English · <a href="README.es.md">Español</a></p>

<p align="center"><img src="cover.webp" width="760" alt="Six Tapiz wallpapers: brushstrokes, halo, swell, aurora, topographic and holographic"></p>

Tapiz is a web app that draws wallpapers at the exact resolution of your phone, tablet, Mac or monitor. Everything is generated in your browser: there’s no server and nothing to install. It’s available in English and Spanish, and follows your system’s language.

## What it does

### Styles

| Style | Designs |
|---|---|
| **Pattern** | 24 textures, such as perforated, honeycomb, halftone, maze or terrazzo |
| **Material** | 16 layered shapes, such as Bauhaus, Truchet, swell, tracks, groovy or cubes |
| **Abstract** | Liquid, paper, Memphis, topographic, contours, textile and brushstrokes |
| **Gradient** | 16, including mesh, aurora, silk, halo, holographic and liquid metal. In *Points* you move and recolor the points yourself |
| **Type** | 6 layouts where your text is the wallpaper |

### Make it yours

- **Color:** 35 palettes, each with a dark and a light version, plus monochrome and your own palette.
- **Settings for each design:** size, thickness, shadow, orientation and more. The middle position is the original look.
- **Text** on any wallpaper, with 20 typefaces.
- **Vary** makes another version of the same design; **Surprise me** picks everything at random.
- **Position:** drag the design to frame it (except on grids).

### Your screen

- It detects your screen’s size, or you choose from 22 phone, tablet, Mac and monitor sizes, or type your own up to 8192 px.
- On a Mac it can leave room for the menu bar.
- You can preview it as a lock screen or desktop, and check the detail at actual size.

### Save and share

| Format | Good for |
|---|---|
| **PNG** | Top quality. On phones it opens the share sheet, to save it to Photos |
| **WebP** | Much lighter files. Not available in Safari or on iPhone and iPad |
| **Dynamic HEIC** | One file with the light and dark versions; macOS switches between them |
| **Light + dark** | Both images, to switch between them with Shortcuts on your phone |

You can also save favorites and copy a link that opens the same design.

## Privacy

Your designs, favorites and settings stay in your browser. The page only downloads its typefaces from Google Fonts. A shared link contains the design itself, including any text you wrote.

## Known limitations

- The dynamic HEIC needs a browser that can encode HEVC, such as Safari or Chrome on a Mac.
- Brave hides the real size of the screen: choose your model by hand.
- Favorites don’t sync between devices.

## Development

Plain HTML, CSS and JavaScript, with no dependencies or build step.

```bash
python3 -m http.server 8765
```

Then open <http://localhost:8765>.

| File | What it does |
|---|---|
| `js/data.js` | Catalogs: screens, palettes, designs, typefaces and settings |
| `js/render.js` | Patterns, Material and the text on wallpapers |
| `js/art.js` | Abstract and Gradient |
| `js/type.js` | Type |
| `js/noise.js` | Noise used by the designs |
| `js/heic.js` | Dynamic wallpaper for macOS |
| `js/app.js` | Interface, favorites, links and export |
| `js/i18n.js` | English and Spanish |
| `tools/packs/` | Generates wallpaper packs (needs Playwright) |

When you change a JS or CSS file, raise the `?v=` number in `index.html` so browsers don’t use the old copy. Every push to `main` is published with GitHub Pages.

[Silueta](https://github.com/sergionvte/silueta) uses a copy of Tapiz’s renderer, which is updated by hand.

## License

No license has been chosen yet. As long as there’s no `LICENSE` file, all rights are reserved.

---

One of [my tools](https://github.com/sergionvte/tools).
