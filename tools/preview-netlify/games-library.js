'use strict';

(() => {
  const experience = window.ZXLocalExperience;
  const pokesApi = window.ZXPok;
  const app = document.querySelector('main');
  if (!app || !experience?.inspectZip || !experience?.launchGame ||
      !pokesApi?.parse || !pokesApi?.createMemoryController) {
    throw new Error('No está disponible la integración local de juegos, ZIP y POK.');
  }
  const formats = new Set(['tap', 'tzx', 'sna', 'z80', 'szx']);
  const extension = name => name.toLowerCase().split('.').pop();
  const library = document.createElement('section');
  library.id = 'library';
  library.className = 'panel hidden';
  library.innerHTML = `
    <h2>Biblioteca personal</h2>
    <p>Los juegos permanecen en este dispositivo.</p>
    <form id="zx-game-add">
      <label>Título <input id="zx-game-title" maxlength="80" required></label>
      <label>Juego o ZIP <input id="zx-game-file" type="file" accept=".tap,.tzx,.sna,.z80,.szx,.zip" required></label>
      <label id="zx-game-zip-label" hidden>Archivo del ZIP <select id="zx-game-zip-entry"></select></label>
      <label>Carátula opcional <input id="zx-game-cover" type="file" accept="image/png,image/jpeg,image/webp"></label>
      <button type="submit">Añadir a mi biblioteca</button>
    </form>
    <div class="zx-games-filters">
      <label>Buscar <input id="zx-games-search" type="search"></label>
      <label>Tipo <select id="zx-games-type"><option value="">Todos</option><option value="tap">TAP</option><option value="tzx">TZX</option><option value="sna">SNA</option><option value="z80">Z80</option><option value="szx">SZX</option></select></label>
      <label><input id="zx-games-favorites" type="checkbox"> Solo favoritos</label>
    </div>
    <p id="zx-games-status" role="status" aria-live="polite"></p>
    <div id="zx-games-list" class="zx-games-list"></div>`;
  app.appendChild(library);
  const find = id => library.querySelector(`#${id}`);
  const form = find('zx-game-add');
  const title = find('zx-game-title');
  const file = find('zx-game-file');
  const cover = find('zx-game-cover');
  const zipLabel = find('zx-game-zip-label');
  const zipSelect = find('zx-game-zip-entry');
  const search = find('zx-games-search');
  const type = find('zx-games-type');
  const favorites = find('zx-games-favorites');
  const status = find('zx-games-status');
  const list = find('zx-games-list');
  let zipEntries = [];
  let selectedZip = null;
  let selectionVersion = 0;
  let renderVersion = 0;
  let coverUrls = [];
  let databasePromise;
  let memoryController;
  const modelLabels = { '48': '48K', '128': '128K', plus2a: '+2A', plus3: '+3' };

  function getMemoryController() {
    if (!window.ZXMemory) throw new Error('Fuse no expone el adaptador ZXMemory; POKEs no disponibles.');
    if (!memoryController) memoryController = pokesApi.createMemoryController(window.ZXMemory);
    return memoryController;
  }

  async function saveGame(game) {
    await transaction('readwrite', store => store.put(game));
  }

  function createModelOptions(container, name, checkedModels = []) {
    for (const model of pokesApi.models) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = name;
      input.value = model;
      input.checked = checkedModels.includes(model);
      label.append(input, document.createTextNode(` ${modelLabels[model]}`));
      container.appendChild(label);
    }
  }

  function openDatabase() {
    if (!window.indexedDB) return Promise.reject(new Error('IndexedDB no está disponible.'));
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open('zx-ospectrum-games-v1', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('games', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('No se pudo abrir la biblioteca.'));
        request.onblocked = () => reject(new Error('La biblioteca está bloqueada por otra pestaña.'));
      });
    }
    return databasePromise;
  }

  async function transaction(mode, operation) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = database.transaction('games', mode);
      const request = operation(tx.objectStore('games'));
      let result;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error || new Error('Falló la operación de biblioteca.'));
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error('Falló el almacenamiento de juegos.'));
      tx.onabort = () => reject(tx.error || new Error('Se canceló el almacenamiento de juegos.'));
    });
  }

  function button(label, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.addEventListener('click', action);
    return element;
  }

  async function render() {
    const version = ++renderVersion;
    try {
      const records = await transaction('readonly', store => store.getAll());
      if (version !== renderVersion) return;
      const query = search.value.trim().toLocaleLowerCase();
      const visible = records.filter(game =>
        (!query || game.title.toLocaleLowerCase().includes(query) ||
          game.filename.toLocaleLowerCase().includes(query)) &&
        (!type.value || game.type === type.value) && (!favorites.checked || game.favorite))
        .sort((a, b) => a.title.localeCompare(b.title, 'es'));
      coverUrls.forEach(url => URL.revokeObjectURL(url));
      coverUrls = [];
      list.replaceChildren();
      for (const game of visible) {
        const card = document.createElement('article');
        card.className = 'zx-game-card';
        if (game.cover instanceof Blob && game.cover.size) {
          const image = document.createElement('img');
          image.src = URL.createObjectURL(game.cover);
          coverUrls.push(image.src);
          image.alt = `Carátula de ${game.title}`;
          card.appendChild(image);
        }

        const heading = document.createElement('h3');
        heading.textContent = game.title;
        const detail = document.createElement('p');
        detail.textContent = `${game.filename} · ${game.type.toUpperCase()}`;
        const actions = document.createElement('div');
        actions.className = 'zx-game-actions';
        actions.append(
          button('JUGAR', () => {
            try {
              if (!document.getElementById('screenPrompt')?.classList.contains('hidden')) {
                throw new Error('Inicia Fuse con una ROM local antes de cargar un juego.');
              }
              if (document.getElementById('zx-pause')?.getAttribute('aria-pressed') === 'true') {
                throw new Error('Reanuda Fuse antes de cargar un juego.');
              }
              experience.launchGame(game.filename, new Uint8Array(game.data));
              document.querySelector('[data-section="play"]').click();
            } catch (error) {
              status.textContent = `No se pudo entregar el juego: ${error.message}`;
            }
          }),
          button(game.favorite ? '★ Favorito' : '☆ Favorito', async () => {
            try {
              game.favorite = !game.favorite;
              await transaction('readwrite', store => store.put(game));
              await render();
            } catch (error) { status.textContent = `No se pudo actualizar el favorito: ${error.message}`; }
          }),
          button('Eliminar', async () => {
            if (!confirm(`¿Eliminar ${game.title} de la biblioteca local?`)) return;
            try {
              await transaction('readwrite', store => store.delete(game.id));
              status.textContent = `Eliminado: ${game.title}.`;
              await render();
            } catch (error) { status.textContent = `No se pudo eliminar: ${error.message}`; }
          })
        );
        card.append(heading, detail, actions);

        const cheatPanel = document.createElement('details');
        cheatPanel.className = 'zx-game-cheats';
        const cheatSummary = document.createElement('summary');
        const cheatIcon = document.createElement('img');
        cheatIcon.src = './assets/actions/icono trucos.png';
        cheatIcon.alt = '';
        const cheatLabel = document.createElement('span');
        cheatLabel.textContent = `TRUCOS / POKEs (${game.cheats?.length || 0})`;
        cheatSummary.append(cheatIcon, cheatLabel);
        cheatPanel.appendChild(cheatSummary);
        const cheatStatus = document.createElement('p');
        cheatStatus.className = 'zx-cheat-status';
        cheatStatus.setAttribute('role', 'status');
        cheatStatus.setAttribute('aria-live', 'polite');
        cheatPanel.appendChild(cheatStatus);

        const importForm = document.createElement('form');
        importForm.className = 'zx-pok-import';
        importForm.innerHTML = '<label>Archivo POK local <input type="file" accept=".pok,text/plain" required></label>';
        const compatibility = document.createElement('fieldset');
        compatibility.innerHTML = '<legend>Modelos declarados compatibles</legend>';
        createModelOptions(compatibility, `pok-model-${game.id}`);
        const importButton = document.createElement('button');
        importButton.type = 'submit';
        importButton.textContent = 'Importar trucos';
        importForm.append(compatibility, importButton);
        importForm.addEventListener('submit', async event => {
          event.preventDefault();
          const input = importForm.querySelector('input[type="file"]');
          const selected = input.files?.[0];
          const models = [...compatibility.querySelectorAll('input:checked')].map(control => control.value);
          if (!selected || !selected.name.toLowerCase().endsWith('.pok')) {
            cheatStatus.textContent = 'Selecciona un archivo local con extensión .pok.';
            return;
          }
          if (!models.length) {
            cheatStatus.textContent = 'Declara al menos un modelo compatible; la compatibilidad POK no se puede inferir.';
            return;
          }
          if (selected.size > 1024 * 1024) {
            cheatStatus.textContent = 'El archivo POK supera el límite de 1 MiB.';
            return;
          }
          try {
            const parsed = pokesApi.parse(await selected.text());
            const imported = parsed.map(trainer => ({
              id: crypto.randomUUID(),
              name: trainer.name,
              source: selected.name,
              pokes: trainer.pokes,
              models: [...models],
              values: {},
              enabled: false
            }));
            game.cheats = [...(game.cheats || []), ...imported];
            await saveGame(game);
            cheatStatus.textContent = `Importados ${imported.length} trucos desde ${selected.name}.`;
            await render();
          } catch (error) {
            cheatStatus.textContent = `No se pudo importar el POK: ${error.message}`;
          }
        });
        cheatPanel.appendChild(importForm);

        const manualForm = document.createElement('form');
        manualForm.className = 'zx-manual-poke';
        manualForm.innerHTML = '<h4>POKE manual</h4><label>Dirección decimal o 0xHEX <input name="address" inputmode="numeric" required></label><label>Valor 0–255 <input name="value" type="number" min="0" max="255" step="1" required></label><label>Valor original opcional <input name="original" type="number" min="0" max="255" step="1"></label><label>Modelo destino <select name="model" required></select></label><button type="submit">Guardar POKE</button>';
        const targetSelect = manualForm.querySelector('select[name="model"]');
        targetSelect.add(new Option('Selecciona el modelo', ''));
        for (const model of pokesApi.models) targetSelect.add(new Option(modelLabels[model], model));
        manualForm.addEventListener('submit', async event => {
          event.preventDefault();
          try {
            const validated = pokesApi.validateManual({
              address: manualForm.elements.address.value,
              value: manualForm.elements.value.value,
              original: manualForm.elements.original.value,
              model: targetSelect.value
            });
            const poke = {
              id: crypto.randomUUID(),
              name: `POKE ${validated.address}`,
              source: 'Manual',
              manual: true,
              pokes: [{ address: validated.address, value: validated.value, original: validated.original }],
              models: [validated.model],
              values: {},
              enabled: false
            };
            game.cheats = [...(game.cheats || []), poke];
            await saveGame(game);
            cheatStatus.textContent = `POKE ${validated.address} guardado para ${modelLabels[validated.model]}.`;
            await render();
          } catch (error) {
            cheatStatus.textContent = `POKE manual rechazado: ${error.message}`;
          }
        });
        cheatPanel.appendChild(manualForm);

        for (const cheat of game.cheats || []) {
          const item = document.createElement('fieldset');
          item.className = 'zx-cheat-item';
          const legend = document.createElement('legend');
          legend.textContent = cheat.name;
          item.appendChild(legend);
          const metadata = document.createElement('p');
          metadata.textContent =
            `${cheat.source || 'Manual'} · modelos: ${(cheat.models || []).map(model => modelLabels[model] || model).join(', ')}`;
          item.appendChild(metadata);
          const suppliedValues = {};
          cheat.pokes.forEach((poke, index) => {
            const row = document.createElement('p');
            row.textContent = `${poke.address}: ${poke.value === 256 ? 'valor solicitado' : poke.value}` +
              (poke.original === null || poke.original === undefined ? '' : ` (original ${poke.original})`);
            if (poke.value === 256) {
              const label = document.createElement('label');
              label.textContent = `Valor para ${poke.address} `;
              const input = document.createElement('input');
              input.type = 'number';
              input.min = '0';
              input.max = '255';
              input.step = '1';
              input.value = cheat.values?.[index] ?? '';
              input.dataset.pokeValue = String(index);
              label.appendChild(input);
              row.appendChild(label);
            }
            item.appendChild(row);
          });
          const toggleLabel = document.createElement('label');
          const toggle = document.createElement('input');
          toggle.type = 'checkbox';
          toggle.checked = !!memoryController?.isActive(cheat.id);
          toggleLabel.append(toggle, document.createTextNode(' Aplicar / habilitar'));
          item.appendChild(toggleLabel);
          if (cheat.enabled && !toggle.checked) {
            const inactive = document.createElement('p');
            inactive.textContent = 'Configuración guardada; actívala para aplicarla a la sesión actual.';
            item.appendChild(inactive);
          }
          toggle.addEventListener('change', async () => {
            toggle.disabled = true;
            let appliedDuringChange = false;
            const previousEnabled = cheat.enabled;
            const previousValues = cheat.values;
            try {
              const controller = getMemoryController();
              if (toggle.checked) {
                for (const input of item.querySelectorAll('[data-poke-value]')) {
                  if (input.value.trim() === '') throw new Error('Introduce un valor para cada registro M con valor 256.');
                  suppliedValues[Number(input.dataset.pokeValue)] = Number(input.value);
                }
                controller.apply(cheat.id, cheat.pokes, cheat.models, suppliedValues);
                appliedDuringChange = true;
                cheat.values = suppliedValues;
                cheat.enabled = true;
                await saveGame(game);
                cheatStatus.textContent = `POKE aplicado (${cheat.pokes.length}) a ${modelLabels[window.ZXMemory.model] || window.ZXMemory.model}.`;
              } else {
                const result = controller.restore(cheat.id);
                cheat.enabled = false;
                await saveGame(game);
                cheatStatus.textContent = result.reason ||
                  `Restaurados ${result.restored}; omitidos de forma segura ${result.skipped}.`;
              }
              await render();
            } catch (error) {
              let rollbackWarning = '';
              if (appliedDuringChange) {
                try {
                  const result = memoryController?.restore(cheat.id);
                  if (result?.skipped) rollbackWarning =
                    ` La restauración segura omitió ${result.skipped} valor(es).`;
                } catch (rollbackError) {
                  rollbackWarning = ` Tampoco se pudo restaurar la memoria: ${rollbackError.message}.`;
                }
                cheat.enabled = previousEnabled;
                cheat.values = previousValues;
              }
              toggle.checked = false;
              cheatStatus.textContent = `POKE no aplicado: ${error.message}.${rollbackWarning}`;
            } finally { toggle.disabled = false; }
          });
          const remove = button('Eliminar truco', async () => {
            try {
              const result = getMemoryController().restore(cheat.id);
              game.cheats = game.cheats.filter(saved => saved.id !== cheat.id);
              await saveGame(game);
              cheatStatus.textContent = result.skipped
                ? `Truco eliminado; ${result.skipped} valor(es) no se restauraron por seguridad.`
                : 'Truco eliminado de este juego.';
              await render();
            } catch (error) { cheatStatus.textContent = `No se pudo eliminar: ${error.message}`; }
          });
          item.appendChild(remove);
          cheatPanel.appendChild(item);
        }
        card.appendChild(cheatPanel);
        list.appendChild(card);
      }
      if (!visible.length) list.textContent = records.length
        ? 'No hay juegos que coincidan con los filtros.' : 'Tu biblioteca está vacía.';
    } catch (error) { status.textContent = `No se pudo consultar la biblioteca: ${error.message}`; }
  }

  file.addEventListener('change', async () => {
    const version = ++selectionVersion;
    const selected = file.files?.[0];
    zipEntries = [];
    selectedZip = null;
    zipSelect.replaceChildren();
    zipLabel.hidden = true;
    if (!selected) return;
    if (!title.value) title.value = selected.name.replace(/\.[^.]+$/, '');
    if (extension(selected.name) !== 'zip') return;
    status.textContent = 'Revisando ZIP localmente…';
    try {
      const entries = await experience.inspectZip(selected);
      if (version !== selectionVersion) return;
      zipEntries = entries;
      selectedZip = selected;
      zipSelect.replaceChildren(...entries.map((entry, index) => new Option(entry.name, String(index))));
      zipLabel.hidden = false;
      status.textContent = `Elige uno de los ${entries.length} archivos compatibles del ZIP.`;
    } catch (error) {
      if (version === selectionVersion) status.textContent = `ZIP rechazado: ${error.message}`;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const selected = file.files?.[0];
    const gameTitle = title.value.trim();
    const coverFile = cover.files?.[0];
    if (!selected || !gameTitle) {
      status.textContent = 'Indica un título y selecciona un juego.';
      return;
    }
    if (coverFile && (!['image/png', 'image/jpeg', 'image/webp'].includes(coverFile.type) ||
        coverFile.size > 2 * 1024 * 1024)) {
      status.textContent = 'La carátula debe ser PNG, JPEG o WebP de hasta 2 MiB.';
      return;
    }
    try {
      let filename;
      let data;
      if (extension(selected.name) === 'zip') {
        const entry = selectedZip === selected && zipEntries[Number(zipSelect.value)];
        if (!entry) throw new Error('Selecciona un archivo ZIP válido y espera a que termine su lectura.');
        filename = entry.name.split('/').pop();
        data = entry.data;
      } else {
        filename = selected.name;
        if (!formats.has(extension(filename)) || selected.size > 16 * 1024 * 1024 || !selected.size) {
          throw new Error('Elige un archivo compatible de entre 1 byte y 16 MiB.');
        }
        data = new Uint8Array(await selected.arrayBuffer());
      }
      if (!data.length) throw new Error('El archivo del juego está vacío.');
      await transaction('readwrite', store => store.add({
        id: crypto.randomUUID(), title: gameTitle, filename, type: extension(filename),
        data: data.slice().buffer, cover: coverFile || null, favorite: false
      }));
      form.reset();
      ++selectionVersion;
      zipEntries = [];
      selectedZip = null;
      zipLabel.hidden = true;
      status.textContent = `Añadido a tu biblioteca local: ${gameTitle}.`;
      await render();
    } catch (error) { status.textContent = `No se pudo guardar el juego: ${error.message}`; }
  });
  search.addEventListener('input', () => { void render(); });
  type.addEventListener('change', () => { void render(); });
  favorites.addEventListener('change', () => { void render(); });
  document.querySelector('[data-section="library"]')?.addEventListener('click', () => { void render(); });

  const style = document.createElement('style');
  style.textContent = `
    #library h2{margin-top:0}
    #library:before{margin:0 0 16px}
    #zx-game-add,.zx-games-filters{display:flex;flex-wrap:wrap;align-items:end;gap:12px;padding:12px;margin:12px 0;border:1px solid #555;border-radius:10px;background:#171717}
    #zx-game-add label,.zx-games-filters label{display:grid;gap:5px;min-width:min(100%,180px)}
    #zx-game-zip-label[hidden]{display:none!important}
    #zx-game-add input,#zx-game-add select,.zx-games-filters input,.zx-games-filters select{max-width:100%;min-width:0}
    .zx-games-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:12px}
    .zx-game-card{min-width:0;padding:12px;border:1px solid #555;border-radius:10px;background:linear-gradient(#252525,#111);overflow-wrap:anywhere}
    .zx-game-card img{display:block;width:100%;height:150px;object-fit:contain;background:#090909;border-radius:7px}
    .zx-game-card h3{margin:8px 0}.zx-game-card p{color:#ccc}
    .zx-game-actions{display:flex;flex-wrap:wrap;gap:6px}.zx-game-actions button{flex:1}
    .zx-game-cheats{margin-top:10px;padding:10px;border:1px solid #4d5966;border-radius:9px;background:#1a1d21}
    .zx-game-cheats>summary{display:flex;align-items:center;gap:9px;font-weight:800;cursor:pointer}
    .zx-game-cheats>summary img{width:38px;height:38px;object-fit:cover;border-radius:6px}
    .zx-game-cheats fieldset{margin:10px 0;padding:10px;border:1px solid #4d5966;border-radius:7px}
    .zx-game-cheats legend{font-weight:800}.zx-game-cheats label{display:inline-flex;align-items:center;gap:5px;margin:4px 8px 4px 0}
    .zx-pok-import,.zx-manual-poke{display:grid;gap:8px;margin:10px 0;padding:10px;border:1px solid #394451;border-radius:8px}
    .zx-pok-import>label,.zx-manual-poke>label{display:grid;gap:4px}
    .zx-cheat-item p{margin:6px 0;overflow-wrap:anywhere}
    .zx-cheat-item [data-poke-value]{width:90px}
    @media(max-width:600px){#zx-game-add,.zx-games-filters{align-items:stretch;flex-direction:column}.zx-game-actions button{min-height:44px}}
  `;
  document.head.appendChild(style);
  void render();
})();
