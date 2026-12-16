#!/usr/bin/env python3
"""One-time modification of the recovered Fuse Emscripten patch; no Fuse rebuild here."""
from pathlib import Path
import sys
p=Path(sys.argv[1] if len(sys.argv)>1 else 'tools/fuse-smoke/patch_fuse_emscripten.py')
s=p.read_text(encoding='utf-8')
changes=[
 ('Module.fuseScreenStats = {','Module.fuse48ScreenStats = {'),
 ('width, height, frames, pc, totalTstates, is48k: !!is_48k,','width, height, frames, pc, totalTstates: total_tstates, is48k: !!is_48k,'),
 ('romFnv1a: Module.fuse48RomInfo.fnv1a','romFnv1a: Module.fuse48RomInfo.fnv1a,\n plot8Calls: HEAPU32[($0 >>> 2)]')
]
# The third substitution requires an actual pointer, so don't apply it.
for old,new in changes[:2]:
 if old in s: s=s.replace(old,new,1)
# Instrument the C framebuffer writer and frame presentation, with a stable EM_JS pointer.
needle='''#include "z80/z80.h"
EM_JS(void, fuse_browser_present,'''
replacement='''#include "z80/z80.h"
static uint32_t zx_plot8_calls, zx_pixel_writes, zx_frame_end_calls;
EM_JS(void, fuse_browser_present,'''
if s.count(needle)!=1:raise SystemExit('Expected EM_JS anchor missing; no changes written')
s=s.replace(needle,replacement,1)
s=s.replace(''' int is_48k ), {''',''' int is_48k, uint32_t plot8_calls, uint32_t pixel_writes,
 uint32_t frame_end_calls ), {''',1)
old='''romFnv1a: Module.fuse48RomInfo.fnv1a'''
new='''romFnv1a: Module.fuse48RomInfo.fnv1a,
 plot8Calls: plot8_calls, pixelWrites: pixel_writes,
 frameEndCalls: frame_end_calls'''
if s.count(old)!=1:raise SystemExit('Telemetry anchor missing; no changes written')
s=s.replace(old,new,1)
old=''' tstates,
 !strcmp( machine_current->id, "48" ) );'''
new=''' tstates,
 !strcmp( machine_current->id, "48" ),
 zx_plot8_calls, zx_pixel_writes, ++zx_frame_end_calls );'''
if s.count(old)!=1:raise SystemExit('Presentation call anchor missing; no changes written')
s=s.replace(old,new,1)
# insert instrumentation in C source by replacing exact source statements at patch application time
old=''' path.write_text(source)

def main() -> None:'''
new=''' # Instrument actual pixel writes and plot8 calls; preserve existing logic.
 pixel_anchor = "framebuffer[y * framebuffer_width + x] = colour;"
 plot_anchor = "if( !framebuffer ) return;"
 if source.count(pixel_anchor) != 1:
  raise SystemExit("Unexpected set_pixel implementation")
 source = source.replace(pixel_anchor,
  "{ framebuffer[y * framebuffer_width + x] = colour; zx_pixel_writes++; }", 1)
 plot_start = source.find("uidisplay_plot8(")
 if plot_start < 0:
  raise SystemExit("uidisplay_plot8 missing")
 plot_pos = source.find(plot_anchor, plot_start)
 if plot_pos < 0:
  raise SystemExit("plot8 framebuffer guard missing")
 source = source[:plot_pos] + "zx_plot8_calls++;\\n " + source[plot_pos:]
 path.write_text(source)

def main() -> None:'''
if s.count(old)!=1:raise SystemExit('patch_null_ui ending anchor missing; no changes written')
s=s.replace(old,new,1)
compile(s,str(p),'exec')
p.write_text(s,encoding='utf-8')
print('Patched',p,'for plot8/pixel/frame instrumentation')
