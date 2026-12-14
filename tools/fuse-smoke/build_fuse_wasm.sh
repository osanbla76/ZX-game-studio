#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
libspectrum_dir=/tmp/libspectrum
fuse_dir=/tmp/fuse

git clone --depth 1 --no-checkout https://github.com/fuse-emulator/libspectrum.git "$libspectrum_dir"
git -C "$libspectrum_dir" fetch --depth 1 origin 7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2
git -C "$libspectrum_dir" checkout --detach FETCH_HEAD
git clone --depth 1 --no-checkout https://github.com/fuse-emulator/fuse.git "$fuse_dir"
git -C "$fuse_dir" fetch --depth 1 origin 1f77e1d49e69d898e37b626eb55b5b5fc0134702
git -C "$fuse_dir" checkout --detach FETCH_HEAD
git -C "$fuse_dir" rev-parse HEAD
git -C "$libspectrum_dir" rev-parse HEAD

(
  cd "$libspectrum_dir"
  ./autogen.sh
  CFLAGS='-O2 -pthread' emconfigure ./configure --with-fake-glib --without-libgcrypt --without-libaudiofile --prefix=/tmp/wasm-deps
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

python3 - "$fuse_dir" <<'PY'
import hashlib
import re
import sys
from pathlib import Path

build = Path(sys.argv[1])
source = (build / "roms/48.rom").read_bytes()
data = (build / "fuse.data").read_bytes()
metadata = (build / "fuse.js").read_text()
match = re.search(
    r'["\']?filename["\']?\s*:\s*["\']/roms/48\.rom["\']\s*,\s*'
    r'["\']?start["\']?\s*:\s*(\d+)\s*,\s*'
    r'["\']?end["\']?\s*:\s*(\d+)',
    metadata,
)
if not match:
    raise SystemExit("48K ROM is absent from Emscripten preload manifest")
start, end = map(int, match.groups())
packaged = data[start:end]
if len(source) != 16384 or packaged != source:
    raise SystemExit("Packaged Spectrum 48K ROM does not match the licensed source ROM")
print(f"48K ROM bytes: {len(packaged)}")
print(f"48K ROM SHA-256: {hashlib.sha256(packaged).hexdigest()}")
PY
