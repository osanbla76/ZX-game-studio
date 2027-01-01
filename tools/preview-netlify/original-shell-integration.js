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
  const schematics = center.querySelector('#zx-t19');
  const playNodes = [
    center.querySelector('.bezel'),
    center.querySelector('#status'),
    center.querySelector('.mobile-controls'),
    center.querySelector('.numbers')
  ].filter(Boolean);
  const programTools = document.getElementById('zx066-tools');
  if (programTools) {
    const buttons = [...programTools.querySelectorAll('button[data-zx066]')];
    const compactQuery = matchMedia('(orientation: landscape) and (max-width: 700px) and (max-height: 350px)');
    const menu = document.createElement('details');
    menu.className = 'zx-mobile-basic-tools-menu';
    const summary = document.createElement('summary');
    summary.textContent = 'HERRAMIENTAS';
    const menuItems = document.createElement('div');
    menu.append(summary, menuItems);
    function syncBasicTools() {
      if (compactQuery.matches) {
        for (const button of buttons) {
          if (['export', 'escape', 'back', 'crt'].includes(button.dataset.zx066) && button.parentElement !== menuItems) {
            menuItems.append(button);
          }
        }
        if (menu.parentElement !== programTools) programTools.append(menu);
      } else if (menu.parentElement) {
        menu.open = false;
        for (const button of buttons) programTools.append(button);
        menu.remove();
      }
    }
    compactQuery.addEventListener('change', syncBasicTools);
    syncBasicTools();
    menu.addEventListener('click', event => {
      if (event.target.closest('button[data-zx066]')) menu.open = false;
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        summary.focus();
        event.stopPropagation();
      }
    });
  }
  const modelControls = controls.querySelectorAll('.control');
  const navButtons = [...navigation.querySelectorAll('[data-nav]')];
  const sectionFor = {
    play: 'play', code: 'basic', library: 'library', schematics: 'schematics',
    debug: 'debug', ai: 'ai', help: 'help'
  };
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
  const summaryShort = document.createElement('span');
  summaryShort.className = 'zx-mobile-summary-short';
  summaryShort.textContent = 'MÁS';
  const summaryTitle = document.createElement('span');
  summaryTitle.className = 'zx-mobile-summary-title';
  summaryTitle.textContent = 'MÁS CONTROLES';
  secondarySummary.append(summaryShort, summaryTitle);
  secondarySummary.setAttribute('aria-label', 'Más controles');
  secondaryPanel.addEventListener('toggle', () => {
    secondarySummary.setAttribute('aria-label', secondaryPanel.open ? 'Cerrar más controles' : 'Más controles');
  });
  const moreNavigation = document.createElement('div');
  moreNavigation.className = 'zx-mobile-more-nav';
  moreNavigation.setAttribute('role', 'group');
  moreNavigation.setAttribute('aria-label', 'Más secciones');
  const additionalNavButtons = navButtons.slice(3);
  secondaryPanel.appendChild(secondarySummary);
  secondaryPanel.append(secondaryControls, moreNavigation);
  const quickSection = document.createElement('section');
  quickSection.className = 'zx-mobile-control-section zx-mobile-quick-section';
  quickSection.innerHTML = '<h2>ACCIONES RÁPIDAS</h2><div class="zx-mobile-card-grid zx-mobile-quick-grid"></div>';
  const filesSection = document.createElement('section');
  filesSection.className = 'zx-mobile-control-section zx-mobile-files-section';
  filesSection.innerHTML = '<h2>ARCHIVOS Y CARGA</h2><div class="zx-mobile-files-grid"></div>';
  const additionalSection = document.createElement('section');
  additionalSection.className = 'zx-mobile-control-section zx-mobile-additional-section';
  additionalSection.innerHTML = '<h2>FUNCIONES ADICIONALES</h2><div class="zx-mobile-card-grid zx-mobile-additional-grid"></div>';
  const toolsSection = document.createElement('section');
  toolsSection.className = 'zx-mobile-control-section zx-mobile-tools-section';
  toolsSection.innerHTML = '<h2>HERRAMIENTAS</h2>';
  const primaryColumn = document.createElement('div');
  primaryColumn.className = 'zx-mobile-panel-column';
  primaryColumn.append(quickSection, additionalSection);
  const secondaryColumn = document.createElement('div');
  secondaryColumn.className = 'zx-mobile-panel-column';
  secondaryColumn.append(filesSection, toolsSection);
  const panelContent = document.createElement('div');
  panelContent.className = 'zx-mobile-panel-content';
  panelContent.append(primaryColumn, secondaryColumn);
  const mobileQuery = matchMedia('(max-width: 700px), (orientation: landscape) and (max-width: 1000px) and (max-height: 620px)');
  function syncExtraMobileControls() {
    if (!hasDedicatedSecondaryControls) return;
    const quickGrid = quickSection.querySelector('.zx-mobile-quick-grid');
    const filesGrid = filesSection.querySelector('.zx-mobile-files-grid');
    const additionalGrid = additionalSection.querySelector('.zx-mobile-additional-grid');
    for (const [selector, destination] of [
      ['.zx-filebar', filesGrid],
      ['.zx-action-shelf', toolsSection],
      ['#zx-functional-controls', filesGrid],
      ['.zx049-speed', quickGrid]
    ]) {
      const element = document.querySelector(selector);
      if (!element || element === secondaryControls) continue;
      if (!extraMobileControlOrigins.has(element)) {
        extraMobileControlOrigins.set(element, {
          parent: element.parentElement,
          next: element.nextSibling
        });
      }
      const origin = extraMobileControlOrigins.get(element);
      if (mobileQuery.matches) {
        if (element.parentElement !== destination) destination.append(element);
      } else if (element.parentElement !== origin.parent) {
        origin.parent.insertBefore(element, origin.next);
      }
    }
    if (mobileQuery.matches) {
      if (secondaryControls.parentElement !== quickGrid) quickGrid.append(secondaryControls);
      if (moreNavigation.parentElement !== additionalGrid) additionalGrid.append(moreNavigation);
      if (panelContent.parentElement !== secondaryPanel) secondaryPanel.append(panelContent);
    } else {
      if (panelContent.parentElement) panelContent.remove();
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

  const pad = center.querySelector('.mobile-controls .pad');
  if (!pad) throw new Error('No se encontró el pad direccional original.');
  const dpadVisual = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  dpadVisual.classList.add('zx-mobile-dpad-visual');
  dpadVisual.setAttribute('viewBox', '0 0 100 100');
  dpadVisual.setAttribute('aria-hidden', 'true');
  dpadVisual.setAttribute('focusable', 'false');
  dpadVisual.innerHTML = `
    <defs>
      <linearGradient id="zx-dpad-face" x1="0" x2="0.85" y1="0" y2="1">
        <stop offset="0" stop-color="#343434"/>
        <stop offset="0.42" stop-color="#191919"/>
        <stop offset="1" stop-color="#080808"/>
      </linearGradient>
      <radialGradient id="zx-dpad-hub" cx="38%" cy="28%" r="80%">
        <stop offset="0" stop-color="#292929"/>
        <stop offset="1" stop-color="#101010"/>
      </radialGradient>
      <filter id="zx-dpad-shadow" x="-20%" y="-20%" width="140%" height="150%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.5"/>
        <feOffset dy="2"/>
        <feComponentTransfer><feFuncA type="linear" slope="0.8"/></feComponentTransfer>
        <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <filter id="zx-dpad-arrow-shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="0.8"/>
        <feOffset dy="0.7"/>
        <feComponentTransfer><feFuncA type="linear" slope="0.75"/></feComponentTransfer>
        <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <path class="zx-dpad-body" d="M39 3 Q34 3 34 8 V30 Q34 34 30 34 H8 Q3 34 3 39 V61 Q3 66 8 66 H30 Q34 66 34 70 V92 Q34 97 39 97 H61 Q66 97 66 92 V70 Q66 66 70 66 H92 Q97 66 97 61 V39 Q97 34 92 34 H70 Q66 34 66 30 V8 Q66 3 61 3 Z" fill="url(#zx-dpad-face)" stroke="#505050" stroke-width="1.5" filter="url(#zx-dpad-shadow)"/>
    <circle cx="50" cy="50" r="11" fill="url(#zx-dpad-hub)" stroke="#3a3a3a" stroke-width="1"/>
    <path class="zx-dpad-arrow" data-direction="up" d="M50 12 L42.5 24 H57.5 Z" fill="#f3f4f4" stroke="#9b9b9b" stroke-width="0.8" filter="url(#zx-dpad-arrow-shadow)"/>
    <path class="zx-dpad-arrow" data-direction="left" d="M12 50 L24 42.5 V57.5 Z" fill="#f3f4f4" stroke="#9b9b9b" stroke-width="0.8" filter="url(#zx-dpad-arrow-shadow)"/>
    <path class="zx-dpad-arrow" data-direction="down" d="M50 88 L42.5 76 H57.5 Z" fill="#f3f4f4" stroke="#9b9b9b" stroke-width="0.8" filter="url(#zx-dpad-arrow-shadow)"/>
    <path class="zx-dpad-arrow" data-direction="right" d="M88 50 L76 42.5 V57.5 Z" fill="#f3f4f4" stroke="#9b9b9b" stroke-width="0.8" filter="url(#zx-dpad-arrow-shadow)"/>
  `;
  pad.prepend(dpadVisual);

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

  let currentSection = 'play';
  function showSection(section) {
    currentSection = section;
    document.body.dataset.activeSection = section;
    document.body.classList.toggle('zx-program-mode', section === 'basic');
    document.body.classList.toggle('zx-library-mode', section === 'library');
    document.body.classList.toggle('zx-schematics-mode', section === 'schematics');
    for (const node of playNodes) node.hidden = section !== 'play';
    if (basic) basic.hidden = section !== 'basic';
    library = library || document.querySelector('#library');
    if (library) library.hidden = section !== 'library';
    if (schematics) schematics.hidden = section !== 'schematics';
    if (programTools) programTools.hidden = section !== 'basic';
    controls.hidden = section === 'library' || section === 'schematics';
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
    if (button && sectionFor[button.dataset.nav]) {
      const section = button.dataset.section;
      if (section !== currentSection && (section === 'schematics' || currentSection === 'schematics')) {
        history.replaceState({ ...history.state, zxT19Section: currentSection }, '');
        history.pushState({ ...history.state, zxT19Section: section }, '');
      }
      showSection(section);
      if (section === 'schematics') {
        secondaryPanel.open = false;
        schematics?.querySelector('h1')?.focus({ preventScroll: true });
      }
    }
  });
  window.addEventListener('popstate', event => {
    const section = event.state?.zxT19Section;
    if (section && Object.values(sectionFor).includes(section)) showSection(section);
  });
  showSection('play');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(error => {
      console.error('No se pudo registrar el modo sin conexión:', error);
    });
  }
})();
