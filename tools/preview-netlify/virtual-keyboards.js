'use strict';

(() => {
  const play = document.getElementById('play');
  const model = document.getElementById('model');
  const mode = document.getElementById('mode');
  const inputStatus = document.getElementById('inputStatus');
  const navigation = document.querySelector('.navigation') || document.querySelector('header nav.tabs');
  const keyboardPanel = document.getElementById('keyboardPanel');
  const legacyKeyboard = document.getElementById('keyboard');
  const keypad = document.querySelector('.zx-numeric-keypad');
  const specialKeys = document.querySelector('.zx-special-keys');
  const pad = document.querySelector('#joystickPanel .pad');
  const actionButtons = document.querySelectorAll('.zx-action-button');

  const asset = (group, filename) =>
    `./assets/${group}/${filename.split('/').map(encodeURIComponent).join('/')}`;
  const key = (label, input = label) => ({ label, input });
  const row = (x, y, width, keys, weights = []) => ({
    x, y, width, height: 9.2, keys, weights
  });
  const letters = text => [...text].map(char => key(char));
  const numbers = letters('1234567890');
  const layouts = {
    '48': {
      label: 'ZX Spectrum 48K',
      image: 'teclado 48K.png',
      rows: [
        row(7.5, 39.9, 81.5, numbers),
        row(11.4, 52.7, 80.4, letters('QWERTYUIOP')),
        row(13.5, 65.7, 79.2, [...letters('ASDFGHJKL'), key('ENTER')]),
        row(7.6, 78.6, 85.5, [
          key('CAPS SHIFT'), ...letters('ZXCVBNM'), key('SYMBOL SHIFT'), key('SPACE')
        ], [1.35, 1, 1, 1, 1, 1, 1, 1, 1.35, 1.65])
      ]
    },
    '128': {
      label: 'ZX Spectrum 128K',
      image: 'teclado 128K.png',
      rows: [
        row(9.3, 35.2, 72.2, [
          key('ESC', 'CHORD-CAPS-SPACE'), ...numbers, key('DELETE', 'CHORD-CAPS-0')
        ], [1.05, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.4]),
        row(10, 47.8, 71, [
          key('TAB', 'CHORD-CAPS-SYMBOL'), ...letters('QWERTYUIOP')
        ], [1.55, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
        row(10, 57.4, 71.2, [
          key('CAPS LOCK', 'CHORD-CAPS-2'), ...letters('ASDFGHJKL'), key('ENTER')
        ], [1.7, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6]),
        row(10, 67.8, 70.7, [
          key('CAPS SHIFT'), ...letters('ZXCVBNM'), key('.', 'CHORD-SYMBOL-M'),
          key('CAPS SHIFT')
        ], [1.65, 1, 1, 1, 1, 1, 1, 1, 1.55, 1.65]),
        row(10, 78, 70.6, [
          key('CAPS SHIFT'), key('SYMBOL SHIFT'), key('VALUE', 'CHORD-SYMBOL-0'),
          key('LEFT', 'CHORD-CAPS-5'), key('SPACE'), key('UP', 'CHORD-CAPS-7'),
          key('DOWN', 'CHORD-CAPS-6'), key('-', 'CHORD-SYMBOL-J'),
          key('SYMBOL SHIFT')
        ], [1.15, 1, 1.1, 1, 3.2, 1, 1, 1, 1.2])
      ]
    },
    '+2A': {
      label: 'ZX Spectrum +2A (referencia visual)',
      image: 'Teclado +2A.png',
      visualOnly: true,
      rows: [
        row(7.9, 41.5, 55.8, [
          key('ESC', 'CHORD-CAPS-SPACE'), ...numbers, key('-', 'CHORD-SYMBOL-J'),
          key('=', 'CHORD-SYMBOL-L'), key('RESET', 'UNMAPPED-RESET')
        ], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5]),
        row(7.9, 51.3, 55.8, [
          key('TAB', 'CHORD-CAPS-SYMBOL'), ...letters('QWERTYUIOP'),
          key('£', 'CHORD-SYMBOL-X')
        ], [1.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
        row(7.9, 61.2, 55.8, [
          key('CAPS LOCK', 'CHORD-CAPS-2'), ...letters('ASDFGHJKL'),
          key(';', 'CHORD-SYMBOL-O'), key('ENTER')
        ], [1.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6]),
        row(7.9, 70.2, 55.8, [
          key('CAPS SHIFT'), ...letters('ZXCVBNM'), key(',', 'CHORD-SYMBOL-N'),
          key('.', 'CHORD-SYMBOL-M'), key('CAPS SHIFT')
        ], [1.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.8]),
        row(7.9, 79.4, 55.8, [
          key('SYMBOL SHIFT'), key('EDIT', 'CHORD-CAPS-1'),
          key('LEFT', 'CHORD-CAPS-5'), key('RIGHT', 'CHORD-CAPS-8'),
          key('SPACE'), key('UP', 'CHORD-CAPS-7'), key('DOWN', 'CHORD-CAPS-6'),
          key('.', 'CHORD-SYMBOL-M'), key('RESET', 'UNMAPPED-RESET')
        ], [1, 1, 1, 1, 3.2, 1, 1, 1, 1])
      ]
    },
    '+3': {
      label: 'ZX Spectrum +3 (referencia visual)',
      image: 'teclado +3.png',
      visualOnly: true,
      rows: [
        row(7.8, 41.5, 59, [
          key('ESC', 'CHORD-CAPS-SPACE'), ...numbers, key('-', 'CHORD-SYMBOL-J'),
          key('DELETE', 'CHORD-CAPS-0')
        ], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5]),
        row(7.8, 51.1, 59, [
          key('TAB', 'CHORD-CAPS-SYMBOL'), ...letters('QWERTYUIOP'),
          key('£', 'CHORD-SYMBOL-X')
        ], [1.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
        row(7.8, 60.8, 59, [
          key('CAPS LOCK', 'CHORD-CAPS-2'), ...letters('ASDFGHJKL'),
          key(';', 'CHORD-SYMBOL-O'), key('ENTER')
        ], [1.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6]),
        row(7.8, 70, 59, [
          key('CAPS SHIFT'), ...letters('ZXCVBNM'), key(',', 'CHORD-SYMBOL-N'),
          key('.', 'CHORD-SYMBOL-M'), key('SPACE')
        ], [1.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.2]),
        row(7.8, 79, 59, [
          key('CAPS SHIFT'), key('SYMBOL SHIFT'), key('LEFT', 'CHORD-CAPS-5'),
          key('RIGHT', 'CHORD-CAPS-8'), key('SPACE'), key('UP', 'CHORD-CAPS-7'),
          key('DOWN', 'CHORD-CAPS-6'), key('DELETE', 'CHORD-CAPS-0'),
          key('SYMBOL SHIFT')
        ], [1, 1, 1, 1, 3.2, 1, 1, 1, 1])
      ]
    }
  };

  const standardRows = [
    numbers,
    letters('QWERTYUIOP'),
    [...letters('ASDFGHJKL'), key('ENTER')],
    [key('CAPS SHIFT'), ...letters('ZXCVBNM'), key('SYMBOL SHIFT')],
    [
      key('BREAK', 'CHORD-CAPS-SPACE'), key('EDIT', 'CHORD-CAPS-1'),
      key('DELETE', 'CHORD-CAPS-0'), key('LEFT', 'CHORD-CAPS-5'),
      key('DOWN', 'CHORD-CAPS-6'), key('UP', 'CHORD-CAPS-7'),
      key('RIGHT', 'CHORD-CAPS-8'), key('SPACE')
    ]
  ];
  const keyboardModeLabel = document.createElement('label');
  keyboardModeLabel.className = 'zx-visual-model-label';
  keyboardModeLabel.textContent = 'Modo de teclado ';
  const keyboardMode = document.createElement('select');
  keyboardMode.id = 'zx-keyboard-mode';
  keyboardMode.add(new Option('ORIGINAL', 'original'));
  keyboardMode.add(new Option('STANDARD QWERTY', 'standard'));
  keyboardModeLabel.appendChild(keyboardMode);
  const keyboardModeStorageKey = 'zx-ospectrum-keyboard-mode';
  try {
    const savedMode = localStorage.getItem(keyboardModeStorageKey);
    if (savedMode === 'standard' || savedMode === 'original') keyboardMode.value = savedMode;
  } catch (error) {
    inputStatus.textContent = 'No se pudo leer la preferencia del teclado en este navegador.';
  }

  const keyboardSelector = document.createElement('label');
  keyboardSelector.className = 'zx-visual-model-label';
  keyboardSelector.textContent = 'Diseño del teclado ';
  const keyboardModel = document.createElement('select');
  keyboardModel.id = 'zx-keyboard-model';
  for (const [value, layout] of Object.entries(layouts)) {
    keyboardModel.add(new Option(layout.label, value));
  }
  keyboardSelector.appendChild(keyboardModel);

  const zoomControls = document.createElement('div');
  zoomControls.className = 'zx-keyboard-zoom';
  zoomControls.setAttribute('role', 'group');
  zoomControls.setAttribute('aria-label', 'Zoom del teclado virtual');
  const zoomOut = document.createElement('button');
  zoomOut.type = 'button';
  zoomOut.textContent = '−';
  zoomOut.setAttribute('aria-label', 'Reducir zoom del teclado');
  const zoomIn = document.createElement('button');
  zoomIn.type = 'button';
  zoomIn.textContent = '+';
  zoomIn.setAttribute('aria-label', 'Ampliar zoom del teclado');
  const zoomStatus = document.createElement('output');
  zoomStatus.setAttribute('aria-live', 'polite');
  zoomControls.append(zoomOut, zoomStatus, zoomIn);

  const keyboardNote = document.createElement('p');
  keyboardNote.className = 'zx-keyboard-note muted';
  keyboardNote.setAttribute('aria-live', 'polite');
  const keyboardViewport = document.createElement('div');
  keyboardViewport.className = 'zx-keyboard-viewport';
  keyboardViewport.tabIndex = 0;
  keyboardViewport.setAttribute('role', 'region');
  keyboardViewport.setAttribute('aria-label', 'Teclado Spectrum interactivo');
  const keyboardStage = document.createElement('div');
  keyboardStage.className = 'zx-keyboard-stage';
  keyboardViewport.appendChild(keyboardStage);
  const keyboardHeader = keyboardPanel.querySelector('h3');
  if (!keyboardHeader) {
    const header = document.createElement('h3');
    header.textContent = 'Teclado virtual';
    keyboardPanel.prepend(header);
  }
  const resolvedKeyboardHeader = keyboardPanel.querySelector('h3');
  const visualControls = document.createElement('div');
  visualControls.className = 'zx-keyboard-controls';
  visualControls.append(keyboardModeLabel, keyboardSelector, zoomControls);
  resolvedKeyboardHeader.after(visualControls, keyboardNote, keyboardViewport);

  const oldKeyboardDetails = document.createElement('details');
  oldKeyboardDetails.className = 'zx-legacy-keyboard';
  const oldKeyboardLabel = document.createElement('summary');
  oldKeyboardLabel.textContent = 'Teclado accesible alternativo';
  oldKeyboardDetails.append(oldKeyboardLabel, legacyKeyboard);
  keyboardViewport.after(oldKeyboardDetails);

  const keyboardPointers = new Set();
  keyboardStage.addEventListener('pointerdown', event => {
    if (event.target.closest('.zx-vkey')) keyboardPointers.add(event.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, event => keyboardPointers.delete(event.pointerId), true);
  }

  function renderKeyboard(value) {
    for (const pointerId of keyboardPointers) {
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId }));
    }
    const layout = layouts[value] || layouts['48'];
    const standard = keyboardMode.value === 'standard';
    keyboardStage.replaceChildren();
    keyboardStage.dataset.model = value;
    keyboardStage.dataset.mode = keyboardMode.value;
    if (!standard) {
      const image = document.createElement('img');
      image.className = 'zx-keyboard-art';
      image.src = asset('keyboards', layout.image);
      image.alt = `Referencia visual del ${layout.label}`;
      image.draggable = false;
      keyboardStage.appendChild(image);
    }

    const rows = standard ? standardRows.map(keys => ({ keys, weights: [] })) : layout.rows;
    for (const config of rows) {
      const keyRow = document.createElement('div');
      keyRow.className = 'zx-vkey-row';
      if (!standard) {
        keyRow.style.left = `${config.x}%`;
        keyRow.style.top = `${config.y}%`;
        keyRow.style.width = `${config.width}%`;
        keyRow.style.height = `${config.height}%`;
      }
      const weights = config.weights.length ? config.weights : config.keys.map(() => 1);
      keyRow.style.gridTemplateColumns =
        weights.map(weight => `${weight}fr`).join(' ');
      for (const entry of config.keys) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'zx-vkey';
        button.dataset.key = entry.input;
        button.setAttribute('aria-label', `${entry.label}, tecla ${layout.label}`);
        button.title = entry.label;
        if (standard) button.textContent = entry.label;
        if (entry.input === 'UNMAPPED-RESET') {
          button.disabled = true;
          button.dataset.key = '';
          button.setAttribute('aria-label', 'RESET: control físico sin tecla de matriz emulada');
        }
        keyRow.appendChild(button);
      }
      keyboardStage.appendChild(keyRow);
    }
    const referenceOnly = layout.visualOnly && model.selectedIndex >= 2;
    keyboardNote.textContent = standard
      ? 'QWERTY: mantén pulsadas CAPS SHIFT o SYMBOL SHIFT junto a otra tecla para las combinaciones Spectrum.' +
        (referenceOnly ? ' +2A/+3 siguen siendo referencias visuales; no cambia el modelo emulado.' : '')
      : referenceOnly
      ? `${layout.label}: solo se muestra la referencia y el teclado virtual; selecciona el modelo para emularlo cuando el runtime lo admita. RESET no es una tecla de la matriz.`
      : `${layout.label}: cada zona táctil envía su tecla a la matriz del Fuse emulado. Mantén pulsadas varias zonas para usar modificadores.`;
    updateKeyboardWidth();
  }

  let zoom = 1;
  function updateKeyboardWidth() {
    const viewportWidth = keyboardViewport.clientWidth || window.innerWidth;
    const mobileTargetWidth = keyboardMode.value === 'standard' ? 600 :
      (window.matchMedia('(max-width: 700px)').matches ? 1050 : 0);
    const baseWidth = Math.min(1080, Math.max(viewportWidth, mobileTargetWidth));
    keyboardStage.style.width = `${Math.round(baseWidth * zoom)}px`;
    zoomStatus.value = `${Math.round(zoom * 100)}%`;
  }
  zoomIn.addEventListener('click', () => {
    zoom = Math.min(1.7, Math.round((zoom + 0.15) * 100) / 100);
    updateKeyboardWidth();
  });
  zoomOut.addEventListener('click', () => {
    zoom = Math.max(0.85, Math.round((zoom - 0.15) * 100) / 100);
    updateKeyboardWidth();
  });
  keyboardMode.addEventListener('change', () => {
    try {
      localStorage.setItem(keyboardModeStorageKey, keyboardMode.value);
    } catch (error) {
      inputStatus.textContent = 'No se pudo guardar la preferencia del teclado en este navegador.';
    }
    renderKeyboard(keyboardModel.value);
  });
  keyboardModel.addEventListener('change', () => renderKeyboard(keyboardModel.value));
  model.addEventListener('change', () => {
    if (model.selectedIndex === 0) keyboardModel.value = '+2A';
    if (model.selectedIndex === 1) keyboardModel.value = '+3';
    if (model.selectedIndex === 2) keyboardModel.value = '48';
    if (model.selectedIndex === 3) keyboardModel.value = '128';
    renderKeyboard(keyboardModel.value);
  });
  window.addEventListener('resize', updateKeyboardWidth);
  renderKeyboard('48');
  updateKeyboardWidth();

  const keyboardToggle = document.createElement('button');
  keyboardToggle.type = 'button';
  keyboardToggle.className = 'zx-keyboard-toggle';
  keyboardToggle.setAttribute('aria-pressed', 'false');
  keyboardToggle.setAttribute('aria-label', 'Mostrar u ocultar el teclado virtual');
  const keyboardToggleIcon = document.createElement('img');
  keyboardToggleIcon.src = asset('controls', 'iconos teclado.png');
  keyboardToggleIcon.alt = '';
  keyboardToggle.append(keyboardToggleIcon, document.createTextNode('Teclado'));
  keyboardToggle.addEventListener('click', () => {
    const visible = !play.classList.contains('zx-force-keyboard');
    play.classList.toggle('zx-force-keyboard', visible);
    keyboardToggle.setAttribute('aria-pressed', String(visible));
    if (visible) keyboardPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  const toolbar = document.querySelector('#play .toolbar');
  if (toolbar) toolbar.appendChild(keyboardToggle);

  const navigationItems = [
    { label: 'JUGAR', icon: 'icono JUGAR.jpg', section: 'play' },
    { label: 'PROGRAMAR', icon: 'icono PROGRAMAR.jpg', section: 'basic' },
    { label: 'BIBLIOTECA', icon: 'icono BIBLIOTECA.jpg', section: 'library' },
    { label: 'DEPURAR', icon: 'icono DEPURAR.jpg' },
    { label: 'ESQUEMÁTICOS', icon: 'icono ESQUEMATICOS.jpg' },
    { label: 'IA', icon: 'icono IA.jpg' },
    { label: 'AYUDA', icon: 'icono AYUDA.jpg', section: 'about' }
  ];
  if (!navigation.classList.contains('navigation')) navigation.replaceChildren();
  for (const item of navigationItems) {
    if (navigation.classList.contains('navigation')) {
      const sectionMap = { JUGAR: 'play', PROGRAMAR: 'basic', BIBLIOTECA: 'library', AYUDA: 'about' };
      const original = [...navigation.querySelectorAll('.nav-btn')].find(button =>
        button.getAttribute('aria-label') === item.label);
      if (original && sectionMap[item.label]) {
        original.dataset.section = sectionMap[item.label];
        original.addEventListener('click', () => {
          document.querySelectorAll('#play,#basic,#library,#about').forEach(section =>
            section.classList.toggle('hidden', section.id !== sectionMap[item.label]));
          navigation.querySelectorAll('.nav-btn').forEach(navItem =>
            navItem.classList.toggle('active', navItem === original));
          if (sectionMap[item.label] !== 'play') play.classList.remove('zx-force-keyboard');
        });
      }
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'zx-nav-item';
    const icon = document.createElement('img');
    icon.src = asset('navigation', item.icon);
    icon.alt = '';
    const label = document.createElement('span');
    label.textContent = item.label;
    button.append(icon, label);
    if (item.section) {
      button.dataset.section = item.section;
      if (item.section === 'play') button.classList.add('active');
      button.addEventListener('click', () => {
        document.querySelectorAll('#play,#basic,#about,#library').forEach(section =>
          section.classList.toggle('hidden', section.id !== item.section));
        navigation.querySelectorAll('button').forEach(navItem =>
          navItem.classList.toggle('active', navItem === button));
        if (item.section !== 'play') play.classList.remove('zx-force-keyboard');
      });
    } else {
      button.setAttribute('aria-disabled', 'true');
      button.title = 'Sección visual en preparación';
      button.addEventListener('click', () => {
        inputStatus.textContent = `${item.label}: sección en preparación.`;
      });
    }
    navigation.appendChild(button);
  }

  const about = document.getElementById('about');
  if (about) {
    about.querySelector('h2')?.replaceChildren(document.createTextNode('ZX OSpectrum — Ayuda y proyecto'));
    const aboutParagraphs = about.querySelectorAll('p');
    if (aboutParagraphs[0]) aboutParagraphs[0].textContent =
      'Esta vista conserva el editor Sinclair BASIC con carga y guardado de texto. La emulación verificada cubre Spectrum 48K y 128K.';
    if (aboutParagraphs[1]) aboutParagraphs[1].innerHTML =
      '<strong>Pendiente:</strong> Kempston permanece deshabilitado; Safari en iPhone no está verificado. Se conserva el logo original y el borde blanco interrumpido queda pendiente de su referencia exacta.';
  }

  const quickActions = [
    ['Sonido', 'icono sonido.png', 'pending'],
    ['Mapas', 'icono mapas.png', 'pending'],
    ['Laboratorio', 'icono laboratorio.png', 'pending'],
    ['Captura', 'icono captura.png', 'pending'],
    ['Guardar', 'icono guardar.png', 'pending'],
    ['Cargar', 'icono cargar.png', 'load'],
    ['Trucos', 'icono trucos.png', 'tricks'],
    ['Configurar', 'icono configurar.png', 'configure'],
    ['Reiniciar', 'icono reiniciar.png', 'pending'],
    ['Programa', 'icono programa.png', 'program']
  ];
  const actionShelf = document.createElement('section');
  actionShelf.className = 'zx-action-shelf';
  const shelfHeading = document.createElement('h3');
  shelfHeading.textContent = 'Herramientas';
  const shelfItems = document.createElement('div');
  shelfItems.className = 'zx-action-shelf-items';
  actionShelf.append(shelfHeading, shelfItems);
  document.getElementById('joystickPanel').after(actionShelf);
  for (const [label, iconName, action] of quickActions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'zx-tool-button';
    const icon = document.createElement('img');
    icon.src = asset('actions', iconName);
    icon.alt = '';
    const caption = document.createElement('span');
    caption.textContent = label;
    button.append(icon, caption);
    if (action === 'load') {
      button.addEventListener('click', () => document.getElementById('game').click());
    } else if (action === 'configure') {
      button.addEventListener('click', () =>
        document.querySelector('.zx-action-pad').scrollIntoView({ behavior: 'smooth', block: 'center' }));
    } else if (action === 'program') {
      button.addEventListener('click', () =>
        navigation.querySelector('[data-section="basic"]').click());
    } else if (action === 'tricks') {
      button.addEventListener('click', () =>
        navigation.querySelector('[data-section="library"]')?.click());
    } else {
      button.setAttribute('aria-disabled', 'true');
      button.title = 'Función en preparación';
      button.addEventListener('click', () => {
        inputStatus.textContent = `${label}: función en preparación.`;
      });
    }
    shelfItems.appendChild(button);
  }

  const spriteImage = asset('controls', 'iconos botones juego.jpg');
  const spriteCrops = {
    FIRE: { x: 32, y: 58, width: 166, height: 190 },
    JUMP: { x: 195, y: 58, width: 164, height: 190 },
    ACT1: { x: 365, y: 58, width: 169, height: 190 },
    ACT2: { x: 535, y: 58, width: 165, height: 190 },
    ESC: { x: 705, y: 58, width: 150, height: 190 },
    PAUSE: { x: 864, y: 58, width: 160, height: 190 },
    ENTER: { x: 1037, y: 48, width: 210, height: 200 }
  };

  function setSprite(button, crop, height) {
    const scale = height / crop.height;
    button.textContent = '';
    button.classList.add('zx-sprite-button');
    button.style.width = `${Math.round(crop.width * scale)}px`;
    button.style.height = `${height}px`;
    button.style.backgroundImage = `url("${spriteImage}")`;
    button.style.backgroundSize = `${1290 * scale}px ${595 * scale}px`;
    button.style.backgroundPosition = `${-crop.x * scale}px ${-crop.y * scale}px`;
  }

  for (const button of actionButtons) {
    setSprite(button, spriteCrops[button.dataset.action], 72);
  }
  for (const button of keypad.querySelectorAll('button')) {
    const digit = Number(button.dataset.key);
    setSprite(button, {
      x: 43 + (digit === 0 ? 9 : digit - 1) * 127,
      y: 349,
      width: 108,
      height: 139
    }, 62);
    button.setAttribute('aria-label', `Tecla ${digit}`);
  }
  for (const button of specialKeys.querySelectorAll('button')) {
    const crop = spriteCrops[button.dataset.key];
    if (crop) setSprite(button, crop, 64);
  }

  const spaceButton = [...specialKeys.querySelectorAll('button')].find(button =>
    button.dataset.key === 'SPACE');
  if (spaceButton) {
    spaceButton.classList.add('zx-space-button');
    spaceButton.setAttribute('aria-label', 'SPACE');
  }
  const pauseButton = document.getElementById('zx-pause');
  if (pauseButton) {
    setSprite(pauseButton, spriteCrops.PAUSE, 64);
    pauseButton.addEventListener('click', () => {
      pauseButton.textContent = '';
      pauseButton.setAttribute('aria-label',
        pauseButton.getAttribute('aria-pressed') === 'true' ? 'Reanudar' : 'Pausar');
    });
  }

  const joystickImage = asset('controls', 'flechas joystick.jpg');
  if (pad) {
    pad.setAttribute('aria-label', 'Joystick táctil de ocho direcciones');
    pad.style.setProperty('--zx-joystick-image', `url("${joystickImage}")`);
    pad.style.setProperty('--zx-joystick-size', `${1290 / 220 * 100}% ${798 / 230 * 100}%`);
  }
  const joystickPositions = {
    up: [2, 1, 535, 45],
    down: [2, 3, 535, 525],
    left: [1, 2, 145, 300],
    right: [3, 2, 930, 300],
    northwest: [1, 1, 275, 80],
    northeast: [3, 1, 810, 80],
    southwest: [1, 3, 275, 520],
    southeast: [3, 3, 810, 520]
  };
  const joystickLabels = { U: 'Arriba', D: 'Abajo', L: 'Izquierda', R: 'Derecha' };
  for (const button of pad?.querySelectorAll('button') || []) {
    const position = joystickPositions[
      button.classList.contains('up') ? 'up' :
      button.classList.contains('down') ? 'down' :
      button.classList.contains('left') ? 'left' :
      button.classList.contains('right') ? 'right' :
      button.classList.contains('zx-northwest') ? 'northwest' :
      button.classList.contains('zx-northeast') ? 'northeast' :
      button.classList.contains('zx-southwest') ? 'southwest' : 'southeast'
    ];
    button.style.gridColumn = position[0];
    button.style.gridRow = position[1];
    button.style.setProperty('--zx-joystick-position',
      `${position[2] / (1290 - 220) * 100}% ${position[3] / (798 - 230) * 100}%`);
    if (!button.hasAttribute('aria-label')) {
      button.setAttribute('aria-label', joystickLabels[button.dataset.joystickDirection]);
    }
    button.textContent = '';
  }

  const brandLogo = document.querySelector('header h1 img');
  if (brandLogo) {
    brandLogo.src = asset('branding', 'logo-transparent.png');
    brandLogo.alt = 'Logo original ZX OSpectrum';
  }
  const splashLogo = document.createElement('img');
  splashLogo.src = asset('branding', 'logo-transparent-192.png');
  splashLogo.className = 'zx-splash-logo';
  splashLogo.alt = '';
  document.getElementById('screenPrompt')?.prepend(splashLogo);
  document.title = 'ZX OSpectrum';
  const brandHeading = document.querySelector('header h1');
  if (brandHeading?.lastChild) brandHeading.lastChild.textContent = 'ZX OSpectrum';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#090b10');

  const style = document.createElement('style');
  style.textContent = `
    :root{color-scheme:dark;--zx-bg:#090b10;--zx-panel:#141923;--zx-panel-alt:#1c2330;--zx-text:#f2f4f8;--zx-muted:#b8c0ce;--zx-rainbow:linear-gradient(90deg,#e53935 0 20%,#f4d03f 20% 40%,#35a853 40% 60%,#168bd2 60% 80%,#9b59b6 80%)}
    body{background:var(--zx-bg);color:var(--zx-text)}
    header,main,footer{max-width:1440px}
    header h1{color:#fff}
    header h1 img{background:#08090d;border-radius:0!important;object-fit:contain}
    .panel{background:var(--zx-panel);border:1px solid #303848;box-shadow:0 12px 36px #0005}
    .panel:before{content:"";display:block;height:4px;margin:-16px -16px 16px;border-radius:12px 12px 0 0;background:var(--zx-rainbow)}
    button,select{background:#242c39;color:var(--zx-text);border-color:#536075}
    button:hover:not(:disabled),select:hover{border-color:#d8e0ef}
    button:focus-visible,select:focus-visible,.zx-keyboard-viewport:focus-visible{outline:3px solid #ffd344;outline-offset:2px}
    .muted{color:var(--zx-muted)}
    .tabs{display:grid;grid-template-columns:repeat(7,minmax(82px,1fr));gap:7px}
    .zx-nav-item{display:flex;align-items:center;justify-content:center;gap:8px;min-height:62px;padding:7px;font-size:12px;font-weight:800;letter-spacing:.03em}
    .zx-nav-item img{width:34px;height:34px;object-fit:contain}
    .zx-nav-item[aria-disabled=true]{opacity:.62}
    .zx-nav-item.active{background:#252b37!important;border-color:transparent;box-shadow:inset 0 -4px 0 #e53935}
    .zx-toolbar{align-items:center}
    .zx-keyboard-toggle{display:inline-flex;align-items:center;gap:7px}
    .zx-keyboard-toggle img{width:26px;height:26px;object-fit:contain}
    #play.zx-force-keyboard #keyboardPanel{display:block!important}
    #keyboardPanel{margin-top:14px}
    .zx-keyboard-controls{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .zx-visual-model-label{display:flex;align-items:center;gap:8px;font-weight:700}
    .zx-keyboard-zoom{display:flex;align-items:center;gap:7px}
    .zx-keyboard-zoom button{min-width:44px;min-height:44px;font-size:21px}
    .zx-keyboard-zoom output{min-width:48px;text-align:center}
    .zx-keyboard-note{font-size:13px;margin:6px 0}
    .zx-keyboard-viewport{width:100%;overflow:auto;overscroll-behavior-x:contain;touch-action:pan-x pan-y;border:1px solid #394354;border-radius:9px;background:#090b10}
    .zx-keyboard-stage{position:relative;max-width:none;aspect-ratio:16/9;overflow:hidden;touch-action:pan-x pan-y}
    .zx-keyboard-art{display:block;width:100%;height:100%;object-fit:contain;user-select:none;pointer-events:none}
    .zx-vkey-row{position:absolute;display:grid;gap:1.2%;z-index:1}
    .zx-vkey{min-width:0;width:100%;height:100%;padding:0;border:1px solid transparent;border-radius:5px;background:#ffffff03;touch-action:none;user-select:none}
    .zx-vkey:hover:not(:disabled),.zx-vkey:active{background:#ffffff1a;border-color:#ffd344}
    .zx-vkey:focus-visible{outline:3px solid #ffd344;outline-offset:-3px}
    .zx-vkey:disabled{cursor:not-allowed;background:#08090d20}
    .zx-keyboard-stage[data-mode=standard]{aspect-ratio:auto;padding:8px;display:grid;gap:6px;touch-action:pan-x pan-y}
    .zx-keyboard-stage[data-mode=standard] .zx-vkey-row{position:static;gap:6px}
    .zx-keyboard-stage[data-mode=standard] .zx-vkey{box-sizing:border-box;min-height:48px;padding:3px;border:1px solid #536075;background:#242c39;font-size:clamp(10px,1.3vw,16px);font-weight:700;overflow-wrap:anywhere}
    .zx-keyboard-stage[data-mode=standard] .zx-vkey:active{background:#475770}
    .zx-legacy-keyboard{margin-top:8px;color:var(--zx-muted)}
    .zx-legacy-keyboard summary{cursor:pointer;padding:8px}
    .zx-action-shelf{margin-top:14px;padding:14px;border:1px solid #303848;border-radius:12px;background:var(--zx-panel)}
    .zx-action-shelf h3{margin:0 0 10px}
    .zx-action-shelf-items{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:8px}
    .zx-tool-button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:86px;padding:7px;font-size:11px;font-weight:700}
    .zx-tool-button img{width:48px;height:48px;object-fit:contain}
    .zx-tool-button[aria-disabled=true]{opacity:.58}
    .zx-sprite-button{flex:0 0 auto;min-width:0!important;padding:0!important;border:0!important;border-radius:0!important;background-color:transparent!important;background-repeat:no-repeat!important;image-rendering:pixelated}
    .zx-numeric-keypad{display:flex;justify-content:center;max-width:none;gap:5px}
    .zx-numeric-keypad .zx-sprite-button{max-width:9vw}
    .zx-special-keys{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;max-width:none;gap:8px}
    .zx-special-keys .zx-sprite-button{max-width:25vw}
    .zx-special-keys .zx-space-button{min-width:130px!important;min-height:58px!important;padding:10px 24px!important;border:2px solid #626c7e!important;border-radius:9px!important;background:linear-gradient(90deg,#e53935,#f4d03f,#35a853,#168bd2,#9b59b6)!important;color:#090b10!important;font-size:18px!important;font-weight:900}
    .pad{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));gap:2px;width:min(42vw,300px);aspect-ratio:1;touch-action:none}
    .pad button{position:static;width:100%;height:100%;min-width:0;padding:0;border:1px solid transparent;border-radius:15%;background:transparent var(--zx-joystick-image) var(--zx-joystick-position)/var(--zx-joystick-size) no-repeat;color:transparent;touch-action:none;user-select:none}
    .pad button:active,.pad button:focus-visible{background-color:#ffffff1a;border-color:#ffd344}
    .pad button.pressed{background:transparent var(--zx-joystick-image) var(--zx-joystick-position)/var(--zx-joystick-size) no-repeat!important;outline:2px solid #ffd344}
    .zx-splash-logo{display:block;width:min(90px,18vh);height:auto;object-fit:contain}
    #play #joystickPanel .pad{grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr))}
    .joy{align-items:center}
    .zx-action-pad{align-items:center;justify-items:center}
    .zx-action-control{min-width:0}
    .zx-action-control select{max-width:110px}
    #play:fullscreen,#play.zx-fullscreen-fallback{background:var(--zx-bg);padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
    #play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{width:min(100%,calc((100vh - 34px)*4/3));max-width:none}
    @media(min-width:901px){
      .zx-emulator-screen{width:min(100%,1200px);max-width:1200px}
      #play:not(.zx-show-touch-joystick) #joystickPanel{display:block!important}
      #play:not(.zx-show-touch-joystick) #joystickPanel h3,
      #play:not(.zx-show-touch-joystick) #joystickPanel>label,
      #play:not(.zx-show-touch-joystick) #joystickPanel .pad{display:none!important}
      #play:not(.zx-show-touch-joystick) #joystickPanel .joy{justify-content:center}
      #play:not(.zx-show-touch-joystick) .zx-action-pad{max-width:470px}
    }
    @media(max-width:900px){
      .zx-nav-item{flex-direction:column;gap:3px;font-size:10px}
      .zx-nav-item img{width:30px;height:30px}
      .zx-keyboard-stage{width:max(100%,1050px)}
      .pad{width:min(43vw,330px)}
    }
    @media(orientation:landscape) and (max-height:650px){
      .tabs{grid-template-columns:repeat(7,minmax(64px,1fr));margin:5px 0}
      #play:fullscreen,#play.zx-fullscreen-fallback{grid-template-columns:minmax(0,1fr) minmax(320px,40%);grid-template-rows:auto minmax(0,1fr)}
      #play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{grid-column:1;grid-row:2;width:min(100%,calc((100vh - 48px)*4/3));height:auto;max-height:calc(100vh - 48px)}
      #play:fullscreen #joystickPanel,#play.zx-fullscreen-fallback #joystickPanel{grid-column:2;grid-row:2;overflow:auto}
      #play:fullscreen .zx-numeric-keypad,#play.zx-fullscreen-fallback .zx-numeric-keypad{gap:2px}
      #play:fullscreen .zx-numeric-keypad .zx-sprite-button,#play.zx-fullscreen-fallback .zx-numeric-keypad .zx-sprite-button{height:42px!important}
      #play:fullscreen .zx-special-keys .zx-sprite-button,#play.zx-fullscreen-fallback .zx-special-keys .zx-sprite-button{height:48px!important}
      #play:fullscreen .zx-action-pad,#play.zx-fullscreen-fallback .zx-action-pad{grid-template-columns:repeat(3,minmax(0,1fr));gap:0}
      #play:fullscreen .zx-action-button,#play.zx-fullscreen-fallback .zx-action-button{height:55px!important}
      #joystickPanel .joy{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px}
      #joystickPanel .pad{grid-column:1;grid-row:1;width:min(36vw,300px)}
      #joystickPanel .zx-action-pad{grid-column:2;grid-row:1;flex:0 1 auto!important;width:100%;max-width:none;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px}
      #joystickPanel .zx-action-button{width:min(14vw,72px)!important;height:58px!important}
      .pad{width:min(32vw,280px)}
      .zx-tool-button{min-height:68px}
      .zx-tool-button img{width:38px;height:38px}
    }
    @media(max-width:600px){
      .tabs{grid-template-columns:repeat(4,minmax(64px,1fr))}
      .zx-action-shelf-items{grid-template-columns:repeat(5,minmax(54px,1fr))}
      .zx-tool-button{min-height:70px;font-size:10px}
      .zx-tool-button img{width:40px;height:40px}
      .pad{width:min(47vw,280px)}
      .zx-action-pad{grid-template-columns:repeat(3,minmax(0,1fr))}
      .zx-action-control select{width:54px;padding:4px 1px}
    }
    @media(max-width:900px) and (orientation:landscape) and (max-height:650px){
      body>header,body>footer{display:none}
      body>main{max-width:none;margin:0;padding:0}
      #play,#play:fullscreen,#play.zx-fullscreen-fallback{box-sizing:border-box;display:grid;grid-template-columns:minmax(150px,22vw) minmax(0,1fr) minmax(170px,24vw);grid-template-rows:48px minmax(0,1fr);gap:4px;width:100%;height:100dvh;min-height:0;max-width:none;margin:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);overflow:hidden}
      #play:before{display:none}
      #play>*:not(.screen):not(.toolbar):not(#joystickPanel){display:none}
      #play .toolbar{grid-column:1/-1;grid-row:1;flex-wrap:nowrap;gap:4px;margin:0;overflow-x:auto}
      #play .screen,#play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{grid-column:2;grid-row:2;align-self:center;width:min(100%,calc((100dvh - 56px)*4/3));max-width:none;max-height:calc(100dvh - 56px);margin:0 auto}
      #play #joystickPanel,#play:fullscreen #joystickPanel,#play.zx-fullscreen-fallback #joystickPanel{display:contents!important}
      #play #joystickPanel>*:not(.joy){display:none!important}
      #play #joystickPanel .joy{display:contents!important}
      #play #joystickPanel .pad{grid-column:1;grid-row:2;align-self:center;justify-self:center;width:min(27vw,205px);max-width:100%}
      #play #joystickPanel .zx-action-pad{grid-column:3;grid-row:2;align-self:center;justify-self:center;display:grid;width:100%;max-width:none;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px}
      #play #joystickPanel .zx-action-control select{width:54px;padding:3px}
      #play #joystickPanel .zx-action-button{width:min(8vw,66px)!important;height:52px!important}
      #play .zx-action-control{gap:2px}
      #play .zx-control-deck{display:none}
      #play.zx-force-keyboard #keyboardPanel{display:block!important;grid-column:1/-1;grid-row:3;max-height:35dvh;overflow:auto}
    }`;
  document.head.appendChild(style);

  function syncResponsiveJoystick() {
    const landscapeMobile = window.innerWidth <= 900 &&
      window.matchMedia('(orientation:landscape)').matches;
    const modeValue = mode?.value || 'keyboard';
    play.classList.toggle('zx-show-touch-joystick',
      modeValue === 'joystick' || (modeValue === 'auto' && landscapeMobile));
  }
  if (mode) mode.addEventListener('change', syncResponsiveJoystick);
  window.addEventListener('resize', syncResponsiveJoystick);
  syncResponsiveJoystick();

  if (window.innerWidth > 900 && mode?.value === 'auto') {
    mode.value = 'keyboard';
    mode.dispatchEvent(new Event('change'));
  }

  const redesignUrl = new URL('./preview-redesign.js', document.currentScript.src).href;
  const loadRedesign = () => {
    const script = document.createElement('script');
    script.src = redesignUrl;
    script.onerror = () => {
      inputStatus.textContent = 'No se pudo cargar la interfaz de la Preview 0.3.';
    };
    document.body.appendChild(script);
  };
  if (document.readyState === 'complete') loadRedesign();
  else window.addEventListener('load', loadRedesign, { once: true });
})();
