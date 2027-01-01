# Oscar ZX Studio v0.2

Prototipo de interfaz web y móvil. **Fuse aún NO está integrado: no ejecuta juegos ni BASIC.**

Incluye teclado virtual, joystick, disparo, controles automáticos por orientación, editor de texto BASIC con almacenamiento local, exportación de texto `.bas`, selector de modelo y selector de archivo (sin ejecución).

## Actualizar GitHub Pages
Descomprime el ZIP. En `osanbla76/ZX-game-studio` sube a la raíz `index.html`, `manifest.webmanifest`, `sw.js`, reemplazando los anteriores. Conserva `.nojekyll`, `.gitignore` y el README existente. Haz commit. Si Safari sigue mostrando v0.1, recarga y borra la caché del sitio, porque el service worker anterior puede servir archivos guardados.

## Pendiente
Portar Fuse/libspectrum a WebAssembly, conseguir ROMs redistribuibles, comprobar +2A/+3, conectar controles y cargar juegos realmente. PWA sin iconos finales.

## Logo y acceso directo
El logo aportado por Oscar aparece en cabecera y como icono PWA (192/512 px) y Apple touch icon. Tras subir todos los archivos, borrar el acceso directo antiguo y volver a agregar desde Safari para actualizar el icono. No incluye Fuse todavía.
Oscar ZX Studio v0.2 - Actualización de publicación

## ESQUEMÁTICOS
La sección ESQUEMAS de la navegación abre el explorador técnico de 48K, 128K, +2A y +3. Incluye ocho categorías, búsqueda, diagramas funcionales y referencias externas; los diagramas son educativos y no sustituyen los esquemas eléctricos de cada revisión de placa. No incluye ROM ni documentos privados. Las fuentes y sus limitaciones se indican en cada ficha.
