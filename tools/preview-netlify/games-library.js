'use strict';

(() => {
  const experience = window.ZXLocalExperience;
  const app = document.querySelector('main');
  if (!app || !experience?.inspectZip || !experience?.launchGame) {
    throw new Error('No está disponible la integración local de juegos y ZIP.');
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
    @media(max-width:600px){#zx-game-add,.zx-games-filters{align-items:stretch;flex-direction:column}.zx-game-actions button{min-height:44px}}
  `;
  document.head.appendChild(style);
  void render();
})();
