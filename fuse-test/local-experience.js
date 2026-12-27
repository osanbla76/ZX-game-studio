'use strict';

(() => {
  const modelSelect = document.getElementById('model');
  const romInput = document.getElementById('rom');
  const gameInput = document.getElementById('game');
  const app = document.querySelector('main');
  const play = document.getElementById('play');
  if (!modelSelect || !romInput || !gameInput || !app || !play) {
    throw new Error('No se encontraron los controles necesarios para la biblioteca local.');
  }

  const models = [
    { key: 'plus2a', size: 65536 },
    { key: 'plus3', size: 65536 },
    { key: '48', size: 16384 },
    { key: '128', size: 32768 }
  ];
  const compatible = new Set(['tap', 'tzx', 'sna', 'z80', 'szx']);
  const databaseName = 'zx-ospectrum-local-library';
  let databasePromise;
  let restoreSequence = 0;
  let restoring = false;
  let zipEntries = [];

  const style = document.createElement('style');
  style.textContent = `
    body{padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)}
    #zx-anniversary{margin:14px auto;padding:18px;max-width:860px;background:#1e293b;border:1px solid #38bdf8;border-radius:12px;display:grid;grid-template-columns:80px 1fr;gap:12px;align-items:center}
    #zx-anniversary[hidden]{display:none!important}
    #zx-anniversary img{width:80px;height:80px;object-fit:contain}
    #zx-anniversary h2,#zx-anniversary p{margin:4px 0}
    #zx-anniversary-actions,#zx-zip-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    #zx-local-library,#zx-zip-import{margin:12px 0;padding:12px;border:1px solid #64748b;border-radius:8px}
    #zx-local-library p,#zx-zip-status{margin:8px 0}
    @media(max-width:420px){#zx-anniversary{grid-template-columns:56px 1fr;padding:12px}#zx-anniversary img{width:56px;height:56px}}
  `;
  document.head.appendChild(style);
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport) viewport.content = 'width=device-width,initial-scale=1,viewport-fit=cover';
  document.title = 'ZX OSpectrum Anniversary Edition';
  const appLogo = document.querySelector('header h1 img');
  if (appLogo) appLogo.src = 'assets/branding/logo-transparent.png';
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href',
    'assets/branding/logo-transparent-180.png');
  document.querySelector('link[rel="icon"]')?.setAttribute('href',
    'assets/branding/logo-transparent-192.png');
  const appleMeta = document.createElement('meta');
  appleMeta.name = 'apple-mobile-web-app-capable';
  appleMeta.content = 'yes';
  document.head.appendChild(appleMeta);

  function isAnniversary(date) {
    return date.getMonth() === 11 && date.getDate() === 29;
  }

  function selectedModel() {
    return models[modelSelect.selectedIndex];
  }

  function openDatabase() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB no está disponible en este navegador.'));
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(databaseName, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('roms')) {
            request.result.createObjectStore('roms', { keyPath: 'model' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento local.'));
        request.onblocked = () => reject(new Error('El almacenamiento está bloqueado por otra pestaña.'));
      });
    }
    return databasePromise;
  }

  async function storeRequest(mode, operation) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('roms', mode);
      const request = operation(transaction.objectStore('roms'));
      let result;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error || new Error('Falló la operación de almacenamiento.'));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error('Falló el almacenamiento local.'));
      transaction.onabort = () => reject(transaction.error || new Error('Se canceló el almacenamiento local.'));
    });
  }

  const library = document.createElement('fieldset');
  library.id = 'zx-local-library';
  library.innerHTML = '<legend>Biblioteca local de ROM</legend><p>Importa una ROM legalmente obtenida con el selector de arriba. Se guarda únicamente en este dispositivo.</p><p id="zx-rom-library-status" aria-live="polite">La biblioteca local aún no se ha consultado.</p><button id="zx-remove-rom" type="button">Eliminar ROM guardada de este modelo</button>';
  play.querySelector('.screen').after(library);
  const libraryStatus = library.querySelector('#zx-rom-library-status');
  const removeRomButton = library.querySelector('#zx-remove-rom');

  function showLibraryError(error) {
    libraryStatus.textContent = `La biblioteca local no está disponible: ${error.message} Puedes seleccionar una ROM manualmente; no se guardará.`;
  }

  function assignFile(input, file) {
    if (typeof DataTransfer !== 'function') throw new Error('El navegador no permite restaurar el archivo desde IndexedDB.');
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function restoreRom() {
    const sequence = ++restoreSequence;
    const model = selectedModel();
    if (!model) return;
    try {
      const record = await storeRequest('readonly', store => store.get(model.key));
      if (sequence !== restoreSequence || selectedModel() !== model) return;
      if (!record) {
        libraryStatus.textContent = `No hay una ROM guardada para ${modelSelect.selectedOptions[0].text}.`;
        return;
      }
      if (!(record.data instanceof ArrayBuffer) || record.data.byteLength !== model.size) {
        await storeRequest('readwrite', store => store.delete(model.key));
        throw new Error('La ROM guardada tenía un tamaño inválido y se eliminó.');
      }
      restoring = true;
      assignFile(romInput, new File([record.data], `${model.key}.rom`, { type: 'application/octet-stream' }));
      restoring = false;
      libraryStatus.textContent = `ROM de ${modelSelect.selectedOptions[0].text} restaurada desde IndexedDB.`;
    } catch (error) {
      restoring = false;
      showLibraryError(error);
    }
  }

  romInput.addEventListener('change', async () => {
    if (restoring) return;
    ++restoreSequence;
    const file = romInput.files?.[0];
    const model = selectedModel();
    if (!file || !model) return;
    if (!file.name.toLowerCase().endsWith('.rom') || file.size !== model.size) {
      libraryStatus.textContent = `No se guardó: ${modelSelect.selectedOptions[0].text} requiere un archivo .rom de ${model.size} bytes.`;
      return;
    }
    try {
      const data = await file.arrayBuffer();
      if (selectedModel() !== model) return;
      await storeRequest('readwrite', store => store.put({ model: model.key, data, updated: Date.now() }));
      libraryStatus.textContent = `ROM de ${modelSelect.selectedOptions[0].text} guardada solo en este dispositivo.`;
    } catch (error) {
      showLibraryError(error);
    }
  });

  modelSelect.addEventListener('change', restoreRom);
  removeRomButton.addEventListener('click', async () => {
    const model = selectedModel();
    if (!model) return;
    try {
      ++restoreSequence;
      await storeRequest('readwrite', store => store.delete(model.key));
      romInput.value = '';
      romInput.dispatchEvent(new Event('change', { bubbles: true }));
      libraryStatus.textContent = `ROM guardada de ${modelSelect.selectedOptions[0].text} eliminada.`;
    } catch (error) {
      showLibraryError(error);
    }
  });
  restoreRom();

  const anniversary = document.createElement('section');
  anniversary.id = 'zx-anniversary';
  anniversary.hidden = true;
  anniversary.setAttribute('aria-labelledby', 'zx-anniversary-title');
  anniversary.innerHTML = '<img src="assets/branding/logo-transparent.png" alt="ZX OSpectrum"><div><h2 id="zx-anniversary-title"></h2><p id="zx-anniversary-dates"></p><p>Desde tu primer ZX Spectrum +2A.</p><div id="zx-anniversary-actions"><button id="zx-anniversary-start" type="button">Encender mi Spectrum +2A</button><button id="zx-anniversary-continue" type="button">Continuar al emulador</button></div></div>';
  app.before(anniversary);
  const today = new Date();
  anniversary.querySelector('#zx-anniversary-title').textContent =
    `${today.getFullYear() - 1989} años de una pasión que continúa.`;
  anniversary.querySelector('#zx-anniversary-dates').textContent =
    `29 de diciembre de 1989 — 29 de diciembre de ${today.getFullYear()}`;
  if (isAnniversary(today)) anniversary.hidden = false;
  anniversary.querySelector('#zx-anniversary-continue').addEventListener('click', () => {
    anniversary.hidden = true;
    play.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  anniversary.querySelector('#zx-anniversary-start').addEventListener('click', () => {
    const plus2a = models.findIndex(model => model.key === 'plus2a');
    if (modelSelect.options[plus2a]?.disabled) {
      document.getElementById('inputStatus').textContent =
        'El modelo +2A no está disponible en este runtime; puedes continuar con otro modelo.';
    } else {
      modelSelect.selectedIndex = plus2a;
      modelSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
    anniversary.hidden = true;
    play.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  function safeArchivePath(name) {
    if (!name || name.startsWith('/') || /^[a-z]:/i.test(name) ||
        name.includes('\\') || /[\u0000-\u001f\u007f]/.test(name)) return false;
    return !name.split('/').some(part => part === '..' || part === '.' || /^[a-z]:$/i.test(part));
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  async function inflateRaw(bytes, expectedSize) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Este navegador no ofrece descompresión ZIP segura; selecciona el juego sin comprimir.');
    }
    let stream;
    try {
      stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    } catch (error) {
      throw new Error(`No se puede descomprimir este ZIP en el navegador: ${error.message}`);
    }
    const reader = stream.getReader();
    const chunks = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > expectedSize || length > 16 * 1024 * 1024) {
          await reader.cancel();
          throw new Error('Un archivo ZIP supera el tamaño descomprimido permitido.');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const output = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    if (length !== expectedSize) throw new Error('El tamaño descomprimido no coincide con el directorio ZIP.');
    return output;
  }

  async function inspectZip(file) {
    if (file.size < 22 || file.size > 32 * 1024 * 1024) {
      throw new Error('El ZIP debe tener entre 22 bytes y 32 MiB.');
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const lower = Math.max(0, bytes.length - 65557);
    let end = -1;
    for (let offset = bytes.length - 22; offset >= lower; offset--) {
      if (view.getUint32(offset, true) === 0x06054b50) {
        end = offset;
        break;
      }
    }
    if (end < 0 || end + 22 + view.getUint16(end + 20, true) !== bytes.length) {
      throw new Error('El archivo no contiene un directorio ZIP válido.');
    }
    const disk = view.getUint16(end + 4, true);
    const directoryDisk = view.getUint16(end + 6, true);
    const diskEntries = view.getUint16(end + 8, true);
    const count = view.getUint16(end + 10, true);
    const directorySize = view.getUint32(end + 12, true);
    const directoryOffset = view.getUint32(end + 16, true);
    if (disk || directoryDisk || diskEntries !== count || count === 0xffff ||
        directorySize === 0xffffffff || directoryOffset === 0xffffffff ||
        count > 500 || directoryOffset + directorySize > end) {
      throw new Error('No se admiten ZIP divididos, ZIP64 ni archivos con más de 500 entradas.');
    }
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const entries = [];
    const names = new Set();
    let cursor = directoryOffset;
    let totalExpanded = 0;
    for (let index = 0; index < count; index++) {
      if (cursor + 46 > directoryOffset + directorySize || view.getUint32(cursor, true) !== 0x02014b50) {
        throw new Error('El directorio central ZIP está dañado.');
      }
      const flags = view.getUint16(cursor + 8, true);
      const method = view.getUint16(cursor + 10, true);
      const checksum = view.getUint32(cursor + 16, true);
      const compressedSize = view.getUint32(cursor + 20, true);
      const expandedSize = view.getUint32(cursor + 24, true);
      const nameLength = view.getUint16(cursor + 28, true);
      const extraLength = view.getUint16(cursor + 30, true);
      const commentLength = view.getUint16(cursor + 32, true);
      const startDisk = view.getUint16(cursor + 34, true);
      const localOffset = view.getUint32(cursor + 42, true);
      const endEntry = cursor + 46 + nameLength + extraLength + commentLength;
      if (endEntry > directoryOffset + directorySize || startDisk !== 0) {
        throw new Error('Una entrada ZIP está incompleta o dividida entre discos.');
      }
      const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
      cursor = endEntry;
      if (!safeArchivePath(name) || names.has(name)) throw new Error('El ZIP contiene rutas inseguras o nombres duplicados.');
      names.add(name);
      if ((flags & 0x41) !== 0) throw new Error('No se admiten archivos ZIP cifrados.');
      if (method !== 0 && method !== 8) throw new Error('El ZIP usa un método de compresión no admitido.');
      totalExpanded += expandedSize;
      if (expandedSize > 16 * 1024 * 1024 || totalExpanded > 64 * 1024 * 1024 ||
          compressedSize > 32 * 1024 * 1024 ||
          (expandedSize > 0 && (compressedSize === 0 || expandedSize / compressedSize > 100))) {
        throw new Error('El ZIP excede los límites de tamaño o expansión segura.');
      }
      if (name.endsWith('/')) continue;
      const extension = name.toLowerCase().split('.').pop();
      if (!compatible.has(extension)) continue;
      if (localOffset + 30 > directoryOffset || view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error(`La entrada ${name} tiene una cabecera local inválida.`);
      }
      const localFlags = view.getUint16(localOffset + 6, true);
      const localMethod = view.getUint16(localOffset + 8, true);
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      const localName = decoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength));
      if (localFlags !== flags || localMethod !== method || localName !== name ||
          dataOffset + compressedSize > directoryOffset) {
        throw new Error(`La entrada ${name} no coincide con el directorio ZIP.`);
      }
      const localCrc = view.getUint32(localOffset + 14, true);
      const localCompressed = view.getUint32(localOffset + 18, true);
      const localExpanded = view.getUint32(localOffset + 22, true);
      if (!(flags & 8) && (localCrc !== checksum || localCompressed !== compressedSize || localExpanded !== expandedSize)) {
        throw new Error(`La entrada ${name} tiene tamaños locales inconsistentes.`);
      }
      const compressed = bytes.subarray(dataOffset, dataOffset + compressedSize);
      const data = method === 0 ? compressed.slice() : await inflateRaw(compressed, expandedSize);
      if (data.length !== expandedSize || crc32(data) !== checksum) {
        throw new Error(`La entrada ${name} no superó la verificación de integridad.`);
      }
      entries.push({ name, data });
    }
    if (cursor !== directoryOffset + directorySize) throw new Error('El directorio central ZIP tiene datos inesperados.');
    if (!entries.length) throw new Error('No se encontraron archivos TAP, TZX, SNA, Z80 o SZX.');
    return entries;
  }

  const zipSection = document.createElement('fieldset');
  zipSection.id = 'zx-zip-import';
  zipSection.innerHTML = '<legend>Importar juego desde ZIP</legend><label>Archivo ZIP local <input id="zx-zip-file" type="file" accept=".zip,application/zip"></label><p id="zx-zip-status" aria-live="polite">Los juegos permanecen en este dispositivo. DSK no está habilitado.</p><div id="zx-zip-controls" hidden><label>Archivos compatibles <select id="zx-zip-selection"></select></label><button id="zx-zip-load" type="button">Cargar archivo seleccionado</button></div>';
  gameInput.closest('label').after(zipSection);
  const zipInput = zipSection.querySelector('#zx-zip-file');
  const zipStatus = zipSection.querySelector('#zx-zip-status');
  const zipControls = zipSection.querySelector('#zx-zip-controls');
  const zipSelection = zipSection.querySelector('#zx-zip-selection');
  zipInput.addEventListener('change', async () => {
    const file = zipInput.files?.[0];
    zipEntries = [];
    zipControls.hidden = true;
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      zipStatus.textContent = 'ZIP rechazado: selecciona un archivo .zip.';
      return;
    }
    zipStatus.textContent = `Revisando ${file.name} localmente…`;
    try {
      zipEntries = await inspectZip(file);
      zipSelection.replaceChildren(...zipEntries.map((entry, index) =>
        new Option(entry.name, String(index))));
      zipControls.hidden = false;
      zipStatus.textContent = zipEntries.length === 1
        ? `Se encontró ${zipEntries[0].name}. Confirma para cargarlo en Fuse.`
        : `Se encontraron ${zipEntries.length} archivos compatibles. Elige cuál cargar.`;
    } catch (error) {
      zipStatus.textContent = `ZIP rechazado: ${error.message}`;
    }
  });
  zipSection.querySelector('#zx-zip-load').addEventListener('click', async () => {
    const entry = zipEntries[Number(zipSelection.value)];
    if (!entry) {
      zipStatus.textContent = 'No hay archivo compatible seleccionado. Vuelve a elegir un ZIP.';
      return;
    }
    zipStatus.textContent = `Cargando desde ZIP: ${entry.name}`;
    try {
      assignFile(gameInput, new File([entry.data], entry.name.split('/').pop(),
        { type: 'application/octet-stream' }));
    } catch (error) {
      zipStatus.textContent = `No se pudo entregar el archivo local al emulador: ${error.message}`;
    }
  });

  window.ZXLocalExperience = Object.freeze({
    isAnniversary,
    inspectZip,
    launchGame(name, bytes) {
      if (!(bytes instanceof Uint8Array)) throw new TypeError('Los datos del juego deben ser bytes.');
      const filename = name.split('/').pop();
      if (!filename) throw new Error('El juego no tiene un nombre de archivo válido.');
      assignFile(gameInput, new File([bytes], filename, { type: 'application/octet-stream' }));
    }
  });

  for (const source of [
    './tools/preview-netlify/touch-controls.js',
    './tools/preview-netlify/virtual-keyboards.js',
    './tools/preview-netlify/basic-tap.js',
    './tools/preview-netlify/pokes.js',
    './tools/preview-netlify/games-library.js'
  ]) {
    const script = document.createElement('script');
    script.src = source;
    script.async = false;
    document.body.appendChild(script);
  }
})();
