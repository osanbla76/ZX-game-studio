ZX OSpectrum v0.3 - manual Netlify deployment

This package uses the 48K/128K WebAssembly runtime tested in GitHub Actions
run 50338753435. It adds numeric controls and 48K/128K switching without
reloading. Spectrum +2A/+3 and disk loading are not included. No ROMs or
games are included.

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

The original logo, Jugar/BASIC/Proyecto navigation and the existing sections
are preserved. The 0-9 controls appear in one row, followed by ENTER, ESC,
SPACE and PAUSA, above the touch joystick. ESC sends BREAK (CAPS SHIFT +
SPACE). The four configurable action buttons form a diamond: JUMP, ACT 1,
ACT 2 and FIRE. Each can map to a Spectrum keyboard key or the selected
joystick mode; mappings are saved locally per model and game filename.
The touch joystick offers Cursor, Sinclair 1 and Sinclair 2. Select the
matching joystick type in the game. Native Kempston remains disabled pending
resolution of a release-state failure.
The standard controls smoke tests Cursor/Sinclair and keyboard-matrix input.
The separate joystick-smoke.cjs retains the experimental Kempston port test;
its release-state failure is not part of the standard regression gate.
The approved interrupted white border remains pending: its exact reference
was not available, so the original logo is displayed without a replacement.

When an emulator is running, model changes can offer to save an SZX snapshot
before switching. If a target ROM is not loaded, the browser pauses, clears the
display and prompts for that ROM. ESC is implemented as BREAK (CAPS SHIFT +
SPACE), because the original Spectrum has no dedicated ESC key. Numeric
buttons, ENTER and SPACE send Fuse keyboard-matrix press/release events.
Virtual controls remain available in fullscreen.

This build requires WebAssembly shared memory, SharedArrayBuffer and
cross-origin isolation. If the browser lacks these features or the hosting
headers are missing, the emulator cannot start. Safari on iPhone has not
been tested; installation or operation there is not guaranteed. On a
supported iPhone, use Safari's Share > Add to Home Screen to try the PWA.

The existing Jugar, BASIC and Proyecto sections are retained. The model
selector exposes only validated 48K and 128K models. Spectrum +2A/+3 and disk
loading are not included in this preview.
Runtime SHA-256 hashes are in fuse-test/runtime/fuse-build-manifest.json.

Fuse source: https://github.com/fuse-emulator/fuse/tree/1f77e1d49e69d898e37b626eb55b5b5fc0134702
libspectrum source: https://github.com/fuse-emulator/libspectrum/tree/7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2
See the included Fuse and libspectrum license files.
