#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
: "${FUSE_BUILD_ROOT:?Set FUSE_BUILD_ROOT to a new, empty build directory}"
mkdir -p "$FUSE_BUILD_ROOT"
libspectrum_dir="$FUSE_BUILD_ROOT/libspectrum"
fuse_dir="$FUSE_BUILD_ROOT/fuse"
test ! -e "$libspectrum_dir" && test ! -e "$fuse_dir"

git clone --depth 1 --no-checkout https://github.com/fuse-emulator/libspectrum.git "$libspectrum_dir"
git -C "$libspectrum_dir" fetch --depth 1 origin 7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2
git -C "$libspectrum_dir" checkout --detach FETCH_HEAD
git clone --depth 1 --no-checkout https://github.com/fuse-emulator/fuse.git "$fuse_dir"
git -C "$fuse_dir" fetch --depth 1 origin 1f77e1d49e69d898e37b626eb55b5b5fc0134702
git -C "$fuse_dir" checkout --detach FETCH_HEAD
test "$(git -C "$fuse_dir" rev-parse HEAD)" = 1f77e1d49e69d898e37b626eb55b5b5fc0134702
test "$(git -C "$libspectrum_dir" rev-parse HEAD)" = 7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2

if test -n "${ZX48_ROM_PATH:-}"; then
  cmp "$ZX48_ROM_PATH" "$fuse_dir/roms/48.rom" || {
    echo 'Private 48K ROM does not match the pinned Fuse ROM' >&2
    exit 1
  }
fi

(
  cd "$libspectrum_dir"
  ./autogen.sh
  CFLAGS='-O2 -pthread' emconfigure ./configure --with-fake-glib --without-libgcrypt --without-libaudiofile --prefix="$FUSE_BUILD_ROOT/wasm-deps"
  gcc -O2 -o make-perl make-perl.c
  emmake make -j2
  test -s .libs/libspectrum.a
)

python3 "$root/tools/fuse-smoke/patch_fuse_emscripten.py" "$fuse_dir"
(
  cd "$fuse_dir"
  ./autogen.sh
  export LIBSPECTRUM_CFLAGS="-I$libspectrum_dir"
  export LIBSPECTRUM_LIBS="$libspectrum_dir/.libs/libspectrum.a"
  CFLAGS='-O2 -pthread' LDFLAGS='-pthread -sINITIAL_MEMORY=134217728' emconfigure ./configure --with-null-ui --disable-sdl2 --without-gtk --disable-internal-tests
  emmake make -j2 fuse.html
  for file in fuse.html fuse.js fuse.wasm fuse.data; do test -s "$file"; done
)
python3 "$root/tools/fuse-smoke/patch_fuse_emscripten.py" --ensure-canvas "$fuse_dir/fuse.html"

python3 - "$fuse_dir" <<'PY'
import hashlib
import json
import re
import sys
from pathlib import Path

build = Path(sys.argv[1])
data = (build / "fuse.data").read_bytes()
metadata = (build / "fuse.js").read_text()
if re.search(r'filename\s*:\s*["\']/roms/[^"\']+\.rom["\']', metadata, re.IGNORECASE):
    raise SystemExit("Refusing to distribute a ROM embedded in fuse.data")
if b"/roms/" in data or b"48.rom" in data:
    raise SystemExit("Refusing to distribute ROM paths or bytes in fuse.data")
for rom in (build / "roms").glob("*.rom"):
    contents = rom.read_bytes()
    if contents and contents in data:
        raise SystemExit(f"Refusing to distribute ROM contents: {rom.name}")
for symbol in ("callMain", "FS", "HEAPU8", "_malloc", "_free",
               "_fuse_browser_key_press", "_fuse_browser_key_release",
               "_fuse_browser_release_all_keys", "_fuse_browser_keyboard_row",
               "_fuse_browser_kempston",
               "_fuse_browser_tape_state", "_fuse_browser_load_buffer",
               "_fuse_browser_pause", "_fuse_browser_memory_read",
               "_fuse_browser_memory_bank", "_fuse_browser_memory_write",
               "_fuse_browser_select_machine", "_fuse_browser_machine_capabilities",
               "_fuse_browser_save_snapshot"):
    if symbol not in metadata:
        raise SystemExit(f"Emscripten runtime does not export {symbol}")
manifest = {
    "assets": {
        name: hashlib.sha256((build / name).read_bytes()).hexdigest()
        for name in ("fuse.js", "fuse.wasm", "fuse.data")
    },
    "romEmbedded": False,
}
(build / "fuse-build-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
PY
