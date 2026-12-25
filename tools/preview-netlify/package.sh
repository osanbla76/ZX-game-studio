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

python3 - "$overlay/../.." <<'PY'
from pathlib import Path
import sys

root = Path(sys.argv[1])
originals = {
    'logo.jpg': 'assets/branding/logo.jpg',
    'icon-192.png': 'assets/branding/icon-192.png',
    'icon-512.png': 'assets/branding/icon-512.png',
    'icono JUGAR.jpg': 'assets/navigation/icono JUGAR.jpg',
    'icono PROGRAMAR.jpg': 'assets/navigation/icono PROGRAMAR.jpg',
    'icono BIBLIOTECA.jpg': 'assets/navigation/icono BIBLIOTECA.jpg',
    'icono DEPURAR.jpg': 'assets/navigation/icono DEPURAR.jpg',
    'icono ESQUEMATICOS.jpg': 'assets/navigation/icono ESQUEMATICOS.jpg',
    'icono IA.jpg': 'assets/navigation/icono IA.jpg',
    'icono AYUDA.jpg': 'assets/navigation/icono AYUDA.jpg',
    'flechas joystick.jpg': 'assets/controls/flechas joystick.jpg',
    'iconos teclado.png': 'assets/controls/iconos teclado.png',
    'iconos botones juego.jpg': 'assets/controls/iconos botones juego.jpg',
    'icono sonido.png': 'assets/actions/icono sonido.png',
    'icono mapas.png': 'assets/actions/icono mapas.png',
    'icono laboratorio.png': 'assets/actions/icono laboratorio.png',
    'icono captura.png': 'assets/actions/icono captura.png',
    'icono guardar.png': 'assets/actions/icono guardar.png',
    'icono cargar.png': 'assets/actions/icono cargar.png',
    'icono trucos.png': 'assets/actions/icono trucos.png',
    'icono configurar.png': 'assets/actions/icono configurar.png',
    'icono reiniciar.png': 'assets/actions/icono reiniciar.png',
    'icono programa.png': 'assets/actions/icono programa.png',
    'teclado 48K.png': 'assets/keyboards/teclado 48K.png',
    'teclado 128K.png': 'assets/keyboards/teclado 128K.png',
    'Teclado +2A.png': 'assets/keyboards/Teclado +2A.png',
    'teclado +3.png': 'assets/keyboards/teclado +3.png',
}
for original, copy in originals.items():
    if (root / original).read_bytes() != (root / copy).read_bytes():
        raise SystemExit(f'Original visual asset differs from its working copy: {original}')
PY

mkdir "$output"
unzip -q "$source_zip" -d "$output"
cp "$overlay/../../fuse-test/fuse-browser.js" "$output/fuse-test/fuse-browser.js"
patch --batch --forward -d "$output" -p1 < "$overlay/fuse-browser.patch"
cp "$overlay/_headers" "$overlay/sw.js" "$overlay/README.txt" \
  "$overlay/touch-controls.js" "$overlay/virtual-keyboards.js" \
  "$overlay/preview-redesign.js" "$output/"
cp -R "$overlay/../../assets" "$output/"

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
viewport = '<meta name="viewport" content="width=device-width,initial-scale=1">'
if html.count(viewport) != 1:
    raise SystemExit('Preview index has an unexpected viewport declaration')
html = html.replace(viewport,
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">')
title = '<title>Oscar ZX Studio v0.2</title>'
if html.count(title) != 1 or html.count('Oscar ZX Studio v0.2') != 2:
    raise SystemExit('Preview index branding differs from the approved baseline')
html = html.replace(title, '<title>ZX OSpectrum v0.3</title>')
html = html.replace('Oscar ZX Studio v0.2', 'ZX OSpectrum v0.3')
if html.count('src="logo.jpg"') != 1:
    raise SystemExit('Preview index has an unexpected logo reference')
html = html.replace('src="logo.jpg"', 'src="assets/branding/logo-transparent.png"')
html = html.replace('href="icon-192.png"', 'href="assets/branding/logo-transparent-180.png"')
for old, new in {
    'OSCAR ZX STUDIO<br>': 'ZX OSpectrum v0.3<br>',
    '<h2>Versión 0.2</h2>': '<h2>Versión 0.3</h2>',
    'Prototipo de interfaz v0.2': 'ZX OSpectrum v0.3',
}.items():
    if html.count(old) != 1:
        raise SystemExit(f'Preview index has unexpected text: {old}')
    html = html.replace(old, new)
scripts = (
    '<script src="./touch-controls.js"></script>'
    '<script src="./virtual-keyboards.js"></script>'
)
index.write_text(html.replace(anchor, anchor + scripts))
manifest_path = root / 'manifest.webmanifest'
web_manifest = json.loads(manifest_path.read_text())
web_manifest['name'] = 'ZX OSpectrum v0.3'
web_manifest['short_name'] = 'ZX OSpectrum'
web_manifest['icons'] = [
    {'src': f'assets/branding/logo-transparent-{size}.png',
     'sizes': f'{size}x{size}', 'type': 'image/png', 'purpose': 'any'}
    for size in (192, 512)
]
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
node --check "$output/virtual-keyboards.js"
node --check "$output/preview-redesign.js"
node --check "$output/sw.js"
