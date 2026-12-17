
# Fuse 48K WebAssembly: prueba experimental

El workflow `fuse-wasm-mainloop-experimental.yml` compila Fuse con Emscripten
4.0.18 en un directorio nuevo. Comprueba la ROM empaquetada y genera un
manifiesto SHA-256 de los recursos; el smoke compara esos hashes con las
respuestas del navegador. La instrumentación está integrada en el parche,
sin ejecutar de nuevo `instrumentar_video_fuse.py`.

El framebuffer es de 320×240, con un área activa de 256×192 y bordes de
32 píxeles horizontales y 24 verticales. La prueba exige avance de fotogramas
y T-states, cambios del PC, escrituras y cambios del framebuffer y cambios
reales del canvas. No utiliza los binarios existentes de `fuse-test`.

El workflow requiere el secreto `ZX48_ROM_BASE64`, que se compara con la ROM
de la revisión fijada de Fuse. No publica los binarios generados ni la ROM;
solo sube diagnósticos. Playwright y Chromium deben estar disponibles de
antemano. Por defecto utiliza el módulo `playwright` y su Chromium; las
variables del repositorio `FUSE_NODE_PATH`, `FUSE_PLAYWRIGHT_MODULE`
(`playwright` o `playwright-core`) y `FUSE_CHROMIUM_PATH` permiten seleccionar
una instalación existente. Si no están disponibles, el workflow falla antes
de compilar; no instala Playwright ni Chromium.

El workflow anterior `fuse-browser-smoke.yml` no es adecuado para validar
esta integración: prepara automáticamente sus propias dependencias y usa
binarios antiguos sin el manifiesto exigido por el smoke consolidado. No debe
ejecutarse para verificar el vídeo 48K.

**Estado:** aún no se ha compilado ni probado funcionalmente este parche.
Emscripten no está disponible en el entorno local. El arranque de la ROM, la
ejecución Z80, el avance de T-states y el vídeo real permanecen sin verificar.
La prueba anterior de respuesta del navegador con otro build no demuestra
estos resultados.
