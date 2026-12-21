// Clubs, équipement et calcul des paramètres de lancement d'un coup.
import { S } from './surfaces.js';
import { launchVector } from './physics.js';
import { clamp } from '../core/rng.js';

// speed = vitesse de balle (m/s) au niveau d'équipement maximal, calibrée pour la distance « carry »
export const CLUBS = [
  { id: 'D', name: 'Driver', short: 'Dr', cat: 'woods', speed: 79.65, launch: 10.9, spin: 2686, dev: 4.5, curve: 1.0, len: 1.14, head: 'wood' },
  { id: '3W', name: 'Bois 3', short: 'B3', cat: 'woods', speed: 71.68, launch: 9.4, spin: 3655, dev: 4.1, curve: 0.95, len: 1.08, head: 'wood' },
  { id: '5W', name: 'Bois 5', short: 'B5', cat: 'woods', speed: 67.42, launch: 9.8, spin: 4350, dev: 3.8, curve: 0.9, len: 1.06, head: 'wood' },
  { id: '4H', name: 'Hybride 4', short: 'H4', cat: 'woods', speed: 63.6, launch: 10.6, spin: 4437, dev: 3.6, curve: 0.85, len: 1.02, head: 'hybrid' },
  { id: '5I', name: 'Fer 5', short: 'F5', cat: 'irons', speed: 58.86, launch: 12.1, spin: 5361, dev: 3.4, curve: 0.8, len: 0.97, head: 'iron' },
  { id: '6I', name: 'Fer 6', short: 'F6', cat: 'irons', speed: 56.05, launch: 14.1, spin: 6231, dev: 3.2, curve: 0.75, len: 0.96, head: 'iron' },
  { id: '7I', name: 'Fer 7', short: 'F7', cat: 'irons', speed: 53.39, launch: 16.3, spin: 7097, dev: 3.0, curve: 0.7, len: 0.94, head: 'iron' },
  { id: '8I', name: 'Fer 8', short: 'F8', cat: 'irons', speed: 50.82, launch: 18.1, spin: 7998, dev: 2.9, curve: 0.65, len: 0.93, head: 'iron' },
  { id: '9I', name: 'Fer 9', short: 'F9', cat: 'irons', speed: 47.97, launch: 20.4, spin: 8647, dev: 2.8, curve: 0.6, len: 0.92, head: 'iron' },
  { id: 'PW', name: 'Pitching wedge', short: 'PW', cat: 'wedges', speed: 45.27, launch: 24.2, spin: 9304, dev: 2.6, curve: 0.55, len: 0.9, head: 'wedge' },
  { id: 'GW', name: 'Gap wedge 52°', short: 'GW', cat: 'wedges', speed: 41.99, launch: 27.2, spin: 9700, dev: 2.5, curve: 0.5, len: 0.9, head: 'wedge' },
  { id: 'SW', name: 'Sand wedge 56°', short: 'SW', cat: 'wedges', speed: 38.35, launch: 30.5, spin: 10000, dev: 2.4, curve: 0.45, len: 0.89, head: 'wedge' },
  { id: 'LW', name: 'Lob wedge 60°', short: 'LW', cat: 'wedges', speed: 34.36, launch: 34, spin: 10300, dev: 2.4, curve: 0.45, len: 0.89, head: 'wedge' },
  { id: 'PT', name: 'Putter', short: 'Pt', cat: 'putter', putter: true, dev: 1.3, curve: 0, len: 0.86, head: 'putter' },
];

export const PUTTER = CLUBS.length - 1;
export const PUTT_MAX = 25; // m sur green plat à 100 %

// Équipement améliorable en carrière (niveaux 0 à 3)
export const EQUIP = {
  woods: {
    name: 'Bois', desc: 'Driver, bois et hybride',
    levels: [
      { label: 'Club House', speed: 0.9, acc: 1.0 },
      { label: 'Tour Pro', speed: 0.94, acc: 1.08 },
      { label: 'Élite', speed: 0.97, acc: 1.16 },
      { label: 'Albatros X', speed: 1.0, acc: 1.25 },
    ],
    prices: [0, 900, 2600, 6500],
  },
  irons: {
    name: 'Fers', desc: 'Fers 5 à 9',
    levels: [
      { label: 'Club House', speed: 0.9, acc: 1.0 },
      { label: 'Tour Pro', speed: 0.94, acc: 1.08 },
      { label: 'Élite', speed: 0.97, acc: 1.16 },
      { label: 'Albatros X', speed: 1.0, acc: 1.25 },
    ],
    prices: [0, 800, 2400, 6000],
  },
  wedges: {
    name: 'Wedges', desc: 'PW, GW, SW, LW',
    levels: [
      { label: 'Club House', speed: 0.93, acc: 1.0, spin: 0.9 },
      { label: 'Tour Pro', speed: 0.96, acc: 1.1, spin: 0.98 },
      { label: 'Élite', speed: 0.98, acc: 1.2, spin: 1.05 },
      { label: 'Albatros X', speed: 1.0, acc: 1.3, spin: 1.12 },
    ],
    prices: [0, 700, 2000, 5000],
  },
  putter: {
    name: 'Putter', desc: 'Précision au putting',
    levels: [
      { label: 'Club House', acc: 1.0 },
      { label: 'Tour Pro', acc: 1.18 },
      { label: 'Élite', acc: 1.36 },
      { label: 'Albatros X', acc: 1.55 },
    ],
    prices: [0, 600, 1800, 4500],
  },
  ball: {
    name: 'Balles', desc: 'Distance et effet',
    levels: [
      { label: 'Standard', dist: 1.0, spin: 1.0 },
      { label: 'Tour', dist: 1.01, spin: 1.05 },
      { label: 'Tour X', dist: 1.02, spin: 1.1 },
      { label: 'Albatros Pro V', dist: 1.03, spin: 1.15 },
    ],
    prices: [0, 500, 1500, 4000],
  },
};

export const PRO_EQUIP = { woods: 2, irons: 2, wedges: 2, putter: 2, ball: 2 };

export function equipFor(club, levels) {
  const L = levels || PRO_EQUIP;
  const cat = club.cat;
  const ball = EQUIP.ball.levels[L.ball ?? 0];
  if (cat === 'putter') {
    return { speed: 1, acc: EQUIP.putter.levels[L.putter ?? 0].acc, spin: 1, dist: 1 };
  }
  const lv = EQUIP[cat].levels[L[cat] ?? 0];
  return { speed: lv.speed * ball.dist, acc: lv.acc, spin: (lv.spin || 1) * ball.spin, dist: ball.dist };
}

// Courbe puissance → vitesse (≈ linéaire en distance), dépassement possible jusqu'à 110 %
export function powerCurve(p) {
  if (p <= 1) return Math.pow(Math.max(p, 0.02), 0.75);
  return 1 + 0.75 * (p - 1);
}

/**
 * Calcule les paramètres d'un coup.
 * shot = {club, power, acc (erreur de timing, 0 = parfait, ±1 bord de zone), spinX, spinY,
 *         dir (azimut rad), lieId, surfTable, equip, slopeAlong, slopeCross, rand (fonction aléa)}
 */
export function shotLaunch(shot) {
  const club = shot.club;
  const eq = equipFor(club, shot.equip);
  const lie = shot.surfTable[shot.lieId];
  const rand = shot.rand || Math.random;
  const p = shot.power;
  let acc = shot.acc;
  const perfect = !shot.preview && Math.abs(acc) < 0.1;
  if (perfect) acc = 0;
  // Effet du lie
  let lieDist = lie.lieDist;
  let lieSpin = lie.lieSpin;
  let lieRand = lie.lieRand;
  if (shot.lieId === S.SAND && club.cat === 'wedges') {
    lieDist = club.id === 'SW' || club.id === 'LW' ? 0.8 : 0.72;
    lieSpin = 0.7;
    lieRand *= 0.6;
  }
  if (shot.lieId === S.TEE || shot.lieId === S.FAIRWAY || shot.lieId === S.GREEN || shot.lieId === S.FRINGE) {
    lieDist = 1; lieRand = 0;
  }
  if (club.id === 'D' && shot.lieId !== S.TEE) {
    // driver sans tee : plus dur
    lieDist *= 0.94;
    acc *= 1.3;
  }
  const flyer = lieRand > 0 ? 1 + (rand() * 2 - 1) * lieRand : 1;
  const sy = clamp(shot.spinY || 0, -1, 1);
  const sx = clamp(shot.spinX || 0, -1, 1);
  let speed = club.speed * eq.speed * powerCurve(p) * lieDist * flyer;
  // timing raté : perte de vitesse (contact décentré)
  speed *= 1 - Math.min(0.25, 0.06 * acc * acc);
  const pc = Math.min(p, 1);
  let launch = club.launch * (0.97 + 0.03 * pc);
  launch += -sy * 1.6; // rétro → trajectoire plus haute
  launch += (shot.slopeAlong || 0) * 0.7; // en montée : plus de loft
  launch = clamp(launch, 2, 60);
  let spin = club.spin * (0.55 + 0.45 * pc) * eq.spin * lieSpin;
  spin *= sy < 0 ? 1 + 0.45 * -sy : 1 - 0.55 * sy;
  // direction : erreur de timing + lie en dévers
  const devDeg = (acc * club.dev) / eq.acc * 0.55 - (shot.slopeCross || 0) * 0.35 + (lieRand ? (rand() * 2 - 1) * lieRand * 12 : 0);
  // inclinaison de l'axe de rotation : slice/hook + effet latéral volontaire
  const tiltDeg = ((acc * 16) / eq.acc + sx * 13) * club.curve;
  const dir = shot.dir + (devDeg * Math.PI) / 180;
  const lv = launchVector(dir, (launch * Math.PI) / 180, speed, spin, (tiltDeg * Math.PI) / 180);
  return { ...lv, speed, launch, spin, dir, perfect, devDeg, tiltDeg };
}

/** Putt : vitesse pour parcourir power × PUTT_MAX m sur green plat */
export function puttLaunch({ power, acc, dir, greenDecel, equip, rand }) {
  const eq = equipFor(CLUBS[PUTTER], equip);
  const r = rand || Math.random;
  const dist = Math.max(0.05, power) * PUTT_MAX;
  let speed = Math.sqrt(2 * greenDecel * dist);
  const perfect = Math.abs(acc) < 0.12;
  const a = perfect ? 0 : acc;
  speed *= 1 + (r() - 0.5) * 0.02 / eq.acc; // sensation
  const devDeg = (a * CLUBS[PUTTER].dev) / eq.acc;
  const d = dir + (devDeg * Math.PI) / 180;
  return { vx: Math.sin(d) * speed, vy: 0, vz: Math.cos(d) * speed, wx: 0, wy: 0, wz: 0, speed, perfect, devDeg };
}

export function clubIndex(id) {
  return CLUBS.findIndex((c) => c.id === id);
}
