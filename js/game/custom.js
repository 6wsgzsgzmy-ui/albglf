// Parcours personnalisés : modèle de données, modèles de trous, conversion pour le jeu, partage.
// Coordonnées en mètres dans le repère du trou : le départ est en (0, 0), z = vers l'avant, x = vers la GAUCHE.
import { COURSES } from './courses.js';
import { pathLength } from '../core/spline.js';
import { clamp } from '../core/rng.js';

export const MAX_HOLES = 9;
export const newSeed = () => 1 + Math.floor(Math.random() * 999983);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function envCourse(env) {
  return COURSES.find((c) => c.id === env) || COURSES[0];
}

function trees(env, density = 1) {
  return { density, clear: envCourse(env).t.trees.clear, seed: newSeed(), manual: [] };
}

// Modèles de trous proposés à l'ajout
export const TEMPLATES = {
  p3: { label: 'Par 3', make: (env) => ({
    par: 3, parAuto: true, pts: [[0, 0], [0, 155]], fw: 0, fwStart: 100,
    green: { r: 13, ov: 0.25, und: 1, elev: 0.7, rot: 0, pin: null },
    bunkers: [{ x: 15, z: 150, a: 6, b: 3.5, rot: 0.3, depth: 0.85 }, { x: -14, z: 162, a: 5.5, b: 3.2, rot: -0.4, depth: 0.85 }],
    waters: [], creeks: [], island: false, trees: trees(env), elevTee: 3, elevGreen: 0, hills: 1, seed: newSeed(),
  }) },
  p4: { label: 'Par 4', make: (env) => ({
    par: 4, parAuto: true, pts: [[0, 0], [0, 200], [0, 350]], fw: 34, fwStart: 120,
    green: { r: 14, ov: 0.3, und: 1, elev: 0.6, rot: 0, pin: null },
    bunkers: [{ x: -19, z: 225, a: 9, b: 4.5, rot: 0, depth: 0.75 }, { x: 16, z: 343, a: 6, b: 3.5, rot: 0.4, depth: 0.85 }],
    waters: [], creeks: [], island: false, trees: trees(env), elevTee: 1, elevGreen: 0, hills: 1, seed: newSeed(),
  }) },
  p4d: { label: 'Par 4 dogleg', make: (env) => ({
    par: 4, parAuto: true, pts: [[0, 0], [0, 220], [-70, 360]], fw: 32, fwStart: 120,
    green: { r: 13.5, ov: 0.3, und: 1, elev: 0.6, rot: 0, pin: null },
    bunkers: [{ x: 22, z: 228, a: 9, b: 4.5, rot: -0.2, depth: 0.75 }, { x: -82, z: 352, a: 6, b: 3.5, rot: 0.9, depth: 0.85 }],
    waters: [], creeks: [], island: false, trees: trees(env, 1.2), elevTee: 2, elevGreen: 0, hills: 1, seed: newSeed(),
  }) },
  p5: { label: 'Par 5', make: (env) => ({
    par: 5, parAuto: true, pts: [[0, 0], [0, 240], [30, 400], [25, 490]], fw: 36, fwStart: 120,
    green: { r: 14.5, ov: 0.35, und: 1, elev: 0.6, rot: 0, pin: null },
    bunkers: [{ x: -21, z: 250, a: 10, b: 4.5, rot: 0, depth: 0.75 }, { x: 48, z: 405, a: 8, b: 4, rot: 0.3, depth: 0.75 }, { x: 10, z: 478, a: 6, b: 3.5, rot: 1.2, depth: 0.85 }],
    waters: [{ x: -25, z: 360, a: 28, b: 14, rot: 0.15 }], creeks: [], island: false, trees: trees(env), elevTee: 0, elevGreen: 0, hills: 1, seed: newSeed(),
  }) },
};

export function newCustomCourse(env = 'chenes', name = 'Mon parcours') {
  return { id: uid(), name, env, wind: 'normal', seed: newSeed(), created: Date.now(), holes: [TEMPLATES.p4.make(env)] };
}

export function holeLength(h) {
  return pathLength(h.pts);
}

export function suggestPar(len) {
  return len < 220 ? 3 : len < 440 ? 4 : 5;
}

/** Convertit un parcours perso en « parcours » jouable par le moteur. */
export function toCourse(cc) {
  const base = envCourse(cc.env);
  return {
    id: 'perso-' + cc.id,
    env: base.id,
    custom: true,
    name: cc.name,
    place: `Parcours personnel · décor ${base.name}`,
    desc: 'Parcours créé avec l\u2019éditeur.',
    difficulty: 2,
    seed: cc.seed,
    holes: cc.holes.map((h) => ({ par: h.par, len: Math.round(holeLength(h)), custom: h })),
    t: base.t,
  };
}

export function coursePar(cc) {
  return cc.holes.reduce((a, h) => a + h.par, 0);
}

// ---------- partage ----------
const r1 = (v) => Math.round(v);
const r2 = (v) => Math.round(v * 100) / 100;

function pack(cc) {
  return {
    v: 1, n: cc.name, e: cc.env, w: cc.wind, s: cc.seed,
    h: cc.holes.map((h) => ({
      p: h.par, a: h.parAuto ? 1 : 0, t: h.pts.map(([x, z]) => [r1(x), r1(z)]), f: r1(h.fw), fs: r1(h.fwStart),
      g: [r2(h.green.r), r2(h.green.ov), r2(h.green.und), r2(h.green.elev), r2(h.green.rot || 0), h.green.pin ? r2(h.green.pin[0]) : null, h.green.pin ? r2(h.green.pin[1]) : null],
      b: h.bunkers.map((b) => [r1(b.x), r1(b.z), r2(b.a), r2(b.b), r2(b.rot || 0), r2(b.depth ?? 0.8)]),
      w: h.waters.map((w) => [r1(w.x), r1(w.z), r1(w.a), r1(w.b), r2(w.rot || 0)]),
      c: (h.creeks || []).map((c) => r1(c.s)), i: h.island ? 1 : 0,
      tr: [r2(h.trees.density), r1(h.trees.clear), h.trees.seed, (h.trees.manual || []).map((m) => [r1(m.x), r1(m.z)])],
      el: [r2(h.elevTee), r2(h.elevGreen), r2(h.hills)], sd: h.seed,
    })),
  };
}

const num = (v, lo, hi, def) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def);

function unpack(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.h) || !d.h.length) throw new Error('Code de parcours invalide');
  const env = COURSES.some((c) => c.id === d.e) ? d.e : 'chenes';
  const cc = {
    id: uid(), name: String(d.n || 'Parcours importé').slice(0, 28), env,
    wind: ['calm', 'normal', 'strong'].includes(d.w) ? d.w : 'normal',
    seed: num(d.s, 1, 1e7, newSeed()) | 0, created: Date.now(), holes: [],
  };
  for (const h of d.h.slice(0, MAX_HOLES)) {
    const pts = (Array.isArray(h.t) ? h.t : []).slice(0, 12).map((p) => [num(p[0], -400, 400, 0), num(p[1], -400, 800, 0)]);
    if (pts.length < 2) continue;
    const g = Array.isArray(h.g) ? h.g : [];
    const tr = Array.isArray(h.tr) ? h.tr : [];
    const el = Array.isArray(h.el) ? h.el : [];
    cc.holes.push({
      par: [3, 4, 5].includes(h.p) ? h.p : 4, parAuto: !!h.a, pts,
      fw: num(h.f, 0, 60, 32), fwStart: num(h.fs, 0, 400, 120),
      green: { r: num(g[0], 8, 22, 14), ov: num(g[1], 0, 1, 0.3), und: num(g[2], 0, 2, 1), elev: num(g[3], 0, 2, 0.6), rot: num(g[4], -7, 7, 0), pin: typeof g[5] === 'number' && typeof g[6] === 'number' ? [num(g[5], -20, 20, 0), num(g[6], -20, 20, 0)] : null },
      bunkers: (Array.isArray(h.b) ? h.b : []).slice(0, 40).map((b) => ({ x: num(b[0], -500, 500, 0), z: num(b[1], -500, 900, 0), a: num(b[2], 1.5, 30, 6), b: num(b[3], 1.5, 20, 4), rot: num(b[4], -7, 7, 0), depth: num(b[5], 0.2, 1.6, 0.8) })),
      waters: (Array.isArray(h.w) ? h.w : []).slice(0, 12).map((w) => ({ x: num(w[0], -500, 500, 0), z: num(w[1], -500, 900, 0), a: num(w[2], 5, 120, 25), b: num(w[3], 4, 80, 15), rot: num(w[4], -7, 7, 0) })),
      creeks: (Array.isArray(h.c) ? h.c : []).slice(0, 4).map((s) => ({ s: num(s, 20, 700, 200) })),
      island: !!h.i,
      trees: { density: num(tr[0], 0, 2.5, 1), clear: num(tr[1], 3, 40, 10), seed: num(tr[2], 1, 1e7, newSeed()) | 0, manual: (Array.isArray(tr[3]) ? tr[3] : []).slice(0, 300).map((m) => ({ x: num(m[0], -500, 500, 0), z: num(m[1], -500, 900, 0) })) },
      elevTee: num(el[0], -15, 35, 0), elevGreen: num(el[1], -15, 25, 0), hills: num(el[2], 0, 2.5, 1),
      seed: num(h.sd, 1, 1e7, newSeed()) | 0,
    });
  }
  if (!cc.holes.length) throw new Error('Aucun trou valide dans ce code');
  return cc;
}

function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodeCourse(cc) {
  const bytes = new TextEncoder().encode(JSON.stringify(pack(cc)));
  if (typeof CompressionStream !== 'undefined') {
    try { return 'z' + b64url(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch (e) { /* repli */ }
  }
  return 'j' + b64url(bytes);
}

export async function decodeCourse(code) {
  let c = String(code || '').trim();
  const m = c.match(/parcours=([A-Za-z0-9_-]+)/);
  if (m) c = m[1];
  if (!/^[zj][A-Za-z0-9_-]+$/.test(c)) throw new Error('Code de parcours invalide');
  let bytes = unb64url(c.slice(1));
  if (c[0] === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('Décompression non disponible sur cet appareil');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  }
  return unpack(JSON.parse(new TextDecoder().decode(bytes)));
}

// empreinte du contenu des trous (pour savoir si un record correspond encore au parcours)
export function courseSig(cc) {
  const str = JSON.stringify(cc.holes);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
