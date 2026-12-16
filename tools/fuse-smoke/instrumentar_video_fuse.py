#!/usr/bin/env python3
"""Instrument the Fuse Emscripten patch, safely and idempotently."""
from pathlib import Path
import ast
import re
import sys

p = Path(sys.argv[1] if len(sys.argv) == 2 else 'tools/fuse-smoke/patch_fuse_emscripten.py')
s = p.read_text(encoding='utf-8')
if 'static uint32_t zx_plot8_calls, zx_pixel_writes, zx_frame_end_calls;' in s:
    print('Already instrumented; nothing to do')
    sys.exit(0)

def one(pattern, replacement, label, flags=0):
    global s
    updated, count = re.subn(pattern, replacement, s, count=1, flags=flags)
    if count != 1:
        raise SystemExit(f'{label}: anchor not found; file unchanged')
    s = updated

# Normalize telemetry property names from older source revisions.
s = s.replace('Module.fuseScreenStats = {', 'Module.fuse48ScreenStats = {')
s = s.replace('width, height, frames, pc, totalTstates, is48k:',
              'width, height, frames, pc, totalTstates: total_tstates, is48k:')

# Accept blank lines and spacing between includes and EM_JS.
one(r'(#include\s+"z80/z80\.h"\s*\n)(\s*)(EM_JS\s*\(\s*void\s*,\s*fuse_browser_present\s*,)',
    lambda m: m.group(1) + 'static uint32_t zx_plot8_calls, zx_pixel_writes, zx_frame_end_calls;\n' + m.group(2) + m.group(3),
    'counter declarations')
one(r'(int\s+is_48k\s*)\)\s*,\s*\{',
    lambda m: m.group(1) + ', uint32_t plot8_calls, uint32_t pixel_writes,\n uint32_t frame_end_calls ), {',
    'EM_JS signature')
one(r'romFnv1a:\s*Module\.fuse48RomInfo\.fnv1a',
    lambda m: m.group(0) + ',\n plot8Calls: plot8_calls, pixelWrites: pixel_writes,\n frameEndCalls: frame_end_calls',
    'telemetry fields')
one(r'(tstates\s*,\s*\n\s*!strcmp\(\s*machine_current->id\s*,\s*"48"\s*\)\s*)\);',
    lambda m: m.group(1) + ',\n zx_plot8_calls, zx_pixel_writes, ++zx_frame_end_calls );',
    'frame-end call')

# Instrument the original null UI C source at patch application time.
# The target anchor is inside patch_null_ui, immediately before def main.
anchor = re.compile(r'(?m)^(\s*)path\.write_text\(source\)\s*\n\s*\ndef main\(\) -> None:')
match = anchor.search(s)
if not match:
    raise SystemExit('patch_null_ui final write anchor missing; file unchanged')
block = ''' # Count actual framebuffer writes without changing their values.
 pixel_anchor = "framebuffer[y * framebuffer_width + x] = colour;"
 if source.count(pixel_anchor) != 1:
  raise SystemExit("set_pixel write anchor missing or ambiguous")
 source = source.replace(pixel_anchor,
  "{ framebuffer[y * framebuffer_width + x] = colour; zx_pixel_writes++; }", 1)
 plot_start = source.find("uidisplay_plot8(")
 if plot_start < 0:
  raise SystemExit("uidisplay_plot8 missing")
 guard = "if( !framebuffer ) return;"
 plot_pos = source.find(guard, plot_start)
 if plot_pos < 0:
  raise SystemExit("plot8 guard missing")
 source = source[:plot_pos] + "zx_plot8_calls++;\\n " + source[plot_pos:]
 path.write_text(source)

def main() -> None:'''
s = s[:match.start()] + block + s[match.end():]
ast.parse(s, filename=str(p))
p.write_text(s, encoding='utf-8')
print('Instrumentation patched:', p)
