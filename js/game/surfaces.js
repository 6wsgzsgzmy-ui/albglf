// Types de surface et leurs propriétés physiques.
// e      : multiplicateur du coefficient de restitution (rebond)
// mu     : coefficient de frottement à l'impact
// crater : profondeur relative du cratère d'impact (sol mou = plus grande)
// roll   : décélération au roulé (m/s²) — remplacée par la vitesse du green/fairway du parcours
// lieDist/lieSpin/lieRand : effet du lie sur le coup suivant (distance, effet, dispersion)

export const S = {
  TEE: 0,
  FAIRWAY: 1,
  FRINGE: 2,
  GREEN: 3,
  ROUGH: 4,
  DEEP: 5,
  SAND: 6,
  WATER: 7,
  OB: 8,
};

export const BASE_SURF = [
  { key: 'tee', name: 'Départ', e: 1.0, mu: 0.5, crater: 0.8, roll: 2.0, skid: 1.1, tDamp: 1, lieDist: 1, lieSpin: 1, lieRand: 0 },
  { key: 'fairway', name: 'Fairway', e: 1.0, mu: 0.5, crater: 0.8, roll: 2.0, skid: 1.1, tDamp: 1, lieDist: 1, lieSpin: 1, lieRand: 0.01 },
  { key: 'fringe', name: 'Avant-green', e: 0.95, mu: 0.52, crater: 0.95, roll: 1.1, skid: 1.8, tDamp: 1, lieDist: 1, lieSpin: 0.95, lieRand: 0.01 },
  { key: 'green', name: 'Green', e: 0.9, mu: 0.55, crater: 1.0, roll: 0.55, skid: 2.0, tDamp: 1, lieDist: 1, lieSpin: 1, lieRand: 0 },
  { key: 'rough', name: 'Rough', e: 0.7, mu: 0.6, crater: 1.15, roll: 4.2, skid: 2.6, tDamp: 0.9, lieDist: 0.88, lieSpin: 0.6, lieRand: 0.05 },
  { key: 'deep', name: 'Gros rough', e: 0.5, mu: 0.7, crater: 1.3, roll: 7.5, skid: 3.5, tDamp: 0.75, lieDist: 0.72, lieSpin: 0.4, lieRand: 0.09 },
  { key: 'sand', name: 'Bunker', e: 0.25, mu: 0.75, crater: 2.0, roll: 13, skid: 4, tDamp: 0.35, lieDist: 0.62, lieSpin: 0.55, lieRand: 0.06 },
  { key: 'water', name: 'Eau', e: 0, mu: 1, crater: 1, roll: 50, skid: 0, tDamp: 0, lieDist: 0, lieSpin: 0, lieRand: 0 },
  { key: 'ob', name: 'Hors limites', e: 0.6, mu: 0.6, crater: 1.2, roll: 6, skid: 3, tDamp: 0.8, lieDist: 0.75, lieSpin: 0.5, lieRand: 0.08 },
];

// Construit la table des surfaces d'un parcours (vitesse des greens, fermeté)
export function makeSurfaceTable({ greenSpeed = 0.55, firmness = 1.0 } = {}) {
  const t = BASE_SURF.map((s) => ({ ...s }));
  t[S.GREEN].roll = greenSpeed;
  t[S.FRINGE].roll = greenSpeed * 2.0;
  // terrain ferme : cratère moins profond, plus de rebond, roule plus
  for (const id of [S.TEE, S.FAIRWAY, S.FRINGE]) {
    t[id].crater *= 1 / firmness;
    t[id].e *= Math.min(1.25, 0.85 + 0.2 * firmness);
    t[id].roll /= firmness;
    t[id].skid /= firmness;
  }
  t[S.GREEN].crater *= 1 / Math.sqrt(firmness);
  return t;
}

export function surfaceName(id) {
  return BASE_SURF[id] ? BASE_SURF[id].name : '?';
}
