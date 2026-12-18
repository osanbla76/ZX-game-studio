'use strict';

(() => {
  const play = document.getElementById('play');
  const joystick = document.getElementById('joystickPanel');
  const mode = document.getElementById('mode');
  const inputStatus = document.getElementById('inputStatus');
  const heading = play.querySelector('h2');
  heading.textContent = 'ZX OSpectrum';

  const keypad = document.createElement('div');
  keypad.className = 'zx-numeric-keypad';
  keypad.setAttribute('role', 'group');
  keypad.setAttribute('aria-label', 'Teclado numérico del Spectrum');
  for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'ENTER', 'ESC', 'SPACE']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.key = key;
    button.textContent = key;
    if (key === 'ESC') button.title = 'BREAK: CAPS SHIFT + SPACE';
    keypad.appendChild(button);
  }
  joystick.querySelector('.joy').before(keypad);
  const help = document.createElement('p');
  help.className = 'zx-keypad-help muted';
  help.textContent = 'ESC envía BREAK (CAPS SHIFT + SPACE); su efecto depende del programa.';
  keypad.after(help);

  const style = document.createElement('style');
  style.textContent = `
    .zx-numeric-keypad{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;margin:8px auto;max-width:410px}
    .zx-numeric-keypad button{padding:9px 2px;min-width:0;touch-action:none;user-select:none}
    .zx-keypad-help{font-size:12px;margin:4px auto 10px;max-width:410px}
    #play:fullscreen,#play.zx-fullscreen-fallback{box-sizing:border-box;background:#101827;width:100%;height:100%;max-width:none;overflow:auto;border-radius:0}
    #play.zx-fullscreen-fallback{position:fixed;inset:0;z-index:10000}
    #play:fullscreen>*:not(.screen):not(.toolbar):not(#joystickPanel),
    #play.zx-fullscreen-fallback>*:not(.screen):not(.toolbar):not(#joystickPanel){display:none}
    #play:fullscreen .toolbar label,#play.zx-fullscreen-fallback .toolbar label{display:none}
    #play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{width:min(100%,calc((100vh - 340px)*4/3));max-width:none}
    @media (orientation:landscape) and (max-height:650px){
      #play:fullscreen,#play.zx-fullscreen-fallback{display:grid;grid-template-columns:minmax(0,1fr) minmax(230px,38%);grid-template-rows:auto minmax(0,1fr);gap:4px;padding:4px}
      #play:fullscreen .toolbar,#play.zx-fullscreen-fallback .toolbar{grid-column:1 / -1;margin:0}
      #play:fullscreen .screen,#play.zx-fullscreen-fallback .screen{grid-column:1;grid-row:2;width:min(100%,calc((100vh - 55px)*4/3));height:auto;max-height:calc(100vh - 55px);align-self:center}
      #play:fullscreen #joystickPanel,#play.zx-fullscreen-fallback #joystickPanel{grid-column:2;grid-row:2;overflow:auto}
      #play:fullscreen #joystickPanel h3,#play.zx-fullscreen-fallback #joystickPanel h3,
      #play:fullscreen .zx-keypad-help,#play.zx-fullscreen-fallback .zx-keypad-help{display:none}
      #play:fullscreen .zx-numeric-keypad,#play.zx-fullscreen-fallback .zx-numeric-keypad{margin:0 0 4px}
      #play:fullscreen .zx-numeric-keypad button,#play.zx-fullscreen-fallback .zx-numeric-keypad button{padding:5px 1px}
      #play:fullscreen .pad,#play.zx-fullscreen-fallback .pad{grid-template-columns:repeat(3,40px);grid-template-rows:repeat(3,40px)}
      #play:fullscreen .fire,#play.zx-fullscreen-fallback .fire{width:64px;height:64px}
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
