#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
  echo "Usage: bash package.sh PREVIEW_01_ZIP NEW_OUTPUT_DIRECTORY" >&2
  exit 2
fi

source_zip=$(realpath "$1")
output=$2
overlay=$(cd "$(dirname "$0")" && pwd)

python3 - "$source_zip" <<'PY'
import hashlib
import sys
import zipfile

path = sys.argv[1]
expected_sha = '39bf0592ccfba29122aff02f5d432c36bc3632a21b783007029b4108ede43f56'
if hashlib.sha256(open(path, 'rb').read()).hexdigest() != expected_sha:
    raise SystemExit('Preview 0.1 archive hash does not match the verified artifact')
expected = {
    'FUSE-COPYING.txt', 'LIBSPECTRUM-COPYING.txt', 'README.txt',
    'fuse-test/fuse-browser.js', 'fuse-test/runtime/fuse-build-manifest.json',
    'fuse-test/runtime/fuse.data', 'fuse-test/runtime/fuse.js',
    'fuse-test/runtime/fuse.wasm', 'icon-192.png', 'icon-512.png',
    'index.html', 'logo.jpg', 'manifest.webmanifest', 'sw.js',
}
with zipfile.ZipFile(path) as archive:
    names = archive.namelist()
    if len(names) != len(expected) or set(names) != expected:
        raise SystemExit('Unexpected files in the Preview 0.1 archive')
PY

mkdir "$output"
unzip -q "$source_zip" -d "$output"
patch --batch --forward -d "$output" -p1 < "$overlay/fuse-browser.patch"
cp "$overlay/_headers" "$overlay/sw.js" "$overlay/README.txt" "$overlay/touch-controls.js" "$output/"

python3 - "$output" <<'PY'
import hashlib
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
index = root / 'index.html'
html = index.read_text()
anchor = '<script src="./fuse-test/fuse-browser.js"></script>'
if html.count(anchor) != 1:
    raise SystemExit('Preview index has an unexpected browser adapter')
title = '<title>Oscar ZX Studio v0.2</title>'
if html.count(title) != 1 or html.count('Oscar ZX Studio v0.2') != 2:
    raise SystemExit('Preview index branding differs from the approved baseline')
html = html.replace(title, '<title>ZX OSpectrum v0.3</title>')
html = html.replace('Oscar ZX Studio v0.2', 'ZX OSpectrum v0.3')
for old, new in {
    'OSCAR ZX STUDIO<br>': 'ZX OSpectrum v0.3<br>',
    '<h2>Versión 0.2</h2>': '<h2>Versión 0.3</h2>',
    'Prototipo de interfaz v0.2': 'ZX OSpectrum v0.3',
}.items():
    if html.count(old) != 1:
        raise SystemExit(f'Preview index has unexpected text: {old}')
    html = html.replace(old, new)
index.write_text(html.replace(anchor, anchor + '<script src="./touch-controls.js"></script>'))
manifest_path = root / 'manifest.webmanifest'
web_manifest = json.loads(manifest_path.read_text())
web_manifest['name'] = 'ZX OSpectrum v0.3'
web_manifest['short_name'] = 'ZX OSpectrum'
manifest_path.write_text(json.dumps(web_manifest) + '\n')
runtime = root / 'fuse-test/runtime'
manifest = json.loads((runtime / 'fuse-build-manifest.json').read_text())
if manifest.get('romEmbedded') is not False:
    raise SystemExit('Runtime is not declared ROM-free')
for name, expected in manifest['assets'].items():
    actual = hashlib.sha256((runtime / name).read_bytes()).hexdigest()
    if actual != expected:
        raise SystemExit(f'Runtime hash mismatch: {name}')
if any(path.suffix.lower() in {'.rom', '.tap', '.tzx', '.dsk', '.sna', '.z80'}
       for path in root.rglob('*') if path.is_file()):
    raise SystemExit('Unexpected ROM or media file in preview package')
PY
node --check "$output/fuse-test/fuse-browser.js"
node --check "$output/touch-controls.js"
node --check "$output/sw.js"
