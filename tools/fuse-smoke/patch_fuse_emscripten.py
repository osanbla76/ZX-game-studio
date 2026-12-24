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

static uint32_t zx_plot8_calls, zx_pixel_writes, zx_frame_end_calls;
extern uint32_t zx_browser_key_events, zx_browser_file_loads;
extern int zx_browser_last_load_result;

EM_JS(void, fuse_browser_present,
      ( const unsigned char *pixels, int width, int height,
        uint32_t frames, uint32_t pc, double total_tstates,
        int is_48k, uint32_t plot8_calls, uint32_t pixel_writes,
        uint32_t frame_end_calls, uint32_t key_events,
        uint32_t file_loads, int last_load_result ), {
  const canvas = document.getElementById("canvas");
  if( !canvas ) throw new Error("Fuse canvas element is missing");
  if( canvas.width !== width || canvas.height !== height ) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d", { alpha: false });
  if( !context ) throw new Error("Could not create the Fuse 2D canvas context");
  const image = context.createImageData(width, height);
  const source = HEAPU8.subarray(pixels, pixels + width * height);
  const palette = [
    0,0,0, 0,0,192, 192,0,0, 192,0,192,
    0,192,0, 0,192,192, 192,192,0, 192,192,192,
    0,0,0, 0,0,255, 255,0,0, 255,0,255,
    0,255,0, 0,255,255, 255,255,0, 255,255,255
  ];
  let pixelHash = 2166136261;
  for( let i = 0, j = 0; i < source.length; i++, j += 4 ) {
    const colour = source[i] & 15;
    const paletteIndex = colour * 3;
    image.data[j] = palette[paletteIndex];
    image.data[j + 1] = palette[paletteIndex + 1];
    image.data[j + 2] = palette[paletteIndex + 2];
    image.data[j + 3] = 255;
    pixelHash = Math.imul(pixelHash ^ colour, 16777619) >>> 0;
  }
  context.putImageData(image, 0, 0);

  if( !Module.fuse48RomInfo ) {
    const roms = (Module.zxRomPaths || ["/roms/48.rom"]).map(path => FS.readFile(path));
    let romHash = 2166136261;
    for( const rom of roms )
      for( let i = 0; i < rom.length; i++ )
        romHash = Math.imul(romHash ^ rom[i], 16777619) >>> 0;
    Module.fuse48RomInfo = {
      bytes: roms.reduce((sum, rom) => sum + rom.length, 0),
      fnv1a: romHash.toString(16).padStart(8, "0")
    };
  }
  Module.fuse48ScreenStats = {
    width, height, frames, pc, totalTstates: total_tstates, is48k: !!is_48k,
    plot8Calls: plot8_calls, pixelWrites: pixel_writes,
    frameEndCalls: frame_end_calls,
    keyEvents: key_events, loadedFiles: file_loads,
    lastLoadResult: last_load_result,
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
    source = replace_once(
        source,
        '#include "z80/z80.h"\n',
        '#include "z80/z80.h"\n#include "periph.h"\n#include "peripherals/joystick.h"\n#include "snapshot.h"\n#include "tape.h"\n#include "machines/specplus3.h"\n',
        "Fuse browser loader headers",
    )
    source = replace_once(
        source,
        '''/* What name were we called under? */''',
        '''#ifdef __EMSCRIPTEN__
uint32_t zx_browser_key_events, zx_browser_file_loads;
int zx_browser_last_load_result;
static int zx_browser_paused;
static int zx_browser_clock_reset;

EMSCRIPTEN_KEEPALIVE int
fuse_browser_kempston( int button, int pressed )
{
  int previous_output;
  if( button < -1 || button > JOYSTICK_BUTTON_FIRE ||
      ( pressed != 0 && pressed != 1 ) || ( button == -1 && pressed ) )
    return 1;
  if( !machine_current ||
      ( strcmp( machine_current->id, "48" ) &&
        strcmp( machine_current->id, "128" ) ) ) return 2;

  settings_current.joy_kempston = 1;
  periph_activate_type( PERIPH_TYPE_KEMPSTON, 1 );
  if( !periph_is_active( PERIPH_TYPE_KEMPSTON ) ) return 3;
  if( button == -1 ) return 0;

  previous_output = settings_current.joystick_keyboard_output;
  settings_current.joystick_keyboard_output = JOYSTICK_TYPE_KEMPSTON;
  joystick_press( JOYSTICK_KEYBOARD, (joystick_button)button, pressed );
  settings_current.joystick_keyboard_output = previous_output;
  return 0;
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_pause( int paused )
{
  if( paused != 0 && paused != 1 ) return 1;
  zx_browser_paused = paused;
  zx_browser_clock_reset = 1;
  return 0;
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_memory_read( int address )
{
  if( !zx_browser_paused || address < 0 || address > 0xffff ) return -1;
  return readbyte_internal( address );
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_memory_bank( int address )
{
  memory_page *page;
  if( !zx_browser_paused || address < 0 || address > 0xffff ) return -2;
  page = &memory_map_read[ address >> MEMORY_PAGE_SIZE_LOGARITHM ];
  return page->source == memory_source_ram ? page->page_num : -1;
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_memory_write( int address, int value )
{
  memory_page *read_page, *write_page;
  if( !zx_browser_paused || address < 0 || address > 0xffff ||
      value < 0 || value > 0xff ) return 1;
  read_page = &memory_map_read[ address >> MEMORY_PAGE_SIZE_LOGARITHM ];
  write_page = &memory_map_write[ address >> MEMORY_PAGE_SIZE_LOGARITHM ];
  if( read_page->source != memory_source_ram ||
      write_page->source != memory_source_ram || !write_page->writable ||
      read_page->page != write_page->page ) return 1;
  writebyte_internal( address, value );
  return 0;
}

EMSCRIPTEN_KEEPALIVE void
fuse_browser_key_press( int key )
{
  if( key == 0x20 || ( key >= 0x30 && key <= 0x39 ) ||
      ( key >= 0x61 && key <= 0x7a ) ||
      ( key >= 0x100 && key <= 0x102 ) ) {
    keyboard_press( (keyboard_key_name)key );
    zx_browser_key_events++;
  }
}

EMSCRIPTEN_KEEPALIVE void
fuse_browser_key_release( int key )
{
  if( key == 0x20 || ( key >= 0x30 && key <= 0x39 ) ||
      ( key >= 0x61 && key <= 0x7a ) ||
      ( key >= 0x100 && key <= 0x102 ) ) {
    keyboard_release( (keyboard_key_name)key );
    zx_browser_key_events++;
  }
}

EMSCRIPTEN_KEEPALIVE void
fuse_browser_release_all_keys( void )
{
  int button, previous_output = settings_current.joystick_keyboard_output;
  settings_current.joystick_keyboard_output = JOYSTICK_TYPE_KEMPSTON;
  for( button = JOYSTICK_BUTTON_LEFT; button <= JOYSTICK_BUTTON_FIRE; button++ )
    joystick_press( JOYSTICK_KEYBOARD, (joystick_button)button, 0 );
  settings_current.joystick_keyboard_output = previous_output;
  keyboard_release_all();
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_keyboard_row( int row )
{
  if( row < 0 || row >= KEYBOARD_HALFROWS ) return -1;
  return keyboard_return_values[ row ];
}

static void
zx_browser_set_rom( char **setting, const char *path )
{
  free( *setting );
  *setting = strdup( path );
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_machine_capabilities( void )
{
  return 3;
}

/* Hard-resets into the selected model using ROMs already written by the host
   to /roms. 2 and 3 identify the +2A and +3 respectively. Must be paused. */
EMSCRIPTEN_KEEPALIVE int
fuse_browser_select_machine( int model )
{
  const char *id;

  if( !zx_browser_paused ) return 2;
  if( model == 48 ) {
    zx_browser_set_rom( &settings_current.rom_48, "/roms/48.rom" );
    id = "48";
  } else if( model == 128 ) {
    zx_browser_set_rom( &settings_current.rom_128_0, "/roms/128-0.rom" );
    zx_browser_set_rom( &settings_current.rom_128_1, "/roms/128-1.rom" );
    id = "128";
  } else if( model == 2 ) {
    zx_browser_set_rom( &settings_current.rom_plus2a_0, "/roms/plus2a-0.rom" );
    zx_browser_set_rom( &settings_current.rom_plus2a_1, "/roms/plus2a-1.rom" );
    zx_browser_set_rom( &settings_current.rom_plus2a_2, "/roms/plus2a-2.rom" );
    zx_browser_set_rom( &settings_current.rom_plus2a_3, "/roms/plus2a-3.rom" );
    id = "plus2a";
  } else if( model == 3 ) {
    zx_browser_set_rom( &settings_current.rom_plus3_0, "/roms/plus3-0.rom" );
    zx_browser_set_rom( &settings_current.rom_plus3_1, "/roms/plus3-1.rom" );
    zx_browser_set_rom( &settings_current.rom_plus3_2, "/roms/plus3-2.rom" );
    zx_browser_set_rom( &settings_current.rom_plus3_3, "/roms/plus3-3.rom" );
    id = "plus3";
  } else {
    return 1;
  }
  keyboard_release_all();
  return machine_select_id( id );
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_save_snapshot( const char *filename )
{
  return snapshot_write( filename );
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_tape_state( void )
{
  return ( settings_current.tape_traps ? 1 : 0 ) |
         ( settings_current.fastload ? 2 : 0 ) |
         ( settings_current.accelerate_loader ? 4 : 0 ) |
         ( tape_is_playing() ? 8 : 0 ) |
         ( phantom_typist_is_active() ? 16 : 0 );
}

EMSCRIPTEN_KEEPALIVE int
fuse_browser_load_buffer( unsigned char *buffer, size_t length, int kind,
                          int fast_tape )
{
  int error;
  libspectrum_id_t type;
  if( !buffer || !length || length > 16 * 1024 * 1024 ||
      kind < 0 || kind > 5 || ( fast_tape != 0 && fast_tape != 1 ) )
    return zx_browser_last_load_result = 1;

  if( kind == 5 ) {
    if( !machine_current ||
        ( strcmp( machine_current->id, "plus2a" ) &&
          strcmp( machine_current->id, "plus3" ) ) )
      return zx_browser_last_load_result = 2;
    EM_ASM({
      if( !Module.FS.analyzePath("/disks").exists )
        Module.FS.mkdir("/disks");
      Module.FS.writeFile("/disks/browser.dsk",
                          HEAPU8.slice($0, $0 + $1));
    }, buffer, length);
    error = specplus3_disk_insert( SPECPLUS3_DRIVE_A,
                                   "/disks/browser.dsk", 1 );
    zx_browser_last_load_result = error;
    if( !error ) zx_browser_file_loads++;
    return error;
  }

  if( kind < 2 ) {
    /* Stop with the old settings so Fuse restores its sound/timer state. */
    int was_playing = tape_is_playing();
    error = tape_stop();
    if( error ) return zx_browser_last_load_result = error;
    if( !was_playing && phantom_typist_is_active() )
      timer_stop_fastloading();
    phantom_typist_deactivate();
    settings_current.tape_traps = fast_tape;
    settings_current.fastload = fast_tape;
    settings_current.accelerate_loader = fast_tape;
  }

  switch( kind ) {
  case 0: type = LIBSPECTRUM_ID_TAPE_TAP; break;
  case 1: type = LIBSPECTRUM_ID_TAPE_TZX; break;
  case 2: type = LIBSPECTRUM_ID_SNAPSHOT_SNA; break;
  case 3: type = LIBSPECTRUM_ID_SNAPSHOT_Z80; break;
  default: type = LIBSPECTRUM_ID_SNAPSHOT_SZX; break;
  }
  if( kind >= 2 )
    error = snapshot_read_buffer( buffer, length, type );
  else
    error = tape_read_buffer( buffer, length, type,
                              kind == 1 ? "browser.tzx" : "browser.tap", 1 );
  zx_browser_last_load_result = error;
  if( !error ) zx_browser_file_loads++;
  return error;
}
#endif

/* What name were we called under? */''',
        "Fuse browser input and file bridge",
    )
    anchor = "static void\nfuse_dispatch_host_batch("
    callback = '''#ifdef __EMSCRIPTEN__
static void
fuse_browser_frame( void )
{
  static double previous_time, credit;
  static int was_fast;
  double now = emscripten_get_now(), deadline = now + 8.0;
  int fast;

  if( fuse_exiting ) {
    emscripten_cancel_main_loop();
    return;
  }
  if( zx_browser_paused ) {
    previous_time = credit = 0;
    was_fast = 0;
    return;
  }
  if( zx_browser_clock_reset ) {
    previous_time = now;
    credit = 0;
    was_fast = 0;
    zx_browser_clock_reset = 0;
  }
  fast = settings_current.fastload && timer_fastloading_active();
  if( !previous_time || was_fast ) previous_time = now;
  credit += ( now - previous_time ) / 20.0;
  if( credit > 3.0 ) credit = 3.0;
  previous_time = now;
  was_fast = fast;
  if( fast ) credit = 0;

  while( !fuse_exiting && ( fast || credit >= 1.0 ) ) {
    libspectrum_dword frame = spectrum_get_frame_count();
    fuse_dispatch_legacy_batch();
    if( spectrum_get_frame_count() != frame && !fast ) credit -= 1.0;
    fast = settings_current.fastload && timer_fastloading_active();
    if( fast != was_fast ) {
      credit = 0;
      was_fast = fast;
      break;
    }
    if( emscripten_get_now() >= deadline ) break;
  }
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
          emscripten_set_main_loop( fuse_browser_frame, 0, 1 );
#else
          while( !fuse_exiting ) {
            fuse_dispatch_legacy_batch();
          }
#endif''',
        source,
        count=1,
    )
    path.write_text(source)


def patch_browser_timer(root: Path) -> None:
    path = root / "timer/timer.c"
    source = path.read_text()
    source = replace_once(
        source,
        '''  long tstates;

  if( sound_enabled && settings_current.sound ) {''',
        '''  long tstates;

#ifdef __EMSCRIPTEN__
  /* The browser callback paces frames and yields instead of sleeping here. */
  event_add( last_tstates + machine_current->timings.tstates_per_frame,
             timer_event );
  return;
#endif

  if( sound_enabled && settings_current.sound ) {''',
        "nonblocking browser timer",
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
                        zx_plot8_calls, zx_pixel_writes, ++zx_frame_end_calls,
                        zx_browser_key_events, zx_browser_file_loads,
                        zx_browser_last_load_result );
#endif
#ifdef ENABLE_AUTOMATION
''',
        "null UI frame-end function",
    )
    source = replace_once(
        source,
        'framebuffer[y * framebuffer_width + x] = colour;',
        '''{
    framebuffer[y * framebuffer_width + x] = colour;
#ifdef __EMSCRIPTEN__
    zx_pixel_writes++;
#endif
  }''',
        "null UI framebuffer pixel writer",
    )
    source = replace_once(
        source,
        '''uidisplay_plot8( int x, int y, libspectrum_byte data,
                 libspectrum_byte ink, libspectrum_byte paper )
{
  int i, j, scale = machine_current->timex ? 2 : 1;
  if( !framebuffer ) return;''',
        '''uidisplay_plot8( int x, int y, libspectrum_byte data,
                 libspectrum_byte ink, libspectrum_byte paper )
{
  int i, j, scale = machine_current->timex ? 2 : 1;
  if( !framebuffer ) return;
#ifdef __EMSCRIPTEN__
  zx_plot8_calls++;
#endif''',
        "null UI plot8 instrumentation",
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
  zx_plot8_calls = zx_pixel_writes = zx_frame_end_calls = 0;
  fuse_browser_canvas_init( width, height );
#elif defined(ENABLE_AUTOMATION)
''',
        "null UI framebuffer initialization",
    )
    path.write_text(source)


def patch_web_package(root: Path) -> None:
    path = root / "Makefile.am"
    source = path.read_text()
    source = replace_once(
        source,
        "emscripten-data.stamp: $(ROMS) $(lib_files) ui/widget/fuse.font",
        "emscripten-data.stamp: $(lib_files) ui/widget/fuse.font",
        "Emscripten package dependencies without ROM images",
    )
    source = replace_once(
        source,
        "for file in $(ROMS) $(lib_files); do",
        "for file in $(lib_files); do",
        "Emscripten package contents without ROM images",
    )
    source = replace_once(
        source,
        "fuse_LDFLAGS += --preload-file emscripten-data@/",
        """fuse_LDFLAGS += --preload-file emscripten-data@/
fuse_LDFLAGS += -sEXPORTED_RUNTIME_METHODS=callMain,FS,HEAPU8
fuse_LDFLAGS += -sEXPORTED_FUNCTIONS=_main,_malloc,_free,_fuse_browser_key_press,_fuse_browser_key_release,_fuse_browser_release_all_keys,_fuse_browser_keyboard_row,_fuse_browser_kempston,_fuse_browser_tape_state,_fuse_browser_load_buffer,_fuse_browser_pause,_fuse_browser_memory_read,_fuse_browser_memory_bank,_fuse_browser_memory_write,_fuse_browser_select_machine,_fuse_browser_machine_capabilities,_fuse_browser_save_snapshot""",
        "Fuse runtime and browser bridge linker exports",
    )
    path.write_text(source)


def ensure_canvas(html_path: Path) -> None:
    html = html_path.read_text()
    body = re.search(r"<body\b[^>]*>", html, re.IGNORECASE)
    if not body:
        raise SystemExit(f"Generated Fuse HTML has no body: {html_path}")
    canvases = [
        match for match in re.finditer(r"<canvas\b[^>]*>", html, re.IGNORECASE)
        if re.search(r"\bid\s*=\s*(?:['\"]canvas['\"]|canvas(?=[\s>]))",
                     match.group(), re.IGNORECASE)
    ]
    first_script = re.search(r"<script\b", html[body.end():], re.IGNORECASE)
    if not first_script or len(canvases) > 1:
        raise SystemExit(f"Generated Fuse HTML has invalid canvas or scripts: {html_path}")
    if canvases:
        if canvases[0].start() > body.end() + first_script.start():
            raise SystemExit(f"Generated #canvas appears after the first script: {html_path}")
        return
    markup = '<canvas id="canvas" class="emscripten" tabindex="-1"></canvas>'
    html_path.write_text(html[:body.end()] + markup + html[body.end():])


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
    patch_browser_timer(root)
    patch_null_ui(root)
    patch_web_package(root)
    print("Applied checked Emscripten paths, main-loop, and framebuffer patches")


if __name__ == "__main__":
    main()