'use strict';

(() => {
  const shell = document.querySelector('.shell');
  const navigation = document.querySelector('.navigation');
  const center = document.querySelector('.center');
  const controls = document.querySelector('.right');
  if (!shell || !navigation || !center || !controls) {
    throw new Error('No se encontró la carcasa original 0.6.9.');
  }

  const mobileStyles = document.createElement('link');
  mobileStyles.rel = 'stylesheet';
  mobileStyles.href = new URL('./mobile-responsive.css', document.currentScript.src).href;
  document.head.appendChild(mobileStyles);

  const basic = center.querySelector('#zx-program-workspace');
  let library = center.querySelector('#library');
  const playNodes = [
    center.querySelector('.bezel'),
    center.querySelector('#status'),
    center.querySelector('.mobile-controls'),
    center.querySelector('.numbers')
  ].filter(Boolean);
  const programTools = document.getElementById('zx066-tools');
  const modelControls = controls?.querySelectorAll('.control') || [];
  const navButtons = [...navigation.querySelectorAll('[data-nav]')];
  const sectionFor = { play: 'play', code: 'basic', library: 'library' };
  const mobileHeader = document.createElement('div');
  mobileHeader.className = 'zx-mobile-header';
  const logo = document.querySelector('.mast .brand img').cloneNode();
  logo.alt = 'ZX OSpectrum';
  const mobileModel = document.createElement('select');
  mobileModel.setAttribute('aria-label', 'Modelo Spectrum');
  const model = document.getElementById('model');
  const mobileReset = document.createElement('button');
  const reset = document.getElementById('reset');
  mobileReset.type = 'button';
  mobileReset.textContent = '↻ RESET';
  function syncHeader() {
    mobileModel.replaceChildren(...[...model.options].map(option => {
      const copy = option.cloneNode(true);
      copy.textContent = copy.textContent.replace('ZX Spectrum ', '');
      return copy;
    }));
    mobileModel.selectedIndex = model.selectedIndex;
    mobileReset.disabled = reset.disabled;
    mobileReset.title = reset.title;
  }
  mobileModel.addEventListener('change', () => {
    model.selectedIndex = mobileModel.selectedIndex;
    model.dispatchEvent(new Event('change', { bubbles: true }));
    syncHeader();
  });
  model.addEventListener('change', syncHeader);
  mobileReset.addEventListener('click', () => reset.click());
  new MutationObserver(syncHeader).observe(model, {
    subtree: true, childList: true, attributes: true
  });
  new MutationObserver(syncHeader).observe(reset, { attributes: true });
  mobileHeader.append(logo, mobileModel, mobileReset);
  shell.querySelector('.mast').after(mobileHeader);
  syncHeader();

  const editor = document.getElementById('zx-basic-code');
  const keyboard = document.createElement('div');
  keyboard.className = 'zx-mobile-basic-keyboard';
  keyboard.setAttribute('role', 'group');
  keyboard.setAttribute('aria-label', 'Teclado BASIC');
  const rows = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['CAPS SHIFT', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'ENTER'],
    ['SYMBOL SHIFT', 'SPACE', 'DELETE']
  ];
  const symbols = {
    '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '&',
    '7': "'", '8': '(', '9': ')', '0': '_', Q: '<=', W: '<>',
    E: '>=', R: '<', T: '>', Y: 'AND', U: 'OR', I: 'AT',
    O: ';', P: '"', A: '~', S: '|', D: '\\', F: '{', G: '}',
    H: '^', J: '-', K: '+', L: '=', Z: ':', X: '£', C: '?',
    V: '/', B: '*', N: ',', M: '.'
  };
  const legends = {
    Q: 'PLOT', W: 'DRAW', E: 'RUN', R: 'REM', T: 'RAND', Y: 'RETURN',
    U: 'IF', I: 'INPUT', O: 'POKE', P: 'PRINT', A: 'NEW', S: 'SAVE',
    D: 'LOAD', F: 'LIST', G: 'GOTO', H: 'GOSUB', J: 'LET', K: 'IN',
    L: 'OUT', Z: 'COPY', X: 'CLEAR', C: 'CONT', V: 'CLS', B: 'BORDER',
    N: 'NEXT', M: 'PAUSE'
  };
  let caps = false;
  let symbol = false;
  for (const keys of rows) {
    const row = document.createElement('div');
    row.className = 'zx-mobile-basic-row';
    for (const key of keys) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = key;
      button.dataset.basicKey = key;
      if (legends[key]) {
        button.setAttribute('aria-label', key);
        const legend = document.createElement('small');
        legend.textContent = legends[key];
        legend.setAttribute('aria-hidden', 'true');
        button.appendChild(legend);
      }
      if (key === 'CAPS SHIFT' || key === 'SYMBOL SHIFT') {
        button.setAttribute('aria-pressed', 'false');
      }
      button.addEventListener('pointerdown', event => event.preventDefault());
      button.addEventListener('click', () => {
        if (key === 'CAPS SHIFT' || key === 'SYMBOL SHIFT') {
          if (key === 'CAPS SHIFT') caps = !caps;
          else symbol = !symbol;
          button.setAttribute('aria-pressed', String(key === 'CAPS SHIFT' ? caps : symbol));
          return;
        }
        let start = editor.selectionStart;
        const end = editor.selectionEnd;
        let text = key === 'ENTER' ? '\n' : key === 'SPACE' ? ' ' :
          key === 'DELETE' ? '' : symbol ? (symbols[key] || key) :
            caps ? key.toLowerCase() : key;
        if (key === 'DELETE' && start === end && start > 0) start--;
        editor.setRangeText(text, start, end, 'end');
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        if (symbol) {
          symbol = false;
          keyboard.querySelector('[data-basic-key="SYMBOL SHIFT"]').setAttribute('aria-pressed', 'false');
        }
      });
      row.appendChild(button);
    }
    keyboard.appendChild(row);
  }
  center.appendChild(keyboard);

  for (const button of navButtons) {
    if (sectionFor[button.dataset.nav]) {
      button.dataset.section = sectionFor[button.dataset.nav];
    }
  }

  function showSection(section) {
    document.body.classList.toggle('zx-program-mode', section === 'basic');
    document.body.classList.toggle('zx-library-mode', section === 'library');
    for (const node of playNodes) node.hidden = section !== 'play';
    if (basic) basic.hidden = section !== 'basic';
    library = library || document.querySelector('#library');
    if (library) library.hidden = section !== 'library';
    if (programTools) programTools.hidden = section !== 'basic';
    controls.hidden = section === 'library';
    modelControls.forEach(control => { control.hidden = section !== 'play'; });
    if (section === 'basic' && matchMedia('(max-width: 700px), (orientation: landscape) and (max-width: 1000px) and (max-height: 620px)').matches &&
        document.activeElement === editor) editor.blur();
    navButtons.forEach(button => {
      const active = button.dataset.section === section;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  navigation.addEventListener('click', event => {
    const button = event.target.closest('[data-section]');
    if (button && sectionFor[button.dataset.nav]) showSection(button.dataset.section);
  });
  showSection('play');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(error => {
      console.error('No se pudo registrar el modo sin conexión:', error);
    });
  }
})();
