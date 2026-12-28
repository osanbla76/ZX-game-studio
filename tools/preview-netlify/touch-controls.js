'use strict';

(() => {
  const play = document.getElementById('play');
  const joystick = document.getElementById('joystickPanel');
  const mode = document.getElementById('mode');
  const model = document.getElementById('model');
  const inputStatus = document.getElementById('inputStatus');
  const heading = play.querySelector('h2');
  if (heading) heading.textContent = 'ZX OSpectrum';

  const brand = document.querySelector('header h1');
  document.title = 'ZX OSpectrum';
  if (brand) {
    for (const node of brand.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) node.textContent = 'ZX OSpectrum';
    }
  }
  play.querySelector('.screen').classList.add('zx-emulator-screen');
  model?.parentElement?.classList.add('zx-model-label');
  const gameLabel = document.getElementById('game')?.parentElement;
  if (gameLabel) gameLabel.classList.add('zx-game-label');
  document.querySelector('.toolbar')?.classList.add('zx-toolbar');

  const controlDeck = document.createElement('div');
  controlDeck.className = 'zx-control-deck';
  const keypad = document.createElement('div');
  keypad.className = 'zx-numeric-keypad';
  keypad.setAttribute('role', 'group');
  keypad.setAttribute('aria-label', 'Teclado numérico del Spectrum');
  for (const key of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.key = key;
    button.textContent = key;
    keypad.appendChild(button);
  }
  controlDeck.appendChild(keypad);
  const specialKeys = document.createElement('div');
  specialKeys.className = 'zx-special-keys';
  specialKeys.setAttribute('role', 'group');
  specialKeys.setAttribute('aria-label', 'Teclas especiales');
  for (const key of ['ENTER', 'ESC', 'SPACE']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.key = key;
    button.textContent = key;
    if (key === 'ESC') button.title = 'BREAK: CAPS SHIFT + SPACE';
    specialKeys.appendChild(button);
  }
  controlDeck.appendChild(specialKeys);
  const help = document.createElement('p');
  help.className = 'zx-keypad-help muted';
  help.textContent = 'ESC envía BREAK (CAPS SHIFT + SPACE); su efecto depende del programa.';
  controlDeck.appendChild(help);
  const pause = document.createElement('button');
  pause.type = 'button';
  pause.id = 'zx-pause';
  pause.textContent = 'PAUSA';
  pause.setAttribute('aria-pressed', 'false');
  specialKeys.appendChild(pause);
  let pausedByControl = false;
  pause.addEventListener('click', () => {
    const fn = window.Module?._fuse_browser_pause;
    if (typeof fn !== 'function') {
      inputStatus.textContent = 'Fuse no está iniciado.';
      return;
    }
    const next = !pausedByControl;
    const result = fn(next ? 1 : 0);
    if (result) {
      inputStatus.textContent = `Fuse no pudo ${next ? 'pausar' : 'reanudar'} (código ${result}).`;
      return;
    }
    pausedByControl = next;
    pause.setAttribute('aria-pressed', String(next));
    pause.textContent = next ? 'REANUDAR' : 'PAUSA';
  });
  joystick.insertBefore(controlDeck, joystick.querySelector('h3'));

  const joystickModeLabel = document.createElement('label');
  joystickModeLabel.textContent = 'Tipo de joystick ';
  const joystickMode = document.createElement('select');
  joystickMode.id = 'zx-joystick-type';
  joystickMode.add(new Option('Cursor (5, 6, 7, 8, 0)', 'CURSOR'));
  joystickMode.add(new Option('Sinclair 1 (6, 7, 8, 9, 0)', 'SINCLAIR1'));
  joystickMode.add(new Option('Sinclair 2 (1, 2, 3, 4, 5)', 'SINCLAIR2'));
  const kempstonOption = new Option('Kempston (pendiente de validación)', 'KEMPSTON');
  kempstonOption.disabled = true;
  joystickMode.add(kempstonOption);
  joystickMode.add(new Option('Teclas cursor + espacio', 'KEYBOARD'));
  joystickModeLabel.appendChild(joystickMode);
  const joystickHeading = joystick?.querySelector('h3');
  if (joystickHeading) joystickHeading.after(joystickModeLabel);

  const directionNames = {
    ARRIBA: 'U', ABAJO: 'D', IZQUIERDA: 'L', DERECHA: 'R', DISPARO: 'F'
  };
  for (const button of joystick.querySelectorAll('.pad [data-key],.fire[data-key]')) {
    button.dataset.joystickDirection = directionNames[button.dataset.key];
  }
  const pad = joystick.querySelector('.pad');
  if (pad) for (const [direction, name, symbol, position] of [
    ['UL', 'Arriba izquierda', '↖', 'northwest'],
    ['UR', 'Arriba derecha', '↗', 'northeast'],
    ['DL', 'Abajo izquierda', '↙', 'southwest'],
    ['DR', 'Abajo derecha', '↘', 'southeast']
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `zx-${position}`;
    button.dataset.joystickDirection = direction;
    button.setAttribute('aria-label', name);
    button.textContent = symbol;
    pad.appendChild(button);
  }
  function updateJoystickMode() {
    for (const button of joystick.querySelectorAll('[data-joystick-direction]')) {
      if (button.dataset.action) continue;
      button.dataset.key = `JOY-${joystickMode.value}-${button.dataset.joystickDirection}`;
    }
  }
  joystickMode.addEventListener('change', updateJoystickMode);
  updateJoystickMode();

  const actionPad = document.createElement('div');
  actionPad.className = 'zx-action-pad';
  actionPad.setAttribute('role', 'group');
  actionPad.setAttribute('aria-label', 'Botones de acción configurables');
  const actionDefaults = {
    JUMP: 'KEY-z',
    ACT1: 'KEY-x',
    ACT2: 'KEY-c',
    FIRE: 'JOY-F'
  };
  const actionLabels = { JUMP: 'JUMP', ACT1: 'ACT 1', ACT2: 'ACT 2', FIRE: 'FIRE' };
  const keyChoices = 'ZXCVASDFQWERTYUIOPGHJKLBNM0123456789'.split('')
    .map(key => [`KEY-${key.toLowerCase()}`, key]);
  keyChoices.push(['KEY-space', 'SPACE'], ['KEY-enter', 'ENTER']);
  const profileName = () => document.getElementById('game').files[0]?.name || 'default';
  const profileKey = () => `zx-ospectrum-controls:${model.selectedIndex}:${profileName()}`;
  let actionMappings = { ...actionDefaults };

  function persistActions() {
    try {
      localStorage.setItem(profileKey(), JSON.stringify(actionMappings));
    } catch (error) {
      inputStatus.textContent = `No se pudieron guardar los controles: ${error.message}`;
    }
  }

  function loadActions() {
    actionMappings = { ...actionDefaults };
    try {
      const saved = localStorage.getItem(profileKey());
      if (saved) {
        const parsed = JSON.parse(saved);
        for (const name of Object.keys(actionDefaults)) {
          if (typeof parsed[name] === 'string' &&
              (keyChoices.some(([value]) => value === parsed[name]) ||
               /^JOY-(L|R|U|D|F)$/.test(parsed[name]))) {
            actionMappings[name] = parsed[name];
          }
        }
      }
    } catch (error) {
      inputStatus.textContent = `No se pudieron cargar los controles guardados: ${error.message}`;
    }
    for (const select of actionPad.querySelectorAll('[data-action-map]')) {
      select.value = actionMappings[select.dataset.actionMap];
      select.dispatchEvent(new Event('change'));
    }
  }

  for (const name of ['JUMP', 'ACT1', 'ACT2', 'FIRE']) {
    const control = document.createElement('label');
    control.className = 'zx-action-control';
    control.dataset.actionControl = name;
    const select = document.createElement('select');
    select.dataset.actionMap = name;
    select.setAttribute('aria-label', `Asignar entrada a ${actionLabels[name]}`);
    for (const [value, label] of keyChoices) select.add(new Option(label, value));
    for (const [value, label] of [
      ['JOY-L', 'Joystick izquierda'], ['JOY-R', 'Joystick derecha'],
      ['JOY-U', 'Joystick arriba'], ['JOY-D', 'Joystick abajo'],
      ['JOY-F', 'Joystick FIRE']
    ]) select.add(new Option(label, value));
    const button = name === 'FIRE' ? joystick.querySelector('.fire') :
      document.createElement('button');
    if (!button) continue;
    button.type = 'button';
    button.classList.add('zx-action-button');
    button.classList.remove('fire');
    button.dataset.action = name;
    button.textContent = actionLabels[name];
    button.setAttribute('aria-label', actionLabels[name]);
    select.addEventListener('change', () => {
      const mapped = select.value;
      button.dataset.key = `ACTION-${mapped}`;
      actionMappings[name] = mapped;
      button.setAttribute('aria-label', `${actionLabels[name]}: ${select.selectedOptions[0].textContent}`);
      persistActions();
    });
    control.append(select, button);
    actionPad.appendChild(control);
  }
  const resetActions = document.createElement('button');
  resetActions.type = 'button';
  resetActions.id = 'zx-reset-actions';
  resetActions.textContent = 'Restablecer controles';
  resetActions.addEventListener('click', () => {
    actionMappings = { ...actionDefaults };
    persistActions();
    loadActions();
  });
  joystick?.querySelector('.joy')?.appendChild(actionPad);
  if (joystick) joystick.appendChild(resetActions);
  loadActions();
  document.getElementById('game').addEventListener('change', loadActions);
  model.addEventListener('change', loadActions);

  const style = document.createElement('style');
  style.textContent = `
    header h1{gap:14px}
    .screen{width:min(100%,860px);max-width:860px}
    .zx-control-deck{margin:8px 0 12px}
    .zx-numeric-keypad{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:5px;margin:8px auto 6px;width:100%;max-width:760px}
    .zx-numeric-keypad button{padding:12px 2px;min-width:0;font-size:clamp(14px,2.1vw,20px);touch-action:none;user-select:none}
    .zx-special-keys{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:0 auto;width:100%;max-width:720px}
    .zx-special-keys button{min-height:54px;font-size:clamp(14px,2vw,18px);font-weight:700;touch-action:none;user-select:none}
    .zx-keypad-help{font-size:12px;margin:5px auto;max-width:760px}
    .pad .zx-northwest{grid-column:1;grid-row:1}
    .pad .zx-northeast{grid-column:3;grid-row:1}
    .pad .zx-southwest{grid-column:1;grid-row:3}
    .pad .zx-southeast{grid-column:3;grid-row:3}
    .zx-action-pad{display:grid;grid-template-columns:repeat(3,minmax(76px,1fr));grid-template-rows:repeat(3,auto);gap:4px;max-width:330px}
    .zx-action-control{display:flex;flex-direction:column;align-items:center;gap:3px}
    .zx-action-control select{min-width:0;max-width:95px;padding:5px 3px;font-size:11px}
    .zx-action-button{min-width:62px;height:50px;font-weight:800;font-size:15px;touch-action:none;user-select:none}
    .zx-action-control[data-action-control="JUMP"]{grid-column:2;grid-row:1}
    .zx-action-control[data-action-control="ACT1"]{grid-column:1;grid-row:2}
    .zx-action-control[data-action-control="ACT2"]{grid-column:3;grid-row:2}
    .zx-action-control[data-action-control="FIRE"]{grid-column:2;grid-row:3}
    #zx-reset-actions{margin-top:5px;font-size:12px}
    #play:fullscreen,#play.zx-fullscreen-fallback{box-sizing:border-box;background:#101827;width:100%;height:100%;max-width:none;overflow:auto;border-radius:0}
    #play.zx-fullscreen-fallback{position:fixed;inset:0;z-index:10000}
    #play:fullscreen>*:not(.screen):not(.toolbar):not(#joystickPanel),
    #play.zx-fullscreen-fallback>*:not(.screen):not(.toolbar):not(#joystickPanel){display:none}
    #play:fullscreen .toolbar label,#play.zx-fullscreen-fallback .toolbar label{display:none}
    #play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{width:min(100%,calc((100vh - 34px)*4/3));max-width:none}
    @media (orientation:landscape) and (max-height:650px){
      header,main{padding:6px}
      header h1{font-size:1.15rem;margin:4px 0}
      header h1 img{width:46px!important;height:46px!important}
      .tabs{margin:5px 0}
      #play:fullscreen,#play.zx-fullscreen-fallback{display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,38%);grid-template-rows:auto minmax(0,1fr);gap:4px;padding:4px}
      #play:fullscreen .toolbar,#play.zx-fullscreen-fallback .toolbar{grid-column:1 / -1;margin:0}
      #play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{grid-column:1;grid-row:2;width:min(100%,calc((100vh - 45px)*4/3));height:auto;max-height:calc(100vh - 45px);align-self:center}
      #play:fullscreen #joystickPanel,#play.zx-fullscreen-fallback #joystickPanel{grid-column:2;grid-row:2;overflow:auto}
      #play:fullscreen #joystickPanel h3,#play.zx-fullscreen-fallback #joystickPanel h3,
      #play:fullscreen .zx-keypad-help,#play.zx-fullscreen-fallback .zx-keypad-help{display:none}
      #play:fullscreen .zx-numeric-keypad,#play.zx-fullscreen-fallback .zx-numeric-keypad{margin:0 0 4px;gap:2px}
      #play:fullscreen .zx-numeric-keypad button,#play.zx-fullscreen-fallback .zx-numeric-keypad button{padding:7px 1px}
      #play:fullscreen .zx-special-keys button,#play.zx-fullscreen-fallback .zx-special-keys button{min-height:42px}
      #play:fullscreen .pad,#play.zx-fullscreen-fallback .pad{grid-template-columns:repeat(3,38px);grid-template-rows:repeat(3,38px)}
      #play:fullscreen .fire,#play.zx-fullscreen-fallback .fire{width:58px;height:58px}
      #play:fullscreen .joy,#play.zx-fullscreen-fallback .joy{flex-wrap:wrap;gap:4px}
      #play:fullscreen .zx-action-pad,#play.zx-fullscreen-fallback .zx-action-pad{flex:0 0 100%;max-width:none;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px}
      #play:fullscreen .zx-action-control select,#play.zx-fullscreen-fallback .zx-action-control select{width:44px;padding:4px 0}
      #play:fullscreen .zx-action-button,#play.zx-fullscreen-fallback .zx-action-button{width:36px;height:38px;padding:4px}
    }
    @media (orientation:landscape) and (max-width:900px) and (max-height:600px){
      .zx-emulator-screen{width:min(100%,calc((100vh - 170px)*4/3));max-width:none}
      .panel{padding:10px}
      .zx-numeric-keypad button{padding:8px 0}
      .zx-special-keys button{min-height:44px}
    }
    @media (max-width:600px){
      .screen{width:min(100%,calc((100vw - 56px)*4/3));margin:8px auto}
      .zx-numeric-keypad{gap:3px}
      .zx-numeric-keypad button{padding:10px 0}
      #joystickPanel .joy{flex-wrap:wrap}
      .zx-action-pad{max-width:100%;grid-template-columns:repeat(3,minmax(50px,1fr))}
    }`;
  document.head.appendChild(style);

  const originalShell = Boolean(document.querySelector('.shell .navigation'));
  let full = document.getElementById('full');
  if (!originalShell && full) {
    const replacement = full.cloneNode(true);
    full.replaceWith(replacement);
    full = replacement;
  }

  if (mode && full) {
    let previousMode = null;

    function restoreLayout() {
      play.classList.remove('zx-fullscreen-fallback');
      if (previousMode !== null) {
        mode.value = previousMode;
        mode.dispatchEvent(new Event('change'));
        previousMode = null;
      }
      full.textContent = 'Pantalla completa';
    }

    full.addEventListener('click', async () => {
      if (document.fullscreenElement === play) {
        await document.exitFullscreen();
        return;
      }
      if (play.classList.contains('zx-fullscreen-fallback')) {
        restoreLayout();
        return;
      }
      previousMode = mode.value;
      mode.value = 'joystick';
      mode.dispatchEvent(new Event('change'));
      full.textContent = 'Salir de pantalla completa';
      try {
        if (play.requestFullscreen) await play.requestFullscreen();
        else play.classList.add('zx-fullscreen-fallback');
      } catch (error) {
        restoreLayout();
        inputStatus.textContent = `No se pudo abrir la pantalla completa: ${error.message}`;
      }
    });
    document.addEventListener('fullscreenchange', () => {
      if (document.fullscreenElement !== play && previousMode !== null &&
          !play.classList.contains('zx-fullscreen-fallback')) restoreLayout();
    });
  }
})();
