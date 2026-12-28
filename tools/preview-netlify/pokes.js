'use strict';

(() => {
const ZX_POKE_MODELS = Object.freeze(['48', '128', 'plus2a', 'plus3']);

function zxPokNumber(value, name, maximum, allowHex = false) {
  const text = String(value).trim();
  const valid = allowHex ? /^(?:\d+|0x[0-9a-f]+)$/i.test(text) : /^\d+$/.test(text);
  if (!valid) throw new Error(`${name} debe ser un entero decimal${allowHex ? ' o hexadecimal' : ''}.`);
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 0 || number > maximum) {
    throw new RangeError(`${name} debe estar entre 0 y ${maximum}.`);
  }
  return number;
}

function parseZxPok(text) {
  if (typeof text !== 'string') throw new TypeError('El contenido POK debe ser texto.');
  if (new TextEncoder().encode(text).byteLength > 1024 * 1024) {
    throw new Error('El archivo POK supera el límite de 1 MiB.');
  }
  const cheats = [];
  let current = null;
  let ended = false;
  let totalPokes = 0;
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line) continue;
    const tag = line[0].toUpperCase();
    if (tag === 'Y') {
      if (line !== 'Y') throw new Error(`Línea ${index + 1}: el terminador Y no admite datos.`);
      if (current) throw new Error(`Línea ${index + 1}: falta el terminador Z del truco "${current.name}".`);
      ended = true;
      break;
    }
    if (tag === 'N') {
      if (current) throw new Error(`Línea ${index + 1}: el truco "${current.name}" no termina con Z.`);
      const name = line.slice(1).trim();
      if (!name || name.length > 30) {
        throw new Error(`Línea ${index + 1}: cada truco requiere un nombre de 1 a 30 caracteres.`);
      }
      if (cheats.length >= 100) throw new Error('El archivo supera el límite de 100 trucos.');
      current = { name, pokes: [] };
      cheats.push(current);
      continue;
    }
    if (tag === 'Z') {
      if (line !== 'Z' || !current) throw new Error(`Línea ${index + 1}: terminador Z inesperado.`);
      current = null;
      continue;
    }
    if (tag !== 'M' || !current) {
      throw new Error(`Línea ${index + 1}: registro POK no admitido o fuera de un truco.`);
    }
    const match = /^M\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*(\d+))?$/i.exec(line);
    if (!match) throw new Error(`Línea ${index + 1}: registro M inválido; usa M dirección,valor[,original].`);
    const address = zxPokNumber(match[1], 'Dirección', 65535);
    const value = zxPokNumber(match[2], 'Valor POK', 256);
    const original = match[3] === undefined ? null : zxPokNumber(match[3], 'Valor original', 255);
    current.pokes.push({ address, value, original });
    totalPokes++;
    if (totalPokes > 1000) throw new Error('El archivo supera el límite de 1000 modificaciones.');
  }

  if (current) throw new Error(`El truco "${current.name}" no termina con Z.`);
  if (!ended) throw new Error('El archivo POK no termina con Y.');
  if (!cheats.length) throw new Error('El archivo POK no contiene trucos.');
  if (ended && lines.slice(lines.findIndex(line => line.trim().toUpperCase() === 'Y') + 1)
    .some(line => line.trim())) {
    throw new Error('El archivo contiene datos después del terminador Y.');
  }
  for (const cheat of cheats) {
    if (!cheat.pokes.length) throw new Error(`El truco "${cheat.name}" no contiene modificaciones.`);
  }
  return cheats;
}

function validateZxManualPoke(input) {
  if (!input || typeof input !== 'object') throw new TypeError('Faltan los datos del POKE manual.');
  const model = String(input.model || '');
  if (!ZX_POKE_MODELS.includes(model)) throw new Error('Selecciona un modelo Spectrum compatible.');
  const address = zxPokNumber(input.address, 'Dirección', 65535, true);
  const value = zxPokNumber(input.value, 'Valor', 255);
  const hasOriginal = input.original !== undefined && String(input.original).trim() !== '';
  const original = hasOriginal ? zxPokNumber(input.original, 'Valor original', 255) : null;
  return { address, value, original, model };
}

function createZxMemoryController(memory) {
  if (!memory || !['pause', 'resume', 'read', 'write', 'mappedRamBank']
    .every(method => typeof memory[method] === 'function') ||
      !('model' in memory) || !('generation' in memory)) {
    throw new Error('El runtime no expone el adaptador ZXMemory requerido para POKEs.');
  }
  const applications = new Map();
  const memoryCells = new Map();
  const currentModel = () => String(memory.model);
  const generation = () => Number(memory.generation);

  function discardStaleApplications() {
    if ([...applications.values()].some(applied =>
      applied.model !== currentModel() || applied.generation !== generation())) {
      applications.clear();
      memoryCells.clear();
    }
  }

  function isActive(id) {
    discardStaleApplications();
    const applied = applications.get(id);
    return !!applied && applied.model === currentModel() && applied.generation === generation();
  }

  function withPause(operation) {
    const wasPaused = !!memory.paused;
    if (!wasPaused) memory.pause();
    try { return operation(); }
    finally { if (!wasPaused) memory.resume(); }
  }

  function apply(id, pokes, models, suppliedValues = {}) {
    if (typeof id !== 'string' || !id || !Array.isArray(pokes) || !pokes.length) {
      throw new Error('El truco no contiene POKEs válidos.');
    }
    const targetModels = [...new Set(models || [])];
    if (!targetModels.length || targetModels.some(model => !ZX_POKE_MODELS.includes(model))) {
      throw new Error('Selecciona compatibilidad explícita para al menos un modelo.');
    }
    const activeModel = currentModel();
    if (!targetModels.includes(activeModel)) {
      throw new Error(`Este truco no está marcado como compatible con Spectrum ${activeModel}.`);
    }
    discardStaleApplications();
    if (isActive(id)) throw new Error('El truco ya está aplicado en esta sesión.');

    return withPause(() => {
      const epoch = generation();
      const prepared = pokes.map((poke, index) => {
        const address = zxPokNumber(poke.address, 'Dirección', 65535);
        const requested = poke.value === 256
          ? zxPokNumber(suppliedValues[index], `Valor solicitado (${index + 1})`, 255)
          : zxPokNumber(poke.value, 'Valor', 255);
        const bank = memory.mappedRamBank(address);
        if (bank === null) {
          throw new Error(`La dirección ${address} pertenece a ROM o no es RAM escribible.`);
        }
        const key = String(address);
        const cell = memoryCells.get(key);
        const actual = memory.read(address);
        if (cell && (cell.bank !== bank || cell.model !== activeModel ||
            cell.generation !== epoch ||
            cell.layers.at(-1)?.value !== actual)) {
          throw new Error(`La memoria de la dirección ${address} cambió fuera del administrador de POKEs.`);
        }
        if (poke.original !== null && poke.original !== undefined &&
            zxPokNumber(poke.original, 'Valor original', 255) !== actual) {
          throw new Error(`El valor original de la dirección ${address} no coincide; no se aplicó ningún POKE.`);
        }
        return {
          key, address, value: requested, previousValue: actual,
          original: cell?.original ?? actual, bank, model: activeModel, generation: epoch
        };
      });

      const written = [];
      try {
        for (const entry of prepared) {
          memory.write(entry.address, entry.value);
          written.push(entry);
        }
      } catch (error) {
        let rollbackError = null;
        for (const entry of written.reverse()) {
          try {
            if (memory.mappedRamBank(entry.address) === entry.bank &&
                memory.read(entry.address) === entry.value) {
              memory.write(entry.address, entry.previousValue);
            }
          } catch (failure) {
            rollbackError ||= failure;
          }
        }
        if (rollbackError) {
          throw new AggregateError([error, rollbackError], 'Falló la escritura POK y también su reversión segura.');
        }
        throw error;
      }
      for (const entry of prepared) {
        let cell = memoryCells.get(entry.key);
        if (!cell) {
          cell = {
            address: entry.address, bank: entry.bank, model: activeModel,
            generation: epoch, original: entry.original, layers: []
          };
          memoryCells.set(entry.key, cell);
        }
        const layer = { id, value: entry.value };
        cell.layers.push(layer);
        entry.layer = layer;
      }
      applications.set(id, { model: activeModel, generation: epoch, entries: prepared });
      return prepared.length;
    });
  }

  function restore(id) {
    discardStaleApplications();
    const applied = applications.get(id);
    if (!applied) return { restored: 0, skipped: 0, reason: 'No hay POKEs activos en esta sesión.' };
    const result = withPause(() => {
      let restored = 0;
      let skipped = 0;
      const byCell = new Map();
      for (const entry of applied.entries) {
        if (!byCell.has(entry.key)) byCell.set(entry.key, []);
        byCell.get(entry.key).push(entry);
      }
      const plans = [];
      const invalid = [];
      for (const [key, entries] of byCell) {
        const cell = memoryCells.get(key);
        if (!cell) {
          skipped += entries.length;
          continue;
        }
        const top = cell.layers.at(-1);
        if (memory.mappedRamBank(cell.address) !== cell.bank ||
            memory.read(cell.address) !== top?.value) {
          skipped += entries.length;
          invalid.push(key);
          continue;
        }
        const removingTop = top.id === id;
        const remaining = cell.layers.filter(layer => layer.id !== id);
        plans.push({
          key, cell, entries, remaining,
          writeValue: removingTop ? (remaining.at(-1)?.value ?? cell.original) : null
        });
      }
      const written = [];
      try {
        for (const plan of plans) {
          if (plan.writeValue === null) continue;
          const previousValue = memory.read(plan.cell.address);
          memory.write(plan.cell.address, plan.writeValue);
          written.push({
            address: plan.cell.address, bank: plan.cell.bank,
            previousValue, appliedValue: plan.writeValue
          });
        }
      } catch (error) {
        let rollbackError = null;
        for (const entry of written.reverse()) {
          try {
            if (memory.mappedRamBank(entry.address) === entry.bank &&
                memory.read(entry.address) === entry.appliedValue) {
              memory.write(entry.address, entry.previousValue);
            }
          } catch (failure) {
            rollbackError ||= failure;
          }
        }
        if (rollbackError) {
          throw new AggregateError([error, rollbackError], 'Falló la restauración POK y también su reversión segura.');
        }
        throw error;
      }
      for (const key of invalid) memoryCells.delete(key);
      for (const plan of plans) {
        plan.cell.layers = plan.remaining;
        if (plan.cell.layers.length) memoryCells.set(plan.key, plan.cell);
        else memoryCells.delete(plan.key);
        restored += plan.entries.length;
      }
      return { restored, skipped };
    });
    applications.delete(id);
    return result;
  }

  return Object.freeze({ apply, restore, isActive });
}

if (typeof window !== 'undefined') {
  window.ZXPok = Object.freeze({
    parse: parseZxPok,
    validateManual: validateZxManualPoke,
    createMemoryController: createZxMemoryController,
    models: ZX_POKE_MODELS
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parse: parseZxPok,
    validateManual: validateZxManualPoke,
    createMemoryController: createZxMemoryController,
    models: ZX_POKE_MODELS
  };
}
})();
