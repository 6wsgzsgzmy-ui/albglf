// Sauvegarde locale (localStorage) : réglages, carrière, défis, statistiques.
const KEY = 'albatros-golf-save-v1';

export function defaultSave() {
  return {
    v: 1,
    settings: {
      quality: 'auto', sound: true, units: 'm', aimAssist: true, puttLine: 'partial',
      difficulty: 'normal', name: 'Joueur', shirt: '#e53935',
    },
    career: {
      money: 0, equip: { woods: 0, irons: 0, wedges: 0, putter: 0, ball: 0 },
      events: {}, current: null, wins: 0, earnings: 0,
    },
    challenges: {},
    stats: {
      rounds: 0, holes: 0, strokes: 0, aces: 0, albatross: 0, eagles: 0, birdies: 0, pars: 0, bogeys: 0,
      longestDrive: 0, longestPutt: 0, best: {},
    },
    quick: { course: 'chenes', holes: 'all', hole: 0, wind: 'normal' },
    custom: [],
  };
}

function merge(base, data) {
  if (!data || typeof data !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (data[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && data[k] && typeof data[k] === 'object') {
      base[k] = merge(base[k], data[k]);
    } else base[k] = data[k];
  }
  // clés dynamiques (événements, défis, records)
  for (const k of Object.keys(data)) if (!(k in base)) base[k] = data[k];
  return base;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    return merge(defaultSave(), JSON.parse(raw));
  } catch (e) {
    return defaultSave();
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) { /* stockage plein ou privé */ }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* */ }
  return defaultSave();
}
