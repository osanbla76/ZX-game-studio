'use strict';

(() => {
  const script = document.currentScript;
  const center = document.querySelector('.center');
  if (!center) throw new Error('No se encontró el área de ESQUEMÁTICOS.');

  const styles = document.createElement('link');
  styles.rel = 'stylesheet';
  styles.href = new URL('esquematicos.css', script.src).href;
  document.head.append(styles);

  const root = document.createElement('section');
  root.id = 'zx-t19';
  root.hidden = true;
  root.setAttribute('aria-labelledby', 'zx-t19-heading');
  root.innerHTML = `
    <div class="t19-workspace">
      <div class="t19-header">
        <div><span class="t19-eyebrow">HARDWARE / DOCUMENTACIÓN TÉCNICA</span>
          <h1 id="zx-t19-heading" tabindex="-1"><img src="assets/navigation/icono ESQUEMATICOS.jpg" alt=""> ESQUEMÁTICOS</h1>
          <p>Explorador de arquitectura, memoria, señales y periféricos.</p></div>
        <span class="t19-badge">MÓDULO T19</span>
      </div>
      <div class="t19-tools">
        <label>MODELO<select data-t19="model"><option value="48K">ZX Spectrum 48K</option><option value="128K">ZX Spectrum 128K</option><option value="+2A">ZX Spectrum +2A</option><option value="+3">ZX Spectrum +3</option></select></label>
        <label>BUSCAR<input data-t19="search" type="search" placeholder="ULA, ROM, Kempston..." autocomplete="off"></label>
        <button type="button" data-t19="reset">RESTABLECER</button>
      </div>
      <div class="t19-layout">
        <nav class="t19-topics" data-t19="topics" aria-label="Áreas técnicas"></nav>
        <section class="t19-display" aria-labelledby="zx-t19-title">
          <div class="t19-display-head"><div><span class="t19-eyebrow" data-t19="topic-label"></span>
            <h2 id="zx-t19-title" data-t19="title"></h2><p data-t19="intro"></p></div>
            <span class="t19-badge" data-t19="model-tag"></span></div>
          <div class="t19-interactive" data-t19="interactive"></div>
          <div class="t19-facts" data-t19="facts"></div>
          <details class="t19-references"><summary>FUENTES Y TRAZABILIDAD</summary><div data-t19="sources"></div></details>
        </section>
      </div>
      <div class="t19-footer"><span data-t19="status" role="status" aria-live="polite">Cargando datos técnicos…</span><span>CONTENIDO EDUCATIVO · SIN ROM</span></div>
    </div>`;
  center.append(root);
  const get = name => root.querySelector(`[data-t19="${name}"]`);
  const state = { model: '48K', section: 'architecture' };
  const ranges = ['0000–3FFF', '4000–7FFF', '8000–BFFF', 'C000–FFFF'];
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const referenceLink = (source, label) => {
    const link = el('a', '', label);
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  };

  function initialize(data) {
    const models = data.models;
    const sections = data.sections;
    const sources = data.sources;
    const note = text => {
      const target = get('interactive').querySelector('.t19-note');
      if (target) target.textContent = text;
    };
    function render() {
      const section = sections.find(item => item.id === state.section);
      const model = models[state.model];
      get('title').textContent = section.title;
      get('intro').textContent = section.intro;
      get('topic-label').textContent = `FICHA / ${section.title.toLocaleUpperCase('es')}`;
      get('model-tag').textContent = state.model;
      get('status').textContent = `${section.title} · ${model.name}`;
      const interactive = get('interactive');
      interactive.replaceChildren();
      if (section.id === 'architecture' || section.id === 'memory') {
        const grid = el('div', section.id === 'memory' ? 't19-memory' : 't19-blocks');
        const entries = section.id === 'memory' ? model.slots : section.nodes;
        entries.forEach((entry, index) => {
          const button = el('button', 't19-block');
          button.type = 'button';
          const label = section.id === 'memory' ? `${ranges[index]}h` : entry[1];
          button.append(el('strong', '', label), el('small', '', section.id === 'memory' ? entry : 'VER FUNCIÓN'));
          button.addEventListener('click', () => {
            grid.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
            note(section.id === 'memory'
              ? `${ranges[index]}h: ${entry}. ${index === 3 && state.model !== '48K' ? 'Banco paginable según registro de control.' : 'Segmento de 16 KiB.'}`
              : `${entry[2]} · ${model.name}`);
          });
          button.setAttribute('aria-pressed', 'false');
          grid.append(button);
        });
        interactive.append(grid, el('div', 't19-note', section.id === 'memory'
          ? `${model.paging} · Toca un segmento para ver su función.`
          : 'Selecciona un bloque para consultar su función. Diagrama funcional, no plano eléctrico.'));
      } else if (section.id === 'schemes') {
        const list = el('div', 't19-cards');
        Object.entries(sources).forEach(([id, source]) => {
          const card = el('div', 't19-card');
          card.append(el('strong', '', `${id} · ${source.title}`), el('p', '', source.scope));
          if (source.url) card.append(referenceLink(source, 'ABRIR REFERENCIA ↗'));
          else card.append(el('p', '', 'Original conservado fuera del paquete público.'));
          list.append(card);
        });
        interactive.append(list);
      } else {
        let cards;
        if (section.id === 'compare') {
          cards = Object.values(models).map(item => [item.name, `CPU: ${item.cpu}`, `RAM: ${item.ram}`, `ROM: ${item.rom}`, `Sonido: ${item.audio}`, `Medio: ${item.storage}`, `Paginación: ${item.paging}`]);
        } else {
          const summaries = {
            video: [['PANTALLA', '256 × 192 píxeles'], ['MEMORIA VÍDEO', '6912 bytes (6144 + 768)'], ['CONTROL', model.video], ['EFECTO', 'Atributos 8 × 8']],
            audio: [['48K', 'Beeper'], ['128K / +2A / +3', 'AY-3-8912 + beeper'], ['MODELO ACTUAL', model.audio], ['NOTA', 'No se reproducen sonidos']],
            electronics: [['PLACA', 'Revisión específica'], ['CPU', model.cpu], ['ROM', model.rom], ['SEGURIDAD', 'No manipular equipos energizados']],
            peripherals: [['ALMACENAMIENTO', model.storage], ['EXPANSIÓN', 'Bus de CPU'], ['JOYSTICK', 'Kempston: D0 derecha, D1 izquierda, D2 abajo, D3 arriba, D4 fuego'], ['AVISO', 'Verificar decodificación según interfaz']]
          };
          cards = summaries[section.id];
        }
        const grid = el('div', 't19-cards');
        cards.forEach(([heading, ...lines]) => {
          const card = el('div', 't19-card');
          card.append(el('strong', '', heading));
          lines.forEach(line => card.append(el('p', '', line)));
          grid.append(card);
        });
        interactive.append(grid);
      }
      const facts = [...section.facts];
      if (['architecture', 'memory'].includes(section.id)) facts.push(model.notes);
      get('facts').replaceChildren(...facts.map(text => el('div', 't19-fact', text)));
      const references = get('sources');
      references.replaceChildren();
      for (const id of new Set([...section.sources, ...model.sources])) {
        const source = sources[id];
        if (!source) continue;
        const row = el('div', 't19-reference');
        row.append(el('strong', '', `${id} · ${source.title}`));
        if (source.url) row.append(referenceLink(source, ' Consultar fuente ↗'));
        row.append(el('small', '', `${source.scope} · ${source.status}`));
        references.append(row);
      }
      get('topics').querySelectorAll('button').forEach(button => {
        if (button.dataset.topic === section.id) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    }

    sections.forEach(section => {
      const button = el('button', 't19-topic');
      button.type = 'button';
      button.dataset.topic = section.id;
      button.append(el('span', 't19-glyph', section.icon), el('span', '', section.title));
      button.addEventListener('click', () => { state.section = section.id; render(); });
      get('topics').append(button);
    });
    get('model').addEventListener('change', event => { state.model = event.target.value; render(); });
    get('search').addEventListener('input', event => {
      const query = event.target.value.trim().toLocaleLowerCase('es');
      const buttons = [...get('topics').querySelectorAll('button')];
      buttons.forEach(button => {
        const section = sections.find(item => item.id === button.dataset.topic);
        button.hidden = Boolean(query) && ![section.title, section.intro, ...section.facts].join(' ').toLocaleLowerCase('es').includes(query);
      });
      const visible = buttons.filter(button => !button.hidden);
      if (query && visible.length && !visible.some(button => button.dataset.topic === state.section)) {
        state.section = visible[0].dataset.topic;
        render();
      }
      get('status').textContent = visible.length ? `${visible.length} áreas disponibles` : 'Sin coincidencias. Prueba otra palabra.';
    });
    get('reset').addEventListener('click', () => {
      get('search').value = '';
      get('model').value = state.model = '48K';
      state.section = 'architecture';
      get('topics').querySelectorAll('button').forEach(button => { button.hidden = false; });
      render();
    });
    render();
  }

  fetch(new URL('esquematicos-data.json', script.src))
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(initialize)
    .catch(error => {
      get('status').textContent = 'No se pudieron cargar los datos de ESQUEMÁTICOS.';
      console.error('Error al cargar ESQUEMÁTICOS:', error);
    });
})();
