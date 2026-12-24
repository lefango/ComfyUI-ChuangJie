import { seeds } from './seeds.mjs';

const triggers = ['dusk film', 'diffused forest light', 'tidal texture', 'alpine detail', 'lake palette', 'night exposure', ''];
export function createState() {
  return {
    version: 1,
    assets: seeds.map(([name, cat, note, stem], id) => ({name, cat, note, path: `${stem}.safetensors`, trigger: triggers[id]})),
    entries: [{id: 0, model: .8, clip: 1, on: true}, {id: 1, model: .65, clip: .9, on: true}, {id: 2, model: .45, clip: 1, on: false}],
  };
}

export function restoreState(value) {
  const initial = createState();
  let saved;
  try { saved = typeof value === 'string' ? JSON.parse(value) : value; } catch { return initial; }
  if (!saved || !Array.isArray(saved.assets) || !Array.isArray(saved.entries)) return initial;
  const text = (value, fallback, max) => typeof value === 'string' ? value.slice(0, max) : fallback;
  initial.assets = initial.assets.map((asset, id) => {
    const item = saved.assets[id];
    if (!item || typeof item !== 'object') return asset;
    for (const [key, max] of [['name', 100], ['cat', 40], ['note', 1000]])
      asset[key] = text(item[key], asset[key], max);
    // The trigger editor accepts unrestricted text; workflow reload must preserve it.
    if (typeof item.trigger === 'string') asset.trigger = item.trigger;
    if (typeof item.cover === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(item.cover) && item.cover.length <= 2_000_000)
      asset.cover = item.cover;
    return asset;
  });
  const seen = new Set();
  const strength = n => Number.isFinite(n) ? Math.round(Math.max(-2, Math.min(2, n)) * 100) / 100 : 1;
  initial.entries = saved.entries.filter(item => {
    if (!item || !Number.isInteger(item.id) || item.id < 0 || item.id >= initial.assets.length || seen.has(item.id)) return false;
    seen.add(item.id); return true;
  }).map(item => ({id: item.id, model: strength(item.model), clip: strength(item.clip), on: item.on === true}));
  return initial;
}

export function setEnabled(state, id, enabled) {
  if (!state.assets[id]) return;
  const current = state.entries.find(item => item.id === id);
  if (current) current.on = enabled;
  else state.entries.push({id, model: 1, clip: 1, on: enabled});
}

// Indices include disabled entries, so disabling never discards stored position.
export function moveEntry(state, from, to) {
  if (from === to || from < 0 || from >= state.entries.length || to < 0 || to >= state.entries.length) return false;
  state.entries.splice(to, 0, state.entries.splice(from, 1)[0]);
  return true;
}

function splitTriggerTerms(value) {
  const terms = [];
  let start = 0, round = 0, square = 0, curly = 0, escaped = false;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (escaped) { escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (char === '(') round++;
    else if (char === ')') round = Math.max(0, round - 1);
    else if (char === '[') square++;
    else if (char === ']') square = Math.max(0, square - 1);
    else if (char === '{') curly++;
    else if (char === '}') curly = Math.max(0, curly - 1);
    else if (char === ',' && round === 0 && square === 0 && curly === 0) {
      terms.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  terms.push(value.slice(start).trim());
  return terms;
}

export function copyTriggerTerms(values) {
  const seen = new Set();
  return values.flatMap(value => splitTriggerTerms(typeof value === 'string' ? value : ''))
    .filter(term => {
      if (!term || seen.has(term)) return false;
      seen.add(term);
      return true;
    })
    .join(', ');
}

export function copyTriggers(state) {
  return copyTriggerTerms(state.entries.filter(item => item.on).map(item => state.assets[item.id]?.trigger));
}
