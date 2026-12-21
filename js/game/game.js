// Contrôleur de partie : chargement des trous, visée, swing, simulation, règles, caméra.
import * as THREE from 'three';
import { Hole } from './holegen.js';
import { S } from './surfaces.js';
import { simulate, STATE, BALL_R, flatWorld } from './physics.js';
import { CLUBS, PUTTER, PUTT_MAX, shotLaunch, puttLaunch, equipFor } from './clubs.js';
import { RNG, clamp } from '../core/rng.js';
import { HoleView } from '../render/holeview.js';
import { Golfer } from '../render/golfer.js';
import { Ball, Trail, TargetRing, DotLine } from '../render/props.js';
import { CameraDirector } from '../render/camera.js';

export function scoreName(strokes, par) {
  if (strokes === 1) return 'Trou en un !';
  const d = strokes - par;
  return ({ '-4': 'Condor !', '-3': 'Albatros !', '-2': 'Eagle !', '-1': 'Birdie !', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' })[d] || (d > 0 ? `+${d}` : `${d}`);
}

const ROLL_FRAC = { D: 0.1, '3W': 0.09, '5W': 0.08, '4H': 0.07, '5I': 0.06, '6I': 0.055, '7I': 0.05, '8I': 0.04, '9I': 0.03, PW: 0.015, GW: 0.01, SW: 0, LW: 0 };
const LIE_LABEL = { [S.TEE]: 'Départ', [S.FAIRWAY]: 'Fairway', [S.FRINGE]: 'Avant-green', [S.GREEN]: 'Green', [S.ROUGH]: 'Rough', [S.DEEP]: 'Gros rough', [S.SAND]: 'Bunker', [S.WATER]: 'Eau', [S.OB]: 'Hors limites' };
const SURF_KEY = { [S.TEE]: 'tee', [S.FAIRWAY]: 'fairway', [S.FRINGE]: 'fringe', [S.GREEN]: 'green', [S.ROUGH]: 'rough', [S.DEEP]: 'deep', [S.SAND]: 'sand', [S.WATER]: 'water', [S.OB]: 'ob' };

export class Game {
  constructor(app) {
    this.app = app;
    this.r3d = app.r3d;
    this.sound = app.sound;
    this.golfer = new Golfer({ shirt: app.save.settings.shirt });
    this.ballV = new Ball();
    this.trail = new Trail();
    this.ring = new TargetRing();
    this.arc = new DotLine('#ffffff', 6);
    this.puttLine = new DotLine('#fff3a6', 5, 220);
    const sc = this.r3d.scene;
    this.objs = [this.golfer.root, this.ballV.group, this.trail.mesh, this.ring.mesh, this.arc.mesh, this.puttLine.mesh];
    for (const o of this.objs) { o.visible = false; sc.add(o); }
    this.state = 'idle';
    this.time = 0;
    this.view = null;
    this.cam = new CameraDirector(this.r3d.camera, null);
    this.spin = { x: 0, y: 0 };
    this.viewMode = 'normal';
    this.speed = 1;
    this.tables = null;
  }

  get hud() { return this.app.hud; }
  wait(ms) { return this.app.testMode ? Math.min(ms, 30) : ms; }
  get settings() { return this.app.save.settings; }

  // ---------- partie ----------
  startRound(cfg) {
    this.cfg = cfg;
    this.course = cfg.course;
    this.equip = cfg.equip;
    this.r3d.setTheme(this.course.t);
    this.holeList = cfg.holes;
    this.holeNo = 0;
    this.results = [];
    this.seed = cfg.seed ?? (Date.now() & 0xffff);
    for (const o of this.objs) o.visible = true;
    this.golfer.mats.shirt.color.set(this.settings.shirt);
    this.tables = null;
    return this.loadHole(this.holeList[0]);
  }

  async loadHole(index) {
    this.state = 'loading';
    this.challengeDone = false;
    this.holed = false;
    this.pickedUp = false;
    this.ballPos = null;
    this.shot = null;
    this.hud.loading(true, `${this.course.name} — trou ${index + 1}`);
    await new Promise((r) => setTimeout(r, 30));
    if (this.view) { this.view.dispose(); this.view = null; }
    const hole = (this.hole = new Hole(this.course, index));
    this.holeIndex = index;
    if (!this.tables) this.buildTables();
    this.view = new HoleView(this.r3d, hole, this.r3d.Q);
    this.cam.setHole(hole);
    // vent
    this.wind = this.computeWind();
    this.view.setWind(this.wind.x, this.wind.z);
    this.sound.ambient(this.course.t, this.wind.speed);
    // départ
    const st = this.resolveStart(this.cfg.challenge ? this.cfg.challenge.start : 'tee');
    this.ball = { x: st.x, z: st.z, y: 0 };
    this.prevBall = { ...this.ball };
    this.strokes = 0;
    this.penalties = 0;
    this.shotsTaken = 0;
    this.putts = 0;
    this.firstDrive = null;
    this.holeLog = [];
    this.updateLie();
    this.ring.mesh.visible = false;
    this.trail.reset();
    this.hud.loading(false);
    this.hud.holeInfo(this.holeInfo());
    this.hud.wind(this.wind);
    this.hud.minimapSetHole(hole);
    const intro = !this.cfg.challenge && this.cfg.flyover !== false;
    this.prepareShot(true);
    if (intro) {
      this.state = 'intro';
      this.cam.startFlyover(5.5);
      this.hud.intro(true, this.holeInfo());
    } else {
      this.state = 'aim';
      this.cam.snap();
      this.hud.intro(false);
      this.hud.setMode('aim');
      if (this.cfg.challenge) this.hud.message(this.cfg.challenge.title, this.cfg.challenge.desc, 'info', 3200);
    }
    this.r3d.resize();
  }

  holeInfo() {
    const h = this.hole;
    const total = this.results.reduce((a, r) => a + r.strokes - r.par, 0);
    return {
      num: this.holeIndex + 1, par: h.par, len: h.len, strokes: this.strokes, total,
      course: this.course.name, holeNo: this.holeNo + 1, holeCount: this.holeList.length,
      challenge: this.cfg.challenge ? this.cfg.challenge.title : null,
    };
  }

  computeWind() {
    const t = this.course.t;
    const rng = new RNG(this.seed * 13 + this.holeIndex * 31 + 7);
    const ch = this.cfg.challenge;
    let mode = ch ? ch.wind : this.cfg.wind || 'normal';
    let spd, dir = rng.float(0, Math.PI * 2);
    if (typeof mode === 'object') {
      spd = mode.speed;
      const st = this.resolveStart(ch.start);
      const shot = Math.atan2(this.hole.cup.x - st.x, this.hole.cup.z - st.z);
      dir = mode.rel === 'head' ? shot + Math.PI : mode.rel === 'tail' ? shot : shot + (rng.chance(0.5) ? 1 : -1) * Math.PI / 2;
    } else if (mode === 'calm') spd = rng.float(0, 1.2);
    else if (mode === 'strong') spd = rng.float(t.wind[1] * 0.95, t.wind[1] * 1.3);
    else spd = rng.float(t.wind[0], t.wind[1]);
    return { x: Math.sin(dir) * spd, z: Math.cos(dir) * spd, speed: spd, dir };
  }

  // ---------- tables de distances (puissance → carry) ----------
  buildTables() {
    const surf = this.hole.surf;
    const w = flatWorld(surf, { surface: S.FAIRWAY, rho: this.course.t.rho });
    this.tables = CLUBS.map((club) => {
      if (club.putter) return null;
      const pts = [];
      for (let i = 1; i <= 22; i++) {
        const p = i * 0.05;
        const l = shotLaunch({ club, power: p, acc: 0, preview: true, dir: 0, lieId: S.FAIRWAY, surfTable: surf, equip: this.equip, rand: () => 0.5 });
        const r = simulate(w, { x: 0, y: 0.03, z: 0, ...l }, { carryOnly: true, record: false });
        pts.push({ p, carry: r.carry });
      }
      const lf = shotLaunch({ club, power: 1, acc: 0, preview: true, dir: 0, lieId: S.FAIRWAY, surfTable: surf, equip: this.equip, rand: () => 0.5 });
      const full = simulate(w, { x: 0, y: 0.03, z: 0, ...lf }, { record: false });
      return { pts, carry: pts[19].carry, total: full.total };
    });
  }

  powerForCarry(ci, c) {
    const pts = this.tables[ci].pts;
    if (c <= pts[0].carry) return Math.max(0.03, (c / pts[0].carry) * pts[0].p);
    for (let i = 1; i < pts.length; i++) {
      if (c <= pts[i].carry) {
        const a = pts[i - 1], b = pts[i];
        return a.p + ((c - a.carry) / (b.carry - a.carry)) * (b.p - a.p);
      }
    }
    return 1.1;
  }

  lieFactor(ci) {
    const club = CLUBS[ci];
    const lie = this.hole.surf[this.lie];
    let f = lie.lieDist;
    if (this.lie === S.SAND && club.cat === 'wedges') f = club.id === 'SW' || club.id === 'LW' ? 0.8 : 0.72;
    if ([S.TEE, S.FAIRWAY, S.GREEN, S.FRINGE].includes(this.lie)) f = 1;
    if (club.id === 'D' && this.lie !== S.TEE) f *= 0.94;
    return f;
  }

  // ---------- position de départ (défis) ----------
  resolveStart(spec) {
    const h = this.hole;
    const pin = h.cup;
    if (!spec || spec === 'tee') return { x: 0, z: 0 };
    const [kind, arg] = spec.split(':');
    const d = parseFloat(arg || '0');
    const back = h.green.approach + Math.PI;
    if (kind === 'fromPin') {
      let lo = 0, hi = h.len;
      for (let i = 0; i < 30; i++) {
        const m = (lo + hi) / 2;
        const p = h.pathAt(m);
        if (Math.hypot(p.x - pin.x, p.z - pin.z) > d) lo = m; else hi = m;
      }
      let s = lo;
      for (let k = 0; k < 40; k++) {
        const p = h.pathAt(s);
        const off = h.fwOffset ? h.fwOffset(s) : 0;
        const x = p.x - Math.cos(p.h) * off, z = p.z + Math.sin(p.h) * off;
        const sf = h.surfaceAt(x, z);
        if (sf !== S.WATER && sf !== S.SAND && sf !== S.OB) return { x, z };
        s -= 3;
      }
      return { x: h.pathAt(lo).x, z: h.pathAt(lo).z };
    }
    if (kind === 'green') {
      for (const da of [0.5, -0.5, 0.9, -0.9, 0, 1.4, -1.4]) {
        for (let dd = d; dd > 2; dd -= 0.5) {
          const a = back + da;
          const x = pin.x + Math.sin(a) * dd, z = pin.z + Math.cos(a) * dd;
          if (h.sample(h.dGreen, x, z) < -0.4) return { x, z };
        }
      }
      return { x: pin.x + Math.sin(back) * 3, z: pin.z + Math.cos(back) * 3 };
    }
    if (kind === 'offGreen') {
      for (const da of [0.3, -0.3, 0.7, -0.7, 0]) {
        for (let dd = d; dd < d + 25; dd += 0.5) {
          const a = back + da;
          const x = pin.x + Math.sin(a) * dd, z = pin.z + Math.cos(a) * dd;
          const sf = h.surfaceAt(x, z);
          if (sf === S.FRINGE || sf === S.FAIRWAY || sf === S.ROUGH) return { x, z };
        }
      }
    }
    if (kind === 'bunker') {
      const bs = h.bunkers.filter((b) => b.kind === 'green').sort((a, b) => Math.hypot(a.x - pin.x, a.z - pin.z) - Math.hypot(b.x - pin.x, b.z - pin.z));
      const b = bs[0] || h.bunkers[0];
      if (b) {
        // point du sable le plus proche du drapeau, bien à l'intérieur
        let best = { x: b.x, z: b.z }, bd = 1e9;
        for (let k = 0; k < 60; k++) {
          const a = (k / 60) * Math.PI * 2;
          for (let r = 0; r < Math.max(b.a, b.b); r += 0.5) {
            const x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r;
            if (h.sample(h.dSand, x, z) < -1.0) {
              const dp = Math.hypot(x - pin.x, z - pin.z);
              if (dp < bd && dp > 6) { bd = dp; best = { x, z }; }
            }
          }
        }
        return best;
      }
    }
    return { x: 0, z: 0 };
  }

  // ---------- préparation d'un coup ----------
  updateLie() {
    const h = this.hole;
    this.lie = h.surfaceAt(this.ball.x, this.ball.z);
    if (this.lie === S.WATER || this.lie === S.OB) this.lie = S.ROUGH;
    const gy = h.heightAt(this.ball.x, this.ball.z);
    this.onTee = this.lie === S.TEE && this.strokes === 0;
    this.ball.y = gy + BALL_R + (this.onTee ? 0.03 : 0);
    this.groundY = gy;
  }

  distToPin() {
    return Math.hypot(this.hole.cup.x - this.ball.x, this.hole.cup.z - this.ball.z);
  }

  autoClub() {
    const d = this.distToPin();
    if (this.lie === S.GREEN || (this.lie === S.FRINGE && d < 25)) return PUTTER;
    let best = -1;
    for (let ci = CLUBS.length - 2; ci >= 0; ci--) {
      if (CLUBS[ci].id === 'D' && this.lie !== S.TEE) continue;
      const c = this.tables[ci].carry * this.lieFactor(ci);
      if (c * 0.92 >= d) { best = ci; break; }
    }
    if (best < 0) best = this.lie === S.TEE ? 0 : 1;
    if (this.lie === S.SAND && d < 60) best = CLUBS.findIndex((c) => c.id === 'SW');
    return best;
  }

  // point du tracé à une distance donnée de la balle (vers l'avant)
  pathPointAt(dist) {
    const h = this.hole;
    let sBall = 0, bd = 1e9;
    for (let s = -20; s <= h.len + 20; s += 2) {
      const p = h.pathAt(s);
      const d = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);
      if (d < bd) { bd = d; sBall = s; }
    }
    let lo = sBall, hi = h.len + 30;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      const p = h.pathAt(m);
      if (Math.hypot(p.x - this.ball.x, p.z - this.ball.z) < dist) lo = m; else hi = m;
    }
    const s = lo;
    const p = h.pathAt(s);
    const off = h.fwOffset(s);
    return { x: p.x - Math.cos(p.h) * off, z: p.z + Math.sin(p.h) * off };
  }

  prepareShot(first = false) {
    this.updateLie();
    this.club = this.autoClub();
    this.spin.x = this.spin.y = 0;
    this.autoAim();
    this.placeGolfer();
    this.viewMode = 'normal';
    this.view.slope.mesh.visible = this.isPutt();
    this.refreshPreview();
    this.camAim(first);
    this.pushHud();
  }

  isPutt() { return CLUBS[this.club].putter; }

  autoAim() {
    const h = this.hole;
    const d = this.distToPin();
    const toPin = Math.atan2(h.cup.x - this.ball.x, h.cup.z - this.ball.z);
    if (this.isPutt()) {
      this.aim = toPin;
      this.targetDist = Math.min(d + clamp(d * 0.08, 0.25, 0.6), PUTT_MAX * 1.1);
      return;
    }
    const maxC = this.tables[this.club].carry * this.lieFactor(this.club);
    if (d <= maxC * 1.04) {
      this.aim = toPin;
      // vise un peu court pour tenir compte du roulé
      const roll = ROLL_FRAC[CLUBS[this.club].id] || 0;
      const soft = this.lie === S.ROUGH || this.lie === S.DEEP ? 1.6 : 1;
      this.targetDist = Math.min(d * (1 - roll * soft), maxC);
    } else {
      const p = this.pathPointAt(maxC);
      this.aim = Math.atan2(p.x - this.ball.x, p.z - this.ball.z);
      this.targetDist = maxC;
    }
  }

  setClub(ci) {
    this.club = clamp(ci, 0, CLUBS.length - 1);
    if (CLUBS[this.club].id === 'D' && this.lie !== S.TEE && this.lie !== S.FAIRWAY) this.club = 1;
    const d = this.distToPin();
    if (this.isPutt()) {
      this.targetDist = Math.min(d + clamp(d * 0.08, 0.25, 0.6), PUTT_MAX);
      this.aim = Math.atan2(this.hole.cup.x - this.ball.x, this.hole.cup.z - this.ball.z);
    } else {
      const maxC = this.tables[this.club].carry * this.lieFactor(this.club);
      this.targetDist = Math.min(maxC, Math.max(d, 10));
      if (this.prevClubWasPutt) this.autoAim();
    }
    this.prevClubWasPutt = this.isPutt();
    this.placeGolfer();
    this.view.slope.mesh.visible = this.isPutt();
    this.refreshPreview();
    this.camAim();
    this.pushHud();
  }

  placeGolfer() {
    const c = CLUBS[this.club];
    this.golfer.setClub(c);
    this.golfer.place(this.ball.x, this.ball.y, this.ball.z, this.aim, (x, z) => this.hole.heightAt(x, z));
    this.golfer.address();
  }

  terrainSlopes() {
    const n = this.hole.normalAt(this.ball.x, this.ball.z);
    const fx = Math.sin(this.aim), fz = Math.cos(this.aim);
    const rx = -fz, rz = fx;
    const along = -(n.x * fx + n.z * fz) / n.y;
    const cross = -(n.x * rx + n.z * rz) / n.y;
    return { along: (Math.atan(along) * 180) / Math.PI, cross: (Math.atan(cross) * 180) / Math.PI };
  }

  // calcule la puissance visée et l'aperçu de trajectoire (sans vent)
  refreshPreview() {
    const h = this.hole;
    const ballP = this.ball;
    if (this.isPutt()) {
      const g = h.surf[S.GREEN].roll;
      this.targetPower = clamp(this.targetDist / PUTT_MAX, 0.01, 1.1);
      const l = puttLaunch({ power: this.targetPower, acc: 0, dir: this.aim, greenDecel: g, equip: this.equip, rand: () => 0.5 });
      const r = simulate(h, { x: ballP.x, y: h.heightAt(ballP.x, ballP.z) + BALL_R, z: ballP.z, ...l, rolling: true }, { record: true, pinIn: false, maxTime: 25 });
      const mode = this.settings.puttLine;
      const pts = [];
      if (mode !== 'none') {
        const frac = mode === 'full' ? 1 : 0.45;
        const n = Math.max(2, Math.floor(r.count * frac));
        for (let i = 2; i < n; i += 3) pts.push({ x: r.samples[i * 3], y: r.samples[i * 3 + 1] + 0.01, z: r.samples[i * 3 + 2] });
      }
      this.puttLine.set(pts, mode === 'full' ? 0.8 : 0.5);
      this.puttLine.mesh.visible = true;
      this.arc.clear();
      const tx = ballP.x + Math.sin(this.aim) * this.targetDist, tz = ballP.z + Math.cos(this.aim) * this.targetDist;
      this.target = { x: tx, z: tz };
      this.ring.place(h, tx, tz, 0.25);
      this.ring.mesh.visible = true;
      return;
    }
    this.puttLine.clear();
    const lf = this.lieFactor(this.club);
    const sl = this.terrainSlopes();
    // puissance pour atterrir à la distance visée sur le vrai relief (sans vent) : dichotomie robuste
    const evalP = (pw) => {
      const l = shotLaunch({
        club: CLUBS[this.club], power: pw, acc: 0, preview: true, spinX: this.spin.x, spinY: this.spin.y,
        dir: this.aim, lieId: this.lie, surfTable: h.surf, equip: this.equip, slopeAlong: sl.along, slopeCross: sl.cross, rand: () => 0.5,
      });
      const rr = simulate(h, { x: ballP.x, y: ballP.y, z: ballP.z, ...l }, { record: true, carryOnly: true, noTrees: true, maxTime: 15 });
      return { p: pw, r: rr, err: Math.hypot(rr.land.x - ballP.x, rr.land.z - ballP.z) - this.targetDist };
    };
    let lo = 0.03, hi = 1.0;
    let best = evalP(clamp(this.powerForCarry(this.club, this.targetDist / lf), 0.03, 1.0));
    let cur = best;
    for (let it = 0; it < 8 && Math.abs(best.err) > 0.35; it++) {
      if (cur.err < 0) lo = cur.p; else hi = cur.p;
      if (hi - lo < 0.004) break;
      cur = evalP((lo + hi) / 2);
      if (Math.abs(cur.err) < Math.abs(best.err)) best = cur;
    }
    let p = best.p;
    const r = best.r;
    this.targetPower = p;
    this.target = { x: r.land.x, z: r.land.z };
    this.previewCarry = r.carry;
    const rad = clamp(r.carry * 0.02, 0.8, 5);
    this.ring.place(h, r.land.x, r.land.z, rad);
    this.ring.mesh.visible = true;
    if (this.settings.aimAssist) {
      const pts = [];
      const S3 = r.samples;
      let acc = 0, px = S3[0], py = S3[1], pz = S3[2];
      const step = clamp(r.carry / 28, 1.2, 6);
      for (let i = 1; i < r.count; i++) {
        if (i / r.count > 0.55) break;
        const x = S3[i * 3], y = S3[i * 3 + 1], z = S3[i * 3 + 2];
        acc += Math.hypot(x - px, y - py, z - pz);
        px = x; py = y; pz = z;
        if (acc >= step) { acc = 0; pts.push({ x, y, z }); }
      }
      this.arc.set(pts, 0.55);
      this.arc.mesh.visible = true;
    } else this.arc.clear();
  }

  camAim(instant = false) {
    const opts = {
      view: this.viewMode, putt: this.isPutt(), puttDist: this.distToPin(), target: this.target,
      targetDist: this.isPutt() ? this.distToPin() : this.previewCarry || this.targetDist, cup: this.hole.cup, instant,
    };
    this.cam.aim(this.ball, this.aim, opts);
    if (instant) this.cam.snap();
  }

  pushHud() {
    const h = this.hole;
    const c = CLUBS[this.club];
    const lf = this.lieFactor(this.club);
    const lieP = Math.round(lf * 100);
    this.hud.shotInfo({
      club: c, clubIndex: this.club,
      carry: c.putter ? PUTT_MAX : Math.round(this.tables[this.club].carry * lf),
      pin: this.distToPin(), elev: h.cup.y - this.groundY,
      lie: LIE_LABEL[this.lie] || '', liePct: lieP, target: this.isPutt() ? this.targetDist : this.previewCarry,
      putt: this.isPutt(), power: this.targetPower,
    });
    this.hud.holeInfo(this.holeInfo());
    this.hud.setSpin(this.spin, !this.isPutt());
    this.hud.meterConfigure(this.meterConfig());
  }

  meterConfig() {
    const c = CLUBS[this.club];
    const eq = equipFor(c, this.equip);
    const diff = { facile: 1.45, normal: 1, pro: 0.75 }[this.settings.difficulty] || 1;
    const spd = { facile: 0.85, normal: 1, pro: 1.15 }[this.settings.difficulty] || 1;
    let zone = (c.putter ? 0.1 : c.cat === 'wedges' ? 0.085 : c.cat === 'irons' ? 0.075 : 0.065) * eq.acc * diff;
    if (this.lie === S.DEEP) zone *= 0.8;
    if (this.lie === S.SAND) zone *= 0.85;
    return { zone, target: this.targetPower, putt: c.putter, speed: spd, max: c.putter ? PUTT_MAX : null };
  }

  // ---------- entrées joueur ----------
  dragAim(dx, dy) {
    if (this.state !== 'aim') return;
    const putt = this.isPutt();
    const k = putt ? 0.0011 : this.viewMode === 'target' ? 0.0016 : 0.0026;
    this.aim -= dx * k;
    if (dy) {
      if (putt) this.targetDist = clamp(this.targetDist - dy * 0.02, 0.3, PUTT_MAX * 1.1);
      else {
        const maxC = this.tables[this.club].carry * this.lieFactor(this.club);
        this.targetDist = clamp(this.targetDist - dy * (0.05 + this.targetDist * 0.004), 3, maxC * 1.08);
      }
    }
    this.placeGolfer();
    this.refreshPreview();
    this.camAim();
    this.pushHud();
  }

  cycleView() {
    if (this.state !== 'aim') return;
    if (this.isPutt()) this.viewMode = this.viewMode === 'top' ? 'normal' : 'top';
    else this.viewMode = this.viewMode === 'target' ? 'normal' : 'target';
    this.camAim();
    this.sound.play('tick');
  }

  changeClub(delta) {
    if (this.state !== 'aim') return;
    let ci = this.club + delta;
    if (ci < 0) ci = CLUBS.length - 1;
    if (ci >= CLUBS.length) ci = 0;
    if (CLUBS[ci].id === 'D' && this.lie !== S.TEE && this.lie !== S.FAIRWAY) ci = delta > 0 ? 1 : CLUBS.length - 1;
    this.setClub(ci);
    this.sound.play('tick');
  }

  setSpin(x, y) {
    if (this.state !== 'aim' || this.isPutt()) return;
    this.spin.x = x; this.spin.y = y;
    this.refreshPreview();
    this.pushHud();
  }

  resetAim() {
    if (this.state !== 'aim') return;
    this.autoAim();
    this.placeGolfer();
    this.refreshPreview();
    this.camAim();
    this.pushHud();
  }

  swingTap() {
    this.sound.unlock();
    if (this.state === 'intro') { this.skipIntro(); return; }
    if (this.state === 'aim') {
      this.state = 'swing';
      this.hud.setMode('swing');
      this.hud.meterStart();
      this.sound.play('meter');
      return;
    }
    if (this.state === 'swing') {
      const ev = this.hud.meterTap();
      if (ev === 'lock') this.sound.play('meter');
      else if (ev && ev.type === 'hit') this.executeShot(ev.power, ev.acc);
    }
  }

  tapScreen() {
    if (this.state === 'intro') this.skipIntro();
    else if (this.state === 'flight') this.speed = this.speed > 1 ? 1 : 3.5;
    else if (this.state === 'result' && this.resultT > 0.4) this.resultT = 99;
  }

  skipIntro() {
    if (this.state !== 'intro') return;
    this.state = 'aim';
    this.hud.intro(false);
    this.hud.setMode('aim');
    this.camAim();
  }

  // ---------- exécution du coup ----------
  executeShot(power, acc) {
    const h = this.hole;
    const club = CLUBS[this.club];
    const rng = new RNG(this.seed + this.strokes * 977 + this.holeIndex * 31 + Math.floor(power * 1000));
    let init, info;
    const gust = 1 + rng.float(-0.12, 0.12);
    const ga = rng.float(-0.1, 0.1);
    const ca = Math.cos(ga), sa = Math.sin(ga);
    const wind = { x: (this.wind.x * ca - this.wind.z * sa) * gust, z: (this.wind.x * sa + this.wind.z * ca) * gust };
    const isPutt = club.putter;
    if (isPutt) {
      const l = puttLaunch({ power, acc, dir: this.aim, greenDecel: h.surf[S.GREEN].roll, equip: this.equip, rand: () => rng.next() });
      const n = h.normalAt(this.ball.x, this.ball.z);
      const vdn = l.vx * n.x + l.vz * n.z;
      init = { x: this.ball.x, y: this.groundY + BALL_R, z: this.ball.z, vx: l.vx - vdn * n.x, vy: -vdn * n.y, vz: l.vz - vdn * n.z, rolling: true };
      info = l;
      this.putts++;
    } else {
      const sl = this.terrainSlopes();
      const l = shotLaunch({
        club, power, acc, spinX: this.spin.x, spinY: this.spin.y, dir: this.aim, lieId: this.lie, surfTable: h.surf,
        equip: this.equip, slopeAlong: sl.along, slopeCross: sl.cross, rand: () => rng.next(),
      });
      init = { x: this.ball.x, y: this.ball.y, z: this.ball.z, ...l };
      info = l;
    }
    const pinIn = !isPutt && this.lie !== S.GREEN;
    const res = simulate(h, init, { wind, seed: rng.int(1, 1e6), pinIn, record: true });
    this.prevBall = { ...this.ball };
    this.strokes++;
    this.shotsTaken++;
    this.shot = { res, t: 0, putt: isPutt, club, power, acc, perfect: info.perfect, ev: 0, start: { ...this.ball }, lie: this.lie };
    this.speed = 1;
    // effets
    this.golfer.impact();
    this.golfer.lastTop = this.golfer.phi;
    const strength = Math.min(1.2, 0.4 + power * 0.7);
    if (isPutt) this.sound.play('putt', 0.5 + power);
    else {
      this.sound.play('swing', strength);
      this.sound.play(club.cat === 'woods' ? 'wood' : 'iron', strength);
    }
    if (info.perfect && !isPutt) { this.hud.message('Parfait !', '', 'perfect', 1100); this.sound.play('perfect'); }
    else if (Math.abs(acc) > 1.5) this.hud.message(acc < 0 ? 'Coup gratté !' : 'Coup raté !', '', 'bad', 1200);
    this.ring.mesh.visible = false;
    this.arc.clear();
    this.puttLine.clear();
    this.view.slope.mesh.visible = false;
    this.trail.reset();
    this.trail.mesh.visible = !isPutt;
    const dx = res.land.x - this.ball.x, dz = res.land.z - this.ball.z;
    const dl = Math.hypot(dx, dz) || 1;
    this.cam.startFlight({ start: { ...this.ball }, land: res.land, carry: res.carry, putt: isPutt, dir: { x: dx / dl, z: dz / dl }, side: rng.chance(0.5) ? 1 : -1 });
    this.state = 'flight';
    this.hud.setMode('flight');
  }

  playback(dt) {
    const sh = this.shot;
    const res = sh.res;
    sh.t += dt * this.speed;
    const fi = sh.t * 60;
    let i = Math.floor(fi);
    const done = i >= res.count - 1;
    if (done) i = res.count - 2;
    const f = done ? 1 : fi - i;
    const S3 = res.samples;
    const x = S3[i * 3] + (S3[i * 3 + 3] - S3[i * 3]) * f;
    const y = S3[i * 3 + 1] + (S3[i * 3 + 4] - S3[i * 3 + 1]) * f;
    const z = S3[i * 3 + 2] + (S3[i * 3 + 5] - S3[i * 3 + 2]) * f;
    this.ballPos = { x, y, z };
    const st = res.states[Math.min(i + 1, res.count - 1)];
    if (st === STATE.FLY) this.trail.push(x, y, z);
    // événements sonores
    while (sh.ev < res.events.length && res.events[sh.ev].t <= sh.t) {
      const e = res.events[sh.ev++];
      if (e.type === 'bounce') {
        const sid = e.surf;
        if (sid === S.SAND) this.sound.play('sand');
        else if (sid === S.GREEN || sid === S.FRINGE) this.sound.play('green', e.v);
        else this.sound.play('land', e.v);
      } else if (e.type === 'tree') this.sound.play('tree');
      else if (e.type === 'pin') { this.sound.play('pin'); this.hud.message('Dans le mât !', '', 'info', 1000); }
      else if (e.type === 'lip') this.sound.play('lip');
      else if (e.type === 'water') this.sound.play('splash');
      else if (e.type === 'holed') this.sound.play('cup');
    }
    this.cam.updateFlight(dt, this.ballPos, st, sh.t);
    // distance en direct
    this.hud.liveDistance(Math.hypot(x - sh.start.x, z - sh.start.z), Math.hypot(this.hole.cup.x - x, this.hole.cup.z - z), sh.putt);
    if (done) this.endShot();
  }

  endShot() {
    const sh = this.shot;
    const res = sh.res;
    const h = this.hole;
    this.state = 'result';
    this.resultT = 0;
    this.hud.setMode('result');
    const drive = Math.hypot(res.x - sh.start.x, res.z - sh.start.z);
    let msg = '', sub = '', cls = 'info';
    let penalty = 0;
    if (res.state === STATE.HOLED) {
      this.ball = { x: h.cup.x, y: h.cup.y, z: h.cup.z };
      this.holed = true;
      this.logShot(sh, drive, 'holed');
      if (this.isSingleShotChallenge()) return this.finishChallenge({ holed: true, distPin: 0, surface: 'green', drive, penalty: 0 });
      return this.holeComplete();
    }
    if (res.state === STATE.WATER) {
      penalty = 1;
      const drop = this.findDrop(res.lastDry);
      this.ball = { x: drop.x, z: drop.z, y: 0 };
      msg = 'Dans l\u2019eau !'; sub = 'Pénalité d\u2019un coup — balle replacée'; cls = 'bad';
    } else if (res.state === STATE.OB) {
      penalty = 1;
      this.ball = { ...this.prevBall };
      msg = 'Hors limites !'; sub = 'Pénalité d\u2019un coup — on rejoue'; cls = 'bad';
      this.sound.play('error');
    } else {
      this.ball = { x: res.x, z: res.z, y: res.y };
    }
    this.strokes += penalty;
    this.penalties += penalty;
    this.updateLie();
    if (!penalty) {
      const d = this.distToPin();
      const lieName = LIE_LABEL[this.lie];
      if (sh.putt) {
        msg = d < 1 ? 'Donné !' : `${d.toFixed(1)} m`;
        sub = d < 1 ? '' : 'restant';
        if (d < 2.5) this.sound.play('aww');
      } else {
        msg = lieName;
        sub = `${Math.round(drive)} m parcourus · ${d < 10 ? d.toFixed(1) : Math.round(d)} m du drapeau`;
        cls = this.lie === S.SAND || this.lie === S.DEEP ? 'warn' : this.lie === S.GREEN ? 'good' : 'info';
      }
    }
    this.logShot(sh, drive, penalty ? (res.state === STATE.WATER ? 'water' : 'ob') : SURF_KEY[this.lie]);
    if (sh.lie === S.TEE && !sh.putt && this.hole.par > 3 && !penalty) {
      this.firstDrive = { dist: drive, surface: SURF_KEY[this.lie] };
      const st = this.app.save.stats;
      if (this.lie === S.FAIRWAY && drive > (st.longestDrive || 0)) st.longestDrive = Math.round(drive);
    }
    this.hud.message(msg, sub, cls, 1800);
    this.resultInfo = { drive, penalty };
    // défi en un coup
    if (this.isSingleShotChallenge()) {
      return this.finishChallenge({ holed: false, distPin: this.distToPin(), surface: SURF_KEY[this.lie], drive, penalty, shots: 1 });
    }
    // abandon automatique au-delà de par + 5
    if (this.strokes >= h.par + 5) {
      this.pickedUp = true;
      setTimeout(() => this.holeComplete(true), this.wait(1400));
      this.state = 'wait';
    }
  }

  logShot(sh, dist, outcome) {
    this.holeLog.push({ club: sh.club.short, dist: Math.round(dist), outcome });
  }

  isSingleShotChallenge() {
    const ch = this.cfg.challenge;
    return ch && (ch.type === 'drive' || ch.type === 'proximity' || ch.type === 'green');
  }

  findDrop(p) {
    const h = this.hole;
    const pin = h.cup;
    const dp0 = Math.hypot(p.x - pin.x, p.z - pin.z);
    let best = null, bd = 1e9;
    for (let r = 0; r <= 24; r += 1) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
        if (!h.inBounds(x, z) || h.isOB(x, z)) continue;
        if (h.sample(h.dWater, x, z) < 1.5) continue;
        const sf = h.surfaceAt(x, z);
        if (sf === S.SAND || sf === S.WATER || sf === S.GREEN) continue;
        const dp = Math.hypot(x - pin.x, z - pin.z);
        if (dp < dp0 - 0.5) continue;
        const score = r + (sf === S.DEEP ? 3 : 0);
        if (score < bd) { bd = score; best = { x, z }; }
      }
      if (best && r > bd) break;
    }
    return best || { ...this.prevBall };
  }

  holeComplete(pickedUp = false) {
    const h = this.hole;
    this.state = 'holed';
    this.holedT = 0;
    const rel = this.strokes - h.par;
    const name = pickedUp ? 'Balle relevée' : scoreName(this.strokes, h.par);
    this.hud.setMode('result');
    if (!pickedUp) {
      const big = rel <= -1 || this.strokes === 1;
      this.hud.message(name, `${this.strokes} coup${this.strokes > 1 ? 's' : ''}`, big ? 'great' : rel <= 0 ? 'good' : 'info', 3000);
      this.sound.play('applause', rel <= -2 || this.strokes === 1 ? 1.6 : rel === -1 ? 1.1 : rel === 0 ? 0.6 : 0.25);
    }
    const result = { hole: this.holeIndex, par: h.par, strokes: this.strokes, rel, name, putts: this.putts, penalties: this.penalties, pickedUp, firstDrive: this.firstDrive, log: this.holeLog };
    this.results.push(result);
    this.updateStats(result);
    const ch = this.cfg.challenge;
    setTimeout(async () => {
      if (ch) {
        this.finishChallenge({ holed: !pickedUp, shots: this.strokes, rel, distPin: 0, surface: 'green', drive: 0, penalty: 0 });
        return;
      }
      if (this.cfg.onHoleDone) await this.cfg.onHoleDone(result, this);
      this.holeNo++;
      if (this.holeNo < this.holeList.length) this.loadHole(this.holeList[this.holeNo]);
      else this.endRound();
    }, this.wait(pickedUp ? 600 : 2600));
  }

  updateStats(r) {
    const st = this.app.save.stats;
    st.holes++;
    st.strokes += r.strokes;
    if (r.pickedUp) return;
    if (r.strokes === 1) st.aces++;
    if (r.rel <= -3) st.albatross++;
    else if (r.rel === -2) st.eagles++;
    else if (r.rel === -1) st.birdies++;
    else if (r.rel === 0) st.pars++;
    else if (r.rel === 1) st.bogeys++;
  }

  finishChallenge(o) {
    if (this.challengeDone) return;
    this.challengeDone = true;
    this.state = 'wait';
    setTimeout(() => this.cfg.onChallengeDone && this.cfg.onChallengeDone(o, this), this.wait(1500));
  }

  endRound() {
    this.state = 'idle';
    const st = this.app.save.stats;
    st.rounds++;
    if (this.cfg.onRoundDone) this.cfg.onRoundDone(this.results, this);
  }

  stop() {
    this.state = 'idle';
    this.sound.stopAmbient();
    if (this.view) { this.view.dispose(); this.view = null; }
    for (const o of this.objs) o.visible = false;
    this.challengeDone = false;
  }

  restartHole() {
    this.challengeDone = false;
    this.results = this.results.filter((r) => r.hole !== this.holeIndex);
    return this.loadHole(this.holeIndex);
  }

  // ---------- boucle ----------
  update(dt) {
    if (!this.view) return;
    this.time += dt;
    const g = this.golfer;
    switch (this.state) {
      case 'intro':
        if (this.cam.updateFlyover(dt)) this.skipIntro();
        g.update(dt);
        break;
      case 'aim':
        g.update(dt);
        break;
      case 'swing': {
        const m = this.hud.meterUpdate(dt);
        if (m && m.type === 'hit') { this.executeShot(m.power, m.acc); break; }
        const put = this.isPutt();
        const top = (v) => (put ? 0.06 + 0.5 * v : 0.25 + 3.35 * Math.min(v, 1.1));
        const st = this.hud.meterState();
        let phi = 0;
        if (st.phase === 'power') phi = top(st.v);
        else if (st.phase === 'return') phi = top(st.power) * clamp(st.v / Math.max(st.power, 0.01), 0, 1);
        g.state = 'swing';
        g.update(dt, phi);
        break;
      }
      case 'flight':
        g.update(dt);
        this.playback(dt);
        break;
      case 'result':
        g.update(dt);
        this.resultT += dt;
        if (this.resultT > 1.9) {
          this.state = 'aim';
          this.hud.setMode('aim');
          this.trail.mesh.visible = false;
          this.ballPos = null;
          this.prepareShot();
        }
        break;
      case 'holed':
        this.holedT += dt;
        g.update(dt);
        if (this.holedT > 0.6) this.cam.orbit(this.hole.cup, this.holedT);
        break;
      default:
        g.update(dt);
    }
    // balle
    const bp = this.ballPos || this.ball;
    const gy = this.hole.heightAt(bp.x, bp.z);
    this.ballV.setPos(bp.x, bp.y, bp.z, gy, this.onTee && this.state !== 'flight' && this.state !== 'result', this.r3d.camera.position, this.r3d.height, this.r3d.camera.fov);
    this.ballV.group.visible = this.state !== 'holed' || this.holedT < 0.2;
    this.cam.update(dt);
    if (this.state === 'flight' || this.state === 'result') this.trail.update(this.r3d.camera, this.state === 'result' ? Math.max(0, 1 - this.resultT) : 1);
    const aiming = this.state === 'aim' || this.state === 'swing';
    this.ring.mesh.visible = aiming;
    this.arc.mesh.visible = aiming && !this.isPutt();
    this.puttLine.mesh.visible = aiming && this.isPutt();
    const puttingNow = (aiming && this.isPutt()) || (this.shot && this.shot.putt && (this.state === 'flight' || this.state === 'result'));
    const pinVisible = this.state === 'holed' || !(puttingNow || this.lie === S.GREEN);
    this.view.update(dt, this.time, this.r3d.camera.position, pinVisible);
    const scale = Math.min(this.r3d.dpr, 2);
    this.arc.mat.uniforms.uScale.value = scale;
    this.puttLine.mat.uniforms.uScale.value = scale;
    this.view.slope.mat.uniforms.uScale.value = scale;
    // focus des ombres : la balle si elle vole, sinon le joueur
    if (this.state === 'flight' && this.ballPos) this.r3d.setFocus(bp.x, gy, bp.z);
    else this.r3d.setFocus(this.ball.x, this.groundY || 0, this.ball.z);
    // HUD dynamique
    this.hud.windAngle(this.wind, this.r3d.camera);
    this.hud.minimapUpdate(this.hole, bp, this.state === 'aim' || this.state === 'swing' ? this.target : null, this.aim);
  }
}
