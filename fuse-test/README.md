
# Prueba de inicio de Fuse WebAssembly

Estos archivos contienen un build de prueba de Fuse 1.10.2; no están conectados
a la interfaz aprobada de `index.html`.

El build conserva el `while (!fuse_exiting)` nativo. Para Emscripten, el workflow
`.github/workflows/fuse-wasm-mainloop-experimental.yml` sustituye únicamente ese
bucle por `emscripten_set_main_loop` a 50 Hz. Cada callback ejecuta un lote de
opcodes hasta el siguiente evento; después devuelve el control al event loop de
Chromium. Es planificación cooperativa en el hilo principal, no emulación en
un worker. El parche falla de forma explícita si el código fuente ya no
coincide con los anclajes esperados.

El build probado usó Emscripten 4.0.18, Fuse
`1f77e1d49e69d898e37b626eb55b5b5fc0134702` y libspectrum
`7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2`. El workflow de build obtiene
revisiones upstream superficiales; estas revisiones documentan el artefacto
validado, pero no fijan futuras ejecuciones del workflow.

El smoke test está en `.github/workflows/fuse-browser-smoke.yml` y
`tools/fuse-smoke/smoke.cjs`; Actions lo ejecuta manualmente o en PRs cuyo
destino sea `feature/fuse-integration`. Verifica respuestas HTTP 200 para los
recursos, aislamiento de origen cruzado, el banner de Fuse, una evaluación
JavaScript responsiva y que `TaskDuration` del hilo principal no exceda el 50 %
de una ventana medida de 30 segundos. También falla si detecta `Aborted()`.
El informe, los mensajes del navegador y el log del servidor se guardan como
artefacto de Actions. El servidor de prueba entrega
`Cross-Origin-Opener-Policy: same-origin` y
`Cross-Origin-Embedder-Policy: require-corp`, necesarios para el runtime con
hilos de Emscripten.

La comprobación manual anterior con Chromium sandboxed duró 12,007 segundos:
Fuse mostró su banner, `crossOriginIsolated` fue `true`, la evaluación
respondió y `TaskDuration` aumentó 0,093 s (ratio 0,008). La validación
automática de 30 segundos registra el resultado completo en el artefacto de
Actions; no demuestra emulación jugable.

El build usa null UI. No se verificaron vídeo Spectrum, teclado, sonido, ROM,
carga de cintas/discos ni ejecución de juegos. La interfaz publicada no se
modificó.
