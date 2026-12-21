// Mode carrière : tournois, adversaires simulés, gains, rangs.
import { RNG, hashString } from '../core/rng.js';
import { courseById } from './courses.js';

export const TOURNAMENTS = [
  { id: 't1', name: 'Open des Chênes', course: 'chenes', tier: 1, purse: 1500, skill: [0.12, 0.42] },
  { id: 't2', name: 'Coupe de la Pinède', course: 'pinede', tier: 1, purse: 2200, skill: [0.18, 0.5] },
  { id: 't3', name: 'Trophée Sakura', course: 'sakura', tier: 2, purse: 3200, skill: [0.25, 0.58] },
  { id: 't4', name: 'Classique des Érables', course: 'erables', tier: 2, purse: 4300, skill: [0.32, 0.64] },
  { id: 't5', name: 'Lagoon Invitational', course: 'lagon', tier: 3, purse: 5800, skill: [0.38, 0.7] },
  { id: 't6', name: 'Open de Saint-Ronan', course: 'links', tier: 3, purse: 7500, skill: [0.44, 0.75] },
  { id: 't7', name: 'Championnat du Canyon', course: 'canyon', tier: 3, purse: 9500, skill: [0.5, 0.8] },
  { id: 't8', name: 'Masters des Fjords', course: 'fjord', tier: 4, purse: 12000, skill: [0.56, 0.85] },
  { id: 't9', name: 'Alpine Masters', course: 'alpins', tier: 4, purse: 15000, skill: [0.62, 0.9] },
  { id: 't10', name: 'Grand Chelem Volcanique', course: 'volcan', tier: 5, purse: 20000, skill: [0.7, 0.95] },
];

export const SHARES = [1, 0.55, 0.35, 0.22, 0.14, 0.09, 0.06, 0.04];

export const RANKS = [
  { min: 0, name: 'Amateur' },
  { min: 1, name: 'Espoir' },
  { min: 3, name: 'Professionnel' },
  { min: 6, name: 'Star du circuit' },
  { min: 10, name: 'Légende' },
];

export const RIVALS = [
  { name: 'Lucas Moreau', flag: '🇫🇷' }, { name: 'Hiro Tanaka', flag: '🇯🇵' }, { name: 'Sven Larsen', flag: '🇳🇴' },
  { name: 'Carlos Ruiz', flag: '🇪🇸' }, { name: 'Mia Johnson', flag: '🇺🇸' }, { name: 'Ahmed Benali', flag: '🇲🇦' },
  { name: 'Chloé Martin', flag: '🇫🇷' }, { name: 'Liam O\u2019Brien', flag: '🇮🇪' }, { name: 'Sofia Rossi', flag: '🇮🇹' },
  { name: 'Jonas Weber', flag: '🇩🇪' }, { name: 'Aiko Sato', flag: '🇯🇵' }, { name: 'Noah Smith', flag: '🇦🇺' },
  { name: 'Inès Dubois', flag: '🇧🇪' }, { name: 'Mateo García', flag: '🇦🇷' }, { name: 'Olivia Brown', flag: '🇬🇧' },
  { name: 'Kai Kahale', flag: '🇺🇸' }, { name: 'Emma Lindqvist', flag: '🇸🇪' }, { name: 'Rafael Costa', flag: '🇧🇷' },
];

export function rankFor(wins) {
  let r = RANKS[0];
  for (const k of RANKS) if (wins >= k.min) r = k;
  return r;
}

export function isUnlocked(career, i) {
  if (i === 0) return true;
  const prev = career.events[TOURNAMENTS[i - 1].id];
  return !!(prev && prev.best && prev.best <= 3);
}

// Score simulé d'un adversaire sur un trou
export function rivalHoleScore(rng, skill, par, courseDiff) {
  const d = (courseDiff - 1) * 0.04;
  const pEagle = par === 5 ? 0.008 + 0.05 * skill : par === 4 ? 0.002 + 0.006 * skill : 0.001;
  const pBirdie = 0.05 + 0.27 * skill - d;
  const pBogey = 0.3 - 0.22 * skill + d;
  const pDouble = Math.max(0.005, 0.085 - 0.075 * skill + d * 0.5);
  const pTriple = Math.max(0.001, 0.02 - 0.018 * skill);
  const r = rng.next();
  let acc = pEagle;
  if (r < acc) return par - 2;
  acc += pBirdie; if (r < acc) return par - 1;
  acc += pTriple; if (r < acc) return par + 3;
  acc += pDouble; if (r < acc) return par + 2;
  acc += pBogey; if (r < acc) return par + 1;
  return par;
}

export function newTournament(tIndex, save) {
  const T = TOURNAMENTS[tIndex];
  const seed = (Date.now() & 0xffffff) ^ (tIndex * 7919);
  const rng = new RNG(seed);
  const pool = [...RIVALS];
  const field = [];
  for (let i = 0; i < 7; i++) {
    const k = Math.floor(rng.next() * pool.length);
    const r = pool.splice(k, 1)[0];
    field.push({ ...r, skill: rng.float(T.skill[0], T.skill[1]), scores: [] });
  }
  field.sort((a, b) => b.skill - a.skill);
  return { t: tIndex, seed, hole: 0, scores: [], field, bonus: 0 };
}

// Joue les trous des adversaires jusqu'au trou `upto` (exclu)
export function advanceRivals(cur) {
  const T = TOURNAMENTS[cur.t];
  const course = courseById(T.course);
  for (const r of cur.field) {
    const rng = new RNG((cur.seed ^ hashString(r.name)) + r.scores.length * 7919);
    while (r.scores.length < cur.scores.length) {
      const h = course.holes[r.scores.length];
      r.scores.push(rivalHoleScore(rng, r.skill, h.par, course.difficulty));
    }
  }
}

export function leaderboard(cur, playerName) {
  const T = TOURNAMENTS[cur.t];
  const course = courseById(T.course);
  const n = cur.scores.length;
  const parTo = course.holes.slice(0, n).reduce((a, h) => a + h.par, 0);
  const rows = [{ name: playerName, flag: '⭐', you: true, total: cur.scores.reduce((a, b) => a + b, 0), thru: n }];
  for (const r of cur.field) rows.push({ name: r.name, flag: r.flag, total: r.scores.slice(0, n).reduce((a, b) => a + b, 0), thru: n });
  rows.forEach((r) => (r.toPar = r.total - parTo));
  rows.sort((a, b) => a.total - b.total || (a.you ? -1 : b.you ? 1 : 0));
  // classement avec ex aequo
  let pos = 1;
  rows.forEach((r, i) => {
    if (i > 0 && r.total > rows[i - 1].total) pos = i + 1;
    r.pos = pos;
  });
  return rows;
}

export function holeBonus(rel, tier) {
  const f = 1 + (tier - 1) * 0.5;
  if (rel <= -3) return Math.round(800 * f);
  if (rel === -2) return Math.round(250 * f);
  if (rel === -1) return Math.round(60 * f);
  return 0;
}
