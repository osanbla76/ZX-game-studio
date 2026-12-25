#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 || -e $2 ]]; then
  echo "Usage: bash stage-controls.sh SOURCE_DIRECTORY NEW_OUTPUT_DIRECTORY" >&2
  exit 2
fi

overlay=$(cd "$(dirname "$0")/../preview-netlify" && pwd)
cp -a "$1" "$2"
cp "$overlay/../../fuse-test/fuse-browser.js" "$2/fuse-test/fuse-browser.js"
patch --batch --forward -d "$2" -p1 < "$overlay/fuse-browser.patch"
cp "$overlay/touch-controls.js" "$overlay/virtual-keyboards.js" "$overlay/preview-redesign.js" "$2/"
cp -R "$overlay/../../assets" "$2/"

python3 - "$2" <<'PY'
from pathlib import Path
import sys

index = Path(sys.argv[1]) / 'index.html'
source = index.read_text()
anchor = '<script src="./fuse-test/fuse-browser.js"></script>'
if source.count(anchor) != 1:
    raise SystemExit('Unexpected preview adapter')
scripts = '<script src="./touch-controls.js"></script><script src="./virtual-keyboards.js"></script>'
index.write_text(source.replace(anchor, anchor + scripts))
PY
