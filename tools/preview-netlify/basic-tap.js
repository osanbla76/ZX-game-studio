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
      if (!/^"[\x20-\x7e]*"$/.test(rest)) throw new Error('PRINT solo admite texto ASCII entre comillas');
      for (const character of rest) body.push(character.charCodeAt(0));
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
    const basic = document.getElementById('basic');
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

    if (run) {
      const send = document.createElement('button');
      send.type = 'button';
      send.id = 'zx-basic-send-fuse';
      send.textContent = 'Enviar TAP a Fuse (experimental)';
      send.title = 'Entrega el TAP al cargador; no garantiza que el programa se ejecute';
      run.insertAdjacentElement('afterend', send);
      send.addEventListener('click', sendTap);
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
