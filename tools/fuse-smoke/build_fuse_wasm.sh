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
test "$(git -C "$fuse_dir" rev-parse HEAD)" = 1f77e1d49e69d898e37b626eb55b5b5fc0134702
test "$(git -C "$libspectrum_dir" rev-parse HEAD)" = 7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2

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
python3 "$root/tools/fuse-smoke/patch_fuse_emscripten.py" --ensure-canvas "$fuse_dir/fuse.html"

python3 - "$fuse_dir" <<'PY'
import hashlib
import json
import re
import sys
from pathlib import Path

build = Path(sys.argv[1])
source = (build / "roms/48.rom").read_bytes()
source_hash = hashlib.sha256(source).hexdigest()
expected_hash = "d55daa439b673b0e3f5897f99ac37ecb45f974d1862b4dadb85dec34af99cb42"
if len(source) != 16384 or source_hash != expected_hash:
    raise SystemExit("Pinned Spectrum 48K ROM does not match the reviewed ROM identity")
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
if packaged != source:
    raise SystemExit("Packaged Spectrum 48K ROM does not match the licensed source ROM")
manifest = {
    "fuseCommit": "1f77e1d49e69d898e37b626eb55b5b5fc0134702",
    "libspectrumCommit": "7d7ad8e3a9ea9bdefe2382dfc923d9e6340813d2",
    "rom48": {"bytes": len(packaged), "sha256": source_hash},
    "assets": {
        name: hashlib.sha256((build / name).read_bytes()).hexdigest()
        for name in ("fuse.js", "fuse.wasm", "fuse.data")
    },
}
(build / "fuse-build-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
print(json.dumps(manifest, indent=2))
PY
