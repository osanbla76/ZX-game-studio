ZX OSpectrum Preview 0.2 - manual Netlify deployment

This package uses the unchanged 48K/128K WebAssembly runtime tested in
GitHub Actions run 50176881802. This package and its Netlify deployment
have not yet passed that run's full functional tests. No ROMs or games
are included.

Deploy:
1. Extract the complete ZIP to a folder. The folder must contain index.html,
   _headers, sw.js and the fuse-test directory directly inside it.
2. Sign in to Netlify and open https://app.netlify.com/drop .
3. Drag the extracted folder onto the deployment area. Use a separate site;
   do not deploy over your production site.
4. Open the HTTPS URL Netlify provides. Netlify must apply the included
   _headers file: COOP same-origin, COEP require-corp and CORP same-origin.
   The WebAssembly response must have Content-Type: application/wasm.
5. On the site, select Spectrum 48K or 128K and a legally obtained local
   .rom file, then click Iniciar. 48K needs 16,384 bytes; 128K needs
   32,768 bytes, ROM 0 followed by ROM 1.

Files selected as ROMs or games are read in the browser, not uploaded.
TAP/TZX tape and SNA/Z80 snapshots can be selected locally. Fast tape
loading is the default; authentic loading is selectable. A service worker
caches the application and runtime after a successful online visit.
Do not open index.html directly via file://.

This build requires WebAssembly shared memory, SharedArrayBuffer and
cross-origin isolation. If the browser lacks these features or the hosting
headers are missing, the emulator cannot start. Safari on iPhone has not
been tested; installation or operation there is not guaranteed. On a
supported iPhone, use Safari's Share > Add to Home Screen to try the PWA.

The interface is unchanged from the verified Preview 0.1 package. The
separately described complete-navigation/library interface was not found.
Spectrum +2A/+3 and disk loading are not included in this preview.
Runtime SHA-256 hashes are in fuse-test/runtime/fuse-build-manifest.json.

Fuse source: https://github.com/fuse-emulator/fuse/tree/1f77e1d49e69d898e37b626eb55b5b5fc0134702
libspectrum source: https://github.com/fuse-emulator/libspectrum/tree/7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2
See the included Fuse and libspectrum license files.
