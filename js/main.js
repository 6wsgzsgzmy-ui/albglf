// Albatros Golf — point d'entrée : boucle de rendu, navigation, modes Partie rapide / Carrière / Défis.
import { Renderer3D } from './render/scene.js';
import { HoleView } from './render/holeview.js';
import { CameraDirector } from './render/camera.js';
import { Hole } from './game/holegen.js';
import { COURSES, courseById } from './game/courses.js';
import { Game } from './game/game.js';
import { Hud } from './ui/hud.js';
import { Menus, esc, EMOJI } from './ui/menus.js';
import { Sound } from './ui/audio.js';
import { loadSave, writeSave, resetSave } from './game/save.js';
import { PRO_EQUIP } from './game/clubs.js';
import { TOURNAMENTS, SHARES, newTournament, advanceRivals, leaderboard, holeBonus, isUnlocked } from './game/career.js';
import { CHALLENGES, evaluate, groupUnlocked } from './game/challenges.js';
import { Editor } from './ui/editor.js';
import { toCourse, decodeCourse, coursePar, courseSig } from './game/custom.js';

const euro = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';

class App {
  constructor() {
    this.qs = new URLSearchParams(location.search);
    this.testMode = this.qs.has('test');
    this.save = loadSave();
    this.sound = new Sound();
    this.sound.setEnabled(this.save.settings.sound);
    this.canvas = document.getElementById('gl');
    // perte du contexte WebGL (app mise en arrière-plan longtemps) : on recharge proprement
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.canvas.addEventListener('webglcontextrestored', () => location.reload());
    this.r3d = new Renderer3D(this.canvas, this.save.settings.quality);
    this.hud = new Hud(this);
    this.menus = new Menus(this);
    this.game = new Game(this);
    this.editor = new Editor(this);
    this.overlay = document.getElementById('overlay');
    this.returnTo = () => this.menus.title();
    this.playing = false;
    this.standalone = !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches));
    this.offlineReady = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
    this.last = performance.now();
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.onResize(), 250));
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    for (const ev of ['pointerdown', 'touchend', 'click']) document.addEventListener(ev, () => this.sound.unlock(), { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.sound.ctx) return;
      if (document.hidden) this.sound.ctx.suspend(); else this.sound.ctx.resume();
    });
    this.hud.show(false);
    this.startBackground();
    this.menus.title();
    this.registerSW();
    this.checkHashImport();
    window.addEventListener('hashchange', () => this.checkHashImport());
    if (this.testMode) {
      window.__step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) this.update(dt); };
      window.__render = () => this.r3d.render(0);
      this.update(0.016);
      this.r3d.render(0.016);
      this.bootDone();
    } else {
      const loop = (t) => {
        const dt = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000));
        this.last = t;
        if (!this.editorOpen) {
          this.update(dt);
          this.r3d.render(dt);
          this.r3d.adapt(dt);
        }
        if (!this.booted) this.bootDone();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
    window.__golf = this;
  }

  bootDone() {
    this.booted = true;
    const b = document.getElementById('boot');
    if (b) { b.classList.add('done'); setTimeout(() => b.remove(), 700); }
    window.__ready = true;
  }

  onResize() {
    this.r3d.resize();
    this.hud.sizeMinimap();
  }

  registerSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:' || this.testMode) return;
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      if (reg.active) this.offlineReady = true;
      navigator.serviceWorker.addEventListener('controllerchange', () => { this.offlineReady = true; });
    }).catch(() => {});
  }

  persist() { writeSave(this.save); }

  // l'éditeur couvre tout l'écran : la 3D est mise en pause tant qu'il est ouvert
  setEditorMode(on) {
    this.editorOpen = on;
    if (on) this.hud.show(false);
    else if (!this.playing) this.startBackground();
  }

  toast(msg, ms = 1800) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('on'), ms);
  }

  // lien de partage ouvert : propose d'importer le parcours
  async checkHashImport() {
    if (!location.hash.includes('parcours=')) return;
    const hash = location.hash;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* */ }
    try {
      const cc = await decodeCourse(hash);
      this.modal(`<h3>📥 Parcours partagé</h3>
        <div class="desc" style="text-align:center">« ${esc(cc.name)} » — ${cc.holes.length} trou${cc.holes.length > 1 ? 's' : ''}, par ${coursePar(cc)}</div>
        <div class="actions"><button class="btn" data-close>Ignorer</button><button class="btn primary" data-ok>Importer</button></div>`, (root) => {
        root.querySelector('[data-ok]').addEventListener('click', () => {
          this.editor.addImported(cc);
          this.closeModal();
          this.toast(`Parcours « ${cc.name} » importé`);
          this.editor.list();
        });
      });
    } catch (e) {
      this.toast('Lien de parcours invalide');
    }
  }

  applySettings() {
    const st = this.save.settings;
    this.sound.setEnabled(st.sound);
    if (this.r3d.qualityName !== st.quality) this.r3d.setQuality(st.quality);
    this.game.golfer.mats.shirt.color.set(st.shirt);
    if (this.playing && this.game.state === 'aim') { this.game.refreshPreview(); this.game.pushHud(); }
    this.persist();
  }

  resetProgress() {
    const settings = this.save.settings;
    this.save = resetSave();
    this.save.settings = settings;
    this.persist();
  }

  // ---------- décor animé des menus ----------
  startBackground() {
    if (this.bg) return;
    const course = COURSES[Math.floor(Math.random() * COURSES.length)];
    const hole = new Hole(course, Math.floor(Math.random() * course.holes.length));
    this.r3d.setTheme(course.t);
    const view = new HoleView(this.r3d, hole, this.r3d.Q);
    view.setWind(3, 2);
    const cam = new CameraDirector(this.r3d.camera, hole);
    cam.startFlyover(26);
    cam.updateFlyover(0);
    cam.snap();
    this.bg = { hole, view, cam, t: 0 };
  }

  stopBackground() {
    if (!this.bg) return;
    this.bg.view.dispose();
    this.bg = null;
  }

  update(dt) {
    if (this.playing) {
      this.game.update(dt);
    } else if (this.bg) {
      const b = this.bg;
      b.t += dt;
      if (b.cam.updateFlyover(dt)) b.cam.startFlyover(26);
      b.cam.update(dt);
      b.view.update(dt, b.t, this.r3d.camera.position, true);
      this.r3d.setFocus(b.cam.look.x, b.hole.heightAt(b.cam.look.x, b.cam.look.z), b.cam.look.z);
    }
  }

  // ---------- fenêtres ----------
  modal(html, bind) {
    this.overlay.innerHTML = `<div class="modal">${html}</div>`;
    this.overlayOpen = true;
    const root = this.overlay.firstChild;
    root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { this.sound.play('ui'); this.closeModal(); }));
    if (bind) bind(root);
    return root;
  }

  closeModal() {
    this.overlay.innerHTML = '';
    this.overlayOpen = false;
  }

  confirm(text, ok, onOk) {
    this.modal(`<h3>Confirmation</h3><div class="desc" style="text-align:center">${esc(text)}</div>
      <div class="actions"><button class="btn" data-close>Annuler</button><button class="btn primary" data-ok>${esc(ok)}</button></div>`,
    (root) => root.querySelector('[data-ok]').addEventListener('click', () => { this.closeModal(); onOk(); }));
  }

  // modale bloquante : résout la promesse quand le joueur choisit
  ask(html, buttons) {
    return new Promise((resolve) => {
      const acts = buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${b.label}</button>`).join('');
      this.modal(`${html}<div class="actions">${acts}</div>`, (root) => {
        root.querySelectorAll('[data-i]').forEach((el) => el.addEventListener('click', () => {
          this.sound.play('ui');
          this.closeModal();
          resolve(buttons[+el.dataset.i].value);
        }));
      });
    });
  }

  pauseMenu() {
    if (!this.playing || this.overlayOpen) return;
    const g = this.game;
    const canRestart = this.mode !== 'career';
    const quitLabel = this.mode === 'career' ? '💾 Sauvegarder et quitter' : this.mode === 'edit-test' ? '✏️ Retour à l\u2019éditeur' : '✕ Quitter la partie';
    this.modal(`
      <h3>Pause</h3>
      <div class="desc" style="text-align:center">${esc(g.course.name)} — trou ${g.holeIndex + 1}</div>
      ${this.mode !== 'challenge' ? this.menus.scorecardHTML(g.course, g.results) : ''}
      <div class="menu" style="width:100%;margin-top:12px">
        <button class="btn primary" data-close>▶ Reprendre</button>
        ${canRestart ? '<button class="btn small" data-restart>↻ Recommencer le trou</button>' : ''}
        <button class="btn small" data-opt>⚙️ Options</button>
        <button class="btn small" data-help>❓ Aide</button>
        <button class="btn small" data-quit>${quitLabel}</button>
      </div>`, (root) => {
      const on = (sel, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener('click', () => { this.sound.play('ui'); fn(); }); };
      on('[data-restart]', () => { this.closeModal(); g.restartHole(); });
      on('[data-opt]', () => this.menus.options(true));
      on('[data-help]', () => this.menus.help());
      on('[data-quit]', () => { this.closeModal(); this.endPlay(this.returnTo); });
    });
  }

  // ---------- lancement d'une partie ----------
  async beginRound(cfg) {
    this.editorOpen = false;
    this.closeModal();
    this.menus.hide();
    this.stopBackground();
    this.playing = true;
    this.hud.show(true);
    this.game.challengeDone = false;
    await this.game.startRound(cfg);
    // aide affichée automatiquement à la toute première partie
    if (!this.save.settings.seenHelp && !this.testMode) {
      this.save.settings.seenHelp = true;
      this.persist();
      this.menus.help();
    }
  }

  endPlay(next) {
    this.game.stop();
    this.playing = false;
    this.hud.show(false);
    this.closeModal();
    // retour direct à l'éditeur : inutile de recréer le décor animé
    if (this.mode !== 'edit-test') this.startBackground();
    this.persist();
    next();
  }

  // ---------- partie rapide ----------
  startQuick() {
    const q = this.save.quick;
    const course = courseById(q.course);
    const holes = q.holes === 'all' ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : q.holes === 'front' ? [0, 1, 2] : [q.hole];
    this.mode = 'quick';
    this.returnTo = () => this.menus.quick();
    this.replay = () => this.startQuick();
    this.beginRound({
      course, holes, wind: q.wind, equip: PRO_EQUIP,
      onHoleDone: (r, g) => this.holeDoneQuick(r, g),
      onRoundDone: (res, g) => this.roundDoneQuick(res, g),
    });
  }

  async holeDoneQuick(r, g) {
    this.persist();
    const last = g.holeNo >= g.holeList.length - 1;
    if (last) return;
    const v = await this.ask(`
      <h3>Trou ${r.hole + 1} — ${esc(r.name)}</h3>
      <div class="big">${r.strokes}</div>
      <div class="desc" style="text-align:center">${r.putts} putt${r.putts > 1 ? 's' : ''}${r.penalties ? ` · ${r.penalties} pénalité${r.penalties > 1 ? 's' : ''}` : ''}</div>
      ${this.menus.scorecardHTML(g.course, g.results, g.holeList)}`,
    [{ label: '✕ Quitter', value: 'quit' }, { label: 'Trou suivant ›', cls: 'primary', value: 'next' }]);
    if (v === 'quit') {
      await new Promise(() => this.endPlay(this.returnTo));
    }
  }

  roundDoneQuick(results, g) {
    const tot = results.reduce((a, r) => a + r.strokes, 0);
    const rel = results.reduce((a, r) => a + r.strokes - r.par, 0);
    let record = false;
    if (g.holeList.length === 9 && !g.course.custom) {
      const best = this.save.stats.best;
      if (best[g.course.id] === undefined || rel < best[g.course.id]) { best[g.course.id] = rel; record = true; }
    }
    // record d'un parcours perso (valable tant que ses trous ne sont pas modifiés)
    const cc = g.course.custom ? (this.save.custom || []).find((c) => 'perso-' + c.id === g.course.id) : null;
    if (cc && g.holeList.length === cc.holes.length) {
      const sig = courseSig(cc);
      if (!cc.best || cc.best.sig !== sig || rel < cc.best.rel) { cc.best = { rel, sig }; record = true; }
    }
    this.persist();
    this.ask(`
      <h3>${EMOJI[g.course.env || g.course.id] || "🛠️"} ${esc(g.course.name)}</h3>
      <div class="big">${tot} <small style="font-size:22px">(${rel === 0 ? 'E' : rel > 0 ? '+' + rel : rel})</small></div>
      ${record ? '<div class="desc" style="text-align:center;color:var(--gold);font-weight:900">🏅 Nouveau record sur ce parcours !</div>' : ''}
      ${this.menus.scorecardHTML(g.course, results, g.holeList)}`,
    [{ label: 'Menu', value: 'menu' }, { label: '↻ Rejouer', cls: 'primary', value: 'again' }]).then((v) => {
      this.endPlay(() => (v === 'again' ? this.replay() : this.returnTo()));
    });
  }

  // ---------- carrière ----------
  startTournament(i) {
    this.save.career.current = newTournament(i, this.save);
    this.persist();
    this.playTournament();
  }

  resumeTournament() { this.playTournament(); }

  playTournament() {
    const cur = this.save.career.current;
    if (!cur) return;
    const T = TOURNAMENTS[cur.t];
    const course = courseById(T.course);
    const holes = [];
    for (let h = cur.hole; h < 9; h++) holes.push(h);
    this.mode = 'career';
    this.returnTo = () => this.menus.career();
    this.beginRound({
      course, holes, wind: 'normal', equip: this.save.career.equip, seed: cur.seed,
      onHoleDone: (r) => this.holeDoneCareer(r),
      onRoundDone: () => this.finishTournament(),
    });
  }

  async holeDoneCareer(r) {
    const car = this.save.career;
    const cur = car.current;
    const T = TOURNAMENTS[cur.t];
    cur.scores.push(r.strokes);
    cur.hole++;
    const bonus = holeBonus(r.rel, T.tier) + (r.strokes === 1 ? 1000 * T.tier : 0);
    cur.bonus += bonus;
    advanceRivals(cur);
    this.persist();
    if (bonus) this.sound.play('coin');
    if (cur.hole >= 9) return;
    const v = await this.ask(`
      <h3>Trou ${r.hole + 1} — ${esc(r.name)}</h3>
      ${bonus ? `<div class="desc" style="text-align:center;color:var(--gold);font-weight:900">Prime : +${euro(bonus)}</div>` : ''}
      <div class="label" style="text-align:center">Classement — ${esc(T.name)}</div>
      ${this.menus.leaderboardHTML(cur)}`,
    [{ label: '💾 Quitter', value: 'quit' }, { label: 'Trou suivant ›', cls: 'primary', value: 'next' }]);
    if (v === 'quit') await new Promise(() => this.endPlay(() => this.menus.career()));
  }

  finishTournament() {
    const car = this.save.career;
    const cur = car.current;
    const T = TOURNAMENTS[cur.t];
    advanceRivals(cur);
    const rows = leaderboard(cur, this.save.settings.name);
    const me = rows.find((r) => r.you);
    const pos = me.pos;
    const prize = Math.round(T.purse * (SHARES[pos - 1] || 0.02)) + cur.bonus;
    const wasUnlocked = cur.t + 1 < TOURNAMENTS.length && isUnlocked(car, cur.t + 1);
    car.money += prize;
    car.earnings = (car.earnings || 0) + prize;
    const ev = car.events[T.id] || (car.events[T.id] = { best: 99, wins: 0, played: 0 });
    ev.best = Math.min(ev.best || 99, pos);
    ev.played++;
    if (pos === 1) { ev.wins++; car.wins++; }
    const course = courseById(T.course);
    const best = this.save.stats.best;
    if (best[course.id] === undefined || me.toPar < best[course.id]) best[course.id] = me.toPar;
    car.current = null;
    const unlockedNow = cur.t + 1 < TOURNAMENTS.length && !wasUnlocked && isUnlocked(car, cur.t + 1);
    this.persist();
    this.sound.play(pos === 1 ? 'applause' : 'coin', pos === 1 ? 1.6 : 1);
    const title = pos === 1 ? '🏆 Victoire !' : pos <= 3 ? `🥉 ${pos}ᵉ place` : `${pos}ᵉ place`;
    this.ask(`
      <h3>${title}</h3>
      <div class="desc" style="text-align:center">${esc(T.name)} — score ${me.total} (${me.toPar === 0 ? 'E' : me.toPar > 0 ? '+' + me.toPar : me.toPar})</div>
      <div class="big">+${euro(prize)}</div>
      ${cur.bonus ? `<div class="desc" style="text-align:center">dont ${euro(cur.bonus)} de primes</div>` : ''}
      ${unlockedNow ? `<div class="desc" style="text-align:center;color:var(--gold);font-weight:900">🔓 Nouveau tournoi débloqué : ${esc(TOURNAMENTS[cur.t + 1].name)}</div>` : ''}
      ${this.menus.leaderboardHTML(cur, true)}`,
    [{ label: 'Carrière', cls: 'primary', value: 'ok' }]).then(() => this.endPlay(() => this.menus.career()));
  }

  // ---------- parcours personnalisés ----------
  playCustom(cc) {
    this.mode = 'custom';
    this.returnTo = () => this.editor.list();
    this.replay = () => this.playCustom(cc);
    this.beginRound({
      course: toCourse(cc), holes: cc.holes.map((_, i) => i), wind: cc.wind, equip: PRO_EQUIP,
      onHoleDone: (r, g) => this.holeDoneQuick(r, g),
      onRoundDone: (res, g) => this.roundDoneQuick(res, g),
    });
  }

  testCustomHole(cc, hi) {
    this.mode = 'edit-test';
    this.returnTo = () => this.editor.open(cc, hi, true);
    this.beginRound({
      course: toCourse(cc), holes: [hi], wind: cc.wind, equip: PRO_EQUIP,
      onRoundDone: (res) => {
        const r = res[0];
        this.ask(`<h3>Trou ${hi + 1} — ${esc(r.name)}</h3><div class="big">${r.strokes}</div>
          <div class="desc" style="text-align:center">Par ${r.par} · ${r.putts} putt${r.putts > 1 ? 's' : ''}</div>`,
        [{ label: '↻ Rejouer', value: 'again' }, { label: '✏️ Éditeur', cls: 'primary', value: 'edit' }]).then((v) => {
          this.endPlay(() => (v === 'again' ? this.testCustomHole(cc, hi) : this.editor.open(cc, hi, true)));
        });
      },
    });
  }

  // ---------- défis ----------
  startChallenge(ch) {
    this.mode = 'challenge';
    this.returnTo = () => this.menus.challenges();
    this.challenge = ch;
    this.beginRound({
      course: courseById(ch.course), holes: [ch.hole], challenge: ch, equip: PRO_EQUIP, flyover: false,
      onChallengeDone: (o) => this.challengeDone(ch, o),
    });
  }

  challengeDone(ch, o) {
    const r = evaluate(ch, o);
    const prev = this.save.challenges[ch.id] || 0;
    const improved = r.stars > prev;
    if (improved) this.save.challenges[ch.id] = r.stars;
    this.persist();
    if (r.stars > 0) this.sound.play(r.stars === 3 ? 'applause' : 'perfect', 1);
    else this.sound.play('aww');
    const idx = CHALLENGES.indexOf(ch);
    const next = CHALLENGES[idx + 1];
    const nextOk = next && groupUnlocked(this.save, next.course);
    const st = [0, 1, 2].map((i) => `<span class="${i < r.stars ? 'on' : 'off'}" style="animation-delay:${0.15 + i * 0.2}s">★</span>`).join('');
    const buttons = [{ label: 'Défis', value: 'list' }, { label: '↻ Réessayer', value: 'retry', cls: r.stars < 3 ? 'primary' : '' }];
    if (nextOk) buttons.push({ label: 'Suivant ›', value: 'next', cls: r.stars === 3 ? 'primary' : '' });
    this.ask(`
      <h3>${esc(ch.title)}</h3>
      <div class="stars-big">${st}</div>
      <div class="desc" style="text-align:center;font-weight:800">${esc(r.text)}</div>
      ${improved && prev ? '<div class="desc" style="text-align:center;color:var(--gold);font-weight:900">Nouveau record !</div>' : ''}
      <div class="desc" style="text-align:center;font-size:12px">Objectifs : ${ch.type === 'drive' ? ch.th.map((t) => t + ' m').join(' / ') : ch.type === 'holeout' ? ch.th.map((t) => t + ' coup' + (t > 1 ? 's' : '')).join(' / ') : ch.type === 'score' ? ch.th.map((t) => (t > 0 ? '+' + t : t === 0 ? 'par' : t)).join(' / ') : ch.th.map((t) => '≤ ' + t + ' m').join(' / ')}</div>`,
    buttons).then((v) => {
      if (v === 'retry') { this.game.stop(); this.beginRound({ ...this.game.cfg }); }
      else if (v === 'next') { this.game.stop(); this.startChallenge(next); }
      else this.endPlay(() => this.menus.challenges());
    });
  }
}

new App();
