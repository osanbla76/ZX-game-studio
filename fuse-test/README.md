
# Fuse 48K WebAssembly: prueba experimental e integración

El workflow `fuse-wasm-mainloop-experimental.yml` compila Fuse con Emscripten
4.0.18 en un directorio nuevo. La ROM se guarda en el directorio temporal del
runner, se valida frente al Fuse fijado y no se incluye en `fuse.data`.
El build genera un manifiesto SHA-256 y el smoke compara sus hashes con las
respuestas del navegador. La instrumentación está integrada en el parche,
sin ejecutar de nuevo `instrumentar_video_fuse.py`.

El framebuffer es de 320×240, con un área activa de 256×192 y bordes de
32 píxeles horizontales y 24 verticales. La prueba exige avance de fotogramas
y T-states, cambios del PC, escrituras y cambios del framebuffer y cambios
reales del canvas. No utiliza los binarios existentes de `fuse-test`.

El workflow requiere el secreto `ZX48_ROM_BASE64`, que se compara con la ROM
de la revisión fijada de Fuse. No sube la ROM ni los binarios del build como
artefactos; solo informes, logs y capturas de diagnóstico. Instala Playwright
1.58.2 y Chromium únicamente en el runner temporal.

La aplicación conserva el HTML y sus controles aprobados; `fuse-browser.js`
reemplaza el contenido de `.screen` por el Canvas de Fuse, solicita una ROM
48K local y conecta el teclado físico, el virtual y el joystick. El cargador
usa las APIs de Fuse para TAP/TZX y snapshots SNA/Z80 (también SZX). Los
archivos seleccionados se procesan en memoria local y no se envían a ningún
servidor.

El workflow ejecuta primero el `smoke.cjs` de regresión contra el build nuevo
y luego `app-smoke.cjs` contra la aplicación y los mismos artefactos recién
compilados. La prueba integrada usa programas TAP/TZX y snapshots sintéticos,
verifica la matriz de teclado, la progresión de CPU y la salida real del
Canvas, y guarda un informe y una captura.

El workflow anterior `fuse-browser-smoke.yml` no es adecuado para validar
esta integración: prepara automáticamente sus propias dependencias y usa
binarios antiguos sin el manifiesto exigido por el smoke consolidado. No debe
ejecutarse para verificar el vídeo 48K.

**Estado:** el build y las pruebas integradas de esta revisión aún requieren
ejecución en el workflow. Las pruebas estáticas locales no demuestran el
arranque con ROM, el uso de controles ni la carga de archivos. No declarar la
integración funcional hasta que `smoke.cjs` y `app-smoke.cjs` pasen usando los
artefactos nuevos.
