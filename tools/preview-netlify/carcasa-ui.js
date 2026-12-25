'use strict';

(() => {
  const play = document.getElementById('play');
  const modelSelect = document.getElementById('model');
  const screen = play?.querySelector('.screen');
  const modelLabel = document.querySelector('.zx-model-label');
  const toolbar = document.querySelector('#play .toolbar');
  const inputStatus = document.getElementById('inputStatus');
  const gameInput = document.getElementById('game');
  if (!play || !modelSelect || !screen || !modelLabel || !toolbar || !inputStatus || !gameInput) {
    throw new Error('No se encontró la interfaz JUGAR necesaria para Carcasa Negra.');
  }

  const models = [
    { key: 'plus2a', name: '+2A', image: 'Teclado +2A.png', size: 65536, machine: 2 },
    { key: 'plus3', name: '+3', image: 'teclado +3.png', size: 65536, machine: 3 },
    { key: '48', name: '48K', image: 'teclado 48K.png', size: 16384, machine: 48 },
    { key: '128', name: '128K', image: 'teclado 128K.png', size: 32768, machine: 128 }
  ];
  const modelAt = index => models[index];
  const modelIndex = key => models.findIndex(model => model.key === key);
  const asset = name => `./assets/keyboards/${encodeURIComponent(name)}`;
  let currentModel = modelAt(modelSelect.selectedIndex).key;
  let renderedModel = currentModel;
  let selectedMedium = currentModel === 'plus3' ? 'disk' : 'cassette';
  let pausedForSwitch = false;
  let databasePromise;
  let tapeActivityTimer = null;
  let tapePolls = 0;
  let tapeWasActive = false;

  const machineBar = document.createElement('div');
  machineBar.className = 'zx-machine-console';
  machineBar.setAttribute('aria-label', 'Modelo y transporte');
  modelLabel.classList.add('zx-machine-model');
  const modelImage = document.createElement('img');
  modelImage.className = 'zx-machine-image';
  modelImage.alt = '';
  const drive = document.createElement('div');
  drive.className = 'zx-drive';
  drive.setAttribute('role', 'status');
  drive.setAttribute('aria-live', 'polite');
  const driveIcon = document.createElement('span');
  driveIcon.className = 'zx-drive-icon';
  driveIcon.setAttribute('aria-hidden', 'true');
  const driveText = document.createElement('span');
  driveText.className = 'zx-drive-label';
  drive.append(driveIcon, driveText);
  const mediumToggle = document.createElement('button');
  mediumToggle.type = 'button';
  mediumToggle.id = 'zx-medium-toggle';
  mediumToggle.textContent = 'Usar cassette';
  mediumToggle.hidden = true;
  const resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.id = 'zx-reset';
  resetButton.textContent = '↻ RESET';
  machineBar.append(modelLabel, modelImage, drive, mediumToggle, resetButton);
  play.querySelector('h2').after(machineBar);
  machineBar.after(screen);

  const crtButton = document.createElement('button');
  crtButton.type = 'button';
  crtButton.id = 'zx-crt-mode';
  crtButton.setAttribute('aria-label', 'Cambiar modo CRT');
  toolbar.appendChild(crtButton);
  const loadGameButton = document.createElement('button');
  loadGameButton.type = 'button';
  loadGameButton.textContent = '▣ CARGAR';
  loadGameButton.addEventListener('click', () => gameInput.click());
  toolbar.prepend(loadGameButton);
  const loadZipButton = document.createElement('button');
  loadZipButton.type = 'button';
  loadZipButton.textContent = 'CARGAR ZIP';
  loadZipButton.addEventListener('click', () => document.getElementById('zx-zip-file')?.click());
  toolbar.insertBefore(loadZipButton, crtButton);
  const crtModes = [
    { key: 'off', label: 'NO' },
    { key: 'soft', label: 'SUAVE' },
    { key: 'authentic', label: 'AUTÉNTICO' }
  ];
  let crtMode = 'soft';
  screen.classList.add('zx-crt-soft');

  function updateCrt() {
    screen.classList.remove('zx-crt-off', 'zx-crt-soft', 'zx-crt-authentic');
    screen.classList.add(`zx-crt-${crtMode}`);
    const label = crtModes.find(mode => mode.key === crtMode).label;
    crtButton.textContent = `CRT: ${label}`;
    crtButton.setAttribute('aria-label', `Modo CRT ${label}. Activar siguiente modo.`);
  }
  crtButton.addEventListener('click', () => {
    const index = crtModes.findIndex(mode => mode.key === crtMode);
    crtMode = crtModes[(index + 1) % crtModes.length].key;
    updateCrt();
  });
  updateCrt();

  function updateMachineView() {
    const model = models[modelIndex(currentModel)];
    if (!model) throw new Error(`Modelo Spectrum no reconocido: ${currentModel}`);
    modelImage.src = asset(model.image);
    modelImage.alt = `Teclado original Spectrum ${model.name}`;
    const isPlus3 = model.key === 'plus3';
    if (model.key !== renderedModel) {
      selectedMedium = isPlus3 ? 'disk' : 'cassette';
      renderedModel = model.key;
    }
    mediumToggle.hidden = !isPlus3;
    if (!isPlus3) selectedMedium = 'cassette';
    drive.dataset.medium = selectedMedium;
    drive.classList.toggle('zx-drive-active', false);
    driveText.textContent = selectedMedium === 'disk'
      ? 'Disco 3″ · DSK no habilitado'
      : 'Cassette · TAP/TZX';
    mediumToggle.textContent = selectedMedium === 'disk' ? 'Usar cassette' : 'Mostrar disco';
    const keyboardModel = document.getElementById('zx-keyboard-model');
    if (keyboardModel) {
      keyboardModel.value = model.key === 'plus2a' ? '+2A' :
        model.key === 'plus3' ? '+3' : model.key;
      keyboardModel.dispatchEvent(new Event('change'));
    }
  }
  updateMachineView();

  function stopTapeIndicator() {
    clearInterval(tapeActivityTimer);
    tapeActivityTimer = null;
    tapeWasActive = false;
    drive.classList.remove('zx-drive-active');
  }

  function syncPauseButton() {
    const button = document.getElementById('zx-pause');
    if (!button) return;
    button.setAttribute('aria-pressed', 'false');
    button.textContent = 'PAUSA';
  }

  function enableRuntimeModels() {
    const module = window.Module;
    if (typeof module?._fuse_browser_select_machine !== 'function') return;
    const capabilities = typeof module._fuse_browser_machine_capabilities === 'function'
      ? module._fuse_browser_machine_capabilities()
      : 3;
    for (const [index, flag] of [[0, 1], [1, 2]]) {
      modelSelect.options[index].disabled = !(capabilities & flag);
      modelSelect.options[index].hidden = !(capabilities & flag);
    }
  }

  const module = window.Module;
  if (module?.calledRun) {
    enableRuntimeModels();
  } else if (module) {
    const onRuntimeInitialized = module.onRuntimeInitialized;
    module.onRuntimeInitialized = function (...args) {
      if (typeof onRuntimeInitialized === 'function') {
        onRuntimeInitialized.apply(this, args);
      }
      enableRuntimeModels();
    };
  }

  mediumToggle.addEventListener('click', () => {
    selectedMedium = selectedMedium === 'disk' ? 'cassette' : 'disk';
    updateMachineView();
  });

  function isStarted() {
    return document.getElementById('screenPrompt')?.classList.contains('hidden') || false;
  }

  function modelRomPaths(model) {
    return model.key === '48' ? ['/roms/48.rom'] :
      Array.from({ length: model.size / 16384 }, (_, index) => `/roms/${model.key}-${index}.rom`);
  }

  function readCurrentRom(model) {
    const module = window.Module;
    const paths = module?.zxRomPaths;
    if (!module?.FS || !Array.isArray(paths) || paths.length !== model.size / 16384) {
      throw new Error('No se encontró el conjunto de ROM activo para proteger el cambio.');
    }
    const chunks = paths.map(path => module.FS.readFile(path).slice());
    const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    if (bytes.length !== model.size) throw new Error('El tamaño de la ROM activa no es válido.');
    return bytes;
  }

  function writeModelRom(model, bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== model.size) {
      throw new Error(`La ROM de ${model.name} debe tener ${model.size} bytes.`);
    }
    const module = window.Module;
    if (!module?.FS || typeof module._fuse_browser_select_machine !== 'function') {
      throw new Error('Este runtime no permite cambiar el modelo Spectrum.');
    }
    if (!module.FS.analyzePath('/roms').exists) module.FS.mkdir('/roms');
    const paths = modelRomPaths(model);
    paths.forEach((path, index) =>
      module.FS.writeFile(path, bytes.subarray(index * 16384, (index + 1) * 16384)));
    module.zxRomPaths = paths;
    module.fuse48RomInfo = null;
  }

  function openRomDatabase() {
    if (!('indexedDB' in window)) {
      return Promise.reject(new Error('IndexedDB no está disponible para recuperar las ROM locales.'));
    }
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open('zx-ospectrum-local-library', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('No se pudo abrir la biblioteca local.'));
        request.onblocked = () => reject(new Error('La biblioteca local está bloqueada por otra pestaña.'));
      });
    }
    return databasePromise;
  }

  async function readStoredRom(model) {
    const database = await openRomDatabase();
    return new Promise((resolve, reject) => {
      const request = database.transaction('roms', 'readonly').objectStore('roms').get(model.key);
      request.onsuccess = () => {
        const data = request.result?.data;
        if (data === undefined) {
          resolve(null);
          return;
        }
        if (!(data instanceof ArrayBuffer) || data.byteLength !== model.size) {
          reject(new Error(`La ROM local de ${model.name} tiene un tamaño inválido.`));
          return;
        }
        resolve(new Uint8Array(data));
      };
      request.onerror = () => reject(request.error || new Error('No se pudo leer la ROM local.'));
    });
  }

  async function storeRom(model, bytes) {
    const database = await openRomDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('roms', 'readwrite');
      transaction.objectStore('roms').put({
        model: model.key,
        data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        updated: Date.now()
      });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('No se pudo guardar la ROM local.'));
      transaction.onabort = () => reject(transaction.error || new Error('Se canceló el guardado de la ROM.'));
    });
  }

  async function changeFuseModel(model, bytes, previousBytes) {
    const previous = models[modelIndex(currentModel)];
    try {
      if (!pausedForSwitch) {
        window.ZXMemory.pause();
        pausedForSwitch = true;
      }
      window.Module._fuse_browser_release_all_keys();
      writeModelRom(model, bytes);
      const result = window.Module._fuse_browser_select_machine(model.machine);
      if (result) throw new Error(`Fuse rechazó el modelo (código ${result}).`);
      currentModel = model.key;
      modelSelect.selectedIndex = modelIndex(model.key);
      updateMachineView();
      window.ZXMemory.resume();
      pausedForSwitch = false;
      syncPauseButton();
      inputStatus.textContent = `Spectrum ${model.name} reiniciado; sus ROM permanecen en este dispositivo.`;
    } catch (error) {
      let rollbackError = null;
      if (previousBytes && pausedForSwitch) {
        try {
          writeModelRom(previous, previousBytes);
          const rollback = window.Module._fuse_browser_select_machine(previous.machine);
          if (rollback) throw new Error(`Fuse rechazó la restauración (código ${rollback}).`);
          currentModel = previous.key;
          modelSelect.selectedIndex = modelIndex(previous.key);
          updateMachineView();
        } catch (failure) {
          rollbackError = failure;
        }
      }
      if (pausedForSwitch && !rollbackError) {
        try {
          window.ZXMemory.resume();
          pausedForSwitch = false;
        } catch (failure) {
          rollbackError = failure;
        }
      }
      modelSelect.selectedIndex = modelIndex(currentModel);
      updateMachineView();
      inputStatus.textContent = rollbackError
        ? `Error al cambiar de modelo: ${error.message}. También falló la restauración: ${rollbackError.message}. El emulador permanece pausado.`
        : `No se pudo cambiar de modelo: ${error.message}. El modelo anterior se conservó.`;
      return false;
    }
    return true;
  }

  const romDialog = document.createElement('section');
  romDialog.className = 'zx-rom-switch-dialog';
  romDialog.hidden = true;
  romDialog.setAttribute('role', 'dialog');
  romDialog.setAttribute('aria-modal', 'true');
  romDialog.setAttribute('aria-labelledby', 'zx-rom-switch-title');
  romDialog.innerHTML = '<div class="zx-rom-switch-card"><h2 id="zx-rom-switch-title">Seleccionar ROM local</h2><p id="zx-rom-switch-copy"></p><label>Archivo ROM <input id="zx-rom-switch-file" type="file" accept=".rom"></label><p id="zx-rom-switch-status" aria-live="polite"></p><button id="zx-rom-switch-cancel" type="button">Cancelar cambio</button></div>';
  document.body.appendChild(romDialog);
  const romSwitchInput = romDialog.querySelector('#zx-rom-switch-file');
  const romSwitchStatus = romDialog.querySelector('#zx-rom-switch-status');
  let requestedModel = null;
  let previousRom = null;

  function resumeAfterCancelledSwitch() {
    if (pausedForSwitch) {
      try {
        window.ZXMemory.resume();
        pausedForSwitch = false;
      } catch (error) {
        inputStatus.textContent = `No se pudo reanudar Fuse tras cancelar: ${error.message}`;
      }
    }
    requestedModel = null;
    previousRom = null;
    romDialog.hidden = true;
    romSwitchInput.value = '';
    modelSelect.selectedIndex = modelIndex(currentModel);
    updateMachineView();
  }

  romDialog.querySelector('#zx-rom-switch-cancel').addEventListener('click', resumeAfterCancelledSwitch);
  romSwitchInput.addEventListener('change', async () => {
    const file = romSwitchInput.files?.[0];
    if (!file || !requestedModel) return;
    const target = models[modelIndex(requestedModel)];
    if (!file.name.toLowerCase().endsWith('.rom') || file.size !== target.size) {
      romSwitchStatus.textContent = `La ROM de ${target.name} debe ser un archivo .rom de ${target.size} bytes.`;
      romSwitchInput.value = '';
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await storeRom(target, bytes);
      romDialog.hidden = true;
      const success = await changeFuseModel(target, bytes, previousRom);
      if (success) {
        requestedModel = null;
        previousRom = null;
        romSwitchInput.value = '';
      }
    } catch (error) {
      romSwitchStatus.textContent = `No se pudo cambiar de modelo: ${error.message}`;
    }
  });

  async function beginModelSwitch(key) {
    const target = models[modelIndex(key)];
    const previous = models[modelIndex(currentModel)];
    if (!target || !previous) {
      inputStatus.textContent = 'No se reconoce el modelo Spectrum seleccionado.';
      modelSelect.selectedIndex = modelIndex(currentModel);
      updateMachineView();
      return;
    }
    if (!confirm(`¿Cambiar a Spectrum ${target.name}? El estado sin guardar se perderá; las ROM locales se conservarán.`)) {
      modelSelect.selectedIndex = modelIndex(currentModel);
      updateMachineView();
      return;
    }
    try {
      previousRom = readCurrentRom(previous);
      window.ZXMemory.pause();
      pausedForSwitch = true;
      window.Module._fuse_browser_release_all_keys();
      stopTapeIndicator();
      requestedModel = target.key;
      inputStatus.textContent = `Buscando la ROM local de Spectrum ${target.name}…`;
      const bytes = await readStoredRom(target);
      if (!bytes) {
        romDialog.querySelector('#zx-rom-switch-copy').textContent =
          `No hay una ROM guardada de ${target.name}. Selecciona una ROM legal de ${target.size} bytes; se conservará en este dispositivo.`;
        romSwitchStatus.textContent = '';
        romDialog.hidden = false;
        romSwitchInput.focus();
        return;
      }
      const success = await changeFuseModel(target, bytes, previousRom);
      if (success) {
        requestedModel = null;
        previousRom = null;
      } else if (!pausedForSwitch) {
        requestedModel = null;
        previousRom = null;
      }
    } catch (error) {
      resumeAfterCancelledSwitch();
      inputStatus.textContent = `No se pudo preparar el cambio de modelo: ${error.message}`;
    }
  }

  modelSelect.addEventListener('change', event => {
    if (!isStarted()) {
      currentModel = modelAt(modelSelect.selectedIndex).key;
      updateMachineView();
      return;
    }
    event.stopImmediatePropagation();
    const target = modelAt(modelSelect.selectedIndex);
    if (!target || target.key === currentModel) {
      modelSelect.selectedIndex = modelIndex(currentModel);
      updateMachineView();
      return;
    }
    void beginModelSwitch(target.key);
  }, true);

  resetButton.addEventListener('click', async () => {
    if (!isStarted()) {
      inputStatus.textContent = 'Inicia Fuse antes de reiniciar el Spectrum.';
      return;
    }
    if (!confirm(`¿Reiniciar Spectrum ${models[modelIndex(currentModel)].name}? Se perderá el estado sin guardar; la ROM local se conservará.`)) {
      return;
    }
    const model = models[modelIndex(currentModel)];
    try {
      const bytes = readCurrentRom(model);
      window.ZXMemory.pause();
      pausedForSwitch = true;
      window.Module._fuse_browser_release_all_keys();
      stopTapeIndicator();
      await changeFuseModel(model, bytes, bytes);
    } catch (error) {
      resumeAfterCancelledSwitch();
      inputStatus.textContent = `No se pudo reiniciar Fuse: ${error.message}`;
    }
  });

  document.querySelector('.zx-keyboard-toggle')?.addEventListener('click', () => {
    if (play.classList.contains('zx-force-keyboard') &&
        window.matchMedia('(max-width: 900px) and (pointer: coarse)').matches) {
      const mode = document.getElementById('zx-keyboard-mode');
      if (mode && mode.value !== 'standard') {
        mode.value = 'standard';
        mode.dispatchEvent(new Event('change'));
      }
    }
  });

  gameInput.addEventListener('change', () => {
    const file = gameInput.files?.[0];
    if (!file) return;
    const extension = file.name.toLowerCase().split('.').pop();
    if (extension !== 'tap' && extension !== 'tzx') return;
    if (currentModel === 'plus3') {
      selectedMedium = 'cassette';
      updateMachineView();
    }
    stopTapeIndicator();
    tapePolls = 0;
    tapeActivityTimer = setInterval(() => {
      tapePolls += 1;
      const state = window.Module?._fuse_browser_tape_state?.();
      const active = Number.isInteger(state) && (state & 8) !== 0;
      drive.classList.toggle('zx-drive-active', active && selectedMedium === 'cassette');
      if (active) tapeWasActive = true;
      if ((!active && tapeWasActive) || tapePolls >= 120) {
        clearInterval(tapeActivityTimer);
        tapeActivityTimer = null;
        drive.classList.remove('zx-drive-active');
      }
    }, 100);
  });

  const style = document.createElement('style');
  style.textContent = `
    :root{--zx-rainbow:linear-gradient(90deg,#ed3439 0 25%,#f5de2e 25% 50%,#159b45 50% 75%,#138fc3 75%)}
    body{background:#171717;color:#f2f2f2}
    header,main,footer{max-width:1440px}
    #play{background:repeating-linear-gradient(93deg,#101010 0 2px,#141414 3px 5px);border:2px solid #4c4c4c;border-radius:18px;box-shadow:inset 0 3px 6px #7774,0 15px 45px #0009}
    #play:before{background:var(--zx-rainbow)}
    #play .screen{position:relative;isolation:isolate;width:min(100%,1000px);max-width:1000px;aspect-ratio:4/3;margin:10px auto;border:9px solid #070707;border-radius:24px;background:#020202;box-shadow:inset 0 0 22px #8888,0 0 0 2px #555;overflow:hidden}
    #play .screen:after{content:"";position:absolute;z-index:3;inset:0;pointer-events:none;opacity:0}
    #play .screen.zx-crt-soft:after{opacity:.27;background:repeating-linear-gradient(transparent 0 3px,#0005 4px 5px),radial-gradient(ellipse,#0000 58%,#0009 100%)}
    #play .screen.zx-crt-authentic:after{opacity:.58;background:repeating-linear-gradient(transparent 0 2px,#0008 3px 5px),radial-gradient(ellipse,#0000 48%,#000b 100%);box-shadow:inset 0 0 28px #000b}
    #play .screen.zx-crt-off:after{display:none}
    #play .screen #canvas{position:relative;z-index:1}
    #play .screen #screenPrompt{z-index:2}
    .zx-machine-console{grid-column:1/-1;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 10px;border:1px solid #555;border-radius:10px;background:linear-gradient(#252525,#111);min-width:0}
    .zx-machine-model{margin:0;display:flex;align-items:center;gap:7px;font-weight:800}
    .zx-machine-model select{max-width:min(44vw,260px)}
    .zx-machine-image{height:42px;width:82px;object-fit:contain;background:#080808;border:1px solid #444;border-radius:6px}
    .zx-drive{display:flex;align-items:center;gap:7px;min-width:0;padding:5px 8px;border:1px solid #4d4d4d;border-radius:6px;background:#080808;color:#ddd;font-size:12px}
    .zx-drive-icon{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:4px;width:34px;height:22px;border:1px solid #888;border-radius:4px;background:#202020;flex:none}
    .zx-drive[data-medium=cassette] .zx-drive-icon:before,.zx-drive[data-medium=cassette] .zx-drive-icon:after{content:"";width:8px;height:8px;border:2px dashed #ddd;border-radius:50%}
    .zx-drive[data-medium=disk] .zx-drive-icon:before{content:"";width:15px;height:13px;border:1px solid #ddd;border-radius:2px;background:linear-gradient(#888 0 3px,transparent 3px)}
    .zx-drive[data-medium=disk] .zx-drive-icon:after{content:"";position:absolute;bottom:2px;width:8px;border-bottom:2px solid #aaa}
    .zx-drive-icon:after{transition:none}
    .zx-drive-active .zx-drive-icon:before,.zx-drive-active .zx-drive-icon:after{animation:zx-reel 1s linear infinite}
    @keyframes zx-reel{to{transform:rotate(360deg)}}
    #zx-medium-toggle{padding:6px 8px;font-size:11px}
    #zx-reset,#zx-crt-mode{font-weight:800}
    .zx-rom-switch-dialog{position:fixed;z-index:20000;inset:0;display:grid;place-items:center;padding:18px;background:#000b}
    .zx-rom-switch-dialog[hidden]{display:none!important}
    .zx-rom-switch-card{width:min(100%,440px);padding:20px;border:1px solid #777;border-radius:14px;background:#171717;box-shadow:0 20px 60px #000}
    .zx-rom-switch-card h2{margin-top:0}
    .zx-rom-switch-card label{display:block;margin:12px 0}
    .zx-rom-switch-card input{display:block;margin-top:7px;max-width:100%}
    .zx-rom-switch-card p{overflow-wrap:anywhere}
    .zx-numeric-keypad button[data-key="6"],.zx-numeric-keypad button[data-key="7"],.zx-numeric-keypad button[data-key="8"],.zx-numeric-keypad button[data-key="9"]{display:none!important}
    .zx-keyboard-stage[data-mode=standard]{width:100%!important;max-width:100%}
    .zx-keyboard-viewport{max-width:100%;overflow-x:auto}
    button:focus-visible,select:focus-visible{outline:3px solid #f5de2e;outline-offset:2px}
    @media(min-width:901px){
      #play{grid-template-columns:minmax(145px,.38fr) minmax(0,2.4fr) minmax(190px,.52fr);gap:10px;align-items:center}
      #play>*{grid-column:1/-1}
      #play>h2,#play>.zx-machine-console{grid-column:1/-1}
      #play>.zx-emulator-screen{grid-column:2;grid-row:3}
      #play #joystickPanel{display:contents}
      #play #joystickPanel .joy{display:contents}
      #play #joystickPanel .pad{grid-column:1;grid-row:3;width:min(13vw,170px);justify-self:center;align-self:center}
      #play #joystickPanel .zx-action-pad{grid-column:3;grid-row:3;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;align-self:center}
      #play>.zx-play-sidebar{grid-column:1/-1;grid-row:5}
      #play>.zx-play-menu{grid-column:1/-1}
      #play #joystickPanel>.zx-control-deck{grid-column:1/-1;grid-row:4}
      #play #joystickPanel .zx-action-button,#play #joystickPanel .zx-action-control select{max-width:100%;width:100%}
      #play #joystickPanel .pad,#play #joystickPanel .zx-action-pad{opacity:.58;transition:opacity .15s ease}
      #play #joystickPanel .pad:hover,#play #joystickPanel .zx-action-pad:hover{opacity:1}
      #play .zx-play-sidebar{max-width:900px;margin:0 auto}
      #play:fullscreen,#play.zx-fullscreen-fallback{grid-template-rows:auto minmax(0,1fr);align-items:center}
      #play:fullscreen .toolbar,#play.zx-fullscreen-fallback .toolbar{grid-column:1/-1;grid-row:1;position:relative;z-index:4;margin:0}
      #play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{grid-column:2;grid-row:2;width:min(100%,calc((100vh - 100px)*4/3));max-width:none;max-height:calc(100vh - 100px);height:auto;align-self:center;justify-self:center}
      #play:fullscreen #joystickPanel .pad,#play.zx-fullscreen-fallback #joystickPanel .pad{grid-column:1;grid-row:2}
      #play:fullscreen #joystickPanel .zx-action-pad,#play.zx-fullscreen-fallback #joystickPanel .zx-action-pad{grid-column:3;grid-row:2}
      #play:fullscreen #joystickPanel>.zx-control-deck,#play.zx-fullscreen-fallback #joystickPanel>.zx-control-deck{display:none!important}
    }
    @media(max-width:900px){
      #play{grid-template-columns:minmax(0,1fr);gap:8px;padding:12px}
      #play>*{grid-column:1/-1}
      #play>.zx-emulator-screen{grid-row:auto}
      #play .screen{width:min(100%,calc((100vw - 60px)*4/3));max-width:760px}
      .zx-machine-console{gap:6px;padding:7px}
      .zx-machine-image{width:62px;height:34px}
      .zx-machine-model select{max-width:40vw}
      #play #joystickPanel .joy{display:flex;flex-wrap:wrap;justify-content:space-around;gap:10px}
      #play #joystickPanel .pad{width:min(38vw,220px)}
      #play #joystickPanel .zx-action-pad{width:min(54vw,330px);grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
      #play #joystickPanel .zx-action-control select{max-width:110px}
    }
    @media(max-width:600px){
      #play{border-radius:10px;padding:8px}
      #play .screen{border-width:6px;border-radius:14px}
      .zx-machine-console{font-size:12px}
      .zx-machine-model{flex:1 1 100%}
      .zx-machine-model select{max-width:58vw}
      #play .zx-visual-model-label{min-width:0;max-width:100%;flex-wrap:wrap}
      #play .zx-visual-model-label select{min-width:0;max-width:100%}
      #play .zx-action-shelf-items{grid-template-columns:repeat(5,minmax(0,1fr))}
      #play #joystickPanel .zx-action-button{min-width:0;height:46px;font-size:12px}
      #play #joystickPanel .zx-action-control select{font-size:10px;padding:4px 2px}
      #play #joystickPanel .zx-numeric-keypad{grid-template-columns:repeat(6,minmax(0,1fr));max-width:420px}
      #play #joystickPanel .zx-numeric-keypad .zx-sprite-button{max-width:none}
    }
    @media(max-width:900px) and (orientation:landscape) and (max-height:600px){
      header{padding-block:4px}
      header h1{margin:4px 0;font-size:1.1rem}
      header h1 img{width:44px!important;height:44px!important}
      header .tabs{margin:4px 0}
      #play{grid-template-columns:minmax(82px,.45fr) minmax(0,2.3fr) minmax(105px,.62fr);gap:5px;padding:7px}
      #play>h2{display:none}
      #play>.zx-machine-console{grid-column:1/-1;grid-row:1;padding:4px}
      #play>.zx-machine-console{display:flex!important}
      #play>.zx-emulator-screen{grid-column:2;grid-row:2;width:min(100%,calc((100dvh - 115px)*4/3));max-height:calc(100dvh - 115px);margin:0 auto}
      #play #joystickPanel{display:contents}
      #play #joystickPanel .joy{display:contents}
      #play #joystickPanel .pad{grid-column:1;grid-row:2;width:min(23vh,145px);justify-self:center;align-self:center}
      #play #joystickPanel .zx-action-pad{grid-column:3;grid-row:2;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;align-self:center}
      #play #joystickPanel>h3,#play #joystickPanel>label,#play #joystickPanel>#zx-reset-actions{display:none!important}
      #play #joystickPanel .zx-action-control select{width:50px;padding:3px 1px;font-size:8px}
      #play #joystickPanel .zx-action-button{width:45px;height:38px;min-width:0;padding:2px;font-size:9px}
      #play #joystickPanel>.zx-control-deck{grid-column:1/-1;grid-row:3;margin:0}
      #play #joystickPanel>.zx-control-deck{display:block!important}
      #play #joystickPanel .zx-numeric-keypad{display:flex;max-width:250px;margin:0 auto 3px;gap:2px}
      #play #joystickPanel .zx-numeric-keypad .zx-sprite-button{width:30px!important;height:32px!important}
      #play #joystickPanel .zx-special-keys{gap:3px}
      #play #joystickPanel .zx-special-keys button{min-height:32px}
      #play>.zx-play-sidebar,#play>.zx-action-shelf,#keyboardPanel{display:none!important}
      #play.zx-force-keyboard #keyboardPanel{display:block!important}
      footer{display:none}
    }
    @media(prefers-reduced-motion:reduce){
      .zx-drive-active .zx-drive-icon:before,.zx-drive-active .zx-drive-icon:after{animation:none}
      #play #joystickPanel .pad,#play #joystickPanel .zx-action-pad{transition:none}
    }`;
  document.head.appendChild(style);
})();
