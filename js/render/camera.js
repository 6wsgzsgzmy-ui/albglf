// Réalisation caméra façon retransmission TV : visée, suivi du vol, caméra d'atterrissage, survol du trou.
import * as THREE from 'three';

const tmp = new THREE.Vector3();

export class CameraDirector {
  constructor(camera, hole) {
    this.cam = camera;
    this.hole = hole;
    this.pos = camera.position.clone();
    this.look = new THREE.Vector3();
    this.dPos = new THREE.Vector3();
    this.dLook = new THREE.Vector3();
    this.k = 4;
    this.mode = 'aim';
    this.view = 'normal';
    this.fly = null;
    this.shake = 0;
  }

  setHole(hole) { this.hole = hole; }

  groundClamp(v, margin = 1.2) {
    const h = this.hole.heightAt(v.x, v.z);
    if (v.y < h + margin) v.y = h + margin;
    return v;
  }

  // --- visée ---
  aim(ball, aim, opts) {
    const H = this.hole;
    const fx = Math.sin(aim), fz = Math.cos(aim);
    const rx = -fz, rz = fx;
    this.mode = 'aim';
    const view = opts.view || 'normal';
    if (view === 'target' && opts.target) {
      const t = opts.target;
      const d = Math.hypot(t.x - ball.x, t.z - ball.z);
      const back = Math.min(40, 10 + d * 0.15), up = Math.min(55, 14 + d * 0.18);
      this.dPos.set(t.x - fx * back, H.heightAt(t.x, t.z) + up, t.z - fz * back);
      this.dLook.set(t.x + fx * 6, H.heightAt(t.x, t.z), t.z + fz * 6);
    } else if (view === 'top') {
      const c = opts.cup;
      const mx = (ball.x + c.x) / 2, mz = (ball.z + c.z) / 2;
      const d = Math.hypot(c.x - ball.x, c.z - ball.z);
      this.dPos.set(mx - fx * (2 + d * 0.25), H.heightAt(mx, mz) + Math.max(6, d * 0.9), mz - fz * (2 + d * 0.25));
      this.dLook.set(mx + fx * 0.5, H.heightAt(mx, mz), mz + fz * 0.5);
    } else if (opts.putt) {
      const d = opts.puttDist || 5;
      const back = d > 12 ? 3.6 : 3.0, up = d > 12 ? 1.6 : 1.25;
      this.dPos.set(ball.x - fx * back + rx * 0.3, ball.y + up, ball.z - fz * back + rz * 0.3);
      const lk = Math.min(d, 18);
      this.dLook.set(ball.x + fx * lk, H.heightAt(ball.x + fx * lk, ball.z + fz * lk) + 0.2, ball.z + fz * lk);
    } else {
      const td = Math.min(opts.targetDist || 60, 200);
      this.dPos.set(ball.x - fx * 5.3 - rx * 0.9, ball.y + 1.85, ball.z - fz * 5.3 - rz * 0.9);
      const lx = ball.x + fx * td * 0.55, lz = ball.z + fz * td * 0.55;
      this.dLook.set(lx, Math.max(H.heightAt(lx, lz), ball.y - td * 0.05) + 2.0, lz);
    }
    this.groundClamp(this.dPos, view === 'normal' && opts.putt ? 0.5 : 1.0);
    this.k = opts.instant ? 1000 : 3.2;
  }

  // --- vol de la balle ---
  startFlight(info) {
    this.mode = 'flight';
    this.fl = info; // {start, land, end, carry, putt, dir}
    this.flT = 0;
    this.landCam = null;
    const s = info.start;
    // caméra d'atterrissage placée près du point de chute, de biais
    if (!info.putt && info.carry > 70) {
      const L = info.land;
      let dx = L.x - s.x, dz = L.z - s.z;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
      const side = info.side || 1;
      const back = Math.min(32, 14 + info.carry * 0.06);
      const c = new THREE.Vector3(L.x - dx * back + -dz * side * 11, 0, L.z - dz * back + dx * side * 11);
      c.y = Math.max(this.hole.heightAt(c.x, c.z), L.y) + 6.5;
      this.landCam = c;
    }
  }

  updateFlight(dt, ball, state, t) {
    const fl = this.fl;
    this.flT += dt;
    if (fl.putt) {
      // suit la balle de biais, du côté opposé au golfeur
      const rx = -fl.dir.z, rz = fl.dir.x;
      tmp.set(ball.x - fl.dir.x * 2.4 + rx * 1.1, ball.y + 1.35, ball.z - fl.dir.z * 2.4 + rz * 1.1);
      this.dPos.lerp(tmp, Math.min(1, dt * 2.2));
      this.dLook.set(ball.x + fl.dir.x * 1.2, ball.y, ball.z + fl.dir.z * 1.2);
      this.k = 3;
    } else if (this.landCam && this.flT > 0.9) {
      this.dPos.copy(this.landCam);
      this.dLook.set(ball.x, ball.y, ball.z);
      this.k = this.flT < 1.3 ? 3.5 : 12;
      if (this.flT < 1.25) this.k = 50; // coupe franche
    } else if (!this.landCam) {
      // coup court : caméra qui suit
      tmp.set(ball.x - fl.dir.x * 7, ball.y + 3.2, ball.z - fl.dir.z * 7);
      this.groundClamp(tmp, 1.5);
      this.dPos.lerp(tmp, Math.min(1, dt * 1.6));
      this.dLook.set(ball.x, ball.y, ball.z);
      this.k = 4;
    } else {
      // départ : la caméra reste et suit la balle des yeux
      this.dLook.lerp(tmp.set(ball.x, ball.y, ball.z), Math.min(1, dt * 6));
      this.dPos.y += dt * 0.8;
      this.k = 5;
    }
  }

  // --- survol d'introduction ---
  startFlyover(dur = 5.5) {
    this.mode = 'flyover';
    this.fly = { t: 0, dur };
  }

  updateFlyover(dt) {
    const H = this.hole;
    const f = this.fly;
    f.t += dt;
    const u = Math.min(1, f.t / f.dur);
    const e = u * u * (3 - 2 * u);
    const s = -30 + e * (H.len + 10);
    const p = H.pathAt(s);
    const ahead = H.pathAt(Math.min(H.len + 15, s + 90));
    const h = H.heightAt(p.x, p.z);
    const alt = 40 - 18 * e;
    this.dPos.set(p.x - Math.sin(p.h) * 10, h + alt, p.z - Math.cos(p.h) * 10);
    this.dLook.set(ahead.x, H.heightAt(ahead.x, ahead.z), ahead.z);
    this.k = f.t < 0.05 ? 1000 : 3;
    return u >= 1;
  }

  // --- célébration autour du trou ---
  orbit(center, t) {
    this.mode = 'orbit';
    const a = t * 0.35;
    this.dPos.set(center.x + Math.sin(a) * 5, center.y + 2.2, center.z + Math.cos(a) * 5);
    this.dLook.set(center.x, center.y + 0.3, center.z);
    this.k = 2;
  }

  update(dt) {
    const a = 1 - Math.exp(-dt * this.k);
    this.pos.lerp(this.dPos, a);
    this.look.lerp(this.dLook, Math.min(1, a * 1.3));
    this.groundClamp(this.pos, 0.35);
    this.cam.position.copy(this.pos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2);
      this.cam.position.x += (Math.random() - 0.5) * this.shake * 0.05;
      this.cam.position.y += (Math.random() - 0.5) * this.shake * 0.05;
    }
    this.cam.lookAt(this.look);
  }

  snap() {
    this.pos.copy(this.dPos);
    this.look.copy(this.dLook);
    this.update(0);
  }
}
