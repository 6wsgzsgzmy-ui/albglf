// Éditeur de parcours : carte vue de dessus, outils tactiles, réglages, test en 3D et partage.
import { Hole } from '../game/holegen.js';
import { COURSES } from '../game/courses.js';
import { TEMPLATES, newCustomCourse, toCourse, holeLength, suggestPar, coursePar, envCourse, encodeCourse, decodeCourse, MAX_HOLES, newSeed, courseSig } from '../game/custom.js';
import { splineDense, denseAt } from '../core/spline.js';
import { clamp } from '../core/rng.js';
import { EMOJI, esc } from './menus.js';

const TOOLS = [
  ['select', '👆', 'Déplacer'],
  ['path', '⛳', 'Tracé'],
  ['bunker', '🏖️', 'Bunker'],
  ['water', '💧', 'Eau'],
  ['tree', '🌳', 'Arbre'],
  ['creek', '〰️', 'Ruisseau'],
  ['erase', '🧽', 'Gomme'],
];
const HINTS = {
  select: 'Glissez les points pour modifier le trou · touchez un élément pour le régler · 2 doigts pour zoomer',
  path: 'Touchez la carte pour ajouter un point de passage (dogleg)',
  bunker: 'Touchez la carte pour poser un bunker',
  water: 'Touchez la carte pour créer un plan d\u2019eau',
  tree: 'Touchez la carte pour planter un arbre',
  creek: 'Touchez le tracé pour qu\u2019un ruisseau le traverse',
  erase: 'Touchez un élément pour le supprimer',
};
const WIND = { calm: 'calme', normal: 'normal', strong: 'fort' };
const MAX_LEN = 640, MIN_LEN = 70;
const deg = (r) => Math.round((r * 180) / Math.PI);

export class Editor {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('screens');
    this.view = null;
  }
  get save() { return this.app.save; }
  get courses() { return this.save.custom || (this.save.custom = []); }
  get hole() { return this.cc.holes[this.hi]; }

  persist() { this.app.persist(); }

  // nom unique parmi « Mes parcours » : « Nom », « Nom (2) »…
  uniqueName(name) {
    const names = new Set(this.courses.map((c) => c.name));
    if (!names.has(name)) return name;
    const base = name.replace(/ \(\d+\)$/, '');
    for (let k = 2; k < 999; k++) {
      const suf = ` (${k})`;
      const n = base.slice(0, 28 - suf.length) + suf;
      if (!names.has(n)) return n;
    }
    return name;
  }

  addImported(cc) {
    cc.name = this.uniqueName(cc.name);
    this.courses.push(cc);
    this.persist();
    return cc;
  }

  // =================== liste « Mes parcours » ===================
  list() {
    this.app.setEditorMode(false);
    const cs = this.courses;
    const cards = cs.map((cc) => {
      const env = envCourse(cc.env);
      const len = cc.holes.reduce((a, h) => a + holeLength(h), 0);
      return `<div class="tcard">
        <div class="row" style="justify-content:space-between"><span class="tn">${EMOJI[env.id]} ${esc(cc.name)}</span><span class="tm">${cc.holes.length} trou${cc.holes.length > 1 ? 's' : ''} · Par ${coursePar(cc)}</span></div>
        <div class="tm">Décor ${esc(env.name)} · ${(len / 1000).toFixed(1)} km · vent ${WIND[cc.wind] || 'normal'}${cc.best && cc.best.sig === courseSig(cc) ? ` · <b style="color:var(--gold)">record ${cc.best.rel > 0 ? '+' + cc.best.rel : cc.best.rel === 0 ? 'E' : cc.best.rel}</b>` : ''}</div>
        <div class="row ed-acts">
          <button class="btn small primary" data-act="play" data-id="${cc.id}">▶ Jouer</button>
          <button class="btn small" data-act="edit" data-id="${cc.id}">✏️ Modifier</button>
          <button class="btn small" data-act="share" data-id="${cc.id}" aria-label="Partager">📤</button>
          <button class="btn small" data-act="del" data-id="${cc.id}" aria-label="Supprimer">🗑</button>
        </div>
      </div>`;
    }).join('');
    this.el.innerHTML = `<div class="screen">
      <div class="topbar"><button class="back" data-back>‹ Retour</button><h2>Éditeur de parcours</h2></div>
      <div class="panel">
        <div class="row" style="gap:8px">
          <button class="btn primary" style="flex:2" data-new>＋ Nouveau parcours</button>
          <button class="btn small" style="flex:1;justify-content:center" data-import>📥 Importer</button>
        </div>
        ${cs.length ? `<div class="tlist" style="margin-top:10px">${cards}</div>` : `
        <div class="desc" style="margin-top:12px">Dessinez vos propres trous : tracé avec doglegs, bunkers, lacs, ruisseaux, arbres, dénivelés et green en île, dans l\u2019un des 10 décors du jeu. Testez chaque trou en 3D, puis partagez le parcours par un simple lien.</div>`}
      </div>
    </div>`;
    const root = this.el.firstChild;
    const on = (sel, fn) => root.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => { this.app.sound.play('ui'); fn(b); }));
    on('[data-back]', () => this.app.menus.title());
    on('[data-new]', () => this.newCourse());
    on('[data-import]', () => this.importDialog());
    on('[data-act]', (b) => {
      const cc = cs.find((c) => c.id === b.dataset.id);
      if (!cc) return;
      const act = b.dataset.act;
      if (act === 'play') this.app.playCustom(cc);
      else if (act === 'edit') this.open(cc, 0);
      else if (act === 'share') this.share(cc);
      else if (act === 'del') this.app.confirm(`Supprimer le parcours « ${cc.name} » ?`, 'Supprimer', () => {
        this.save.custom = cs.filter((c) => c !== cc);
        this.persist();
        this.list();
      });
    });
  }

  newCourse() {
    const envs = COURSES.map((c) => `<button class="env" data-env="${c.id}" style="background:linear-gradient(160deg, ${c.t.sky.zenith}, ${c.t.col.fair1})"><span>${EMOJI[c.id]}</span>${esc(c.name)}</button>`).join('');
    this.app.modal(`<h3>Nouveau parcours</h3>
      <div class="label">Nom</div><input class="ed-input" id="ed-newname" maxlength="28" value="${esc(this.uniqueName('Mon parcours'))}">
      <div class="label">Décor</div><div class="envs">${envs}</div>
      <div class="actions"><button class="btn" data-close>Annuler</button></div>`, (root) => {
      root.querySelectorAll('[data-env]').forEach((b) => b.addEventListener('click', () => {
        const name = this.uniqueName(root.querySelector('#ed-newname').value.trim() || 'Mon parcours');
        const cc = newCustomCourse(b.dataset.env, name);
        this.courses.push(cc);
        this.persist();
        this.app.closeModal();
        this.app.sound.play('ui');
        this.open(cc, 0);
      }));
    });
  }

  importDialog(prefill = '') {
    this.app.modal(`<h3>Importer un parcours</h3>
      <div class="desc">Collez le lien ou le code reçu.</div>
      <textarea class="ed-input" id="ed-code" rows="4" placeholder="https://…#parcours=… ou z…">${esc(prefill)}</textarea>
      <div class="desc" id="ed-err" style="color:#ff9a9e"></div>
      <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" data-ok>Importer</button></div>`, (root) => {
      root.querySelector('[data-ok]').addEventListener('click', async () => {
        try {
          const cc = this.addImported(await decodeCourse(root.querySelector('#ed-code').value));
          this.app.closeModal();
          this.app.sound.play('coin');
          this.app.toast(`Parcours « ${cc.name} » importé`);
          this.list();
        } catch (e) {
          root.querySelector('#ed-err').textContent = e.message || 'Code invalide';
          this.app.sound.play('error');
        }
      });
    });
  }

  async share(cc) {
    const code = await encodeCourse(cc);
    const url = `${location.origin}${location.pathname}#parcours=${code}`;
    const text = `Joue à mon parcours de golf « ${cc.name} » (${cc.holes.length} trou${cc.holes.length > 1 ? 's' : ''}, par ${coursePar(cc)}) sur Albatros Golf 3D !`;
    this.app.modal(`<h3>📤 Partager « ${esc(cc.name)} »</h3>
      <div class="desc">Ce lien ouvre le jeu dans le navigateur et propose d\u2019importer le parcours. Si le jeu est installé sur l\u2019écran d\u2019accueil, copiez plutôt le lien puis collez-le dans Éditeur → 📥 Importer.</div>
      <textarea class="ed-input" rows="4" readonly>${esc(url)}</textarea>
      <div class="actions">
        <button class="btn" data-close>Fermer</button>
        <button class="btn" data-copy>📋 Copier</button>
        ${navigator.share ? '<button class="btn primary" data-share>Partager…</button>' : ''}
      </div>`, (root) => {
      const ta = root.querySelector('textarea');
      root.querySelector('[data-copy]').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(url); this.app.toast('Lien copié'); } catch (e) { ta.select(); document.execCommand && document.execCommand('copy'); this.app.toast('Lien sélectionné'); }
      });
      const sh = root.querySelector('[data-share]');
      if (sh) sh.addEventListener('click', () => navigator.share({ title: `${cc.name} — Albatros Golf`, text, url }).catch(() => {}));
    });
  }

  // =================== édition ===================
  open(cc, hi = 0, keepView = false) {
    this.cc = cc;
    this.hi = clamp(hi, 0, cc.holes.length - 1);
    this.tool = this.tool || 'select';
    this.sel = null;
    this.undo = this.undo && this.undoFor === cc.id ? this.undo : [];
    this.undoFor = cc.id;
    this.app.setEditorMode(true);
    this.normalize(this.hole, false);
    this.el.innerHTML = `<div class="editor">
      <canvas class="ed-map"></canvas>
      <div class="ed-top">
        <button class="back" data-back aria-label="Retour">‹</button>
        <button class="ed-name" data-course>${esc(cc.name)} ✎</button>
        <div class="ed-holes"></div>
        <button class="icon-btn ed-undo" data-undo aria-label="Annuler">↶</button>
        <button class="btn small primary ed-test" data-test>▶ Tester</button>
      </div>
      <div class="ed-info card"><span class="ed-par"></span><button class="ed-gear" data-hole>⚙️ Réglages du trou</button></div>
      <div class="ed-zoom"><button class="icon-btn" data-zoom="1">＋</button><button class="icon-btn" data-zoom="-1">－</button><button class="icon-btn" data-fit>⌖</button></div>
      <div class="ed-busy hidden"><div class="spinner"></div></div>
      <div class="ed-ctx hidden"></div>
      <div class="ed-bottom">
        <div class="ed-hint"></div>
        <div class="ed-tools">${TOOLS.map(([id, ico, lbl]) => `<button data-tool="${id}"><span>${ico}</span>${lbl}</button>`).join('')}</div>
      </div>
    </div>`;
    const root = (this.root = this.el.firstChild);
    this.canvas = root.querySelector('.ed-map');
    this.ctx = this.canvas.getContext('2d');
    this.bind(root);
    this.renderHoles();
    this.setTool(this.tool);
    this.resize();
    if (!keepView || !this.view) this.fitView();
    this.regen(true);
    if (!this.save.settings.seenEditorHelp) {
      this.save.settings.seenEditorHelp = true;
      this.persist();
      setTimeout(() => this.help(), 300);
    }
  }

  help() {
    this.app.modal(`<h3>Éditeur de parcours</h3><div class="desc">
      <p><b>Tracé :</b> glissez le <b>départ</b> (D), les <b>points de passage</b> et le <b>green</b> (⚑). Avec l\u2019outil ⛳ Tracé, touchez la carte pour ajouter un point et créer un dogleg.</p>
      <p><b>Obstacles :</b> choisissez un outil en bas puis touchez la carte : bunker, plan d\u2019eau, arbre ou ruisseau. Touchez un élément pour régler sa taille, sa forme et son orientation. 🧽 supprime.</p>
      <p><b>Green :</b> touchez-le pour régler taille, ondulations, hauteur, ou en faire un green en île. Glissez le drapeau rouge pour placer le trou.</p>
      <p><b>⚙️ Réglages du trou :</b> par, largeur du fairway, relief du terrain, densité des arbres.</p>
      <p><b>▶ Tester</b> joue le trou en 3D. Tout est enregistré automatiquement ; ↶ annule.</p></div>
      <div class="actions"><button class="btn primary" data-close>C\u2019est parti !</button></div>`);
  }

  bind(root) {
    const on = (sel, fn) => root.querySelectorAll(sel).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.app.sound.play('tick'); fn(b); }));
    on('[data-back]', () => { this.persist(); this.list(); });
    on('[data-course]', () => this.courseDialog());
    on('[data-undo]', () => this.doUndo());
    on('[data-test]', () => { this.persist(); this.app.testCustomHole(this.cc, this.hi); });
    on('[data-hole]', () => this.holeDialog());
    on('[data-zoom]', (b) => this.zoomBy(+b.dataset.zoom > 0 ? 1.35 : 1 / 1.35));
    on('[data-fit]', () => { this.fitView(); this.draw(); });
    on('[data-tool]', (b) => this.setTool(b.dataset.tool));
    const cv = this.canvas;
    this.pointers = new Map();
    cv.addEventListener('pointerdown', (e) => this.onDown(e));
    cv.addEventListener('pointermove', (e) => this.onMove(e));
    cv.addEventListener('pointerup', (e) => this.onUp(e));
    cv.addEventListener('pointercancel', (e) => this.onUp(e, true));
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.offsetX, e.offsetY); }, { passive: false });
    if (!this._resizeBound) {
      this._resizeBound = true;
      window.addEventListener('resize', () => { if (this.root && this.root.isConnected) { this.resize(); this.draw(); } });
    }
  }

  renderHoles() {
    const box = this.root.querySelector('.ed-holes');
    box.innerHTML = this.cc.holes.map((h, i) => `<button class="${i === this.hi ? 'on' : ''}" data-h="${i}">${i + 1}</button>`).join('') + (this.cc.holes.length < MAX_HOLES ? '<button data-add aria-label="Ajouter un trou">＋</button>' : '');
    box.querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => {
      this.app.sound.play('tick');
      this.hi = +b.dataset.h;
      this.sel = null;
      this.normalize(this.hole, false);
      this.renderHoles();
      this.updateCtx();
      this.fitView();
      this.regen(true);
    }));
    const add = box.querySelector('[data-add]');
    if (add) add.addEventListener('click', () => this.addHoleDialog());
  }

  addHoleDialog() {
    const opts = Object.entries(TEMPLATES).map(([k, t]) => `<button class="btn" data-tpl="${k}">${t.label}</button>`).join('');
    this.app.modal(`<h3>Ajouter un trou</h3><div class="desc">Choisissez un modèle, vous pourrez tout modifier ensuite.</div>
      <div class="menu" style="width:100%;margin-top:10px">${opts}</div>
      <div class="actions"><button class="btn" data-close>Annuler</button></div>`, (root) => {
      root.querySelectorAll('[data-tpl]').forEach((b) => b.addEventListener('click', () => {
        this.cc.holes.push(TEMPLATES[b.dataset.tpl].make(this.cc.env));
        this.hi = this.cc.holes.length - 1;
        this.sel = null;
        this.persist();
        this.app.closeModal();
        this.renderHoles();
        this.updateCtx();
        this.fitView();
        this.regen(true);
      }));
    });
  }

  setTool(t) {
    this.tool = t;
    this.root.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    this.root.querySelector('.ed-hint').textContent = HINTS[t];
  }

  // ---------- vue ----------
  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.W = r.width; this.H = r.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    const rot = this.W > this.H * 1.1;
    if (rot !== this.rot) {
      this.rot = rot;
      if (this.view) this.fitView();
    }
  }

  // zone de carte non masquée par l'interface
  freeRect() {
    const base = this.root.getBoundingClientRect();
    const rel = (sel) => { const e = this.root.querySelector(sel); return e ? e.getBoundingClientRect() : null; };
    const info = rel('.ed-info'), hint = rel('.ed-hint'), tools = rel('.ed-tools'), zoom = rel('.ed-zoom');
    let top = info ? info.bottom - base.top + 6 : 60;
    let bottom = this.H - ((hint && hint.height ? hint.top : tools ? tools.top : base.bottom - 90) - base.top) + 4;
    const right = zoom ? base.right - zoom.left + 6 : 56;
    return { x0: 8, y0: top, x1: this.W - right, y1: this.H - bottom };
  }

  fitView() {
    const h = this.hole;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    const add = (x, z, r = 0) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); };
    for (const [x, z] of h.pts) add(x, z, 22);
    const F = this.freeRect();
    const fw = Math.max(80, F.x1 - F.x0), fh = Math.max(80, F.y1 - F.y0);
    const w = Math.max(60, x1 - x0), d = Math.max(60, z1 - z0);
    // largeur du trou (x) et longueur (z) selon l'orientation de l'écran
    const s = this.rot ? Math.min(fw / (d * 1.06), fh / (w * 1.12)) : Math.min(fw / (w * 1.12), fh / (d * 1.06));
    this.view = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, s: clamp(s, 0.25, 12) };
    this.centerOn((x0 + x1) / 2, (z0 + z1) / 2, (F.x0 + F.x1) / 2, (F.y0 + F.y1) / 2);
  }

  // place le point monde (x, z) à la position écran (sx, sy)
  centerOn(x, z, sx, sy) {
    const w = this.toWorld(sx, sy);
    this.view.x += x - w.x;
    this.view.z += z - w.z;
  }

  // décale la carte si l'élément sélectionné est caché par le panneau de réglages
  ensureVisible(x, z) {
    const box = this.root.querySelector('.ed-ctx');
    if (!box || box.classList.contains('hidden')) return;
    const base = this.root.getBoundingClientRect();
    const r = box.getBoundingClientRect();
    const p = this.toScreen(x, z);
    const L = r.left - base.left - 30, R = r.right - base.left + 30, T = r.top - base.top - 30, B = r.bottom - base.top + 30;
    if (p.x < L || p.x > R || p.y < T || p.y > B) return;
    const F = this.freeRect();
    if (r.top - base.top > this.H * 0.35) this.centerOn(x, z, p.x, Math.max(F.y0 + 30, (F.y0 + r.top - base.top) / 2));
    else this.centerOn(x, z, Math.max(F.x0 + 40, (F.x0 + r.left - base.left) / 2), p.y);
    this.draw();
  }

  zoomBy(f, sx = this.W / 2, sy = this.H / 2) {
    const w = this.toWorld(sx, sy);
    this.view.s = clamp(this.view.s * f, 0.25, 14);
    const after = this.toWorld(sx, sy);
    this.view.x += w.x - after.x;
    this.view.z += w.z - after.z;
    this.draw();
  }

  // portrait : départ en bas, green en haut ; paysage : départ à gauche, green à droite
  toScreen(x, z) {
    const v = this.view;
    if (this.rot) return { x: this.W / 2 + (z - v.z) * v.s, y: this.H / 2 - (x - v.x) * v.s };
    return { x: this.W / 2 - (x - v.x) * v.s, y: this.H / 2 - (z - v.z) * v.s };
  }
  toWorld(sx, sy) {
    const v = this.view;
    if (this.rot) return { x: v.x - (sy - this.H / 2) / v.s, z: v.z + (sx - this.W / 2) / v.s };
    return { x: v.x - (sx - this.W / 2) / v.s, z: v.z - (sy - this.H / 2) / v.s };
  }

  // ---------- aperçu (génération rapide) ----------
  regen(now = false) {
    clearTimeout(this.regenT);
    this.root.querySelector('.ed-busy').classList.remove('hidden');
    this.regenT = setTimeout(() => this.doRegen(), now ? 20 : 180);
  }

  doRegen() {
    const h = this.hole;
    const len = holeLength(h);
    if (h.parAuto) h.par = suggestPar(len);
    try {
      this.prev = new Hole(toCourse(this.cc), this.hi, { cell: 2 });
      this.raster = this.makeRaster(this.prev);
    } catch (e) {
      console.error(e);
    }
    this.root.querySelector('.ed-busy').classList.add('hidden');
    this.updateInfo();
    this.draw();
  }

  updateInfo() {
    const h = this.hole;
    const len = holeLength(h);
    this.root.querySelector('.ed-par').innerHTML = `Trou ${this.hi + 1} · <b>Par ${h.par}</b>${h.parAuto ? ' <small>(auto)</small>' : ''} · ${Math.round(len)} m`;
  }

  // image de la carte : 2 pixels par case de la grille, contours lissés par interpolation des distances signées
  makeRaster(H) {
    const { nx, nz, cell, x0, z0 } = H;
    const SS = 2;
    const mx = (nx - 1) * SS + 1, mz = (nz - 1) * SS + 1;
    const cv = document.createElement('canvas');
    cv.width = mx; cv.height = mz;
    const c2 = cv.getContext('2d');
    const img = c2.createImageData(mx, mz);
    const d = img.data;
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const C = H.t.col;
    const P = {
      fair1: hex(C.fair1), fair2: hex(C.fair2), green: hex(C.green1), fringe: hex(C.fringe), rough: hex(C.rough),
      deep: hex(C.deep), sand: hex(C.sand), water: hex(C.waterShallow), deepw: hex(C.waterDeep), tee: hex(C.fair1),
    };
    P.ob = P.deep.map((v) => v * 0.72);
    const ob = H.t.ob;
    const ha = H.pathAt(0).h, sa = Math.sin(ha), ca = Math.cos(ha);
    // ombrage du relief calculé sur la grille puis interpolé
    const Hh = H.H;
    const shadeG = new Float32Array(nx * nz);
    const Lx = 0.42, Ly = 0.78, Lz = 0.46;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const il = i > 0 ? i - 1 : i, ir = i < nx - 1 ? i + 1 : i, jl = j > 0 ? j - 1 : j, jr = j < nz - 1 ? j + 1 : j;
        const gx = (Hh[j * nx + ir] - Hh[j * nx + il]) / ((ir - il) * cell);
        const gz = (Hh[jr * nx + i] - Hh[jl * nx + i]) / ((jr - jl) * cell);
        const l = Math.sqrt(gx * gx + 1 + gz * gz);
        shadeG[j * nx + i] = 0.6 + 0.55 * Math.max(0, (-gx * Lx + Ly - gz * Lz) / l);
      }
    }
    let k00, k10, k01, k11, tx, tz;
    const at = (A) => (A[k00] * (1 - tx) + A[k10] * tx) * (1 - tz) + (A[k01] * (1 - tx) + A[k11] * tx) * tz;
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let j = 0; j < mz; j++) {
      const gj = j / SS, j0 = Math.min(nz - 2, Math.floor(gj));
      tz = gj - j0;
      const z = z0 + gj * cell;
      for (let i = 0; i < mx; i++) {
        const gi = i / SS, i0 = Math.min(nx - 2, Math.floor(gi));
        tx = gi - i0;
        k00 = j0 * nx + i0; k10 = k00 + 1; k01 = k00 + nx; k11 = k01 + 1;
        const x = x0 + gi * cell;
        let c, f = at(shadeG);
        const dW = at(H.dWater);
        if (dW < 0) {
          c = mix(P.water, P.deepw, clamp(-dW / 10, 0, 1));
          f = 1;
        } else if (at(H.dSand) < 0) c = P.sand;
        else {
          const dG = at(H.dGreen);
          if (dG < 0) c = P.green;
          else if (dG < 1.1) c = P.fringe;
          else if (H.teeSDF(x, z) < 0) c = P.tee;
          else if (at(H.dFair) < 0) c = Math.floor((x * sa + z * ca) / 8) % 2 ? P.fair1 : P.fair2;
          else if (at(H.dPath) > ob) c = P.ob;
          else if (at(H.dRough) < 0) c = P.rough;
          else c = P.deep;
        }
        const o = ((mz - 1 - j) * mx + (mx - 1 - i)) * 4;
        d[o] = Math.min(255, c[0] * f); d[o + 1] = Math.min(255, c[1] * f); d[o + 2] = Math.min(255, c[2] * f); d[o + 3] = 255;
      }
    }
    c2.putImageData(img, 0, 0);
    const c2s = cell / SS;
    return { cv, x0, z0, x1: x0 + (mx - 1) * c2s, z1: z0 + (mz - 1) * c2s, cell: c2s };
  }

  // ---------- dessin ----------
  greenPos() {
    const p = this.hole.pts[this.hole.pts.length - 1];
    return { x: p[0], z: p[1] };
  }
  pinPos() {
    const g = this.greenPos();
    const pin = this.hole.green.pin;
    if (pin) return { x: g.x + pin[0], z: g.z + pin[1] };
    if (this.prev && this.prev.pin) return { x: this.prev.pin.x, z: this.prev.pin.z };
    return g;
  }
  creekPos(c, dense) {
    return denseAt(dense, clamp(c.s, 0, dense.len));
  }

  draw() {
    if (!this.ctx || !this.view) return;
    const ctx = this.ctx;
    const h = this.hole;
    const env = envCourse(this.cc.env);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = shadeHex(env.t.col.deep, 0.55);
    ctx.fillRect(0, 0, this.W, this.H);
    const s = this.view.s;
    const R = this.raster;
    if (R) {
      // pixel (u, v) de l'image ↔ monde (x1 + c/2 − u·c, z1 + c/2 − v·c)
      const X = R.x1 + R.cell / 2, Z = R.z1 + R.cell / 2;
      const o = this.toScreen(X, Z), a = this.toScreen(X - R.cell, Z), b = this.toScreen(X, Z - R.cell);
      const d = this.dpr;
      ctx.setTransform(d * (a.x - o.x), d * (a.y - o.y), d * (b.x - o.x), d * (b.y - o.y), d * o.x, d * o.y);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(R.cv, 0, 0);
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }
    // arbres
    if (this.prev) {
      for (const t of this.prev.trees) {
        if (t.invisible) continue;
        const p = this.toScreen(t.x, t.z);
        if (p.x < -20 || p.y < -20 || p.x > this.W + 20 || p.y > this.H + 20) continue;
        const r = Math.max(1.6, t.crx * 0.72 * s);
        ctx.fillStyle = 'rgba(16,58,26,0.8)';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
        if (r > 4) { ctx.fillStyle = 'rgba(70,130,60,0.55)'; ctx.beginPath(); ctx.arc(p.x - r * 0.25, p.y - r * 0.25, r * 0.55, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    const dense = splineDense(h.pts, 3);
    // contours en direct pendant un déplacement
    if (this.drag && this.drag.moved && this.drag.hit) {
      const hit = this.drag.hit;
      if (hit.type === 'bunker') this.ellipse(h.bunkers[hit.i], 'rgba(255,240,200,0.9)', 'rgba(238,220,170,0.55)');
      if (hit.type === 'water') this.ellipse(h.waters[hit.i], 'rgba(150,220,255,0.95)', 'rgba(60,150,200,0.5)');
    }
    // tracé
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    dense.pts.forEach((p, i) => { const q = this.toScreen(p.x, p.z); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
    ctx.stroke();
    ctx.setLineDash([]);
    // repères de distance
    ctx.font = '700 11px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let d = 50; d < dense.len - 15; d += 50) {
      const p = this.toScreen(denseAt(dense, d).x, denseAt(dense, d).z);
      ctx.fillStyle = d % 100 ? 'rgba(255,255,255,0.75)' : '#ffd54a';
      ctx.beginPath(); ctx.arc(p.x, p.y, d % 100 ? 2.5 : 4, 0, Math.PI * 2); ctx.fill();
      if (d % 100 === 0) {
        const lx = this.rot ? p.x : p.x + 18, ly = this.rot ? p.y + 17 : p.y + 4;
        ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3;
        ctx.strokeText(d + ' m', lx, ly); ctx.fillText(d + ' m', lx, ly);
      }
    }
    // poignées
    const sel = this.sel;
    const isSel = (type, i = 0) => sel && sel.type === type && (sel.i ?? 0) === i;
    h.bunkers.forEach((b, i) => this.knob(b.x, b.z, 7, '#f1e3b5', '#7a6431', isSel('bunker', i)));
    h.waters.forEach((w, i) => this.knob(w.x, w.z, 8, '#5ec8f2', '#0e4f73', isSel('water', i)));
    (h.creeks || []).forEach((c, i) => { const p = this.creekPos(c, dense); this.knob(p.x, p.z, 8, '#3aa0d8', '#fff', isSel('creek', i), '〰'); });
    (h.trees.manual || []).forEach((t, i) => this.knob(t.x, t.z, 6, '#2f7d32', '#fff', isSel('tree', i)));
    for (let i = 1; i < h.pts.length - 1; i++) this.knob(h.pts[i][0], h.pts[i][1], 9, '#ffffff', '#1d3a2a', isSel('pt', i));
    this.knob(h.pts[0][0], h.pts[0][1], 13, '#2f6bff', '#fff', isSel('tee'), 'D');
    const g = this.greenPos();
    this.knob(g.x, g.z, 13, '#2fbf71', '#fff', isSel('green'), '⚑');
    const pin = this.pinPos();
    this.knob(pin.x, pin.z, 6, '#e53935', '#fff', isSel('pin'));
    // longueur du trou
    const gs = this.toScreen(g.x, g.z);
    ctx.font = '900 13px ui-rounded, system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 3.5;
    const txt = `${Math.round(dense.len)} m`;
    ctx.strokeText(txt, gs.x, gs.y - 22);
    ctx.fillText(txt, gs.x, gs.y - 22);
  }

  ellipse(o, stroke, fill) {
    const ctx = this.ctx;
    const p = this.toScreen(o.x, o.z);
    ctx.save();
    ctx.translate(p.x, p.y);
    // axe principal = direction (sin rot, cos rot) dans le monde
    const q = this.toScreen(o.x + Math.sin(o.rot || 0), o.z + Math.cos(o.rot || 0));
    ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(2, o.a * this.view.s), Math.max(2, o.b * this.view.s), 0, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke();
    ctx.restore();
  }

  knob(x, z, r, fill, stroke, selected, label) {
    const ctx = this.ctx;
    const p = this.toScreen(x, z);
    if (selected) {
      ctx.fillStyle = 'rgba(255,213,74,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 9, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (label) {
      ctx.fillStyle = '#fff';
      ctx.font = `900 ${Math.round(r * 1.15)}px ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x, p.y + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }

  // ---------- sélection / tests de contact ----------
  hitTest(sx, sy) {
    const h = this.hole;
    const best = { d: 1e9, hit: null };
    const test = (type, i, x, z, rad) => {
      const p = this.toScreen(x, z);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < rad && d < best.d) { best.d = d; best.hit = { type, i }; }
    };
    const pin = this.pinPos();
    test('pin', 0, pin.x, pin.z, 16);
    test('tee', 0, h.pts[0][0], h.pts[0][1], 26);
    const g = this.greenPos();
    test('green', 0, g.x, g.z, 26);
    for (let i = 1; i < h.pts.length - 1; i++) test('pt', i, h.pts[i][0], h.pts[i][1], 24);
    const dense = splineDense(h.pts, 3);
    (h.creeks || []).forEach((c, i) => { const p = this.creekPos(c, dense); test('creek', i, p.x, p.z, 22); });
    h.bunkers.forEach((b, i) => test('bunker', i, b.x, b.z, 22));
    h.waters.forEach((w, i) => test('water', i, w.x, w.z, 24));
    (h.trees.manual || []).forEach((t, i) => test('tree', i, t.x, t.z, 18));
    if (best.hit) return best.hit;
    // à l'intérieur d'un bunker / plan d'eau
    const w = this.toWorld(sx, sy);
    const inside = (o) => {
      const dx = w.x - o.x, dz = w.z - o.z;
      const sr = Math.sin(o.rot || 0), cr = Math.cos(o.rot || 0);
      const u = (dx * sr + dz * cr) / o.a, v = (dx * cr - dz * sr) / o.b;
      return u * u + v * v < 1;
    };
    for (let i = h.bunkers.length - 1; i >= 0; i--) if (inside(h.bunkers[i])) return { type: 'bunker', i };
    for (let i = h.waters.length - 1; i >= 0; i--) if (inside(h.waters[i])) return { type: 'water', i };
    return null;
  }

  onDown(e) {
    this.app.sound.unlock();
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.drag = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: this.view.s, w: this.toWorld(mid.x, mid.y) };
      return;
    }
    if (this.pointers.size > 2) return;
    const hit = this.tool === 'erase' ? null : this.hitTest(e.offsetX, e.offsetY);
    this.drag = { kind: hit ? 'obj' : 'pan', hit, x0: e.offsetX, y0: e.offsetY, w0: this.toWorld(e.offsetX, e.offsetY), moved: false };
  }

  onMove(e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    const D = this.drag;
    if (!D) return;
    if (D.kind === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.view.s = clamp(D.s0 * (d / D.d0), 0.25, 14);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const now = this.toWorld(mid.x, mid.y);
      this.view.x += D.w.x - now.x;
      this.view.z += D.w.z - now.z;
      this.draw();
      return;
    }
    const dx = e.offsetX - D.x0, dy = e.offsetY - D.y0;
    if (!D.moved && Math.hypot(dx, dy) < 6) return;
    if (!D.moved) {
      D.moved = true;
      if (D.kind === 'obj') { this.pushUndo(); this.sel = D.hit; this.ctxOpen = false; this.updateCtx(); }
    }
    if (D.kind === 'pan') {
      this.centerOn(D.w0.x, D.w0.z, e.offsetX, e.offsetY);
    } else if (D.kind === 'obj') {
      this.moveObj(D.hit, this.toWorld(e.offsetX, e.offsetY));
    }
    this.draw();
  }

  onUp(e, cancel = false) {
    this.pointers.delete(e.pointerId);
    const D = this.drag;
    if (!D) return;
    if (D.kind === 'pinch') { if (this.pointers.size === 0) this.drag = null; return; }
    if (this.pointers.size > 0) return;
    this.drag = null;
    if (cancel) { this.draw(); return; }
    if (D.kind === 'obj') {
      if (D.moved) {
        if (D.hit.type === 'tee') this.normalize(this.hole, true);
        this.commit();
      } else {
        this.sel = D.hit;
        this.ctxOpen = true;
        this.updateCtx();
        this.draw();
      }
    } else if (D.kind === 'pan' && !D.moved) {
      this.tapAction(e.offsetX, e.offsetY);
    }
  }

  // ---------- modifications ----------
  pushUndo() {
    this.undo.push({ hi: this.hi, data: JSON.stringify(this.hole) });
    if (this.undo.length > 40) this.undo.shift();
  }

  doUndo() {
    const u = this.undo.pop();
    if (!u) { this.app.toast('Rien à annuler'); return; }
    if (u.hi < this.cc.holes.length) {
      this.cc.holes[u.hi] = JSON.parse(u.data);
      this.hi = u.hi;
    }
    this.sel = null;
    this.renderHoles();
    this.updateCtx();
    this.commit();
  }

  commit() {
    this.persist();
    this.updateInfo();
    this.regen();
    this.draw();
  }

  // ramène le départ en (0, 0) en déplaçant tout le reste (la vue suit)
  normalize(h, moveView) {
    const [dx, dz] = h.pts[0];
    if (!dx && !dz) return;
    h.pts = h.pts.map(([x, z]) => [x - dx, z - dz]);
    for (const b of h.bunkers) { b.x -= dx; b.z -= dz; }
    for (const w of h.waters) { w.x -= dx; w.z -= dz; }
    for (const t of h.trees.manual || []) { t.x -= dx; t.z -= dz; }
    if (moveView && this.view) { this.view.x -= dx; this.view.z -= dz; }
  }

  lenOk(pts) {
    const L = splineDense(pts, 3).len;
    return L >= MIN_LEN && L <= MAX_LEN;
  }

  moveObj(hit, w) {
    const h = this.hole;
    w = { x: clamp(w.x, -340, 340), z: clamp(w.z, -150, 740) };
    switch (hit.type) {
      case 'tee':
      case 'pt':
      case 'green': {
        const i = hit.type === 'tee' ? 0 : hit.type === 'green' ? h.pts.length - 1 : hit.i;
        const old = h.pts[i];
        const np = h.pts.map((p) => p.slice());
        np[i] = [w.x, w.z];
        if (!this.lenOk(np)) return;
        if (hit.type === 'green') {
          // les bunkers du green suivent le green
          const ddx = w.x - old[0], ddz = w.z - old[1];
          const r = h.green.r + 18;
          for (const b of h.bunkers) if (Math.hypot(b.x - old[0], b.z - old[1]) < r) { b.x += ddx; b.z += ddz; }
        }
        h.pts = np;
        break;
      }
      case 'pin': {
        const g = this.greenPos();
        let ox = w.x - g.x, oz = w.z - g.z;
        const lim = Math.max(1, h.green.r * (1 - 0.32 * h.green.ov) * 0.78 - 1.2);
        const l = Math.hypot(ox, oz);
        if (l > lim) { ox *= lim / l; oz *= lim / l; }
        h.green.pin = [ox, oz];
        break;
      }
      case 'bunker': {
        const b = h.bunkers[hit.i];
        Object.assign(b, this.keepAway(w, Math.max(b.a, b.b) * 0.55 + 1.2, Math.max(b.a, b.b) + 6));
        break;
      }
      case 'water': {
        const o = h.waters[hit.i];
        Object.assign(o, this.keepAway(w, Math.max(o.a, o.b) * 0.55 + 4, Math.max(o.a, o.b) * 0.6 + 12));
        break;
      }
      case 'tree': {
        Object.assign(h.trees.manual[hit.i], this.keepAway(w, 2.5, 8));
        break;
      }
      case 'creek': {
        h.creeks[hit.i].s = clamp(this.projectS(w), 30, holeLength(h) - 25);
        break;
      }
    }
  }

  // éloigne un objet du green et du départ
  keepAway(w, fromGreen, fromTee) {
    const g = this.greenPos();
    const h = this.hole;
    let { x, z } = w;
    const gr = h.green.r + fromGreen;
    let dx = x - g.x, dz = z - g.z, d = Math.hypot(dx, dz);
    if (d < gr) { if (d < 0.01) { dx = 1; dz = 0; d = 1; } x = g.x + (dx / d) * gr; z = g.z + (dz / d) * gr; }
    dx = x - h.pts[0][0]; dz = z - h.pts[0][1]; d = Math.hypot(dx, dz);
    if (d < fromTee) { if (d < 0.01) { dx = 0; dz = 1; d = 1; } x = h.pts[0][0] + (dx / d) * fromTee; z = h.pts[0][1] + (dz / d) * fromTee; }
    return { x, z };
  }

  projectS(w) {
    const dense = splineDense(this.hole.pts, 2);
    let best = 0, bd = 1e9;
    dense.pts.forEach((p, i) => {
      const d = (p.x - w.x) ** 2 + (p.z - w.z) ** 2;
      if (d < bd) { bd = d; best = dense.cum[i]; }
    });
    return best;
  }

  headingAt(w) {
    const dense = splineDense(this.hole.pts, 2);
    const s = this.projectS(w);
    const a = denseAt(dense, Math.max(0, s - 3)), b = denseAt(dense, Math.min(dense.len, s + 3));
    return Math.atan2(b.x - a.x, b.z - a.z);
  }

  tapAction(sx, sy) {
    const h = this.hole;
    const w = this.toWorld(sx, sy);
    const hit = this.hitTest(sx, sy);
    if (this.tool === 'erase') {
      if (!hit) { this.app.toast('Touchez un élément à supprimer'); return; }
      this.removeObj(hit);
      return;
    }
    if (hit) { this.sel = hit; this.ctxOpen = true; this.updateCtx(); this.draw(); return; }
    const env = this.cc.env;
    switch (this.tool) {
      case 'select':
        this.sel = null;
        this.updateCtx();
        this.draw();
        return;
      case 'path': {
        if (h.pts.length >= 10) { this.app.toast('10 points maximum'); return; }
        // insère le point dans le segment le plus proche
        let bi = 1, bd = 1e9;
        for (let i = 0; i < h.pts.length - 1; i++) {
          const [ax, az] = h.pts[i], [bx, bz] = h.pts[i + 1];
          const vx = bx - ax, vz = bz - az;
          const t = clamp(((w.x - ax) * vx + (w.z - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
          const d = Math.hypot(ax + vx * t - w.x, az + vz * t - w.z);
          if (d < bd) { bd = d; bi = i + 1; }
        }
        const np = h.pts.map((p) => p.slice());
        np.splice(bi, 0, [w.x, w.z]);
        if (!this.lenOk(np)) { this.app.toast('Trou trop long (640 m max)'); return; }
        this.pushUndo();
        h.pts = np;
        this.sel = { type: 'pt', i: bi };
        break;
      }
      case 'bunker': {
        if (h.bunkers.length >= 30) { this.app.toast('30 bunkers maximum'); return; }
        const pot = env === 'links';
        const b = { x: w.x, z: w.z, a: pot ? 2.6 : 6, b: pot ? 2.3 : 3.6, rot: 0, depth: pot ? 1.4 : 0.85 };
        const g = this.greenPos();
        const dg = Math.hypot(w.x - g.x, w.z - g.z);
        b.rot = dg < h.green.r + 20 ? Math.atan2(w.x - g.x, w.z - g.z) + Math.PI / 2 : this.headingAt(w);
        Object.assign(b, this.keepAway(w, Math.max(b.a, b.b) * 0.55 + 1.2, Math.max(b.a, b.b) + 6));
        this.pushUndo();
        h.bunkers.push(b);
        this.sel = { type: 'bunker', i: h.bunkers.length - 1 };
        break;
      }
      case 'water': {
        if (h.waters.length >= 10) { this.app.toast('10 plans d\u2019eau maximum'); return; }
        const o = { x: w.x, z: w.z, a: 22, b: 13, rot: this.headingAt(w) };
        Object.assign(o, this.keepAway(w, Math.max(o.a, o.b) * 0.55 + 4, Math.max(o.a, o.b) * 0.6 + 12));
        this.pushUndo();
        h.waters.push(o);
        this.sel = { type: 'water', i: h.waters.length - 1 };
        break;
      }
      case 'tree': {
        const m = h.trees.manual || (h.trees.manual = []);
        if (m.length >= 250) { this.app.toast('250 arbres maximum'); return; }
        this.pushUndo();
        m.push(this.keepAway(w, 2.5, 8));
        this.sel = { type: 'tree', i: m.length - 1 };
        break;
      }
      case 'creek': {
        const cr = h.creeks || (h.creeks = []);
        if (cr.length >= 3) { this.app.toast('3 ruisseaux maximum'); return; }
        const s = this.projectS(w);
        const L = holeLength(h);
        if (s < 30 || s > L - 25) { this.app.toast('Trop près du départ ou du green'); return; }
        this.pushUndo();
        cr.push({ s });
        this.sel = { type: 'creek', i: cr.length - 1 };
        break;
      }
      default: return;
    }
    this.app.sound.play('tick');
    this.ctxOpen = false;
    this.updateCtx();
    this.commit();
  }

  removeObj(hit) {
    const h = this.hole;
    if (hit.type === 'tee' || hit.type === 'green') { this.app.toast('Le départ et le green ne peuvent pas être supprimés'); return; }
    this.pushUndo();
    if (hit.type === 'pt') h.pts.splice(hit.i, 1);
    else if (hit.type === 'pin') h.green.pin = null;
    else if (hit.type === 'bunker') h.bunkers.splice(hit.i, 1);
    else if (hit.type === 'water') h.waters.splice(hit.i, 1);
    else if (hit.type === 'tree') h.trees.manual.splice(hit.i, 1);
    else if (hit.type === 'creek') h.creeks.splice(hit.i, 1);
    if (!this.lenOk(h.pts)) { this.doUndo(); this.app.toast('Le trou deviendrait trop court'); return; }
    this.sel = null;
    this.app.sound.play('tick');
    this.updateCtx();
    this.commit();
  }

  // ---------- panneau contextuel ----------
  slider(label, min, max, step, value, fmt, onInput) {
    return { label, min, max, step, value, fmt, onInput };
  }

  updateCtx() {
    const box = this.root.querySelector('.ed-ctx');
    const sel = this.sel;
    if (!sel || !this.ctxOpen) { box.classList.add('hidden'); box.innerHTML = ''; this.ctxFor = null; return; }
    const h = this.hole;
    let title = '', sliders = [], buttons = [];
    const del = { label: '🗑 Supprimer', fn: () => this.removeObj(sel) };
    switch (sel.type) {
      case 'tee':
        title = '🏁 Départ';
        sliders.push(this.slider('Hauteur du départ', -10, 30, 0.5, h.elevTee, (v) => `${v > 0 ? '+' : ''}${v} m`, (v) => { h.elevTee = v; }));
        break;
      case 'green': {
        const g = h.green;
        title = '⛳ Green';
        sliders.push(this.slider('Taille', 9, 20, 0.5, g.r, (v) => `${v} m`, (v) => { g.r = v; }));
        sliders.push(this.slider('Forme', 0, 1, 0.05, g.ov, (v) => (v < 0.3 ? 'rond' : v < 0.7 ? 'ovale' : 'allongé'), (v) => { g.ov = v; }));
        sliders.push(this.slider('Ondulations', 0, 2, 0.1, g.und, (v) => (v < 0.4 ? 'plat' : v < 1.2 ? 'normal' : 'piégeux'), (v) => { g.und = v; }));
        sliders.push(this.slider('Orientation', -90, 90, 5, deg(g.rot || 0), (v) => `${v}°`, (v) => { g.rot = (v * Math.PI) / 180; }));
        sliders.push(this.slider('Hauteur du green', -10, 20, 0.5, h.elevGreen, (v) => `${v > 0 ? '+' : ''}${v} m`, (v) => { h.elevGreen = v; }));
        buttons.push({ label: h.island ? '🏝️ Green en île : oui' : '🏝️ Green en île : non', fn: () => { this.pushUndo(); h.island = !h.island; this.updateCtx(); this.commit(); } });
        buttons.push({ label: '🏖️ Bunkers auto', fn: () => this.autoBunkers() });
        break;
      }
      case 'pin':
        title = '🚩 Drapeau';
        buttons.push({ label: '🎲 Position auto', fn: () => { this.pushUndo(); h.green.pin = null; this.commit(); } });
        break;
      case 'pt':
        title = '📍 Point de passage';
        buttons.push(del);
        break;
      case 'bunker': {
        const b = h.bunkers[sel.i];
        if (!b) return this.clearSel();
        title = '🏖️ Bunker';
        const size = Math.max(b.a, b.b), ratio = Math.min(b.a, b.b) / size;
        sliders.push(this.slider('Taille', 2, 22, 0.5, size, (v) => `${v} m`, (v) => { const r = Math.min(b.a, b.b) / Math.max(b.a, b.b); b.a = v; b.b = v * r; }));
        sliders.push(this.slider('Allongement', 0.3, 1, 0.05, ratio, (v) => (v > 0.85 ? 'rond' : v > 0.55 ? 'ovale' : 'long'), (v) => { const sz = Math.max(b.a, b.b); b.a = sz; b.b = sz * v; }));
        sliders.push(this.slider('Orientation', -180, 180, 5, deg(b.rot || 0), (v) => `${v}°`, (v) => { b.rot = (v * Math.PI) / 180; }));
        sliders.push(this.slider('Profondeur', 0.3, 1.6, 0.05, b.depth ?? 0.8, (v) => `${v.toFixed(2)} m`, (v) => { b.depth = v; }));
        buttons.push(del);
        break;
      }
      case 'water': {
        const o = h.waters[sel.i];
        if (!o) return this.clearSel();
        title = '💧 Plan d\u2019eau';
        const size = Math.max(o.a, o.b), ratio = Math.min(o.a, o.b) / size;
        sliders.push(this.slider('Taille', 8, 90, 1, size, (v) => `${v} m`, (v) => { const r = Math.min(o.a, o.b) / Math.max(o.a, o.b); o.a = v; o.b = v * r; }));
        sliders.push(this.slider('Allongement', 0.25, 1, 0.05, ratio, (v) => (v > 0.85 ? 'rond' : v > 0.5 ? 'ovale' : 'long'), (v) => { const sz = Math.max(o.a, o.b); o.a = sz; o.b = sz * v; }));
        sliders.push(this.slider('Orientation', -180, 180, 5, deg(o.rot || 0), (v) => `${v}°`, (v) => { o.rot = (v * Math.PI) / 180; }));
        buttons.push(del);
        break;
      }
      case 'tree':
        title = '🌳 Arbre';
        buttons.push(del);
        break;
      case 'creek':
        title = '〰️ Ruisseau';
        buttons.push(del);
        break;
    }
    box.classList.remove('hidden');
    box.innerHTML = `<div class="ctx-head"><b>${title}</b><button class="ctx-x" aria-label="Fermer">✕</button></div>
      <div class="ctx-body">${sliders.map((s, k) => `<label class="sl"><span>${s.label}</span><input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}" data-k="${k}"><em>${s.fmt(+(+s.value).toFixed(2))}</em></label>`).join('')}
      ${buttons.length ? `<div class="row ctx-btns">${buttons.map((b, k) => `<button class="btn small" data-b="${k}">${b.label}</button>`).join('')}</div>` : ''}</div>`;
    box.querySelector('.ctx-x').addEventListener('click', () => this.clearSel());
    box.querySelectorAll('input[type=range]').forEach((inp) => {
      const s = sliders[+inp.dataset.k];
      let pushed = false;
      inp.addEventListener('input', () => {
        if (!pushed) { this.pushUndo(); pushed = true; }
        const v = +inp.value;
        s.onInput(v);
        inp.nextElementSibling.textContent = s.fmt(v);
        this.draw();
        this.regen();
      });
      inp.addEventListener('change', () => { pushed = false; this.persist(); this.updateInfo(); });
    });
    box.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => { this.app.sound.play('tick'); buttons[+b.dataset.b].fn(); }));
    if (this.ctxFor !== sel.type + ':' + (sel.i ?? 0)) {
      this.ctxFor = sel.type + ':' + (sel.i ?? 0);
      const P = this.selPos(sel);
      if (P) this.ensureVisible(P.x, P.z);
    }
  }

  selPos(sel) {
    const h = this.hole;
    switch (sel.type) {
      case 'tee': return { x: h.pts[0][0], z: h.pts[0][1] };
      case 'green': return this.greenPos();
      case 'pin': return this.pinPos();
      case 'pt': return h.pts[sel.i] ? { x: h.pts[sel.i][0], z: h.pts[sel.i][1] } : null;
      case 'bunker': return h.bunkers[sel.i] || null;
      case 'water': return h.waters[sel.i] || null;
      case 'tree': return (h.trees.manual || [])[sel.i] || null;
      case 'creek': { const c = (h.creeks || [])[sel.i]; return c ? this.creekPos(c, splineDense(h.pts, 3)) : null; }
      default: return null;
    }
  }

  clearSel() {
    this.sel = null;
    this.updateCtx();
    this.draw();
  }

  autoBunkers() {
    const h = this.hole;
    const g = this.greenPos();
    const dense = splineDense(h.pts, 2);
    const a = denseAt(dense, Math.max(0, dense.len - 8));
    const app = Math.atan2(g.x - a.x, g.z - a.z);
    this.pushUndo();
    // retire les bunkers existants autour du green puis en place 2 ou 3
    h.bunkers = h.bunkers.filter((b) => Math.hypot(b.x - g.x, b.z - g.z) > h.green.r + 18);
    const pot = this.cc.env === 'links';
    const angles = [Math.PI + 0.8, Math.PI - 0.8, Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2];
    const n = 2 + (Math.random() < 0.6 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const ang = app + angles[k] + (Math.random() - 0.5) * 0.3;
      const ra = pot ? 2.6 : 5 + Math.random() * 2.5, rb = pot ? 2.3 : 3 + Math.random() * 0.8;
      const r = h.green.r + rb + 2.5;
      h.bunkers.push({ x: g.x + Math.sin(ang) * r, z: g.z + Math.cos(ang) * r, a: ra, b: rb, rot: ang + Math.PI / 2, depth: pot ? 1.4 : 0.85 });
    }
    this.commit();
  }

  // ---------- réglages du trou ----------
  holeDialog() {
    const h = this.hole;
    const L = Math.round(holeLength(h));
    const t = h.trees;
    const seg = (name, opts, cur) => `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const sl = (key, label, min, max, step, val, fmt) => `<label class="sl"><span>${label}</span><input type="range" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${val}"><em>${fmt(val)}</em></label>`;
    const fmts = {
      fw: (v) => (v < 8 ? 'sans fairway' : `${v} m`),
      fwStart: (v) => `à ${v} m`,
      hills: (v) => (v < 0.3 ? 'plat' : v < 1.2 ? 'normal' : v < 1.8 ? 'vallonné' : 'montagneux'),
      density: (v) => (v < 0.1 ? 'aucun' : v < 0.7 ? 'clairsemés' : v < 1.4 ? 'normal' : 'forêt dense'),
      clear: (v) => `${v} m`,
    };
    this.app.modal(`<h3>⚙️ Trou ${this.hi + 1} — ${L} m</h3>
      <div class="label">Par</div>${seg('par', [['auto', 'Auto'], [3, '3'], [4, '4'], [5, '5']], h.parAuto ? 'auto' : h.par)}
      <div class="label">Fairway</div>
      ${sl('fw', 'Largeur', 0, 55, 1, h.fw, fmts.fw)}
      ${sl('fwStart', 'Début', 0, Math.max(0, Math.min(260, L - 40)), 5, Math.round(Math.min(h.fwStart, Math.max(0, L - 40))), fmts.fwStart)}
      <div class="label">Terrain</div>
      ${sl('hills', 'Relief', 0, 2.5, 0.1, h.hills, fmts.hills)}
      <div class="label">Arbres</div>
      ${sl('density', 'Densité', 0, 2.5, 0.1, t.density, fmts.density)}
      ${sl('clear', 'Écart au fairway', 3, 30, 1, t.clear, fmts.clear)}
      <button class="btn small" data-shuffle style="margin-top:6px">🎲 Redistribuer les arbres</button>
      <div class="actions">
        <button class="btn small" data-dup ${this.cc.holes.length >= MAX_HOLES ? 'disabled' : ''}>📋 Dupliquer</button>
        <button class="btn small" data-delhole ${this.cc.holes.length <= 1 ? 'disabled' : ''}>🗑 Supprimer le trou</button>
        <button class="btn primary" data-close>OK</button>
      </div>`, (root) => {
      const pushOnce = (() => { let done = false; return () => { if (!done) { this.pushUndo(); done = true; } }; })();
      root.querySelectorAll('[data-seg="par"] button').forEach((b) => b.addEventListener('click', () => {
        pushOnce();
        root.querySelectorAll('[data-seg="par"] button').forEach((x) => x.classList.toggle('on', x === b));
        if (b.dataset.v === 'auto') { h.parAuto = true; h.par = suggestPar(holeLength(h)); } else { h.parAuto = false; h.par = +b.dataset.v; }
        this.commit();
      }));
      root.querySelectorAll('input[data-key]').forEach((inp) => inp.addEventListener('input', () => {
        pushOnce();
        const k = inp.dataset.key, v = +inp.value;
        if (k === 'density' || k === 'clear') t[k] = v; else h[k] = v;
        inp.nextElementSibling.textContent = fmts[k](v);
        this.regen();
        this.persist();
      }));
      root.querySelector('[data-shuffle]').addEventListener('click', () => { pushOnce(); t.seed = newSeed(); this.commit(); this.app.sound.play('tick'); });
      root.querySelector('[data-dup]').addEventListener('click', () => {
        const copy = JSON.parse(JSON.stringify(h));
        copy.seed = newSeed();
        this.cc.holes.splice(this.hi + 1, 0, copy);
        this.hi++;
        this.app.closeModal();
        this.renderHoles();
        this.commit();
      });
      root.querySelector('[data-delhole]').addEventListener('click', () => {
        this.app.confirm(`Supprimer le trou ${this.hi + 1} ?`, 'Supprimer', () => {
          this.cc.holes.splice(this.hi, 1);
          this.hi = Math.max(0, this.hi - 1);
          this.sel = null;
          this.undo = [];
          this.renderHoles();
          this.updateCtx();
          this.fitView();
          this.commit();
        });
      });
    });
  }

  // ---------- réglages du parcours ----------
  courseDialog() {
    const cc = this.cc;
    const envs = COURSES.map((c) => `<button class="env ${c.id === cc.env ? 'on' : ''}" data-env="${c.id}" style="background:linear-gradient(160deg, ${c.t.sky.zenith}, ${c.t.col.fair1})"><span>${EMOJI[c.id]}</span>${esc(c.name)}</button>`).join('');
    this.app.modal(`<h3>Parcours</h3>
      <div class="label">Nom</div><input class="ed-input" id="ed-name" maxlength="28" value="${esc(cc.name)}">
      <div class="label">Décor</div><div class="envs">${envs}</div>
      <div class="label">Vent</div><div class="seg" data-seg="wind">${Object.entries(WIND).map(([k, l]) => `<button data-v="${k}" class="${cc.wind === k ? 'on' : ''}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div>
      <div class="actions">
        <button class="btn small" data-share>📤 Partager</button>
        <button class="btn small" data-help>❓ Aide</button>
        <button class="btn primary" data-close>OK</button>
      </div>`, (root) => {
      const name = root.querySelector('#ed-name');
      name.addEventListener('input', () => {
        cc.name = name.value.trim().slice(0, 28) || 'Mon parcours';
        this.root.querySelector('[data-course]').textContent = cc.name + ' ✎';
        this.persist();
      });
      root.querySelectorAll('[data-env]').forEach((b) => b.addEventListener('click', () => {
        cc.env = b.dataset.env;
        root.querySelectorAll('[data-env]').forEach((x) => x.classList.toggle('on', x === b));
        this.persist();
        this.regen(true);
      }));
      root.querySelectorAll('[data-seg="wind"] button').forEach((b) => b.addEventListener('click', () => {
        cc.wind = b.dataset.v;
        root.querySelectorAll('[data-seg="wind"] button').forEach((x) => x.classList.toggle('on', x === b));
        this.persist();
      }));
      root.querySelector('[data-share]').addEventListener('click', () => this.share(cc));
      root.querySelector('[data-help]').addEventListener('click', () => this.help());
    });
  }
}

function shadeHex(h, f) {
  const r = Math.round(parseInt(h.slice(1, 3), 16) * f), g = Math.round(parseInt(h.slice(3, 5), 16) * f), b = Math.round(parseInt(h.slice(5, 7), 16) * f);
  return `rgb(${r},${g},${b})`;
}
