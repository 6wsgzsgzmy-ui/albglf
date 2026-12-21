// Interface de jeu : cartes d'info, sélection de club, jauge de swing 3 tapes, effet, mini-carte, vent.
import { S } from '../game/surfaces.js';

const VMIN = -0.18, VMAX = 1.1, SPAN = VMAX - VMIN;
const X = (v) => ((v - VMIN) / SPAN) * 100;

const WIND_SVG = '<svg viewBox="0 0 24 24"><path d="M12 2 L19 13 H14 V22 H10 V13 H5 Z" fill="#9fe8ff" stroke="#05304a" stroke-width="1.2"/></svg>';

const TEMPLATE = `
<div id="hole-card" class="card">
  <div class="hc1">Trou <b id="hc-num">1</b> <span id="hc-of"></span></div>
  <div class="hc2" id="hc-par">Par 4 · 340 m</div>
  <div class="hc3"><span id="hc-strokes">Coup 1</span><span id="hc-total">E</span></div>
</div>
<div id="info-card" class="card">
  <div class="r"><span class="k">Drapeau</span><span><span id="ic-pin">—</span> <span id="ic-elev"></span></span></div>
  <div class="r"><span class="k">Lie</span><span id="ic-lie">—</span></div>
  <div class="r"><span class="k">Cible</span><span id="ic-target">—</span></div>
</div>
<div class="tr-box">
  <div class="icon-col">
    <button class="icon-btn" id="btn-menu" aria-label="Menu">☰</button>
    <button class="icon-btn" id="btn-view" aria-label="Vue">🎥</button>
    <button class="icon-btn" id="btn-reset" aria-label="Viser le drapeau">⛳</button>
  </div>
  <div class="card map-card">
    <canvas id="minimap"></canvas>
    <div class="wind"><div class="wind-arrow" id="wind-arrow">${WIND_SVG}</div><span id="wind-txt">0 km/h</span></div>
  </div>
</div>
<div class="bl-box">
  <div class="club-sel">
    <button id="club-prev" aria-label="Club précédent">‹</button>
    <div class="club-card"><div id="club-name">Driver</div><div id="club-dist">—</div></div>
    <button id="club-next" aria-label="Club suivant">›</button>
  </div>
</div>
<div id="meter-wrap">
  <div id="meter-val"></div>
  <div class="meter" id="meter">
    <div class="fill"></div><div class="over"></div><div class="zone"></div>
    <div class="grad" style="left:${X(0.25)}%"></div><div class="grad" style="left:${X(0.5)}%"></div><div class="grad" style="left:${X(0.75)}%"></div><div class="grad" style="left:${X(1)}%"></div>
    <div class="tick"></div><div class="lock"></div><div class="cursor"></div>
  </div>
  <div class="meter-txt"><span id="mt0">Impact</span><span id="mt1">50</span><span id="mt2">100 %</span></div>
</div>
<div class="br-box">
  <div class="spin" id="spin"><div class="dot"></div><div class="lbl">Effet</div></div>
  <button class="swing-btn" id="btn-swing">SWING</button>
</div>
<div id="live" class="hidden"></div>
<div id="msg"></div>
<div id="intro" class="hidden"><div class="i1" id="in1"></div><div class="i2" id="in2"></div><div class="i3" id="in3"></div><div class="i4">Touchez l’écran pour jouer</div></div>
`;

class SwingMeter {
  constructor(el, valEl) {
    this.el = el;
    this.val = valEl;
    this.fill = el.querySelector('.fill');
    this.over = el.querySelector('.over');
    this.zone = el.querySelector('.zone');
    this.tick = el.querySelector('.tick');
    this.lock = el.querySelector('.lock');
    this.cursor = el.querySelector('.cursor');
    this.phase = 'idle';
    this.v = 0;
    this.power = 0;
    this.cfg = { zone: 0.07, target: 0.8, putt: false, speed: 1 };
    this.over.style.left = X(1) + '%';
  }
  configure(cfg) {
    this.cfg = cfg;
    if (this.phase !== 'idle') return;
    this.setZone(cfg.zone);
    this.tick.style.left = X(Math.min(cfg.target, 1.1)) + '%';
    this.lock.style.display = 'none';
    this.v = 0;
    this.render();
  }
  setZone(w) {
    this.w = w;
    this.zone.style.left = X(-w) + '%';
    this.zone.style.width = X(w) - X(-w) + '%';
  }
  start() {
    this.phase = 'power';
    this.v = 0;
    this.power = 0;
    this.lock.style.display = 'none';
    this.setZone(this.cfg.zone);
  }
  tap() {
    if (this.phase === 'power') {
      this.lockPower(this.v);
      return 'lock';
    }
    if (this.phase === 'return') {
      this.phase = 'idle';
      return { type: 'hit', power: this.power, acc: this.v / this.w };
    }
    return null;
  }
  lockPower(v) {
    this.power = Math.max(0.02, v);
    this.phase = 'return';
    this.lock.style.display = 'block';
    this.lock.style.left = X(this.power) + '%';
    if (this.power > 1) this.setZone(this.cfg.zone * Math.max(0.45, 1 - (this.power - 1) * 5));
  }
  update(dt) {
    const rate = (this.cfg.putt ? 0.8 : 0.95) * (this.cfg.speed || 1);
    let ev = null;
    if (this.phase === 'power') {
      this.v += rate * dt;
      if (this.v >= VMAX) { this.v = VMAX; this.lockPower(VMAX); }
    } else if (this.phase === 'return') {
      this.v -= rate * 1.45 * dt;
      if (this.v <= VMIN) {
        this.v = VMIN;
        this.phase = 'idle';
        ev = { type: 'hit', power: this.power, acc: -2.4 };
      }
    }
    this.render();
    return ev;
  }
  render() {
    this.cursor.style.left = X(this.v) + '%';
    const p = this.phase === 'power' ? this.v : this.phase === 'return' ? this.power : 0;
    this.fill.style.width = X(Math.max(0, p)) + '%';
    this.fill.style.left = '0';
    if (this.phase === 'idle') this.val.textContent = '';
    else this.val.textContent = this.cfg.putt ? `${(p * this.cfg.max).toFixed(1)} m` : `${Math.round(p * 100)} %`;
  }
  state() { return { phase: this.phase, v: this.v, power: this.power }; }
}

export class Hud {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('hud');
    this.root.innerHTML = TEMPLATE;
    const $ = (id) => document.getElementById(id);
    this.$ = $;
    this.meter = new SwingMeter($('meter'), $('meter-val'));
    this.msgEl = $('msg');
    this.mm = $('minimap');
    this.mmCtx = this.mm.getContext('2d');
    this.bind();
  }

  get game() { return this.app.game; }

  bind() {
    const $ = this.$;
    const press = (el, fn) => el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.app.sound.unlock(); fn(e); });
    press($('btn-swing'), () => this.game.swingTap());
    press($('club-prev'), () => this.game.changeClub(-1));
    press($('club-next'), () => this.game.changeClub(1));
    press($('btn-view'), () => this.game.cycleView());
    press($('btn-reset'), () => { this.game.resetAim(); this.app.sound.play('tick'); });
    press($('btn-menu'), () => this.app.pauseMenu());
    // effet (rotation de balle)
    const spin = $('spin');
    const setFromEvent = (e) => {
      const r = spin.getBoundingClientRect();
      let x = ((e.clientX - r.left) / r.width) * 2 - 1;
      let y = ((e.clientY - r.top) / r.height) * 2 - 1;
      const l = Math.hypot(x, y);
      if (l > 0.85) { x *= 0.85 / l; y *= 0.85 / l; }
      if (Math.hypot(x, y) < 0.18) { x = 0; y = 0; }
      this.game.setSpin(x / 0.85, y / 0.85);
    };
    let spinDown = false;
    spin.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); spinDown = true; spin.setPointerCapture(e.pointerId); setFromEvent(e); });
    spin.addEventListener('pointermove', (e) => { if (spinDown) setFromEvent(e); });
    spin.addEventListener('pointerup', () => { spinDown = false; });
    spin.addEventListener('dblclick', () => this.game.setSpin(0, 0));
    // visée par glissement sur la scène
    const cv = document.getElementById('gl');
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.visible) return;
      this.app.sound.unlock();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: 0 };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 6) {
        // le geste vertical règle la distance, l'horizontal la direction
        const ax = Math.abs(e.clientX - drag.x0), ay = Math.abs(e.clientY - drag.y0);
        this.game.dragAim(dx, ay > ax * 1.4 ? dy : 0);
      }
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.moved < 8 && performance.now() - drag.t < 400) this.game.tapScreen();
      drag = null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    // clavier (ordinateur)
    window.addEventListener('keydown', (e) => {
      if (!this.visible || this.app.overlayOpen) return;
      const g = this.game;
      if (e.code === 'Space') { e.preventDefault(); this.app.sound.unlock(); g.swingTap(); }
      else if (e.code === 'ArrowLeft') g.dragAim(e.shiftKey ? 2 : 8, 0);
      else if (e.code === 'ArrowRight') g.dragAim(e.shiftKey ? -2 : -8, 0);
      else if (e.code === 'ArrowUp') g.dragAim(0, -6);
      else if (e.code === 'ArrowDown') g.dragAim(0, 6);
      else if (e.key === 'q' || e.key === 'a') g.changeClub(-1);
      else if (e.key === 'e' || e.key === 'd') g.changeClub(1);
      else if (e.key === 'v') g.cycleView();
      else if (e.key === 'Escape') this.app.pauseMenu();
    });
  }

  show(on) {
    this.visible = on;
    this.root.classList.toggle('hidden', !on);
    if (on) this.sizeMinimap();
  }

  setMode(m) {
    this.root.className = 'm-' + m;
    this.$('btn-swing').classList.toggle('armed', m === 'swing');
    this.$('live').classList.toggle('hidden', m !== 'flight');
  }

  loading(on, text = '') {
    const el = document.getElementById('loading');
    el.classList.toggle('hidden', !on);
    el.querySelector('.txt').textContent = text;
  }

  holeInfo(i) {
    const $ = this.$;
    $('hc-num').textContent = i.num;
    $('hc-of').textContent = i.holeCount > 1 ? `· ${i.holeNo}/${i.holeCount}` : '';
    $('hc-par').textContent = `Par ${i.par} · ${this.fmtDist(i.len)}`;
    $('hc-strokes').textContent = `Coup ${i.strokes + 1}`;
    const t = i.total;
    const el = $('hc-total');
    el.textContent = i.challenge ? '🎯' : t === 0 ? 'E' : t > 0 ? `+${t}` : `${t}`;
    el.className = t < 0 ? 'under' : t > 0 ? 'over' : '';
  }

  fmtDist(m, dec = false) {
    if (this.app.save.settings.units === 'yd') {
      const y = m * 1.0936;
      return (dec && y < 20 ? y.toFixed(1) : Math.round(y)) + ' yd';
    }
    return (dec && m < 20 ? m.toFixed(1) : Math.round(m)) + ' m';
  }

  shotInfo(s) {
    const $ = this.$;
    $('club-name').textContent = s.club.name;
    $('club-dist').textContent = s.putt ? 'Putting' : `Portée ${this.fmtDist(s.carry)}`;
    $('ic-pin').textContent = this.fmtDist(s.pin, true);
    const e = s.elev;
    const el = $('ic-elev');
    el.textContent = Math.abs(e) < 0.5 ? '' : (e > 0 ? '▲' : '▼') + ' ' + Math.abs(e).toFixed(Math.abs(e) < 3 ? 1 : 0) + ' m';
    el.className = e > 0 ? 'up' : 'down';
    $('ic-lie').textContent = s.putt ? s.lie : `${s.lie} ${s.liePct} %`;
    $('ic-target').textContent = s.target ? this.fmtDist(s.target, true) : '—';
  }

  wind(w) {
    this.$('wind-txt').textContent = `${Math.round(w.speed * 3.6)} km/h`;
  }

  windAngle(w, cam) {
    if (!this.visible) return;
    const m = cam.matrixWorld.elements;
    const camYaw = Math.atan2(-m[8], -m[10]);
    const a = Math.atan2(w.x, w.z) - camYaw;
    const deg = (-a * 180) / Math.PI;
    if (this._lastDeg === undefined || Math.abs(this._lastDeg - deg) > 0.5) {
      this.$('wind-arrow').firstChild.style.transform = `rotate(${deg}deg)`;
      this._lastDeg = deg;
    }
  }

  message(main, sub = '', cls = 'info', ms = 1600) {
    clearTimeout(this._msgT);
    this.msgEl.className = cls;
    this.msgEl.innerHTML = `<div class="m1">${main}</div>${sub ? `<div class="m2">${sub}</div>` : ''}`;
    this._msgT = setTimeout(() => { this.msgEl.innerHTML = ''; }, ms);
  }

  intro(on, info) {
    const el = this.$('intro');
    el.classList.toggle('hidden', !on);
    if (on) {
      this.setMode('intro');
      this.$('in1').textContent = info.course;
      this.$('in2').textContent = `Trou ${info.num}`;
      this.$('in3').textContent = `Par ${info.par} · ${this.fmtDist(info.len)}`;
    }
  }

  setSpin(spin, enabled) {
    const el = this.$('spin');
    el.classList.toggle('disabled', !enabled);
    const dot = el.querySelector('.dot');
    dot.style.left = 50 + spin.x * 42 + '%';
    dot.style.top = 50 + spin.y * 42 + '%';
  }

  liveDistance(d, toPin, putt) {
    this.$('live').textContent = putt ? `${this.fmtDist(toPin, true)} du trou` : `${this.fmtDist(d)}`;
  }

  // --- jauge ---
  meterConfigure(cfg) {
    this.meter.configure(cfg);
    this.$('mt0').textContent = 'Impact';
    this.$('mt1').textContent = cfg.putt ? `${Math.round(cfg.max / 2)} m` : '50 %';
    this.$('mt2').textContent = cfg.putt ? `${cfg.max} m` : '100 %';
  }
  meterStart() { this.meter.start(); }
  meterTap() { return this.meter.tap(); }
  meterUpdate(dt) { return this.meter.update(dt); }
  meterState() { return this.meter.state(); }

  // --- mini-carte ---
  sizeMinimap() {
    const r = this.mm.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(40, Math.round(r.width * dpr)), h = Math.max(60, Math.round(r.height * dpr));
    if (this.mm.width !== w || this.mm.height !== h) {
      this.mm.width = w; this.mm.height = h;
      if (this.mmHole) this.minimapSetHole(this.mmHole);
    }
  }

  minimapSetHole(hole) {
    this.mmHole = hole;
    const W = this.mm.width || 192, Hh = this.mm.height || 272;
    const A = hole.axis, R = hole.axisR;
    let uMin = -30, uMax = 30;
    for (let s = -20; s <= hole.len + 30; s += 5) {
      const p = hole.pathAt(s);
      const u = p.x * R.x + p.z * R.z;
      uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
    }
    uMin -= 32; uMax += 32;
    const vMin = -25, vMax = A.len + 35;
    const sc = Math.min(W / (uMax - uMin), Hh / (vMax - vMin));
    const cu = (uMin + uMax) / 2, cv = (vMin + vMax) / 2;
    this.mmT = { sc, cu, cv, W, H: Hh, A, R };
    const off = document.createElement('canvas');
    off.width = W; off.height = Hh;
    const ctx = off.getContext('2d');
    const img = ctx.createImageData(W, Hh);
    const col = hole.t.col;
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const pal = {
      [S.TEE]: hex(col.fair1), [S.FAIRWAY]: hex(col.fair1), [S.FRINGE]: hex(col.fringe), [S.GREEN]: hex(col.green1),
      [S.ROUGH]: hex(col.rough), [S.DEEP]: hex(col.deep), [S.SAND]: hex(col.sand), [S.WATER]: hex(col.waterShallow), [S.OB]: hex(col.deep).map((v) => v * 0.6),
    };
    for (let y = 0; y < Hh; y++) {
      for (let x = 0; x < W; x++) {
        const u = cu + (x - W / 2) / sc, v = cv + (Hh / 2 - y) / sc;
        const wx = R.x * u + A.x * v, wz = R.z * u + A.z * v;
        const c = pal[hole.surfaceAt(wx, wz)] || [0, 0, 0];
        const o = (y * W + x) * 4;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // arbres
    ctx.fillStyle = 'rgba(10,50,20,0.55)';
    for (const t of hole.trees) {
      if (t.invisible) continue;
      const p = this.mmPt(t.x, t.z);
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, t.crx * sc * 0.7), 0, Math.PI * 2); ctx.fill();
    }
    this.mmBase = off;
  }

  mmPt(x, z) {
    const T = this.mmT;
    const u = x * T.R.x + z * T.R.z, v = x * T.A.x + z * T.A.z;
    return { x: T.W / 2 + (u - T.cu) * T.sc, y: T.H / 2 - (v - T.cv) * T.sc };
  }

  minimapUpdate(hole, ball, target) {
    if (!this.visible || !this.mmBase) return;
    const now = performance.now();
    if (this._mmLast && now - this._mmLast < 66) return;
    this._mmLast = now;
    const ctx = this.mmCtx;
    const T = this.mmT;
    ctx.drawImage(this.mmBase, 0, 0);
    const k = T.W / 96;
    const b = this.mmPt(ball.x, ball.z);
    if (target) {
      const t = this.mmPt(target.x, target.z);
      ctx.strokeStyle = 'rgba(255,225,77,0.95)';
      ctx.lineWidth = 1.6 * k;
      ctx.setLineDash([3 * k, 2.5 * k]);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(t.x, t.y, 3.2 * k, 0, Math.PI * 2); ctx.stroke();
    }
    const c = this.mmPt(hole.cup.x, hole.cup.z);
    ctx.fillStyle = '#fff';
    ctx.fillRect(c.x - 0.6 * k, c.y - 8 * k, 1.2 * k, 8 * k);
    ctx.fillStyle = '#e53935';
    ctx.beginPath(); ctx.moveTo(c.x + 0.6 * k, c.y - 8 * k); ctx.lineTo(c.x + 5.5 * k, c.y - 6.3 * k); ctx.lineTo(c.x + 0.6 * k, c.y - 4.6 * k); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.2 * k;
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.6 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}
