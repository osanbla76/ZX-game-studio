'use strict';

function basicTapTokenize(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter(line => line.trim());
  const data = [];
  let previous = -1;
  const tokens = { PRINT: 245, CLS: 251, STOP: 226, REM: 234, 'GO TO': 236 };
  for (const line of lines) {
    const match = /^\s*(\d{1,4})\s+(.+?)\s*$/.exec(line);
    if (!match) throw new Error(`Se requiere número de línea BASIC: ${line}`);
    const number = Number(match[1]);
    if (number <= previous || number > 9999) throw new Error('Líneas fuera de orden o rango');
    previous = number;
    const statement = match[2];
    const command = Object.keys(tokens).find(token =>
      statement.toUpperCase() === token || statement.toUpperCase().startsWith(`${token} `));
    if (!command) throw new Error(`Instrucción no admitida en línea ${number}`);
    const rest = statement.slice(command.length).trim();
    const body = [tokens[command]];
    if (command === 'PRINT') {
      if (/^"[\x20-\x7e]*"$/.test(rest)) {
        for (const character of rest) body.push(character.charCodeAt(0));
      } else if (/^\d{1,5}$/.test(rest) && Number(rest) <= 65535) {
        const value = Number(rest);
        for (const character of rest) body.push(character.charCodeAt(0));
        body.push(14, 0, 0, value & 255, value >> 8, 0);
      } else if (rest) {
        throw new Error('PRINT admite texto ASCII entre comillas o un entero entre 0 y 65535');
      }
    } else if (command === 'GO TO') {
      if (!/^\d{1,4}$/.test(rest) || Number(rest) > 9999) throw new Error('GO TO requiere destino 0-9999');
      for (const character of rest) body.push(character.charCodeAt(0));
      const destination = Number(rest);
      body.push(14, 0, 0, destination & 255, (destination >> 8) & 255, 0);
    } else if (command === 'REM') {
      for (const character of rest) {
        if (character.charCodeAt(0) > 127) throw new Error('REM requiere ASCII');
        body.push(character.charCodeAt(0));
      }
    } else if (rest) {
      throw new Error(`${command} no admite argumentos`);
    }
    body.push(13);
    if (body.length > 65535 || data.length + body.length + 4 > 65533) {
      throw new Error('Programa BASIC demasiado grande para una cinta TAP');
    }
    data.push(number >> 8, number & 255, body.length & 255, body.length >> 8, ...body);
  }
  if (!data.length) throw new Error('No hay líneas BASIC para exportar');
  return new Uint8Array(data);
}

function basicTapBlock(flag, data) {
  const payload = [flag, ...data];
  let checksum = 0;
  for (const byte of payload) checksum ^= byte;
  payload.push(checksum);
  return new Uint8Array([payload.length & 0xff, payload.length >> 8, ...payload]);
}

function basicTapCreate(text, name = 'PROGRAM', autoStart = false) {
  const program = basicTapTokenize(text);
  const filename = name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 10).padEnd(10, ' ');
  const startLine = autoStart ? (program[0] << 8) | program[1] : 32768;
  const header = [
    0, ...Array.from(filename, char => char.charCodeAt(0)),
    program.length & 0xff, program.length >> 8,
    startLine & 0xff, startLine >> 8, program.length & 0xff, program.length >> 8
  ];
  const headerData = header;
  return new Uint8Array([
    ...basicTapBlock(0, headerData),
    ...basicTapBlock(255, program)
  ]);
}

if (typeof window !== 'undefined') {
  function deliverToGame(bytes, name = 'PROGRAM.tap') {
    const input = document.getElementById('game');
    if (!input) throw new Error('No existe el selector #game de Fuse.');
    if (typeof DataTransfer !== 'function' || typeof File !== 'function') {
      throw new Error('Este navegador no permite entregar archivos a Fuse mediante DataTransfer.');
    }
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], name, { type: 'application/octet-stream' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  window.ZXBasicTap = Object.freeze({
    build: basicTapCreate,
    deliverToGame
  });

  (() => {
    const code = document.getElementById('zx-basic-code') || document.getElementById('code');
    const status = document.getElementById('basicStatus') || document.getElementById('inputStatus');
    const basic = document.getElementById('basic') || document.getElementById('zx-program-workspace');
    const run = document.querySelector('[data-zx066="run"]');
    let returningToEditor = false;
    if (!code) return;

    function exportTap() {
      try {
        const bytes = basicTapCreate(code.value);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'programa.tap';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = 'TAP generado; ejecución real en Fuse pendiente de verificación.';
      } catch (error) {
        status.textContent = `TAP no generado: ${error.message}`;
      }
    }

    function sendTap() {
      try {
        const prompt = document.getElementById('screenPrompt');
        if (prompt && !prompt.classList.contains('hidden')) {
          throw new Error('Inicia Fuse con una ROM local antes de enviar el TAP.');
        }
        if (document.getElementById('zx-pause')?.getAttribute('aria-pressed') === 'true') {
          throw new Error('Reanuda Fuse antes de enviar el TAP.');
        }
        deliverToGame(basicTapCreate(code.value, 'PROGRAM', true));
        if (status) status.textContent = 'TAP entregado al selector. Comprueba la carga y ejecución en JUGAR.';
        if (basic) {
          const play = document.querySelector('[data-section="play"], [data-tab="play"]');
          if (play) {
            returningToEditor = true;
            play.click();
          }
        }
      } catch (error) {
        if (status) status.textContent = `No se pudo enviar el TAP: ${error.message}`;
      }
    }

    if (run && document.getElementById('zx066-tools')) {
      run.addEventListener('click', event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        sendTap();
      }, true);
      return;
    }

    if (run) {
      const send = document.createElement('button');
      send.type = 'button';
      send.id = 'zx-basic-send-fuse';
      send.textContent = 'Enviar TAP a Fuse (experimental)';
      send.title = 'Entrega el TAP al cargador; no garantiza que el programa se ejecute';
      run.insertAdjacentElement('afterend', send);
      send.addEventListener('click', sendTap);

      if (basic && !document.getElementById('zx-program-name')) {
        const programManager = document.createElement('div');
        programManager.className = 'zx-basic-programs';
        programManager.innerHTML = '<label>Nombre del programa <input id="zx-program-name" maxlength="80"></label><label>Programas guardados <select id="zx-program-list"></select></label><button id="zx-program-save" type="button">Guardar con nombre</button><button id="zx-program-load" type="button">Cargar seleccionado</button><button id="zx-program-delete" type="button">Eliminar seleccionado</button>';
        basic.appendChild(programManager);
        const programName = programManager.querySelector('#zx-program-name');
        const programList = programManager.querySelector('#zx-program-list');
        const prefix = 'zx-ospectrum-program:';
        const refreshPrograms = (selected = '') => {
          const names = [];
          for (let index = 0; index < localStorage.length; index++) {
            const key = localStorage.key(index);
            if (key?.startsWith(prefix)) names.push(key.slice(prefix.length));
          }
          names.sort((a, b) => a.localeCompare(b, 'es'));
          programList.replaceChildren(...names.map(name => new Option(name, name)));
          if (selected && names.includes(selected)) programList.value = selected;
        };
        programManager.querySelector('#zx-program-save').addEventListener('click', () => {
          const name = programName.value.trim();
          if (!name) throw new Error('Indica el nombre del programa.');
          if (localStorage.getItem(prefix + name) !== null &&
              !confirm(`¿Sobrescribir el programa ${name}?`)) return;
          localStorage.setItem(prefix + name, code.value);
          refreshPrograms(name);
          if (status) status.textContent = `Programa guardado: ${name}.`;
        });
        programManager.querySelector('#zx-program-load').addEventListener('click', () => {
          const name = programList.value;
          if (!name) throw new Error('Selecciona un programa guardado.');
          const source = localStorage.getItem(prefix + name);
          if (source === null) throw new Error('El programa ya no existe.');
          code.value = source;
          code.dispatchEvent(new Event('input', { bubbles: true }));
          programName.value = name;
          if (status) status.textContent = `Programa cargado: ${name}.`;
        });
        programManager.querySelector('#zx-program-delete').addEventListener('click', () => {
          const name = programList.value;
          if (!name) throw new Error('Selecciona un programa guardado.');
          localStorage.removeItem(prefix + name);
          refreshPrograms();
          if (status) status.textContent = `Programa eliminado: ${name}.`;
        });
        refreshPrograms();
      }
      return;
    }
    if (!basic || !status) return;

    const toolbar = basic.querySelector('.toolbar');
    if (!toolbar || toolbar.querySelector('#zx-basic-send-fuse')) return;
    const validateButton = document.createElement('button');
    validateButton.type = 'button';
    validateButton.textContent = 'VALIDAR TAP';
    validateButton.addEventListener('click', () => {
      try {
        const bytes = basicTapCreate(code.value);
        status.textContent = `Programa compatible con el generador (${bytes.length} bytes); ejecución no verificada.`;
      } catch (error) {
        status.textContent = `BASIC no válido para este subconjunto: ${error.message}`;
      }
    });
    const exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.textContent = 'EXPORTAR TAP';
    exportButton.addEventListener('click', exportTap);
    const sendButton = document.createElement('button');
    sendButton.type = 'button';
    sendButton.id = 'zx-basic-send-fuse';
    sendButton.textContent = 'ENVIAR TAP A FUSE';
    sendButton.addEventListener('click', sendTap);
    const escapeButton = document.createElement('button');
    escapeButton.type = 'button';
    escapeButton.textContent = 'ESCAPE / JUGAR';
    escapeButton.addEventListener('click', () => {
      document.querySelector('[data-section="play"], [data-tab="play"]')?.click();
    });
    toolbar.append(validateButton, exportButton, sendButton, escapeButton);

    const savedKey = 'zx-ospectrum-saved-basic';
    const saveLocal = document.createElement('button');
    saveLocal.type = 'button';
    saveLocal.addEventListener('click', () => {
      try {
        localStorage.setItem(savedKey, code.value);
        status.textContent = 'Programa guardado en este navegador.';
      } catch (error) {
        status.textContent = `No se pudo guardar el programa: ${error.message}`;
      }
    });
    const loadLocal = document.createElement('button');
    loadLocal.type = 'button';
    loadLocal.addEventListener('click', () => {
      try {
        const saved = localStorage.getItem(savedKey);
        if (saved === null) {
          status.textContent = 'No hay un programa guardado en este navegador.';
          return;
        }
        code.value = saved;
        code.dispatchEvent(new Event('input', { bubbles: true }));
        status.textContent = 'Programa cargado desde este navegador.';
      } catch (error) {
        status.textContent = `No se pudo cargar el programa: ${error.message}`;
      }
    });
    const backButton = document.createElement('button');
    backButton.type = 'button';
    backButton.addEventListener('click', () => {
      document.querySelector('[data-section="play"], [data-tab="play"]')?.click();
    });
    const illustrate = (button, action, label) => {
      button.dataset.basicAction = action;
      const icon = document.createElement('img');
      icon.src = `./assets/program/${action}.png`;
      icon.alt = '';
      const caption = document.createElement('span');
      caption.textContent = label;
      button.replaceChildren(icon, caption);
    };
    illustrate(saveLocal, 'save', 'GUARDAR');
    illustrate(loadLocal, 'load', 'CARGAR');
    illustrate(document.getElementById('save'), 'export', 'EXPORTAR .BAS');
    illustrate(sendButton, 'run', 'EJECUTAR');
    illustrate(escapeButton, 'escape', 'ESCAPE');
    illustrate(backButton, 'back', 'VOLVER');
    toolbar.classList.add('zx-basic-toolbar');
    toolbar.prepend(saveLocal, loadLocal);
    toolbar.appendChild(backButton);

    const programManager = document.createElement('div');
    programManager.className = 'zx-basic-programs';
    programManager.innerHTML = '<label>Nombre del programa <input id="zx-program-name" maxlength="80"></label><label>Programas guardados <select id="zx-program-list"></select></label><button id="zx-program-save" type="button">Guardar con nombre</button><button id="zx-program-load" type="button">Cargar seleccionado</button><button id="zx-program-delete" type="button">Eliminar seleccionado</button>';
    toolbar.appendChild(programManager);
    const programName = programManager.querySelector('#zx-program-name');
    const programList = programManager.querySelector('#zx-program-list');
    const prefix = 'zx-ospectrum-program:';
    function refreshPrograms(selected = '') {
      const names = [];
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (key?.startsWith(prefix)) names.push(key.slice(prefix.length));
      }
      names.sort((a, b) => a.localeCompare(b, 'es'));
      programList.replaceChildren(...names.map(name => new Option(name, name)));
      if (selected && names.includes(selected)) programList.value = selected;
    }
    programManager.querySelector('#zx-program-save').addEventListener('click', () => {
      try {
        const name = programName.value.trim();
        if (!name) throw new Error('Indica el nombre del programa.');
        if (localStorage.getItem(prefix + name) !== null &&
            !confirm(`¿Sobrescribir el programa ${name}?`)) return;
        localStorage.setItem(prefix + name, code.value);
        refreshPrograms(name);
        status.textContent = `Programa guardado: ${name}.`;
      } catch (error) { status.textContent = `No se pudo guardar: ${error.message}`; }
    });
    programManager.querySelector('#zx-program-load').addEventListener('click', () => {
      try {
        const name = programList.value;
        if (!name) throw new Error('Selecciona un programa guardado.');
        const source = localStorage.getItem(prefix + name);
        if (source === null) throw new Error('El programa ya no existe.');
        code.value = source;
        code.dispatchEvent(new Event('input', { bubbles: true }));
        programName.value = name;
        status.textContent = `Programa cargado: ${name}.`;
      } catch (error) { status.textContent = `No se pudo cargar: ${error.message}`; }
    });
    programManager.querySelector('#zx-program-delete').addEventListener('click', () => {
      try {
        const name = programList.value;
        if (!name) throw new Error('Selecciona un programa guardado.');
        if (!confirm(`¿Eliminar el programa ${name}?`)) return;
        localStorage.removeItem(prefix + name);
        refreshPrograms();
        status.textContent = `Programa eliminado: ${name}.`;
      } catch (error) { status.textContent = `No se pudo eliminar: ${error.message}`; }
    });
    try { refreshPrograms(); } catch (error) {
      status.textContent = `No se pudieron consultar los programas guardados: ${error.message}`;
    }

    const workspace = document.createElement('div');
    workspace.className = 'zx-basic-workspace zx-crt-soft';
    code.before(workspace);
    workspace.appendChild(code);
    const crtButton = document.createElement('button');
    crtButton.type = 'button';
    crtButton.id = 'zx-basic-crt-mode';
    const modes = [
      { key: 'soft', label: 'SUAVE' },
      { key: 'authentic', label: 'AUTÉNTICO' },
      { key: 'off', label: 'NO' }
    ];
    let mode = 0;
    function updateCrt() {
      workspace.classList.remove('zx-crt-soft', 'zx-crt-authentic', 'zx-crt-off');
      workspace.classList.add(`zx-crt-${modes[mode].key}`);
      crtButton.textContent = `CRT: ${modes[mode].label}`;
      crtButton.setAttribute('aria-label', `Modo CRT ${modes[mode].label}. Activar siguiente modo.`);
    }
    crtButton.addEventListener('click', () => {
      mode = (mode + 1) % modes.length;
      updateCrt();
    });
    updateCrt();
    toolbar.appendChild(crtButton);
    const description = basic.querySelector('p.muted');
    if (description) description.textContent =
      'Edita Sinclair BASIC y envía el subconjunto compatible a Fuse como TAP.';
    const style = document.createElement('style');
    style.textContent = `
      #basic{background:repeating-linear-gradient(93deg,#101010 0 2px,#141414 3px 5px);border:2px solid #4c4c4c;border-radius:18px;box-shadow:inset 0 3px 6px #7774,0 15px 45px #0009}
      #basic:before{margin:0 0 16px}
      .zx-basic-workspace{position:relative;isolation:isolate;overflow:hidden;border:8px solid #17191b;border-radius:22px;background:#c3c3c3;box-shadow:0 0 0 2px #55585a,0 0 0 7px #0a0b0d,0 11px 20px #0009}
      .zx-basic-workspace:before{content:"";position:absolute;inset:0;pointer-events:none;z-index:2;border-radius:13px;background:linear-gradient(140deg,#ffffff1c,transparent 22%,transparent 85%,#0000001a);box-shadow:inset 6px 7px 12px #ffffff0f,inset -8px -8px 15px #0000001f}
      .zx-basic-workspace:after{content:"";position:absolute;inset:0;pointer-events:none;z-index:3}
      .zx-basic-workspace.zx-crt-soft:after{background:#ffffff17;box-shadow:inset 0 0 35px #0002}
      .zx-basic-workspace.zx-crt-soft #code{filter:blur(.85px) contrast(.9);text-shadow:0 0 1.2px #0006}
      .zx-basic-workspace.zx-crt-authentic:after{background:repeating-linear-gradient(transparent 0 2px,#0004 3px);box-shadow:inset 0 0 50px #0006}
      .zx-basic-workspace #code{display:block;position:relative;width:100%;min-height:420px;resize:vertical;margin:0;padding:12px;border:0;border-radius:0;background:transparent;color:#111;caret-color:#1646ec;font:900 19px/1.4 monospace}
      .zx-basic-toolbar{align-items:center}
      .zx-basic-toolbar button[data-basic-action]{display:flex;align-items:center;gap:9px;min-height:51px;background:linear-gradient(#363636,#111);color:#fff;border:1px solid #666;border-radius:7px;box-shadow:inset 0 2px 2px #ffffff40,inset 0 -4px 4px #0009,0 4px 0 #080808,0 7px 10px #0006;font-weight:900}
      .zx-basic-toolbar button[data-basic-action] img{width:40px;height:40px;object-fit:cover;border-radius:6px}
      .zx-basic-programs{display:flex;flex-direction:column;gap:7px;min-width:0;width:100%}
      .zx-basic-programs label{display:grid;gap:4px}.zx-basic-programs input,.zx-basic-programs select{min-width:0;max-width:100%}
      @media(min-width:901px){
        #basic{display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,220px);gap:10px;align-items:start}
        #basic>h2,#basic>p{grid-column:1/-1}
        .zx-basic-workspace{grid-column:1;grid-row:3}
        .zx-basic-toolbar{grid-column:2;grid-row:3;display:flex;flex-direction:column;align-items:stretch;gap:9px;min-width:0;margin:0;padding:10px 8px;background:#242424;border:1px solid #555;border-radius:11px}
        .zx-basic-toolbar label,.zx-basic-toolbar input{max-width:100%;min-width:0}
      }
      @media(max-width:600px){#basic{border-radius:10px;padding:8px}.zx-basic-workspace{border-width:4px;border-radius:14px}.zx-basic-workspace #code{font-size:16px;min-height:320px}.zx-basic-toolbar button[data-basic-action]{flex:1 1 43%;min-width:0}}
    `;
    document.head.appendChild(style);

    document.addEventListener('keydown', event => {
      if (!returningToEditor || event.code !== 'Escape' ||
          document.getElementById('play')?.classList.contains('hidden') ||
          event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      returningToEditor = false;
      document.querySelector('[data-section="basic"], [data-tab="basic"]')?.click();
      code.focus();
    }, true);
  })();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { build: basicTapCreate };
}
