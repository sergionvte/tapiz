# Tapiz

Web app para crear fondos de pantalla de patrón a la resolución exacta de tu pantalla.

- Detecta las medidas de la pantalla (píxeles reales × densidad) o elige un modelo de teléfono, tableta, Mac o monitor.
- 4 estilos: **Patrón** (24 texturas), **Material** (14 formas por capas), **Abstracto** (líquido, papel, Memphis, topográfico, curvas de nivel, textil y pinceladas) y **Degradado** (malla, aurora, orbes, seda, lineal, capas, granulado (con control de grano), halo, holográfico, campos de color, mercurio, alba, haz, eco, filo y puntos: un degradado editable donde mueves y recoloreas los puntos y eliges cómo se mezclan).
- Ajustes propios de cada diseño (pincel y textura en pinceladas, forma, orientación, capas y sombra en oleaje; pistas y groovy con sus propias formas, tamaño y resplandor en halo, etc.): en 50 se ve como el original, y se guardan en favoritos y enlaces.
- 35 paletas multicolor, monocromo a partir de un color y paleta personalizada.
- Vista completa o detalle 1:1, simulación de pantalla de bloqueo y escritorio. En la vista completa puedes arrastrar el diseño para encuadrarlo (salvo las cuadrículas): se guarda tal cual lo ves.
- Favoritos y enlaces para compartir un diseño.
- Exporta PNG (en el móvil abre el menú de compartir para guardarlo en Fotos).

Todo se genera en el navegador con Canvas; no hay servidor ni dependencias. Código: `js/data.js` (catálogos), `js/render.js` (patrones y Material), `js/art.js` (Abstracto y Degradado), `js/app.js` (interfaz).
