// Mode Défis : 30 défis (3 par parcours), évalués en étoiles.
// types : drive (distance sur fairway), proximity (au plus près en 1 coup), green (toucher le green en 1 coup),
//         holeout (finir le trou en un minimum de coups), score (jouer le trou depuis le départ)
// start : tee | fromPin:d | green:d | offGreen:d | bunker
// wind  : calm | normal | strong | {speed, rel:'head'|'tail'|'cross'}
import { COURSES } from './courses.js';

const C = (id, course, hole, title, desc, type, start, th, wind = 'normal') => ({ id, course, hole, title, desc, type, start, th, wind });

export const CHALLENGES = [
  C('ch1', 'chenes', 4, 'Premier drive', 'Envoyez votre drive le plus loin possible… sur le fairway !', 'drive', 'tee', [200, 225, 250], 'calm'),
  C('ch2', 'chenes', 2, 'Au-dessus de l\u2019étang', 'Survolez l\u2019étang et posez la balle sur le green.', 'green', 'tee', [12, 6, 2.5]),
  C('ch3', 'chenes', 8, 'Putt décisif', 'Rentrez ce putt de 9 m en un minimum de coups.', 'holeout', 'green:9', [3, 2, 1], 'calm'),

  C('ch4', 'pinede', 6, 'Sortie de bunker', 'Sortez du bunker et approchez-vous du drapeau.', 'proximity', 'bunker', [6, 3, 1.2], 'calm'),
  C('ch5', 'pinede', 2, 'Entre les pins', 'Un drive long et précis dans ce couloir de pins.', 'drive', 'tee', [190, 215, 240]),
  C('ch6', 'pinede', 1, 'Par imposé', 'Jouez ce par 3 : bogey ★, par ★★, birdie ★★★.', 'score', 'tee', [1, 0, -1]),

  C('ch7', 'sakura', 2, 'L\u2019étang aux carpes', 'Un coup de fer précis par-dessus l\u2019eau jusqu\u2019au green.', 'green', 'tee', [10, 5, 2], 'calm'),
  C('ch8', 'sakura', 6, 'Chip-in', 'À 16 m du drapeau, hors du green : rentrez-la !', 'holeout', 'offGreen:16', [3, 2, 1], 'calm'),
  C('ch9', 'sakura', 0, 'Green rapide', 'Un long putt de 12 m sur un green très rapide.', 'holeout', 'green:12', [3, 2, 1], 'calm'),

  C('ch10', 'erables', 0, 'Approche d\u2019automne', 'À 140 m du drapeau, finissez au plus près.', 'proximity', 'fromPin:140', [9, 4.5, 1.8]),
  C('ch11', 'erables', 2, 'Plongeon', 'Départ surélevé : touchez le green en contrebas.', 'green', 'tee', [10, 5, 2]),
  C('ch12', 'erables', 8, 'Birdie d\u2019automne', 'Jouez ce par 4 : par ★, birdie ★★, eagle ★★★.', 'score', 'tee', [0, -1, -2]),

  C('ch13', 'lagon', 5, 'Green en île', 'Le célèbre par 3 entouré d\u2019eau. Visez juste !', 'green', 'tee', [10, 5, 2]),
  C('ch14', 'lagon', 4, 'Alizés', 'À 150 m, avec un fort vent de travers.', 'proximity', 'fromPin:150', [12, 6, 2.5], { speed: 10, rel: 'cross' }),
  C('ch15', 'lagon', 1, 'Plage de sable blanc', 'Une sortie de bunker tout en finesse.', 'proximity', 'bunker', [6, 3, 1.2], 'calm'),

  C('ch16', 'links', 5, 'Vent de face', 'Drive dans un vent de face de 40 km/h. Restez sur le fairway.', 'drive', 'tee', [170, 195, 220], { speed: 11, rel: 'head' }),
  C('ch17', 'links', 3, 'Pot bunker', 'Sortez de ce bunker profond typique des links.', 'proximity', 'bunker', [7, 3.5, 1.5]),
  C('ch18', 'links', 6, 'Bump and run', 'À 60 m : faites rouler la balle jusqu\u2019au drapeau.', 'proximity', 'fromPin:60', [6, 3, 1.2]),

  C('ch19', 'canyon', 1, 'Saut dans le vide', 'Un par 3 avec 22 m de dénivelé. Gérez la distance !', 'green', 'tee', [10, 5, 2]),
  C('ch20', 'canyon', 2, 'Par 5 en deux', 'Attaquez ce par 5 : par ★, birdie ★★, eagle ★★★.', 'score', 'tee', [0, -1, -2], 'calm'),
  C('ch21', 'canyon', 3, 'Désert brûlant', 'Drive depuis le départ perché, sans finir dans le désert.', 'drive', 'tee', [220, 250, 275]),

  C('ch22', 'fjord', 2, 'Bras de mer', 'Franchissez le bras de mer jusqu\u2019au green.', 'green', 'tee', [10, 5, 2]),
  C('ch23', 'fjord', 7, 'Putt nordique', 'Putt de 14 m sur un green lent et ondulé.', 'holeout', 'green:14', [3, 2, 1], 'calm'),
  C('ch24', 'fjord', 5, 'Soleil de minuit', 'Jouez ce long par 4 : par ★, birdie ★★, eagle ★★★.', 'score', 'tee', [0, -1, -2]),

  C('ch25', 'alpins', 0, 'Air raréfié', 'En altitude la balle vole plus loin. Battez des records !', 'drive', 'tee', [240, 270, 300], 'calm'),
  C('ch26', 'alpins', 1, 'Descente vertigineuse', 'Départ 26 m au-dessus du green. Trouvez le bon club.', 'green', 'tee', [10, 5, 2]),
  C('ch27', 'alpins', 4, 'Green perché', 'À 150 m d\u2019un green en hauteur : prenez du club !', 'proximity', 'fromPin:150', [10, 5, 2]),

  C('ch28', 'volcan', 4, 'Sable noir', 'Sortie de bunker dans le sable volcanique.', 'proximity', 'bunker', [6, 3, 1.2]),
  C('ch29', 'volcan', 5, 'Le grand saut', 'Par 3 au-dessus de l\u2019océan, dans le vent.', 'green', 'tee', [10, 5, 2], 'strong'),
  C('ch30', 'volcan', 8, 'Défi ultime', 'Le trou le plus dur du jeu : par ★, birdie ★★, eagle ★★★.', 'score', 'tee', [0, -1, -2]),
];

export const COURSE_ORDER = ['chenes', 'pinede', 'sakura', 'erables', 'lagon', 'links', 'canyon', 'fjord', 'alpins', 'volcan'];

export function totalStars(save) {
  return Object.values(save.challenges || {}).reduce((a, b) => a + (b || 0), 0);
}

export function groupUnlocked(save, courseId) {
  const k = COURSE_ORDER.indexOf(courseId);
  return totalStars(save) >= k * 3;
}

export function starsNeeded(courseId) {
  return COURSE_ORDER.indexOf(courseId) * 3;
}

/**
 * Évalue un défi.
 * outcome = {shots, holed, distPin, surface ('fairway','green',...), drive, penalty, rel}
 */
export function evaluate(ch, o) {
  const th = ch.th;
  let stars = 0, text = '';
  const fmt = (m) => (m < 10 ? m.toFixed(1) : Math.round(m)) + ' m';
  switch (ch.type) {
    case 'drive': {
      if (o.penalty) { text = 'Balle perdue'; break; }
      if (o.surface !== 'fairway') { text = `${fmt(o.drive)} — hors du fairway`; break; }
      stars = th.filter((t) => o.drive >= t).length;
      text = `Drive de ${fmt(o.drive)} sur le fairway`;
      break;
    }
    case 'proximity':
    case 'green': {
      if (o.penalty) { text = 'Pénalité'; break; }
      if (ch.type === 'green' && !o.holed && o.surface !== 'green') { text = `Raté : la balle n\u2019est pas sur le green (${fmt(o.distPin)})`; break; }
      const d = o.holed ? 0 : o.distPin;
      stars = th.filter((t) => d <= t).length;
      text = o.holed ? 'Dans le trou !' : `À ${fmt(d)} du drapeau`;
      break;
    }
    case 'holeout': {
      if (!o.holed) { text = 'Trou non terminé'; break; }
      stars = th.filter((t) => o.shots <= t).length;
      text = `Rentré en ${o.shots} coup${o.shots > 1 ? 's' : ''}`;
      break;
    }
    case 'score': {
      if (!o.holed) { text = 'Trou non terminé'; break; }
      stars = th.filter((t) => o.rel <= t).length;
      text = `Score : ${o.shots} (${o.rel > 0 ? '+' + o.rel : o.rel === 0 ? 'par' : o.rel})`;
      break;
    }
  }
  return { stars, text };
}

export function challengeCourse(ch) {
  return COURSES.find((c) => c.id === ch.course);
}
