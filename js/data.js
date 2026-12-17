"use strict";
// ---------- data ----------
const PRESETS = [
  { id: "auto", name: "Esta pantalla" },
  { id: "ip16pm", name: "iPhone 16 Pro Max", w: 1320, h: 2868 },
  { id: "ip16p", name: "iPhone 16 Pro", w: 1206, h: 2622 },
  { id: "ip16plus", name: "iPhone 16 Plus / 15 Pro Max", w: 1290, h: 2796 },
  { id: "ip16", name: "iPhone 16 / 15 / 15 Pro", w: 1179, h: 2556 },
  { id: "ip13", name: "iPhone 14 / 13 / 12", w: 1170, h: 2532 },
  { id: "ipse", name: "iPhone SE", w: 750, h: 1334 },
  { id: "ipadpro13", name: "iPad Pro 13″", w: 2064, h: 2752 },
  { id: "ipadair11", name: "iPad Air 11″", w: 1640, h: 2360 },
  { id: "s24u", name: "Galaxy S24 Ultra", w: 1440, h: 3120 },
  { id: "pixel9", name: "Pixel 9", w: 1080, h: 2424 },
  { id: "android", name: "Android FHD+", w: 1080, h: 2400 },
  { id: "mba13", name: "MacBook Air 13″", w: 2560, h: 1664, menu: 75 },
  { id: "mba13x", name: "MacBook Air 13″ · más espacio", w: 3420, h: 2224, menu: 75 },
  { id: "mba15", name: "MacBook Air 15″", w: 2880, h: 1864, menu: 75 },
  { id: "mbp14", name: "MacBook Pro 14″", w: 3024, h: 1964, menu: 75 },
  { id: "mbp16", name: "MacBook Pro 16″", w: 3456, h: 2234, menu: 75 },
  { id: "imac24", name: "iMac 24″", w: 4480, h: 2520, menu: 48 },
  { id: "fhd", name: "Monitor Full HD", w: 1920, h: 1080, menu: 24 },
  { id: "qhd", name: "Monitor QHD", w: 2560, h: 1440, menu: 24 },
  { id: "uw", name: "Ultrapanorámico 21:9", w: 3440, h: 1440, menu: 24 },
  { id: "4k", name: "Monitor 4K", w: 3840, h: 2160, menu: 48 },
  { id: "5k", name: "Studio Display 5K", w: 5120, h: 2880, menu: 48 },
  { id: "custom", name: "Personalizado…" },
];
const PATTERNS = [
  ["perforado", "Perforado"], ["rejilla", "Rejilla"], ["panal", "Panal"], ["semitono", "Semitono"],
  ["anillos", "Anillos"], ["rombos", "Rombos"], ["placa", "Chapa"], ["cruces", "Cruces"],
  ["triangulos", "Triángulos"], ["escamas", "Escamas"], ["ondas", "Ondas"], ["chevron", "Zigzag"],
  ["rayas", "Rayas"], ["cuadricula", "Cuadrícula"], ["ladrillo", "Ladrillo"], ["fibra", "Fibra"],
  ["hexagonos", "Hexágonos"], ["damero", "Damero"], ["lunares", "Lunares"], ["confeti", "Confeti"],
  ["destellos", "Destellos"], ["laberinto", "Laberinto"], ["meandro", "Meandro"], ["terrazo", "Terrazo"],
];
const SWATCHES = [
  ["Marino", "#1c1b3c"], ["Medianoche", "#0e1530"], ["Índigo", "#2a2470"], ["Cobalto", "#123a7a"],
  ["Océano", "#0f2c40"], ["Turquesa", "#0d4a4a"], ["Bosque", "#172b21"], ["Esmeralda", "#0f4a33"],
  ["Oliva", "#3a3d1c"], ["Bronce", "#3a2a17"], ["Ámbar", "#6b4310"], ["Terracota", "#5c2a1c"],
  ["Vino", "#36151f"], ["Frambuesa", "#5e1638"], ["Ciruela", "#2b1738"], ["Lavanda", "#4a3a78"],
  ["Pizarra", "#1f2a33"], ["Grafito", "#24262c"], ["Carbón", "#121214"], ["Arena", "#6e6450"],
];
const SHAPES = [
  ["bauhaus", "Bauhaus"], ["pastillas", "Pastillas"], ["bloques", "Bloques"], ["truchet", "Truchet"],
  ["dianas", "Dianas"], ["tejido", "Tejido"], ["colcha", "Colcha"], ["abanicos", "Abanicos"],
  ["petalos", "Pétalos"], ["azulejo", "Azulejo"], ["eclipses", "Eclipses"], ["oleaje", "Oleaje"], ["pistas", "Pistas"], ["groovy", "Groovy"], ["cubos", "Cubos"], ["trama", "Trama"],
];
// [id, name, dark colours, light colours]. Index 0 is the ground, then the inks. The light
// version is designed by hand for each palette: same length, roles and order as the dark one, so a
// design's light and dark wallpapers read as the same picture (the dynamic HEIC switches between
// them). Its ground is a light tint of the dark ground's hue, every ink keeps roughly the contrast
// it had against the dark ground, and the dark mode's creams turn into deep inks.
const PALETTES = [
  ["costa", "Costa", ["#14233f", "#29385f", "#e8632c", "#f49560", "#f5d3b1", "#dab284", "#93b1cc", "#6096c2", "#115e9b", "#023060"],
    ["#cde0f9", "#b3c4e9", "#e1561b", "#b24b0a", "#1c3c6b", "#a57636", "#3b6183", "#347cba", "#5da4e5", "#afcdf5"]],
  ["atardecer", "Atardecer", ["#10232f", "#1e3c44", "#365f62", "#d6ae7f", "#d6843a", "#c9642a", "#b33a1a", "#7a1e0d"],
    ["#cbe2f1", "#a8cbd4", "#6ea7aa", "#7e4e1e", "#b56203", "#cf5604", "#ee694f", "#f2a89b"]],
  ["retro", "Retro", ["#264653", "#2a9d8f", "#8ab17d", "#e9c46a", "#f4a261", "#e76f51"],
    ["#c9e7f2", "#059486", "#5c884c", "#d09a21", "#cc6c13", "#c44229"]],
  ["oceano", "Océano", ["#04192b", "#0b3352", "#145a80", "#2a8aaa", "#6fc2c9", "#c9e8df", "#f4efdc"],
    ["#c7e2f6", "#a7c9e6", "#5ba4d2", "#0081a3", "#016770", "#035350", "#123b5a"]],
  ["bosque", "Bosque", ["#0f2018", "#1f3b2b", "#3d6347", "#8aa66f", "#d8d3a1", "#e9b770", "#c8743a"],
    ["#cee5d2", "#aecdb8", "#79a582", "#557432", "#1c4732", "#c0851f", "#b65400"]],
  ["lavanda", "Lavanda", ["#1b1533", "#2e2557", "#51438a", "#8a7cc7", "#c7b9ec", "#f0c9d6", "#e58fa6"],
    ["#e0ddfb", "#c8c4f6", "#a79aee", "#7664ba", "#533c87", "#6c314a", "#b8476c"]],
  ["neon", "Neón", ["#0d0221", "#261447", "#541388", "#d90368", "#f75c03", "#f1c40f"],
    ["#e6dafe", "#d0c0f9", "#c091f7", "#e6047a", "#e55105", "#420a76"]],
  ["menta", "Menta", ["#0b2b26", "#163832", "#235347", "#8eb69b", "#daf1de", "#f6fbf4"],
    ["#cee8e0", "#b3d7ce", "#90bcaf", "#50886b", "#31644a", "#1a4639"]],
  ["arena", "Arena", ["#3b2f2f", "#6b4f3f", "#a47551", "#d0b49f", "#e4d4c8", "#f6efe8"],
    ["#eedac8", "#d9baa6", "#c28a5f", "#9a745b", "#7b5b4a", "#5b4039"]],
  ["bauhaus", "Bauhaus", ["#f1e9da", "#1f1f1f", "#2b4c7e", "#e9c46a", "#e85d3a"],
    ["#f6efe3", "#1f1f1f", "#2b4c7e", "#e9c46a", "#e85d3a"]],
  ["aurora", "Aurora", ["#0b1026", "#1b2a4a", "#1f5f6b", "#2fa38a", "#7be0a8", "#d4f5c9"],
    ["#d9e1f9", "#b6c8e9", "#5aa2b0", "#007b66", "#056641", "#1a4b28"]],
  ["sorbete", "Sorbete", ["#2d2a4a", "#6c5b9e", "#c9a7eb", "#ffb3c6", "#ffd6a5", "#fdffb6"],
    ["#e4e1fe", "#a995e8", "#8f63b6", "#ce597a", "#d58c3b", "#4c3b77"]],
  ["mediterraneo", "Mediterráneo", ["#0a2540", "#124e78", "#1f8fb5", "#f2e8cf", "#f4a259", "#bc4b51"],
    ["#c6e2fb", "#88b7de", "#0a86ac", "#173f65", "#cf7b26", "#bd4049"]],
  ["miel", "Miel", ["#2b1d0e", "#5c3a12", "#a8641c", "#e09f3e", "#f3c969", "#fff1cf"],
    ["#f1dfc0", "#dfbe92", "#d28425", "#aa6a05", "#8a5100", "#5f371b"]],
  ["granada", "Granada", ["#1a0a12", "#3d0f22", "#7a1b3a", "#c0394f", "#f28c7d", "#fcd5c9"],
    ["#f3dae2", "#f0becd", "#e990a3", "#d32c4d", "#a8372e", "#5f2937"]],
  ["tropical", "Tropical", ["#062925", "#044a42", "#3a9188", "#b8e1dd", "#f9e0ae", "#fc8b5e", "#ea5455"],
    ["#c9e9e4", "#93c7be", "#098a81", "#055959", "#ce9a43", "#d05418", "#db2a36"]],
  ["grafito", "Grafito", ["#111418", "#232a31", "#3a4652", "#6b7a87", "#aab6bf", "#e3e8ec"],
    ["#d8dfe6", "#c3cbd4", "#a1acb7", "#6e7c88", "#4b5761", "#282f35"]],
  ["brisa", "Brisa", ["#0f172a", "#1e3a8a", "#3b82f6", "#22d3ee", "#a7f3d0", "#f0fdfa"],
    ["#d5e2f9", "#92b3fb", "#2669ed", "#097689", "#02684a", "#203761"]],
  ["melocoton", "Melocotón", ["#2a1a2e", "#7a2e4f", "#ff6f61", "#ff9a8b", "#ffc3a0", "#ffe5d9"],
    ["#fbdcdb", "#e590b0", "#e54d42", "#b94739", "#8f4622", "#552d49"]],
  ["ultravioleta", "Ultravioleta", ["#10002b", "#3c096c", "#7b2cbf", "#c77dff", "#ff6ad5", "#ffd6ff"],
    ["#e9dafd", "#ceb6fc", "#b079ec", "#8c35c2", "#cd1aa5", "#451d74"]],
  ["citrico", "Cítrico", ["#14213d", "#1d4e5f", "#2a9d8f", "#b5e48c", "#ffd60a", "#ff9f1c"],
    ["#cde5f7", "#84b7ca", "#128d80", "#386d23", "#cfa508", "#cc7200"]],
  ["nordico", "Nórdico", ["#2e3440", "#3b4252", "#5e81ac", "#88c0d0", "#a3be8c", "#eceff4"],
    ["#e5e9f0", "#d8dee9", "#5e81ac", "#4c91a4", "#6d8b51", "#2e3440"]],
  ["vino", "Vino", ["#1b0a10", "#4a0e23", "#8c1c3a", "#d1495b", "#edae49", "#f9e0b7"],
    ["#f5dadb", "#ecb2be", "#e27a8c", "#c4344c", "#ae7102", "#5d202d"]],
  ["lima", "Lima", ["#0b1d13", "#1b4332", "#2d6a4f", "#52b788", "#b7e4c7", "#f7fee7"],
    ["#d2e9d1", "#a6d4ba", "#68b88f", "#15915c", "#1d6746", "#21472a"]],
  ["cereza", "Cereza", ["#22031f", "#5c0b3a", "#b31a4c", "#ff4d6d", "#ffb3c1", "#fff0f3"],
    ["#f5d8e4", "#eda6c1", "#e9597d", "#da154c", "#922943", "#55243e"]],
  ["arcilla", "Arcilla", ["#2f1e1a", "#6d3b2a", "#b5651d", "#d9a066", "#efd3b5", "#f8efe6"],
    ["#f2d8ca", "#dfa995", "#c16e2d", "#98602a", "#734a2e", "#4f322a"]],
  ["hielo", "Hielo", ["#0a1128", "#1c3d5a", "#3e7cb1", "#81a4cd", "#dbe4ee", "#ffffff"],
    ["#d2e3f9", "#9fc2e3", "#4485be", "#3c6595", "#2d496d", "#212f4f"]],
  ["vaporwave", "Vaporwave", ["#1a1040", "#3d2c8d", "#916bbf", "#ff71ce", "#01cdfe", "#fffb96"],
    ["#e0ddff", "#a6a1fe", "#8557b7", "#da3aa4", "#098db2", "#3a2786"]],
  ["selva", "Selva", ["#081c15", "#1b4332", "#40916c", "#e9c46a", "#e76f51", "#9d0208"],
    ["#cee9d9", "#9ec9b4", "#26885f", "#d09a21", "#d25030", "#9e1614"]],
  // Editor themes: official colours of the dark theme and of its official light version.
  ["gruvbox", "Gruvbox", ["#282828", "#504945", "#83a598", "#b8bb26", "#fabd2f", "#fe8019", "#fb4934", "#ebdbb2"],
    ["#fbf1c7", "#d5c4a1", "#076678", "#79740e", "#b57614", "#af3a03", "#9d0006", "#3c3836"]],
  ["atomone", "One Dark", ["#282c34", "#3e4451", "#61afef", "#98c379", "#e5c07b", "#e06c75", "#c678dd", "#abb2bf"],
    ["#fafafa", "#e5e5e6", "#4078f2", "#50a14f", "#c18401", "#e45649", "#a626a4", "#383a42"]],
  ["catppuccin", "Catppuccin", ["#1e1e2e", "#45475a", "#89b4fa", "#a6e3a1", "#fab387", "#f38ba8", "#cba6f7", "#cdd6f4"],
    ["#eff1f5", "#bcc0cc", "#1e66f5", "#40a02b", "#fe640b", "#d20f39", "#8839ef", "#4c4f69"]],
  ["solarized", "Solarized", ["#002b36", "#073642", "#268bd2", "#2aa198", "#b58900", "#cb4b16", "#d33682", "#93a1a1"],
    ["#fdf6e3", "#eee8d5", "#268bd2", "#2aa198", "#b58900", "#cb4b16", "#d33682", "#586e75"]],
  ["rosepine", "Rosé Pine", ["#191724", "#403d52", "#31748f", "#9ccfd8", "#c4a7e7", "#eb6f92", "#ebbcba", "#f6c177", "#e0def4"],
    ["#faf4ed", "#dfdad9", "#286983", "#56949f", "#907aa9", "#b4637a", "#d7827e", "#ea9d34", "#575279"]],
  ["tokyonight", "Tokyo Night", ["#1a1b26", "#292e42", "#7aa2f7", "#7dcfff", "#9ece6a", "#ff9e64", "#bb9af7", "#c0caf5"],
    ["#e1e2e7", "#c4c8da", "#2e7de9", "#007197", "#587539", "#b15c00", "#9854f1", "#3760bf"]],
  ["mono", "Monocromo", null],
  ["custom", "Personalizada", null],
];
const STYLES = [["pattern", "Patrón"], ["material", "Material"], ["abstract", "Abstracto"], ["gradient", "Degradado"], ["type", "Tipografía"]];
// Typographic compositions (js/type.js): the text of the Text tab is the design.
const TYPES = [["bloque", "Bloque"], ["eco", "Eco"], ["cascada", "Cascada"], ["franjas", "Franjas"], ["circulo", "Círculo"], ["cinta", "Cinta"]];
const ABSTRACTS = [
  ["liquido", "Líquido"], ["papel", "Papel"],
  ["memphis", "Memphis"], ["topografia", "Topográfico"], ["curvas", "Curvas"], ["textil", "Textil"], ["pinceladas", "Pinceladas"],
];
const GRADIENTS = [
  ["malla", "Malla"], ["aurora", "Aurora"], ["orbes", "Orbes"],
  ["seda", "Seda"], ["lineal", "Lineal"], ["capas", "Capas"],
  ["granulado", "Granulado"], ["halo", "Halo"], ["holografico", "Holográfico"], ["campos", "Campos"], ["mercurio", "Mercurio"],
  ["alba", "Alba"], ["haz", "Haz"], ["eco", "Eco"], ["filo", "Filo"], ["puntos", "Puntos"],
];
const DESIGNS = { material: SHAPES, abstract: ABSTRACTS, gradient: GRADIENTS, type: TYPES };
// Fonts for the text on a wallpaper: [id, CSS family, weight, Spanish name, line height (em)].
// Loaded from Google Fonts (index.html); the canvas waits for each one (document.fonts.load)
// before drawing it. Grouped as the chips show them: grotesques, poster, serifs, technical, hand.
const TEXT_FONTS = [
  ["grotesk", "Space Grotesk", 700, "Grotesca"], ["sans", "Instrument Sans", 600, "Sans"],
  ["bricolage", "Bricolage Grotesque", 700, "Bricolage"], ["syne", "Syne", 800, "Syne"],
  ["extendida", "Unbounded", 700, "Extendida"], ["archivo", "Archivo Black", 400, "Negra"],
  ["condensada", "Anton", 400, "Condensada", 1.08], ["bebas", "Bebas Neue", 400, "Póster", 1.02],
  ["serif", "Instrument Serif", 400, "Serif"], ["playfair", "Playfair Display", 700, "Elegante"],
  ["fraunces", "Fraunces", 600, "Suave"], ["dmserif", "DM Serif Display", 400, "Editorial"],
  ["cinzel", "Cinzel", 600, "Romana"],
  ["mono", "JetBrains Mono", 500, "Mono"], ["spacemono", "Space Mono", 700, "Máquina"],
  ["orbitron", "Orbitron", 700, "Futurista"], ["silkscreen", "Silkscreen", 400, "Píxel", 1.2],
  ["manuscrita", "Caveat", 600, "Manuscrita", 1.08], ["pacifico", "Pacifico", 400, "Cursiva", 1.32],
  ["marker", "Permanent Marker", 400, "Plumón", 1.2],
];
const DEFAULT_CUSTOM = ["#1b1f3b", "#53489a", "#e85d75", "#f6a96c", "#f8e1b8", "#fdf6ec"];

// Values measured from the original wallpaper (1080 px wide): cell 20.12, hole radius 3.9.
// Per-design settings shown in Ajustes: [key, Spanish label, English label]. Each is a 0–100 slider
// whose middle (50) is the design's own look; renderers read them with knob() (render.js).
const ORIENT_PARAM = ["orient", "Orientación", "Orientation", [["Automática", "Auto"], ["Arriba", "Up"], ["Abajo", "Down"], ["Izquierda", "Left"], ["Derecha", "Right"], ["Arriba izquierda", "Up left"], ["Arriba derecha", "Up right"], ["Abajo izquierda", "Down left"], ["Abajo derecha", "Down right"]]];
const DESIGN_PARAMS = {
  pistas: [["shape", "Forma", "Shape", [["Original", "Original"], ["Una", "Single"], ["Escalonadas", "Staggered"]]], ORIENT_PARAM,
    ["rings", "Anillos", "Rings"], ["shadow", "Sombra", "Shadow"]],
  groovy: [["shape", "Forma", "Shape", [["Automática", "Auto"], ["Encontradas", "Facing"], ["Una", "Single"], ["Arcoíris", "Rainbow"], ["Ola", "Wave"]]], ORIENT_PARAM,
    ["bands", "Bandas", "Bands"], ["gap", "Separación", "Gap"], ["curve", "Curvatura", "Curvature"], ["wear", "Desgaste", "Wear"]],
  oleaje: [["shape", "Forma", "Shape", [["Automática", "Auto"], ["Ondas", "Waves"], ["Rectas", "Straight"], ["Arcos", "Arcs"], ["Semicírculo", "Semicircle"], ["Círculos", "Circles"], ["Ondulada", "Even waves"]]],
    ORIENT_PARAM,
    ["layers", "Capas", "Layers"], ["wave", "Ondulación", "Waviness"], ["shadow", "Sombra", "Shadow"]],
  liquido: [["contrast", "Contraste de las vetas", "Vein contrast"]],
  papel: [["wave", "Ondulación", "Waviness"], ["shadow", "Sombra", "Shadow"]],
  memphis: [["density", "Densidad", "Density"], ["size", "Tamaño de las figuras", "Shape size"], ["weight", "Grosor del trazo", "Stroke weight"]],
  bloque: [["dyn", "Letras dinámicas", "Dynamic letters"]], cascada: [["dyn", "Letras dinámicas", "Dynamic letters"]],
  curvas: [["density", "Densidad de líneas", "Line density"], ["terrain", "Escala del terreno", "Terrain scale"], ["weight", "Grosor de línea", "Line weight"], ["contrast", "Contraste de línea", "Line contrast"]],
  textil: [["motif", "Tamaño del motivo", "Motif size"], ["dot", "Tamaño del punto", "Dot size"], ["wear", "Desgaste", "Wear"]],
  pinceladas: [["brush", "Tamaño del pincel", "Brush size"], ["texture", "Textura de la pintura", "Paint texture"], ["curl", "Curvatura", "Curl"], ["canvas", "Trama del lienzo", "Canvas weave"]],
  malla: [["blur", "Difuminado", "Blending"], ["warp", "Ondulación", "Warp"]],
  aurora: [["power", "Intensidad", "Intensity"], ["height", "Altura", "Height"], ["stars", "Estrellas", "Stars"]],
  orbes: [["count", "Cantidad", "Amount"], ["size", "Tamaño", "Size"]],
  seda: [["folds", "Pliegues", "Folds"], ["sheen", "Brillo", "Sheen"]],
  lineal: [["angle", "Ángulo", "Angle"], ["curve", "Curvatura", "Curve"]],
  capas: [["layers", "Capas", "Layers"], ["wave", "Ondulación", "Waviness"]],
  halo: [["size", "Tamaño", "Size"], ["rim", "Grosor del aro", "Rim weight"], ["glow", "Resplandor", "Glow"]],
  holografico: [["ripples", "Ondas", "Ripples"], ["sheen", "Brillo", "Sheen"]],
  campos: [["edges", "Bordes difusos", "Soft edges"], ["margin", "Márgenes", "Margins"]],
  mercurio: [["ripples", "Ondas", "Ripples"], ["horizon", "Horizonte", "Horizon"]],
  alba: [["size", "Tamaño", "Size"], ["height", "Altura", "Height"], ["glow", "Resplandor", "Glow"]],
  haz: [["width", "Ancho", "Width"], ["power", "Intensidad", "Intensity"]],
  eco: [["spacing", "Separación", "Spacing"], ["weight", "Grosor", "Weight"]],
  filo: [["height", "Altura", "Height"], ["weight", "Grosor", "Weight"], ["glow", "Resplandor", "Glow"]],
};

const ORIGINAL = { theme: "dark", base: "#1c1b3c", bottomAuto: true, bottom: "#0a0a16", dotAuto: true, dot: "#03040d",
                   pattern: "perforado", size: 20.1, dotSize: 39, contrast: 100, grad: 100, grain: 45, soft: 0, relief: 0, panX: 0, panY: 0 };
const MAX_SIDE = 8192;

