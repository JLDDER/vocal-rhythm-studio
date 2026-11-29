/**
 * Instrument Plugin Registry.
 * New accompaniment styles (e.g., Bossa Nova, Electric Piano, 3/4 Waltz) can be
 * added cleanly by registering a plugin object without modifying engine or UI code.
 */

const plugins = new Map();

export function registerInstrument(plugin) {
  if (!plugin || !plugin.id || typeof plugin.playStep !== 'function') {
    throw new Error('Invalid instrument plugin: requires id and playStep()');
  }
  plugins.set(plugin.id, plugin);
  return plugin;
}

export function getInstrument(id) {
  return plugins.get(id) || plugins.values().next().value;
}

export function listInstruments() {
  return Array.from(plugins.values());
}
