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

The supplied original images are preserved byte-for-byte at the repository
root and copied into assets/branding, assets/navigation, assets/controls,
assets/actions and assets/keyboards. The package validates each copy against
its original. No replacement artwork or image recompression is used.

The seven approved navigation icons are shown; sections not yet implemented
are marked as in preparation. The existing game, BASIC editor and help/project
content remain accessible. Spectrum Dark uses charcoal panels, high-contrast
text and restrained rainbow accents. A transparent display copy of the
original logo is used for the header, startup screen and PWA icons; the
original file is unchanged. The operating system controls icon rendering. The
interrupted white border remains pending because its exact reference is not
available.

The 48K and 128K keyboard references have individual accessible touch areas
connected to the Fuse keyboard matrix, including simultaneous modifier keys.
The +2A and +3 images are visual-only references; selecting them in the
keyboard-layout control does not change the emulated machine. Keyboard zoom
and horizontal scrolling increase mobile touch-target size. A text keyboard
remains available as an accessible alternative. In landscape mobile layout,
the joystick is positioned at the left of the display and the action diamond
at the right; safe-area insets are respected. Physical arrow keys and the
existing configurable action mappings remain intact.

The virtual keyboard offers ORIGINAL (the supplied model-specific image) and
STANDARD QWERTY modes. The selected mode is stored locally when browser
storage is available. STANDARD uses larger keys and horizontal scrolling on
small screens; both modes send the same Fuse matrix inputs and support
simultaneous CAPS SHIFT and SYMBOL SHIFT. The supplied images have not yet
been fully audited for historical accuracy.

The 0-9 controls appear in one row, followed by ENTER, ESC, SPACE and PAUSA.
The approved original FIRE/JUMP/ACT 1/ACT 2 artwork and eight-direction
joystick artwork are used. ESC sends BREAK (CAPS SHIFT + SPACE). The four
configurable action buttons form a diamond and can map to a Spectrum keyboard
key or the selected joystick mode; mappings are saved locally per model and
game filename. Cursor, Sinclair 1 and Sinclair 2 remain available. Native
Kempston remains disabled pending validation.

The standard controls smoke test verifies keyboard-matrix press/release,
navigation, original image loading and desktop/mobile layout in addition to
the existing 48K/128K controls regression. The separate joystick-smoke.cjs
retains the experimental Kempston port test; its release-state failure is not
part of the standard regression gate.
The standard controls smoke tests Cursor/Sinclair and keyboard-matrix input.
The separate joystick-smoke.cjs retains the experimental Kempston port test;
its release-state failure is not part of the standard regression gate.
The approved interrupted white border remains pending: its exact reference
was not available, so the original logo is displayed without a replacement.

The mobile JUGAR and PROGRAMAR layouts adapt to portrait and landscape.
PROGRAMAR's on-screen keys edit the BASIC text and preserve selections; SYMBOL
SHIFT selects a symbol for the next key, CAPS SHIFT toggles letter case, and
DELETE removes the selection or previous character. Native text selection and
the browser's long-press copy/cut/paste menu remain available. The BASIC
toolbar scrolls horizontally when necessary. RESET uses the existing confirmed
page-restart behavior. The mobile model selector uses the existing model
switching behavior and its runtime limitations.

For focused browser checks, serve a packaged preview with
tools/fuse-smoke/serve.py and run FUSE_SMOKE_URL=http://127.0.0.1:8765
node tools/fuse-smoke/mobile-layouts.cjs with Playwright available. Optionally
set BASELINE_URL to an M1 preview for a desktop geometry comparison and
SCREENSHOT_DIR to an existing directory to capture the four layouts.
The test uses a synthetic ROM, not a Spectrum ROM. Device-specific Safari and
Android long-press menus still require testing on actual devices.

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
