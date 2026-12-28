'use strict';

(() => {
  if (document.querySelector('.shell')?.querySelector('.navigation')) return;
  const play = document.getElementById('play');
  const nav = document.querySelector('header nav.tabs');
  if (!play || !nav) return;

  const style = document.createElement('style');
  style.textContent = `
    .zx-play-menu{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
    .zx-play-menu button[aria-pressed=true]{border-color:#f5d24b;box-shadow:inset 0 -3px #f5d24b}
    .zx-play-sidebar{margin:12px 0;padding:12px;border:1px solid #465165;border-radius:12px;background:#1b2330;min-width:0}
    .zx-play-sidebar label{display:block;margin:9px 0}
    .zx-play-sidebar input[type=file]{max-width:100%}
    .zx-play-sidebar [hidden],.zx-play-hidden{display:none!important}
    .zx-play-sidebar #zx-zip-status{overflow-wrap:anywhere}
    .zx-action-button:active,.zx-action-button.zx-input-pressed,.pad button.zx-input-pressed,.zx-vkey.zx-input-pressed{filter:brightness(1.28) saturate(1.3);outline:2px solid #f5d24b;outline-offset:2px}
    #play .zx-keyboard-viewport{max-width:100%;overflow-x:auto}
    @media(min-width:901px){
      #play{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,320px);gap:14px;align-items:start}
      #play>*{grid-column:1/-1}
      #play>h2,#play>.zx-model-label,#play>.zx-emulator-screen{grid-column:1}
      #play>.zx-play-sidebar{grid-column:2;grid-row:2 / span 4;margin:0}
    }
    @media(max-width:900px){.zx-play-menu button{flex:1;min-width:0}}
    #play:fullscreen>.zx-play-sidebar,#play.zx-fullscreen-fallback>.zx-play-sidebar{display:none}
  `;
  document.head.appendChild(style);

  const sidebar = document.createElement('aside');
  sidebar.className = 'zx-play-sidebar';
  sidebar.setAttribute('aria-label', 'Cargar juego');
  const heading = document.createElement('h3');
  heading.textContent = 'Cargar juego';
  sidebar.appendChild(heading);
  const fileLabel = document.getElementById('game')?.closest('label');
  const tapeLabel = document.getElementById('tapeMode')?.closest('label');
  for (const node of [fileLabel, tapeLabel, document.getElementById('zx-zip-import'),
    document.getElementById('fileStatus'), document.getElementById('tapeStatus')]) {
    if (node) sidebar.appendChild(node);
  }
  play.querySelector('.screen').after(sidebar);
  const note = document.createElement('p');
  note.className = 'muted zx-play-hidden';
  note.textContent = 'Trucos: función prevista.';
  sidebar.after(note);

  const menu = document.createElement('nav');
  menu.className = 'zx-play-menu';
  menu.setAttribute('aria-label', 'Opciones de Jugar');
  for (const [label, target] of [['Cargar', 'load'], ['Controles', 'controls'], ['Trucos', 'cheats']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(target === 'load'));
    button.addEventListener('click', () => {
      for (const item of menu.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button));
      sidebar.classList.toggle('zx-play-hidden', target !== 'load');
      note.classList.toggle('zx-play-hidden', target !== 'cheats');
      if (target === 'controls') {
        const mode = document.getElementById('mode');
        if (mode) {
          mode.value = 'joystick';
          mode.dispatchEvent(new Event('change', { bubbles: true }));
          mode.focus();
        }
      }
    });
    menu.appendChild(button);
  }
  nav.after(menu);
  document.querySelectorAll('[data-tab],[data-section]').forEach(button => button.addEventListener('click', () => {
    menu.hidden = (button.dataset.section || button.dataset.tab) !== 'play';
  }));
  menu.hidden = document.getElementById('play').classList.contains('hidden');

  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) {
    document.getElementById('game')?.removeAttribute('accept');
    document.getElementById('zx-zip-file')?.removeAttribute('accept');
  }

  const pressed = new Map();
  document.addEventListener('pointerdown', event => {
    const button = event.target.closest('.zx-action-button,.pad button,.zx-vkey');
    if (!button) return;
    pressed.set(event.pointerId, button);
    button.classList.add('zx-input-pressed');
  });
  function release(event) {
    const button = pressed.get(event.pointerId);
    if (!button) return;
    pressed.delete(event.pointerId);
    if (![...pressed.values()].includes(button)) button.classList.remove('zx-input-pressed');
  }
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', () => {
    for (const button of pressed.values()) button.classList.remove('zx-input-pressed');
    pressed.clear();
  });

  const carcasa = document.createElement('script');
  carcasa.src = new URL('./carcasa-ui.js', document.currentScript.src).href;
  document.body.appendChild(carcasa);
})();
