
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

La ejecución 50153148324 pasó ambos smokes con un build nuevo: comprobó vídeo,
CPU, controles, salida de snapshots y ejecución de programas TAP y TZX en los
dos modos.
La prueba genera dos programas BASIC originales con autoarranque y comprueba
por separado sus cambios de color del borde; el artefacto de diagnóstico
incluye informes y capturas. También corrige el TZX sintético anterior, que
incluía por error los dos bytes de longitud del TAP dentro de cada bloque.
Fuse reinicia la máquina y usa su mecanógrafo automático para introducir
`LOAD ""`; las trampas de cinta están activadas por defecto. Estas pruebas
no demuestran compatibilidad con todas las codificaciones o protecciones TZX.

### Modos de carga de cinta

La integración en desarrollo añade un selector junto al archivo: rápida por
defecto y auténtica como alternativa. El modo elegido se aplica al volver a
seleccionar la cinta. La carga rápida usa las trampas y aceleraciones de Fuse;
la auténtica las desactiva y reproduce los pulsos a velocidad de emulación
normal. Si un cargador es incompatible con el modo rápido, se puede seleccionar
el auténtico y volver a abrir la cinta. Insertar el archivo no garantiza que
el programa haya terminado de cargar; hay que comprobar la pantalla.

La prueba ampliada usa programas BASIC originales y comprueba por separado la
ejecución y el estado de reproducción. En esa ejecución el smoke midió 245 ms
para TAP rápido y 228 ms para TZX rápido; en modo auténtico midió 10,398 ms
para TAP y 10,397 ms para TZX. La velocidad volvió a 49.98 fotogramas/s después
de la carga rápida. Son mediciones de esos programas y ese runner, no garantías
para otros archivos o equipos.

## Preparación para otros modelos

Fuse incluye los identificadores `128`, `plus2a` y `plus3`. El primero requiere
dos bancos de ROM de 16 KiB y los otros dos cuatro bancos de 16 KiB cada uno.
La ROM debe seguir seleccionándose localmente y no incluirse en el paquete.
Los tres modelos tienen ocho bancos RAM de 16 KiB: en el mapa normal los
bancos 5 y 2 están fijos, y el banco superior se selecciona con el puerto de
paginación; los bancos 5 y 7 pueden actuar como pantalla. +2A/+3 añaden
selección de cuatro ROM y configuraciones de paginación con RAM en las cuatro
ventanas; +3 incorpora además el hardware de disquete.

La integración en desarrollo permite seleccionar 48K o 128K antes de iniciar.
Para 128K solicita un archivo `.rom` local de 32 KiB, con los bancos ROM 0 y 1
de 16 KiB concatenados en ese orden. El cambio de modelo después del arranque
requiere recargar la página. Los archivos permanecen en el navegador; el paquete
WebAssembly no contiene ROM. +2A y +3 aún no están integrados.

La nueva prueba 128K usa las ROM de la revisión fijada solo en el runner
temporal y genera un snapshot Z80 original que escribe y lee los bancos 3 y 4
mediante el puerto 7FFD. También comprueba vídeo, controles, carga TAP/TZX y la API
de memoria. Esta implementación y su prueba aún necesitan validarse con un
build nuevo; los resultados 48K anteriores no demuestran soporte 128K.

### API experimental de memoria

`window.ZXMemory.pause()` detiene la ejecución y `resume()` la reanuda. Mientras
está pausada, `read(dirección)` y `write(dirección, valor)` operan sobre
direcciones lógicas Z80 de 0 a 65535; la escritura se limita a RAM actualmente
mapeada y rechaza ROM. `mappedRamBank(dirección)` devuelve el número de banco
RAM físico de 16 KiB mapeado o `null` si no es RAM. Los métodos de memoria
rechazan argumentos inválidos y acceso sin pausa. No exponen acceso directo a
bancos físicos no mapeados ni modifican memoria automáticamente.

El workflow anterior `fuse-browser-smoke.yml` no es adecuado para validar
esta integración: prepara automáticamente sus propias dependencias y usa
binarios antiguos sin el manifiesto exigido por el smoke consolidado. No debe
ejecutarse para verificar el vídeo 48K.

**Estado:** la integración 48K y las pruebas de cinta en ambos modos pasaron
ambos smokes en la ejecución 50153148324. La integración 128K aún no está
validada; los modelos +2A y +3 no están integrados.
