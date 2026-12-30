#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 || -e $2 ]]; then
  echo "Usage: bash package-preview-04.sh VERIFIED_PREVIEW_01_ZIP NEW_OUTPUT_DIRECTORY" >&2
  exit 2
fi

source_zip=$(realpath "$1")
output=$2
root=$(cd "$(dirname "$0")/../.." && pwd)

python3 - "$source_zip" "$root" "$output" <<'PY'
from pathlib import Path, PurePosixPath
import hashlib
import json
import shutil
import stat
import sys
import zipfile

archive_path, source_root, output_path = map(Path, sys.argv[1:])
expected_sha = '3ce35df13fd7648373bb350abd91e296ddb06fa39e342b8d726d5b4778dcb722'
if hashlib.sha256(archive_path.read_bytes()).hexdigest() != expected_sha:
    raise SystemExit('Verified Preview 0.1 runtime archive hash mismatch')

expected_archive = {
    'FUSE-COPYING.txt', 'LIBSPECTRUM-COPYING.txt', 'README.txt',
    'fuse-test/fuse-browser.js', 'fuse-test/runtime/fuse-build-manifest.json',
    'fuse-test/runtime/fuse.data', 'fuse-test/runtime/fuse.js',
    'fuse-test/runtime/fuse.wasm', 'icon-192.png', 'icon-512.png',
    'index.html', 'logo.jpg', 'manifest.webmanifest', 'sw.js',
}
runtime_names = (
    'fuse-test/runtime/fuse-build-manifest.json',
    'fuse-test/runtime/fuse.data',
    'fuse-test/runtime/fuse.js',
    'fuse-test/runtime/fuse.wasm',
)

if output_path.exists():
    raise SystemExit(f'Refusing to overwrite output directory: {output_path}')
output_path.mkdir(parents=True)
with zipfile.ZipFile(archive_path) as archive:
    infos = archive.infolist()
    names = [item.filename for item in infos]
    if len(names) != len(expected_archive) or set(names) != expected_archive:
        raise SystemExit('Unexpected files in verified Preview 0.1 runtime archive')
    if archive.testzip():
        raise SystemExit('Verified runtime archive failed CRC validation')
    for item in infos:
        name = PurePosixPath(item.filename)
        mode = item.external_attr >> 16
        kind = stat.S_IFMT(mode)
        if name.is_absolute() or '..' in name.parts or kind == stat.S_IFLNK:
            raise SystemExit(f'Unsafe runtime archive entry: {item.filename}')
    files = {name: archive.read(name) for name in runtime_names}

manifest = json.loads(files['fuse-test/runtime/fuse-build-manifest.json'])
if manifest.get('romEmbedded') is not False:
    raise SystemExit('Runtime is not declared ROM-free')
for name in ('fuse.js', 'fuse.wasm', 'fuse.data'):
    digest = hashlib.sha256(files[f'fuse-test/runtime/{name}']).hexdigest()
    if digest != manifest['assets'].get(name):
        raise SystemExit(f'Runtime hash mismatch: {name}')

application_files = (
    'index.html', 'manifest.webmanifest', 'sw.js', 'logo.jpg',
    'icon-192.png', 'icon-512.png',
    'fuse-test/fuse-browser.js', 'fuse-test/local-experience.js',
    'tools/preview-netlify/_headers',
    'tools/preview-netlify/touch-controls.js',
    'tools/preview-netlify/virtual-keyboards.js',
    'tools/preview-netlify/preview-redesign.js',
    'tools/preview-netlify/carcasa-ui.js',
    'tools/preview-netlify/original-shell-integration.js',
    'tools/preview-netlify/mobile-responsive.css',
    'tools/preview-netlify/basic-tap.js',
    'tools/preview-netlify/games-library.js',
    'tools/preview-netlify/pokes.js',
)
for relative in application_files:
    source = source_root / relative
    if not source.is_file():
        raise SystemExit(f'Missing Preview 0.4 source file: {relative}')
    target_name = '_headers' if relative.endswith('/_headers') else relative
    target = output_path / target_name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)

assets_source = source_root / 'assets'
assets_target = output_path / 'assets'
if not assets_source.is_dir():
    raise SystemExit('Original visual assets are unavailable')
shutil.copytree(assets_source, assets_target)

for name, content in files.items():
    target = output_path / name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)

for name in ('FUSE-COPYING.txt', 'LIBSPECTRUM-COPYING.txt'):
    with zipfile.ZipFile(archive_path) as archive:
        (output_path / name).write_bytes(archive.read(name))

(output_path / 'README-PREVIEW-0.4.txt').write_text(
    'ZX OSpectrum Preview 0.4 — Carcasa Negra\n\n'
    'This package contains the browser application and the verified ROM-free Fuse runtime.\n'
    'No ROMs or games are included. Import only files you are legally entitled to use.\n'
    'TAP/TZX and snapshots are supported; ZIP is a local container for supported files.\n'
    'DSK loading is disabled and not claimed as supported. Native Kempston remains disabled.\n'
    'Run over HTTPS with cross-origin isolation headers; do not open index.html via file://.\n'
    'Fullscreen may use an in-page fallback on browsers that restrict the Fullscreen API.\n'
    'ROM files and imported games remain on this device.\n'
    'BIBLIOTECA stores personal games and optional covers in this browser; no games are included.\n'
    'PROGRAMAR supports named local programs; its BASIC-to-TAP syntax is limited.\n'
    'Mobile JUGAR and PROGRAMAR support portrait and landscape; BASIC selection and clipboard use native browser editing.\n'
    'The mobile BASIC toolbar scrolls horizontally; device-specific long-press behavior requires physical-device testing.\n'
    'TRUCOS imports local POK files and applies validated RAM writes to an active supported Fuse session.\n'
    'Trainer/game compatibility must be declared by the user; it is not guaranteed. No cheats or games are bundled.\n',
    encoding='utf-8'
)

for path in output_path.rglob('*'):
    if not path.is_file():
        continue
    if path.suffix.lower() in {'.rom', '.tap', '.tzx', '.sna', '.z80', '.szx', '.dsk', '.zip'}:
        raise SystemExit(f'Unexpected ROM or game in Preview 0.4 package: {path.relative_to(output_path)}')

print(f'Prepared Preview 0.4 package tree: {output_path}')
PY

node --check "$output/fuse-test/fuse-browser.js"
node --check "$output/fuse-test/local-experience.js"
node --check "$output/tools/preview-netlify/touch-controls.js"
node --check "$output/tools/preview-netlify/virtual-keyboards.js"
node --check "$output/tools/preview-netlify/preview-redesign.js"
node --check "$output/tools/preview-netlify/carcasa-ui.js"
node --check "$output/tools/preview-netlify/basic-tap.js"
node --check "$output/tools/preview-netlify/games-library.js"
node --check "$output/tools/preview-netlify/pokes.js"
