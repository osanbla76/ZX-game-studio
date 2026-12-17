'use strict';

(() => {
  const screen = document.querySelector('.screen');
  if (!screen) throw new Error('No se encontró la pantalla aprobada de ZX OSpectrum.');
  const canvas = document.createElement('canvas');
  canvas.id = 'canvas';
  canvas.width = 320;
  canvas.height = 240;
  canvas.setAttribute('aria-label', 'Pantalla emulada ZX Spectrum 48K');

  const screenPrompt = document.createElement('div');
  screenPrompt.id = 'screenPrompt';
  screenPrompt.setAttribute('role', 'group');
  screenPrompt.setAttribute('aria-label', 'Iniciar Spectrum 48K');
  const promptText = document.createElement('p');
  promptText.id = 'screenPromptText';
  promptText.textContent = 'Para iniciar, selecciona una ROM Spectrum 48K obtenida legalmente. El archivo permanece en este dispositivo.';
  const romLabel = document.createElement('label');
  romLabel.htmlFor = 'rom';
  romLabel.append(document.createTextNode('ROM Spectrum 48K (.rom) '));
  const romInput = document.createElement('input');
  romInput.id = 'rom';
  romInput.type = 'file';
  romInput.accept = '.rom';
  romInput.setAttribute('aria-label', 'Seleccionar ROM local Spectrum 48K');
  romLabel.appendChild(romInput);
  const romStatus = document.createElement('span');
  romStatus.id = 'romStatus';
  romStatus.setAttribute('aria-live', 'polite');
  const startButton = document.createElement('button');
  startButton.id = 'startEmulator';
  startButton.type = 'button';
  startButton.textContent = 'Iniciar Spectrum 48K';
  startButton.disabled = true;
  screenPrompt.append(promptText, romLabel, romStatus, startButton);
  screen.replaceChildren(canvas, screenPrompt);

  const screenStyle = document.createElement('style');
  screenStyle.textContent = '.screen{position:relative;overflow:hidden;padding:0}.screen #canvas{display:block;width:100%;height:100%;image-rendering:pixelated}.screen #screenPrompt{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:8px;padding:12px;background:#000d;color:#fff;font:14px system-ui}.screen #screenPrompt.hidden{display:none!important}.screen #screenPrompt p{max-width:38ch;margin:0;text-align:center}.screen #romStatus{font-size:12px}';
  document.head.appendChild(screenStyle);

  const gameInput = document.getElementById('game');
  const inputStatus = document.getElementById('inputStatus');
  const fileStatus = document.getElementById('fileStatus');
  const tapeLabel = document.createElement('label');
  tapeLabel.textContent = 'Carga de cinta ';
  const tapeMode = document.createElement('select');
  tapeMode.id = 'tapeMode';
  tapeMode.append(new Option('Rápida (predeterminada)', 'fast'),
    new Option('Auténtica (tiempo original)', 'authentic'));
  tapeLabel.appendChild(tapeMode);
  fileStatus.before(tapeLabel);
  const tapeStatus = document.createElement('p');
  tapeStatus.id = 'tapeStatus';
  tapeStatus.className = 'muted';
  tapeStatus.setAttribute('aria-live', 'polite');
  fileStatus.after(tapeStatus);
  let romBytes = null;
  let runtimeReady = false;
  let emulatorStarted = false;
  let tapeTimer = null;
  let loadSequence = 0;
  const pointerKeys = new Map();
  const physicalKeys = new Map();
  const heldKeys = new Map();

  const keyCodes = {
    'CAPS SHIFT': [0x101],
    'SYMBOL SHIFT': [0x102],
    ENTER: [0x100],
    SPACE: [0x20],
    ARRIBA: [0x101, 0x37],
    IZQUIERDA: [0x101, 0x35],
    ABAJO: [0x101, 0x36],
    DERECHA: [0x101, 0x38],
    DISPARO: [0x20]
  };

  function setStatus(element, message) {
    element.textContent = message;
  }

  function sendKey(method, code) {
    const fn = window.Module?.[`_${method}`];
    if (emulatorStarted && typeof fn === 'function') fn(code);
  }

  function virtualKeyCodes(label) {
    const key = label.trim().toUpperCase();
    if (keyCodes[key]) return keyCodes[key];
    if (/^[A-Z]$/.test(key)) return [key.toLowerCase().charCodeAt(0)];
    if (/^[0-9]$/.test(key)) return [key.charCodeAt(0)];
    return [];
  }

  function releaseCodes(codes) {
    for (const code of codes) {
      const count = heldKeys.get(code);
      if (count === 1) {
        heldKeys.delete(code);
        sendKey('fuse_browser_key_release', code);
      } else if (count > 1) heldKeys.set(code, count - 1);
    }
  }

  function pressCodes(codes) {
    for (const code of codes) {
      const count = heldKeys.get(code) || 0;
      heldKeys.set(code, count + 1);
      if (!count) sendKey('fuse_browser_key_press', code);
    }
  }

  function hostKeyCodes(event) {
    if (event.code === 'ArrowLeft') return [0x101, 0x35];
    if (event.code === 'ArrowDown') return [0x101, 0x36];
    if (event.code === 'ArrowUp') return [0x101, 0x37];
    if (event.code === 'ArrowRight') return [0x101, 0x38];
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') return [0x101];
    if (/^(Control|Alt)(Left|Right)$/.test(event.code)) return [0x102];
    if (event.code === 'Enter') return [0x100];
    if (event.code === 'Space') return [0x20];
    if (event.code === 'Backspace') return [0x101, 0x30];
    if (event.code === 'Escape') return [0x101, 0x31];
    if (/^Key[A-Z]$/.test(event.code)) return [event.code.slice(3).toLowerCase().charCodeAt(0)];
    if (/^Digit[0-9]$/.test(event.code)) return [event.code.slice(5).charCodeAt(0)];
    return [];
  }

  function onHostKeyDown(event) {
    if (!emulatorStarted || document.getElementById('play').classList.contains('hidden')) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const codes = hostKeyCodes(event);
    if (!codes.length) return;
    event.preventDefault();
    if (physicalKeys.has(event.code)) return;
    physicalKeys.set(event.code, codes);
    pressCodes(codes);
    setStatus(inputStatus, `Tecla ${event.key} enviada al Spectrum.`);
  }

  function onHostKeyUp(event) {
    const codes = physicalKeys.get(event.code);
    if (!codes) return;
    event.preventDefault();
    physicalKeys.delete(event.code);
    releaseCodes(codes);
  }

  function releaseAllKeys() {
    pointerKeys.clear();
    physicalKeys.clear();
    heldKeys.clear();
    if (emulatorStarted) window.Module._fuse_browser_release_all_keys();
  }

  document.addEventListener('keydown', onHostKeyDown);
  document.addEventListener('keyup', onHostKeyUp);
  window.addEventListener('blur', releaseAllKeys);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAllKeys();
  });
  document.querySelectorAll('[data-tab]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.tab !== 'play') releaseAllKeys();
    });
  });

  document.addEventListener('pointerdown', event => {
    const button = event.target.closest('[data-key]');
    if (!button || !emulatorStarted || document.getElementById('play').classList.contains('hidden')) return;
    event.preventDefault();
    const codes = virtualKeyCodes(button.dataset.key);
    if (!codes.length) return;
    pointerKeys.set(event.pointerId, { button, codes });
    button.setPointerCapture(event.pointerId);
    pressCodes(codes);
    setStatus(inputStatus, `${button.dataset.key} enviado al Spectrum.`);
  });

  function releasePointer(event) {
    const held = pointerKeys.get(event.pointerId);
    if (!held) return;
    pointerKeys.delete(event.pointerId);
    releaseCodes(held.codes);
  }

  document.addEventListener('pointerup', releasePointer);
  document.addEventListener('pointercancel', releasePointer);

  function updateStartButton() {
    startButton.disabled = !runtimeReady || !romBytes || emulatorStarted;
  }

  romInput.addEventListener('change', async () => {
    const file = romInput.files?.[0];
    romBytes = null;
    if (!file) {
      setStatus(romStatus, 'Selecciona una ROM Spectrum 48K local para iniciar.');
      updateStartButton();
      return;
    }
    if (!file.name.toLowerCase().endsWith('.rom') || file.size !== 16384) {
      setStatus(romStatus, 'La ROM 48K debe ser un archivo .rom de 16.384 bytes.');
      updateStartButton();
      return;
    }
    try {
      romBytes = new Uint8Array(await file.arrayBuffer());
      setStatus(romStatus, `ROM 48K lista (${file.size} bytes). Se conserva solo en este navegador.`);
    } catch (error) {
      romBytes = null;
      setStatus(romStatus, `No se pudo leer la ROM local: ${error.message}`);
    } finally {
      updateStartButton();
    }
  });

  startButton.addEventListener('click', () => {
    if (!runtimeReady || !romBytes || emulatorStarted) return;
    try {
      if (!Module.FS.analyzePath('/roms').exists) Module.FS.mkdir('/roms');
      Module.FS.writeFile('/roms/48.rom', romBytes);
      Module.callMain(['--machine', '48', '--rom-48', '/roms/48.rom', '--no-autosave-settings']);
      emulatorStarted = true;
      romBytes = null;
      romInput.value = '';
      screenPrompt.classList.add('hidden');
      setStatus(inputStatus, 'Teclado físico, teclado virtual y joystick conectados.');
      updateStartButton();
    } catch (error) {
      setStatus(romStatus, `No se pudo iniciar Fuse: ${error.message}`);
    }
  });

  gameInput.accept = '.tap,.tzx,.z80,.sna,.szx,.dsk';
  tapeMode.addEventListener('change', () => {
    setStatus(tapeStatus, 'El modo se aplicará al seleccionar de nuevo una cinta.');
  });
  gameInput.addEventListener('change', async () => {
    const file = gameInput.files?.[0];
    if (!file) return;
    const sequence = ++loadSequence;
    const fastTape = tapeMode.value === 'fast';
    if (!emulatorStarted) {
      setStatus(fileStatus, 'Inicia primero el Spectrum 48K con una ROM local.');
      gameInput.value = '';
      return;
    }
    if (file.size === 0 || file.size > 16 * 1024 * 1024) {
      setStatus(fileStatus, 'El archivo debe tener entre 1 byte y 16 MiB.');
      gameInput.value = '';
      return;
    }
    const extension = file.name.toLowerCase().split('.').pop();
    const kinds = { tap: 0, tzx: 1, sna: 2, z80: 3, szx: 4 };
    const kind = Object.hasOwn(kinds, extension) ? kinds[extension] : -1;
    if (kind < 0) {
      setStatus(fileStatus, 'Formato no compatible. Usa TAP, TZX, Z80, SNA o SZX.');
      gameInput.value = '';
      return;
    }
    setStatus(fileStatus, `Cargando ${file.name}…`);
    clearInterval(tapeTimer);
    tapeTimer = null;
    setStatus(tapeStatus, '');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (sequence !== loadSequence) return;
      const pointer = Module._malloc(bytes.length);
      if (!pointer) throw new Error('No hay memoria disponible para este archivo.');
      try {
        const heap = Module.HEAPU8;
        if (!(heap instanceof Uint8Array)) {
          throw new Error('Fuse no exporta la vista HEAPU8 de memoria.');
        }
        heap.set(bytes, pointer);
        releaseAllKeys();
        const result = Module._fuse_browser_load_buffer(pointer, bytes.length, kind, Number(fastTape));
        if (result !== 0) throw new Error(`Fuse rechazó el archivo (código ${result}).`);
      } finally {
        Module._free(pointer);
      }
      setStatus(fileStatus, `Cargado en Fuse: ${file.name}`);
      if (kind < 2) {
        const modeName = fastTape ? 'rápida' : 'auténtica';
        let previous = -1;
        const updateTapeStatus = () => {
          const state = Module._fuse_browser_tape_state();
          const phase = state & 8 ? 1 : state & 16 ? 0 : 2;
          if (phase === previous) return;
          previous = phase;
          const message = phase === 0 ? 'preparando carga automática' :
            phase === 1 ? 'reproduciendo cinta' : 'cinta detenida; comprueba el resultado en pantalla';
          setStatus(tapeStatus, `Carga ${modeName}: ${message}.`);
        };
        updateTapeStatus();
        tapeTimer = setInterval(updateTapeStatus, 250);
      }
    } catch (error) {
      if (sequence === loadSequence) {
        setStatus(fileStatus, `No se pudo cargar ${file.name}: ${error.message}`);
        setStatus(tapeStatus, kind >= 2 ? 'Comprueba que el snapshot sea compatible con Fuse.' : fastTape
          ? 'Si el cargador es incompatible con el modo rápido, selecciona carga auténtica y vuelve a abrir la cinta.'
          : 'Comprueba que el programa sea compatible con Fuse y con la ROM seleccionada.');
      }
    } finally {
      if (sequence === loadSequence) gameInput.value = '';
    }
  });

  document.getElementById('model').selectedIndex = 2;
  document.getElementById('model').addEventListener('change', event => {
    if (event.target.selectedIndex !== 2) {
      event.target.selectedIndex = 2;
      setStatus(inputStatus, 'Esta compilación admite únicamente Spectrum 48K.');
    }
  });

  window.Module = {
    canvas,
    noInitialRun: true,
    locateFile(path, prefix) {
      if (path === 'fuse.data' || path === 'fuse.wasm') {
        return new URL(path, new URL('./fuse-test/runtime/', document.baseURI)).href;
      }
      return prefix + path;
    },
    print: text => setStatus(inputStatus, String(text)),
    printErr: text => setStatus(inputStatus, String(text)),
    onRuntimeInitialized() {
      runtimeReady = true;
      setStatus(inputStatus, 'Fuse listo. Selecciona tu ROM local de 48K para iniciar.');
      updateStartButton();
    }
  };

  const engine = document.createElement('script');
  engine.src = './fuse-test/runtime/fuse.js';
  engine.onerror = () => {
    setStatus(inputStatus, 'No se encontró el build WebAssembly de Fuse.');
    setStatus(promptText, 'Fuse aún no está instalado en esta copia.');
  };
  document.body.appendChild(engine);

})();
