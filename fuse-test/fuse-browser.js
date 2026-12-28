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
  const modelSelect = document.getElementById('model');
  for (const index of [0, 1]) {
    modelSelect.options[index].disabled = true;
    modelSelect.options[index].hidden = true;
  }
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
  let paused = false;
  let activeModel = '48';
  let romSequence = 0;
  let tapeTimer = null;
  let loadSequence = 0;
  let memoryGeneration = 0;
  const pointerKeys = new Map();
  const physicalKeys = new Map();
  const heldKeys = new Map();

  const keyCodes = {
    'CAPS SHIFT': [0x101],
    'SYMBOL SHIFT': [0x102],
    ENTER: [0x100],
    SPACE: [0x20],
    ESC: [0x101, 0x20],
    ARRIBA: [0x101, 0x37],
    IZQUIERDA: [0x101, 0x35],
    ABAJO: [0x101, 0x36],
    DERECHA: [0x101, 0x38],
    DISPARO: [0x20]
  };

  const joystickBindings = {
    CURSOR: { L: '5', R: '8', U: '7', D: '6', F: '0' },
    SINCLAIR1: { L: '6', R: '7', U: '9', D: '8', F: '0' },
    SINCLAIR2: { L: '1', R: '2', U: '4', D: '3', F: '5' },
    KEYBOARD: { L: '5', R: '8', U: '7', D: '6', F: ' ' }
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
    const chord = /^CHORD-(CAPS|SYMBOL)-(SPACE|CAPS|SYMBOL|[A-Z0-9])$/.exec(key);
    if (chord) return [chord[1] === 'CAPS' ? 0x101 : 0x102,
      ({ SPACE: 0x20, CAPS: 0x101, SYMBOL: 0x102 }[chord[2]] ?? chord[2].toLowerCase().charCodeAt(0))];
    const action = /^ACTION-(KEY-(SPACE|ENTER|[A-Z0-9])|JOY-(L|R|U|D|F))$/.exec(key);
    if (action) {
      if (action[2]) {
        if (action[2] === 'SPACE') return [0x20];
        if (action[2] === 'ENTER') return [0x100];
        return [action[2].toLowerCase().charCodeAt(0)];
      }
      const selected = document.getElementById('zx-joystick-type')?.value || 'CURSOR';
      return virtualKeyCodes(`JOY-${selected}-${action[3]}`);
    }
    const joystick = /^JOY-(CURSOR|SINCLAIR1|SINCLAIR2|KEYBOARD)-(L|R|U|D|UL|UR|DL|DR|F)$/.exec(key);
    if (joystick) {
      const codes = [...joystick[2]].map(direction => joystickBindings[joystick[1]][direction].charCodeAt(0));
      if (joystick[1] === 'KEYBOARD' && joystick[2] !== 'F') codes.unshift(0x101);
      return codes;
    }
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
    const arrows = { ArrowLeft: 'L', ArrowDown: 'D', ArrowUp: 'U', ArrowRight: 'R' };
    if (arrows[event.code]) {
      const selected = document.getElementById('zx-joystick-type')?.value;
      if (selected) return virtualKeyCodes(`JOY-${selected}-${arrows[event.code]}`);
      return virtualKeyCodes({ L: 'IZQUIERDA', D: 'ABAJO', U: 'ARRIBA', R: 'DERECHA' }[arrows[event.code]]);
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') return [0x101];
    if (/^(Control|Alt)(Left|Right)$/.test(event.code)) return [0x102];
    if (event.code === 'Enter') return [0x100];
    if (event.code === 'Space') return [0x20];
    if (event.code === 'Backspace') return [0x101, 0x30];
    if (event.code === 'Escape') return [0x101, 0x20];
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
  document.addEventListener('change', event => {
    if (event.target.id !== 'zx-joystick-type') return;
    for (const [pointerId, held] of pointerKeys) {
      if (held.button.dataset.joystickDirection || held.button.dataset.action) {
        releaseCodes(held.codes);
        pointerKeys.delete(pointerId);
      }
    }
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

  function selectedModel() {
    return ['plus2a', 'plus3', '48', '128'][modelSelect.selectedIndex];
  }

  const modelNames = { '48': '48K', '128': '128K', plus2a: '+2A', plus3: '+3' };
  const modelIndex = model => ({ plus2a: 0, plus3: 1, '48': 2, '128': 3 })[model];
  const modelRomSize = model => model === '48' ? 16384 : model === '128' ? 32768 : 65536;
  const modelRomPaths = model => model === '48' ? ['/roms/48.rom'] :
    Array.from({ length: modelRomSize(model) / 16384 }, (_, i) => `/roms/${model}-${i}.rom`);

  function updateRomPrompt() {
    const model = selectedModel();
    const name = modelNames[model];
    const size = modelRomSize(model);
    const detail = size > 16384 ? ` (ROM 0 a ROM ${size / 16384 - 1}, en orden)` : '';
    screenPrompt.setAttribute('aria-label', `Iniciar Spectrum ${name}`);
    canvas.setAttribute('aria-label', `Pantalla emulada ZX Spectrum ${name}`);
    promptText.textContent = `Para iniciar, selecciona una ROM Spectrum ${name} obtenida legalmente. El archivo permanece en este dispositivo.`;
    romLabel.firstChild.textContent = `ROM Spectrum ${name} (${size} bytes${detail}) `;
    romInput.setAttribute('aria-label', `Seleccionar ROM local Spectrum ${name}`);
    startButton.textContent = `Iniciar Spectrum ${name}`;
  }

  romInput.addEventListener('change', async () => {
    const file = romInput.files?.[0];
    const model = selectedModel();
    const sequence = ++romSequence;
    romBytes = null;
    updateStartButton();
    if (!file) {
      setStatus(romStatus, `Selecciona una ROM Spectrum ${modelNames[model]} local para iniciar.`);
      updateStartButton();
      return;
    }
    const expectedSize = modelRomSize(model);
    if (!file.name.toLowerCase().endsWith('.rom') || file.size !== expectedSize) {
      setStatus(romStatus, `La ROM ${modelNames[model]} debe ser un archivo .rom de ${expectedSize} bytes.`);
      updateStartButton();
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (sequence !== romSequence) return;
      romBytes = bytes;
      setStatus(romStatus, `ROM ${modelNames[model]} lista (${file.size} bytes). Se conserva solo en este navegador.`);
    } catch (error) {
      if (sequence !== romSequence) return;
      romBytes = null;
      setStatus(romStatus, `No se pudo leer la ROM local: ${error.message}`);
    } finally {
      if (sequence === romSequence) updateStartButton();
    }
  });

  startButton.addEventListener('click', () => {
    if (!runtimeReady || !romBytes || emulatorStarted) return;
    try {
      if (!Module.FS.analyzePath('/roms').exists) Module.FS.mkdir('/roms');
      activeModel = selectedModel();
      const romPaths = modelRomPaths(activeModel);
      romPaths.forEach((path, i) => Module.FS.writeFile(path, romBytes.subarray(i * 16384, (i + 1) * 16384)));
      Module.zxRomPaths = romPaths;
      const args = ['--machine', activeModel];
      romPaths.forEach((path, i) => args.push(
        `--rom-${activeModel}${activeModel === '48' ? '' : `-${i}`}`, path));
      Module.callMain([...args, '--no-autosave-settings']);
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

  gameInput.accept = '.tap,.tzx,.z80,.sna,.szx'; gameInput.parentElement.firstChild.textContent = gameInput.parentElement.firstChild.textContent.replace(', .dsk', '');
  tapeMode.addEventListener('change', () => {
    setStatus(tapeStatus, 'El modo se aplicará al seleccionar de nuevo una cinta.');
  });
  gameInput.addEventListener('change', async () => {
    const file = gameInput.files?.[0];
    if (!file) return;
    const sequence = ++loadSequence;
    const fastTape = tapeMode.value === 'fast';
    if (!emulatorStarted) {
      setStatus(fileStatus, 'Inicia primero el Spectrum con una ROM local.');
      gameInput.value = '';
      return;
    }
    if (paused) {
      setStatus(fileStatus, 'Reanuda el emulador antes de cargar un archivo.');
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
      setStatus(fileStatus, extension === 'dsk' ? 'La carga de discos DSK está deshabilitada hasta completar su verificación de seguridad.' : 'Formato no compatible. Usa TAP, TZX, Z80, SNA o SZX.');
      gameInput.value = '';
      return;
    }
    memoryGeneration++;
    setStatus(fileStatus, `Cargando ${file.name}…`);
    clearInterval(tapeTimer);
    tapeTimer = null;
    setStatus(tapeStatus, '');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (sequence !== loadSequence) return;
      if (paused) throw new Error('Reanuda el emulador antes de cargar un archivo.');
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

  modelSelect.selectedIndex = 2;
  modelSelect.addEventListener('change', event => {
    if (emulatorStarted || event.target.selectedOptions[0]?.disabled) {
      event.target.selectedIndex = modelIndex(activeModel);
      setStatus(inputStatus, emulatorStarted ? 'Para cambiar de modelo, vuelve a cargar la página.'
        : 'El modelo seleccionado no está disponible en este runtime.');
      return;
    }
    ++romSequence;
    romBytes = null;
    romInput.value = '';
    setStatus(romStatus, '');
    updateRomPrompt();
    updateStartButton();
  });

  function requirePaused() {
    if (!emulatorStarted || !paused) throw new Error('Pausa el emulador antes de acceder a la memoria.');
  }

  function checkInteger(value, max, name) {
    if (!Number.isInteger(value) || value < 0 || value > max)
      throw new RangeError(`${name} fuera de rango.`);
  }

  window.ZXMemory = Object.freeze({
    get model() { return activeModel; },
    get generation() { return memoryGeneration; },
    get paused() { return paused; },
    invalidate() { memoryGeneration++; },
    modelChanged(model) {
      if (!['48', '128', 'plus2a', 'plus3'].includes(model)) {
        throw new Error(`Modelo Spectrum no admitido por el adaptador: ${model}`);
      }
      activeModel = model;
      memoryGeneration++;
    },
    pause() {
      if (!emulatorStarted) throw new Error('Inicia el emulador antes de pausarlo.');
      releaseAllKeys();
      if (Module._fuse_browser_pause(1)) throw new Error('Fuse no pudo pausar.');
      paused = true;
    },
    resume() {
      if (!emulatorStarted) throw new Error('Inicia el emulador antes de reanudarlo.');
      if (Module._fuse_browser_pause(0)) throw new Error('Fuse no pudo reanudar.');
      paused = false;
    },
    read(address) {
      requirePaused();
      checkInteger(address, 0xffff, 'Dirección lógica');
      const value = Module._fuse_browser_memory_read(address);
      if (value < 0) throw new Error('Fuse no pudo leer la memoria.');
      return value;
    },
    write(address, value) {
      requirePaused();
      checkInteger(address, 0xffff, 'Dirección lógica');
      checkInteger(value, 0xff, 'Valor');
      if (Module._fuse_browser_memory_write(address, value))
        throw new Error('La dirección no corresponde a RAM escribible.');
    },
    mappedRamBank(address) {
      requirePaused();
      checkInteger(address, 0xffff, 'Dirección lógica');
      const bank = Module._fuse_browser_memory_bank(address);
      if (bank < -1) throw new Error('Fuse no pudo consultar el mapa de memoria.');
      return bank === -1 ? null : bank;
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
      const capabilities = typeof Module._fuse_browser_machine_capabilities === 'function'
        ? Module._fuse_browser_machine_capabilities() : 0;
      for (const [index, flag] of [[0, 1], [1, 2]]) {
        modelSelect.options[index].disabled = !(capabilities & flag);
        modelSelect.options[index].hidden = !(capabilities & flag);
      }
      setStatus(inputStatus, `Fuse listo. Selecciona tu ROM local de ${modelNames[selectedModel()]} para iniciar.`);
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
