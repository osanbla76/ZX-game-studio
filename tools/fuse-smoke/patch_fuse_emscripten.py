#!/usr/bin/env python3
"""Apply checked Emscripten path, scheduler, and canvas patches to Fuse."""

from pathlib import Path
import re
import sys


PRESENTATION = r'''#include "../uijoystick.c"

#ifdef __EMSCRIPTEN__
#include <stdint.h>
#include <emscripten.h>
#include "z80/z80.h"

EM_JS(void, fuse_browser_present,
      ( const unsigned char *pixels, int width, int height,
        uint32_t frames, uint32_t pc, double total_tstates,
        int is_48k, uint32_t pixels_written ), {
  const canvas = document.getElementById("canvas");
  if( !canvas ) throw new Error("Fuse canvas element is missing");
  const context = canvas.getContext("2d", { alpha: false });
  if( !context ) throw new Error("Could not create the Fuse 2D canvas context");
  if( canvas.width !== width || canvas.height !== height ) {
    canvas.width = width;
    canvas.height = height;
  }
  const image = context.createImageData(width, height);
  const source = HEAPU8.subarray(pixels, pixels + width * height);
  const palette = [
    0,0,0, 0,0,192, 192,0,0, 192,0,192,
    0,192,0, 0,192,192, 192,192,0, 192,192,192,
    0,0,0, 0,0,255, 255,0,0, 255,0,255,
    0,255,0, 0,255,255, 255,255,0, 255,255,255
  ];
  let pixelHash = 2166136261;
  let nonZeroPixels = 0;
  for( let i = 0, j = 0; i < source.length; i++, j += 4 ) {
    const colour = source[i] & 15;
    if( colour ) nonZeroPixels++;
    const paletteIndex = colour * 3;
    image.data[j] = palette[paletteIndex];
    image.data[j + 1] = palette[paletteIndex + 1];
    image.data[j + 2] = palette[paletteIndex + 2];
    image.data[j + 3] = 255;
    pixelHash = Math.imul(pixelHash ^ colour, 16777619) >>> 0;
  }
  context.putImageData(image, 0, 0);

  if( !Module.fuse48RomInfo ) {
    const rom = FS.readFile("/roms/48.rom");
    let romHash = 2166136261;
    for( let i = 0; i < rom.length; i++ )
      romHash = Math.imul(romHash ^ rom[i], 16777619) >>> 0;
    Module.fuse48RomInfo = {
      bytes: rom.length,
      fnv1a: romHash.toString(16).padStart(8, "0")
    };
  }
  Module.fuseScreenStats = {
    width, height, frames, pc, totalTstates, is48k: !!is_48k,
    pixelsWritten, nonZeroPixels,
    pixelHash: pixelHash.toString(16).padStart(8, "0"),
    romBytes: Module.fuse48RomInfo.bytes,
    romFnv1a: Module.fuse48RomInfo.fnv1a
  };
});

EM_JS(void, fuse_browser_canvas_init, ( int width, int height ), {
  const canvas = document.getElementById("canvas");
  if( !canvas ) throw new Error("Generated Fuse HTML is missing #canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.style.imageRendering = "pixelated";
  if( !canvas.getContext("2d", { alpha: false }) )
    throw new Error("Could not initialize the Fuse 2D canvas");
});
#endif
'''


def replace_once(text: str, old: str, new: str, description: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(
            f"Fuse source changed: expected {description} exactly once, found {count}"
        )
    return text.replace(old, new, 1)


def patch_paths(root: Path) -> None:
    path = root / "compat/linux/relative_paths.c"
    source = path.read_text()
    call = 'ssize_t retval = readlink( "/proc/self/exe", buffer, bufsize - 1 );'
    terminator = "buffer[ retval ] = '\\0';"
    source = replace_once(
        source,
        call,
        '''#ifdef __EMSCRIPTEN__
  if( !getcwd( buffer, bufsize ) ) {
    ui_error( UI_ERROR_ERROR, "Emscripten getcwd failed: %s", strerror( errno ) );
    fuse_abort();
  }
  return;
#else
  ''' + call,
        "Linux executable path readlink",
    )
    source = replace_once(
        source, terminator, terminator + "\n#endif /* __EMSCRIPTEN__ */",
        "Linux executable path terminator",
    )
    path.write_text(source)


def patch_main_loop(root: Path) -> None:
    path = root / "fuse.c"
    source = path.read_text()
    anchor = "static void\nfuse_dispatch_host_batch("
    callback = '''#ifdef __EMSCRIPTEN__
static void
fuse_browser_frame( void )
{
  if( fuse_exiting ) {
    emscripten_cancel_main_loop();
    return;
  }
  fuse_dispatch_legacy_batch();
}
#endif

'''
    loop = re.compile(
        r"(?m)^([ \t]*)while\( !fuse_exiting \) \{\s*\n"
        r"[ \t]*fuse_dispatch_legacy_batch\(\);\s*\n[ \t]*\}"
    )
    if source.count(anchor) != 1 or len(loop.findall(source)) != 1:
        raise SystemExit("Fuse main-loop source changed: refusing unverified patch")
    source = "#ifdef __EMSCRIPTEN__\n#include <emscripten/emscripten.h>\n#endif\n" + source
    source = source.replace(anchor, callback + anchor, 1)
    source = loop.sub(
        lambda match: '''#ifdef __EMSCRIPTEN__
          emscripten_set_main_loop( fuse_browser_frame, 50, 1 );
#else
          while( !fuse_exiting ) {
            fuse_dispatch_legacy_batch();
          }
#endif''',
        source,
        count=1,
    )
    path.write_text(source)


def patch_null_ui(root: Path) -> None:
    path = root / "ui/null/null_ui.c"
    source = path.read_text()
    source = replace_once(
        source,
        '#include "../uijoystick.c"\n',
        PRESENTATION,
        "null UI display include",
    )
    source = replace_once(
        source,
        '''void
uidisplay_frame_end( void )
{
#ifdef ENABLE_AUTOMATION
''',
        '''void
uidisplay_frame_end( void )
{
#ifdef __EMSCRIPTEN__
  fuse_browser_present( framebuffer, framebuffer_width, framebuffer_height,
                        spectrum_get_frame_count(), z80.pc.w,
                        (double)spectrum_get_frame_count() *
                          machine_current->timings.tstates_per_frame +
                          tstates,
                        !strcmp( machine_current->id, "48" ),
                        framebuffer_pixels_written );
#endif
#ifdef ENABLE_AUTOMATION
''',
        "null UI frame-end function",
    )
    source = replace_once(
        source,
        '''static libspectrum_byte *framebuffer;
static int framebuffer_width, framebuffer_height;

static void
set_pixel( int x, int y, libspectrum_byte colour )
{
  if( framebuffer && x >= 0 && y >= 0 && x < framebuffer_width &&
      y < framebuffer_height ) framebuffer[y * framebuffer_width + x] = colour;
}''',
        '''static libspectrum_byte *framebuffer;
static int framebuffer_width, framebuffer_height;
#ifdef __EMSCRIPTEN__
static uint32_t framebuffer_pixels_written;
#endif

static void
set_pixel( int x, int y, libspectrum_byte colour )
{
  if( framebuffer && x >= 0 && y >= 0 && x < framebuffer_width &&
      y < framebuffer_height ) {
    framebuffer[y * framebuffer_width + x] = colour;
#ifdef __EMSCRIPTEN__
    framebuffer_pixels_written++;
#endif
  }
}''',
        "null UI framebuffer pixel writer",
    )
    source = replace_once(
        source,
        '''int
uidisplay_init( int width, int height )
{
#ifdef ENABLE_AUTOMATION
''',
        '''int
uidisplay_init( int width, int height )
{
#ifdef __EMSCRIPTEN__
  framebuffer_width = width;
  framebuffer_height = height;
  framebuffer = libspectrum_new( libspectrum_byte, (size_t)width * height );
  if( !framebuffer ) return 1;
  memset( framebuffer, 0, (size_t)width * height );
  framebuffer_pixels_written = 0;
  fuse_browser_canvas_init( width, height );
#elif defined(ENABLE_AUTOMATION)
''',
        "null UI framebuffer initialization",
    )
    path.write_text(source)


def ensure_canvas(html_path: Path) -> None:
    html = html_path.read_text()
    canvas_tags = [
        match for match in re.finditer(r"<canvas\b[^>]*>", html, re.IGNORECASE)
        if re.search(r"\bid\s*=\s*(?:['\"]canvas['\"]|canvas(?=[\s>]))",
                     match.group(), re.IGNORECASE)
    ]
    runtime = re.search(
        r"<script\b[^>]*\bsrc\s*=\s*(?:['\"]fuse\.js['\"]|fuse\.js(?=[\s>]))[^>]*>",
        html,
        re.IGNORECASE,
    )
    if not runtime:
        raise SystemExit(f"Generated Fuse HTML has no fuse.js entry point: {html_path}")
    if len(canvas_tags) > 1:
        raise SystemExit(f"Generated Fuse HTML has multiple #canvas elements: {html_path}")
    if canvas_tags:
        if canvas_tags[0].start() > runtime.start():
            raise SystemExit(f"Generated #canvas appears after fuse.js starts: {html_path}")
        return

    markup = (
        '<div class="emscripten_border">'
        '<canvas class="emscripten" id="canvas" '
        'oncontextmenu="event.preventDefault()" tabindex="-1"></canvas>'
        '</div>'
    )
    html_path.write_text(html[:runtime.start()] + markup + html[runtime.start():])
    print(f"Inserted #canvas before fuse.js in {html_path}")


def main() -> None:
    if len(sys.argv) == 3 and sys.argv[1] == "--ensure-canvas":
        ensure_canvas(Path(sys.argv[2]).resolve())
        return
    if len(sys.argv) != 2:
        raise SystemExit(f"Usage: {sys.argv[0]} FUSE_SOURCE_DIRECTORY")
    root = Path(sys.argv[1]).resolve()
    if not (root / "fuse.c").is_file():
        raise SystemExit(f"Not a Fuse source directory: {root}")
    patch_paths(root)
    patch_main_loop(root)
    patch_null_ui(root)
    print("Applied checked Emscripten paths, main-loop, and framebuffer patches")


if __name__ == "__main__":
    main()
