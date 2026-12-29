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

  for (const button of navButtons) {
    if (sectionFor[button.dataset.nav]) {
      button.dataset.section = sectionFor[button.dataset.nav];
    }
  }

  function showSection(section) {
    document.body.classList.toggle('zx-program-mode', section === 'basic');
    for (const node of playNodes) node.hidden = section !== 'play';
    if (basic) basic.hidden = section !== 'basic';
    library = library || document.querySelector('#library');
    if (library) library.hidden = section !== 'library';
    if (programTools) programTools.hidden = section !== 'basic';
    controls.hidden = section === 'library';
    modelControls.forEach(control => { control.hidden = section !== 'play'; });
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
