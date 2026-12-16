#!/usr/bin/env python3
"""Instrument Fuse null UI patch once, with checked anchors and no partial writes."""
from pathlib import Path
import ast
import sys

path = Path(sys.argv[1]) if len(sys.argv) == 2 else Path('tools/fuse-smoke/patch_fuse_emscripten.py')
source = path.read_text(encoding='utf-8')

# Do not modify an already instrumented source.
if 'zx_plot8_calls, zx_pixel_writes, zx_frame_end_calls' in source:
    print('Already instrumented; no changes')
    sys.exit(0)


def replace_exact(old, new, label):
    global source
    count = source.count(old)
    if count != 1:
        raise SystemExit(f'{label}: expected exactly one anchor, found {count}; no file modified')
    source = source.replace(old, new, 1)

# Fix original JavaScript telemetry mistakes if still present.
source = source.replace('Module.fuseScreenStats = {', 'Module.fuse48ScreenStats = {')
source = source.replace('width, height, frames, pc, totalTstates, is48k:',
                        'width, height, frames, pc, totalTstates: total_tstates, is48k:')

replace_exact('''#include "z80/z80.h"
EM_JS(void, fuse_browser_present,''',
'''#include "z80/z80.h"
static uint32_t zx_plot8_calls, zx_pixel_writes, zx_frame_end_calls;
EM_JS(void, fuse_browser_present,''', 'counter declarations')
replace_exact(''' int is_48k ), {''',
''' int is_48k, uint32_t plot8_calls, uint32_t pixel_writes,
 uint32_t frame_end_calls ), {''', 'EM_JS signature')
replace_exact('''romFnv1a: Module.fuse48RomInfo.fnv1a''',
'''romFnv1a: Module.fuse48RomInfo.fnv1a,
 plot8Calls: plot8_calls, pixelWrites: pixel_writes,
 frameEndCalls: frame_end_calls''', 'telemetry fields')
replace_exact(''' tstates,
 !strcmp( machine_current->id, "48" ) );''',
''' tstates,
 !strcmp( machine_current->id, "48" ),
 zx_plot8_calls, zx_pixel_writes, ++zx_frame_end_calls );''', 'frame-end call')

# Insert C instrumentation into the generated null_ui.c after the base patch
# has modified it. This runs as part of patch_null_ui, before path.write_text.
anchor = ''' path.write_text(source)

def main() -> None:'''
instrument = ''' pixel_anchor = "framebuffer[y * framebuffer_width + x] = colour;"
 if source.count(pixel_anchor) != 1:
  raise SystemExit("set_pixel write anchor not found exactly once")
 source = source.replace(pixel_anchor,
  "{ framebuffer[y * framebuffer_width + x] = colour; zx_pixel_writes++; }", 1)
 plot_start = source.find("uidisplay_plot8(")
 if plot_start < 0:
  raise SystemExit("uidisplay_plot8 missing")
 guard = "if( !framebuffer ) return;"
 plot_pos = source.find(guard, plot_start)
 if plot_pos < 0:
  raise SystemExit("uidisplay_plot8 framebuffer guard missing")
 source = source[:plot_pos] + "zx_plot8_calls++;\\n " + source[plot_pos:]
 path.write_text(source)

def main() -> None:'''
replace_exact(anchor, instrument, 'null_ui instrumentation')

# Validate complete resulting Python source before writing.
ast.parse(source, filename=str(path))
path.write_text(source, encoding='utf-8')
print('Instrumentation applied successfully:', path)
