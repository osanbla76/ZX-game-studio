'use strict';

(() => {
  const play = document.getElementById('play');
  const joystick = document.getElementById('joystickPanel');
  const mode = document.getElementById('mode');
  const model = document.getElementById('model');
  const inputStatus = document.getElementById('inputStatus');
  const heading = play.querySelector('h2');
  heading.textContent = 'ZX OSpectrum';

  const brand = document.querySelector('header h1');
  document.title = 'ZX OSpectrum v0.3';
  for (const node of brand.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) node.textContent = 'ZX OSpectrum v0.3';
  }
  play.querySelector('.screen').classList.add('zx-emulator-screen');
  model.parentElement.classList.add('zx-model-label');
  document.getElementById('game').parentElement.classList.add('zx-game-label');
  document.querySelector('.toolbar').classList.add('zx-toolbar');

  for (const option of model.options) {
    if (/\+2A|\+3/.test(option.textContent)) {
      option.disabled = true;
      option.hidden = true;
    }
  }
  model.selectedIndex = 2;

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
  joystick.insertBefore(controlDeck, joystick.querySelector('h3'));

  const joystickModeLabel = document.createElement('label');
  joystickModeLabel.textContent = 'Tipo de joystick ';
  const joystickMode = document.createElement('select');
  joystickMode.id = 'zx-joystick-type';
  joystickMode.add(new Option('Cursor (5, 6, 7, 8, 0)', 'CURSOR'));
  joystickMode.add(new Option('Sinclair 1 (6, 7, 8, 9, 0)', 'SINCLAIR1'));
  joystickMode.add(new Option('Sinclair 2 (1, 2, 3, 4, 5)', 'SINCLAIR2'));
  joystickMode.add(new Option('Kempston', 'KEMPSTON'));
  joystickMode.add(new Option('Teclas cursor + espacio', 'KEYBOARD'));
  joystickModeLabel.appendChild(joystickMode);
  joystick.querySelector('h3').after(joystickModeLabel);

  const directionNames = {
    ARRIBA: 'U', ABAJO: 'D', IZQUIERDA: 'L', DERECHA: 'R', DISPARO: 'F'
  };
  for (const button of joystick.querySelectorAll('.pad [data-key],.fire[data-key]')) {
    button.dataset.joystickDirection = directionNames[button.dataset.key];
  }
  const pad = joystick.querySelector('.pad');
  for (const [direction, name, symbol, position] of [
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
      button.dataset.key = `JOY-${joystickMode.value}-${button.dataset.joystickDirection}`;
    }
  }
  joystickMode.addEventListener('change', updateJoystickMode);
  updateJoystickMode();

  const actionPad = document.createElement('div');
  actionPad.className = 'zx-action-pad';
  actionPad.setAttribute('role', 'group');
  actionPad.setAttribute('aria-label', 'Botones de acción configurables');
  const actionKeys = ['z', 'x', 'c', 'v'];
  const keyChoices = 'ZXCVASDFQWERTYUIOPGHJKLBNM'.split('');
  for (const [index, label] of ['A', 'B', 'C', 'D'].entries()) {
    const control = document.createElement('label');
    control.className = 'zx-action-control';
    const select = document.createElement('select');
    select.dataset.actionMap = label;
    select.setAttribute('aria-label', `Asignar tecla al botón ${label}`);
    for (const key of keyChoices) select.add(new Option(key, key.toLowerCase()));
    select.value = actionKeys[index];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'zx-action-button';
    button.dataset.key = actionKeys[index];
    button.dataset.action = label;
    button.textContent = label;
    button.setAttribute('aria-label', `Acción ${label}, tecla ${actionKeys[index].toUpperCase()}`);
    select.addEventListener('change', () => {
      button.dataset.key = select.value;
      button.setAttribute('aria-label', `Acción ${label}, tecla ${select.value.toUpperCase()}`);
    });
    control.append(select, button);
    actionPad.appendChild(control);
  }
  joystick.querySelector('.joy').appendChild(actionPad);

  const style = document.createElement('style');
  style.textContent = `
    header h1{gap:14px}
    .screen{width:min(100%,860px);max-width:860px}
    .zx-control-deck{margin:8px 0 12px}
    .zx-numeric-keypad{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:5px;margin:8px auto 6px;width:100%;max-width:760px}
    .zx-numeric-keypad button{padding:12px 2px;min-width:0;font-size:clamp(14px,2.1vw,20px);touch-action:none;user-select:none}
    .zx-special-keys{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:0 auto;width:100%;max-width:560px}
    .zx-special-keys button{min-height:54px;font-size:clamp(14px,2vw,18px);font-weight:700;touch-action:none;user-select:none}
    .zx-keypad-help{font-size:12px;margin:5px auto;max-width:760px}
    .pad .zx-northwest{grid-column:1;grid-row:1}
    .pad .zx-northeast{grid-column:3;grid-row:1}
    .pad .zx-southwest{grid-column:1;grid-row:3}
    .pad .zx-southeast{grid-column:3;grid-row:3}
    .zx-action-pad{display:grid;grid-template-columns:repeat(2,minmax(70px,1fr));gap:6px;max-width:200px}
    .zx-action-control{display:flex;align-items:center;gap:4px}
    .zx-action-control select{min-width:0;max-width:60px;padding:6px 3px}
    .zx-action-button{width:54px;height:48px;font-weight:800;font-size:18px;touch-action:none;user-select:none}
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
      #play:fullscreen .zx-action-pad,#play.zx-fullscreen-fallback .zx-action-pad{flex:0 0 100%;max-width:none;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px}
      #play:fullscreen .zx-action-control select,#play.zx-fullscreen-fallback .zx-action-control select{width:34px;padding:4px 0}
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
      .zx-action-pad{max-width:100%;grid-template-columns:repeat(4,minmax(50px,1fr))}
    }`;
  document.head.appendChild(style);

  const oldFull = document.getElementById('full');
  const full = oldFull.cloneNode(true);
  oldFull.replaceWith(full);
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
})();
