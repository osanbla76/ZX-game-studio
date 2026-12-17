# Prueba de inicio de Fuse WebAssembly

Estos archivos contienen un build experimental de Fuse 1.10.2. No están
conectados a la interfaz aprobada en `index.html`; esa interfaz no se modifica
en este hito.

## Alcance del hito 48K

`tools/fuse-smoke/patch_fuse_emscripten.py` adapta la null UI para enviar el
framebuffer de Fuse a un canvas de `320 × 240`: pantalla activa de `256 × 192`
más el borde. El build conserva el renderizador y ejecuta el bucle mediante
callbacks de Emscripten, para devolver el control a Chromium entre lotes de
emulación.

La ROM Spectrum 48K procede del repositorio upstream
[`fuse-emulator/fuse`](https://github.com/fuse-emulator/fuse), revisión
`1f77e1d49e69d898e37b626eb55b5b5fc0134702`, archivo `roms/48.rom`. Su tamaño es
16.384 bytes y SHA-256
`d55daa439b673b0e3f5897f99ac37ecb45f974d1862b4dadb85dec34af99cb42`.
El aviso upstream `roms/README.copyright` atribuye el copyright a Amstrad y
permite distribuir las ROM conservando el copyright; prohíbe venderlas por
separado o integrarlas en hardware. Se conserva el aviso y su procedencia en
[`ROM-LICENSE.txt`](ROM-LICENSE.txt). Esto documenta las condiciones declaradas
por Fuse upstream, no constituye asesoramiento legal.

El modo de vídeo del smoke (`FUSE_REQUIRE_48K_VIDEO=1`) verifica el manifiesto y
bytes empaquetados de la ROM, al
menos 1.400 fotogramas y 90 millones de T-states en 30 segundos, el cambio de
PC Z80, la geometría y los cambios de píxeles en origen y canvas. También
comprueba que Fuse seleccionó el modelo 48, y vigila `Aborted()`, errores del
navegador y la capacidad de respuesta del hilo principal.

## Estado comprobable

**El build modificado y la prueba de vídeo todavía no se han ejecutado.** En
este entorno no está instalado Emscripten (`emcc`/`emmake`), y no se descargará
ni instalará sin autorización. Por tanto, no se afirma que Fuse arranque esta
ROM, ejecute instrucciones Z80, avance ciclos o cambie la pantalla.

La revisión anterior del PR #1 comprobó solamente la respuesta del navegador
con un build anterior; no demuestra el hito de vídeo 48K. La ROM está en los
artefactos Fuse ya existentes, pero esta rama no actualiza los bundles
publicados ni conecta la aplicación.

En esta rama se volvió a ejecutar el smoke de compatibilidad de 30 segundos
con el bundle anterior, `playwright-core` 1.66.0-alpha y Chromium 158 con
sandbox habilitado: los tres recursos respondieron HTTP 200,
`crossOriginIsolated` fue `true`, no hubo errores ni `Aborted()`, y
`TaskDuration` fue 0,47 s de 30,024 s (ratio 0,016). El resultado persistido
está en [`results/legacy-build-chromium-30s.json`](results/legacy-build-chromium-30s.json).
El informe marca `videoValidation: false`; no acredita la pantalla ni el Z80
del nuevo parche.

También se ejecutó el modo estricto contra ese mismo bundle anterior como
control negativo: falló con `video-telemetry-unavailable`, sin `Aborted()` ni
errores del navegador. El informe está en
[`results/strict-negative-control-old-bundle.json`](results/strict-negative-control-old-bundle.json).
Esto confirma que el harness no declara éxito de vídeo cuando faltan las nuevas
mediciones; no prueba el renderizador.

El smoke preexistente para PR conserva su modo de respuesta del navegador; el
modo estricto de vídeo se ejecuta en el workflow experimental, que conserva sus
disparadores actuales y permite ejecución manual con `workflow_dispatch`. No se
añaden ni alteran disparadores automáticos. La compilación requiere Emscripten
4.0.18 y las dependencias de construcción indicadas en el workflow. Con ese
toolchain ya disponible, `bash tools/fuse-smoke/build_fuse_wasm.sh` compila en
`/tmp/fuse` y `/tmp/libspectrum`. Este entorno tiene Playwright Core
1.66.0-alpha y Chromium 158 ya instalados; no se instaló Playwright 1.58.2. La
prueba funcional requiere primero generar el build Emscripten.

Pendiente: compilar Fuse con el parche, verificar el arranque real de la ROM,
confirmar ejecución Z80 y pantalla cambiante en Chromium, y guardar el informe
de esa ejecución. Teclado, sonido y carga de programas siguen fuera de alcance.
