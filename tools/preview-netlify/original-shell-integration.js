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
  const modelControls = controls.querySelectorAll('.control');
  const navButtons = [...navigation.querySelectorAll('[data-nav]')];
  const sectionFor = { play: 'play', code: 'basic', library: 'library' };
  const mobileHeader = document.createElement('div');
  mobileHeader.className = 'zx-mobile-header';
  const logo = document.querySelector('.mast .brand img').cloneNode();
  logo.alt = 'ZX OSpectrum';
  const modelControl = controls.querySelector('.control:first-child');
  const modelControlParent = modelControl.parentElement;
  const modelControlNext = modelControl.nextSibling;
  const model = modelControl.querySelector('#model');
  const modelLabel = modelControl.querySelector('label');
  const reset = document.getElementById('reset');
  const resetParent = reset?.parentElement;
  const resetNext = reset?.nextSibling;
  const secondaryControls = controls.querySelector('.control:nth-child(2)') ||
    document.getElementById('zx-functional-controls');
  if (!secondaryControls) {
    throw new Error('No se encontraron los controles secundarios de la carcasa.');
  }
  const secondaryControlsParent = secondaryControls.parentElement;
  const secondaryControlsNext = secondaryControls.nextSibling;
  const hasDedicatedSecondaryControls = Boolean(controls.querySelector('.control:nth-child(2)'));
  const extraMobileControlOrigins = new Map();
  const secondaryPanel = document.createElement('details');
  secondaryPanel.className = 'zx-mobile-secondary-panel';
  const secondarySummary = document.createElement('summary');
  secondarySummary.textContent = 'MÁS';
  secondarySummary.setAttribute('aria-label', 'Más controles');
  const moreNavigation = document.createElement('div');
  moreNavigation.className = 'zx-mobile-more-nav';
  moreNavigation.setAttribute('role', 'group');
  moreNavigation.setAttribute('aria-label', 'Más secciones');
  const additionalNavButtons = navButtons.slice(3);
  secondaryPanel.appendChild(secondarySummary);
  secondaryPanel.append(secondaryControls, moreNavigation);
  const mobileQuery = matchMedia('(max-width: 700px), (orientation: landscape) and (max-width: 1000px) and (max-height: 620px)');
  function syncExtraMobileControls() {
    if (!hasDedicatedSecondaryControls) return;
    for (const selector of ['.zx-filebar', '.zx-action-shelf']) {
      const element = document.querySelector(selector);
      if (!element) continue;
      if (!extraMobileControlOrigins.has(element)) {
        extraMobileControlOrigins.set(element, {
          parent: element.parentElement,
          next: element.nextSibling
        });
      }
      const origin = extraMobileControlOrigins.get(element);
      if (mobileQuery.matches) {
        if (element.parentElement !== secondaryPanel) secondaryPanel.append(element);
      } else if (element.parentElement !== origin.parent) {
        origin.parent.insertBefore(element, origin.next);
      }
    }
  }
  function syncSecondaryPanel() {
    secondaryPanel.hidden = !mobileQuery.matches;
    if (mobileQuery.matches) {
      secondaryPanel.append(secondaryControls, moreNavigation);
      moreNavigation.append(...additionalNavButtons);
      mobileHeader.append(logo, modelLabel, model);
      if (reset) mobileHeader.append(reset);
    } else {
      secondaryPanel.open = false;
      modelControl.insertBefore(modelLabel, modelControl.firstChild);
      modelControl.insertBefore(model, modelLabel.nextSibling);
      mobileHeader.replaceChildren(logo);
      secondaryControlsParent.insertBefore(secondaryControls, secondaryControlsNext);
      if (resetParent && reset) resetParent.insertBefore(reset, resetNext);
      modelControlParent.insertBefore(modelControl, modelControlNext);
      navigation.append(...additionalNavButtons);
    }
    syncExtraMobileControls();
  }
  mobileQuery.addEventListener('change', syncSecondaryPanel);
  syncSecondaryPanel();
  new MutationObserver(syncExtraMobileControls).observe(document.body, {
    childList: true,
    subtree: true
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && secondaryPanel.open) {
      secondaryPanel.open = false;
      secondarySummary.focus();
    }
  });
  shell.querySelector('.mast').after(mobileHeader);
  navigation.appendChild(secondaryPanel);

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
    modelControls.forEach(control => {
      control.hidden = section !== 'play' && !(mobileQuery.matches && control === secondaryControls);
    });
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
