// Golfeur stylisé articulé et animation du swing (pilotée par la jauge).
// Repère local : X = vers la cible, Y = haut, Z = vers la balle (le golfeur fait face à +Z).
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();

const LIE = { wood: 50, hybrid: 55, iron: 60, wedge: 63, putter: 73 };

export class Golfer {
  constructor(colors = {}) {
    this.root = new THREE.Group();
    const C = {
      skin: colors.skin || '#f0c08f', shirt: colors.shirt || '#e53935', pants: colors.pants || '#28344a',
      cap: colors.cap || '#ffffff', shoes: colors.shoes || '#f5f5f5', glove: '#ffffff', hair: colors.hair || '#4a3020',
    };
    const M = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    this.mats = { skin: M(C.skin, 0.6), shirt: M(C.shirt, 0.8), pants: M(C.pants, 0.85), cap: M(C.cap, 0.6), shoes: M(C.shoes, 0.5), glove: M(C.glove, 0.6), hair: M(C.hair, 0.9), steel: new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.85, roughness: 0.25 }), dark: M('#1d1f24', 0.4), grip: M('#202020', 0.9) };
    this.segs = {};
    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    const sph = new THREE.SphereGeometry(1, 14, 10);
    const add = (name, mat, r, isSph = false) => {
      const m = new THREE.Mesh(isSph ? sph : unitCyl, mat);
      m.castShadow = true;
      m.userData.r = r;
      if (isSph) m.scale.setScalar(r);
      this.root.add(m);
      this.segs[name] = m;
      return m;
    };
    // jambes
    for (const s of ['L', 'R']) {
      add('thigh' + s, this.mats.pants, 0.092);
      add('shin' + s, this.mats.pants, 0.072);
      add('knee' + s, this.mats.pants, 0.082, true);
      add('hipj' + s, this.mats.pants, 0.095, true);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.26), this.mats.shoes);
      shoe.castShadow = true;
      this.root.add(shoe);
      this.segs['shoe' + s] = shoe;
      add('uarm' + s, this.mats.shirt, 0.058);
      add('farm' + s, this.mats.skin, 0.045);
      add('shoulder' + s, this.mats.shirt, 0.07, true);
      add('elbow' + s, this.mats.skin, 0.048, true);
      add('hand' + s, s === 'L' ? this.mats.glove : this.mats.skin, 0.047, true);
    }
    // bassin et torse
    const pelvis = new THREE.Mesh(sph, this.mats.pants);
    pelvis.scale.set(0.19, 0.13, 0.14);
    pelvis.castShadow = true;
    this.root.add(pelvis);
    this.segs.pelvis = pelvis;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.3, 4, 12), this.mats.shirt);
    torso.castShadow = true;
    this.root.add(torso);
    this.segs.torso = torso;
    const neck = add('neck', this.mats.skin, 0.055);
    // tête + casquette
    const head = new THREE.Group();
    const skull = new THREE.Mesh(sph, this.mats.skin);
    skull.scale.set(0.115, 0.13, 0.12);
    skull.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.mats.cap);
    cap.position.y = 0.025;
    cap.scale.set(1, 0.85, 1.02);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 14, 1, false, -Math.PI / 2, Math.PI), this.mats.cap);
    brim.position.set(0, 0.03, 0.08);
    brim.scale.set(1, 1, 1.15);
    const hair = new THREE.Mesh(sph, this.mats.hair);
    hair.scale.set(0.118, 0.08, 0.1);
    hair.position.set(0, -0.01, -0.03);
    const nose = new THREE.Mesh(sph, this.mats.skin);
    nose.scale.set(0.02, 0.025, 0.02);
    nose.position.set(0, -0.02, 0.118);
    head.add(skull, cap, brim, hair, nose);
    head.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.root.add(head);
    this.segs.head = head;
    // club
    this.club = new THREE.Group();
    this.root.add(this.club);
    this.clubKind = null;
    this.setClub({ head: 'iron', len: 0.94 });
    this.phi = 0;
    this.state = 'address';
    this.anim = 0;
    this.idleT = 0;
    this.lookTarget = 0;
    this.setPose(0);
  }

  setClub(club) {
    const kind = club.head;
    const len = club.len;
    this.lie = (LIE[kind] * Math.PI) / 180;
    this.clubLen = len;
    this.putter = kind === 'putter';
    // géométrie de l'adresse
    const hy = 0.025 + len * Math.sin(this.lie) * 0.93;
    const hz = this.putter ? 0.3 : 0.36;
    this.ballDist = hz + len * Math.cos(this.lie) * 0.93;
    this.handsAddr = new THREE.Vector3(kind === 'wood' ? -0.02 : 0.04, hy, hz);
    this.ballLocal = new THREE.Vector3(kind === 'wood' ? 0.1 : 0.0, 0.02, this.ballDist);
    this.stance = kind === 'wood' ? 0.25 : kind === 'putter' ? 0.15 : kind === 'wedge' ? 0.17 : 0.21;
    this.pivot = new THREE.Vector3(0, hy + 0.55, 0.15);
    // axe de rotation du swing (plan incliné)
    const plane = this.putter ? 80 : kind === 'wood' ? 52 : 58;
    const pr = (plane * Math.PI) / 180;
    this.axis = new THREE.Vector3(0, -Math.cos(pr), -Math.sin(pr)).normalize();
    this.armVec = new THREE.Vector3().subVectors(this.handsAddr, this.pivot);
    this.shaftDir = new THREE.Vector3().subVectors(this.ballLocal, this.handsAddr).normalize();
    // maillage du club
    while (this.club.children.length) this.club.remove(this.club.children[0]);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0045, len, 6), this.mats.steel);
    shaft.position.y = -len / 2;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.26, 8), this.mats.grip);
    grip.position.y = -0.11;
    let headMesh;
    if (kind === 'wood' || kind === 'hybrid') {
      const s = kind === 'wood' ? 1 : 0.75;
      headMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), this.mats.dark);
      headMesh.scale.set(0.055 * s, 0.03 * s, 0.06 * s);
      headMesh.position.set(0, -len - 0.005, 0.045 * s);
    } else if (kind === 'putter') {
      headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.11), this.mats.steel);
      headMesh.position.set(0, -len, 0.045);
    } else {
      headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.055, 0.085), this.mats.steel);
      headMesh.position.set(0, -len, 0.035);
      headMesh.rotation.x = 0.15;
    }
    for (const m of [shaft, grip, headMesh]) { m.castShadow = true; this.club.add(m); }
    this.clubKind = kind;
    this.setPose(this.phi || 0);
  }

  // place le golfeur à côté de la balle, orienté vers la cible
  place(ballX, ballY, ballZ, aim, heightAt) {
    const fx = Math.sin(aim), fz = Math.cos(aim);
    const rx = -fz, rz = fx; // droite
    const bx = this.ballLocal.x;
    const gx = ballX - rx * this.ballDist - fx * bx;
    const gz = ballZ - rz * this.ballDist - fz * bx;
    let gy = ballY - 0.02;
    if (heightAt) {
      const l = heightAt(gx + fx * this.stance, gz + fz * this.stance);
      const r = heightAt(gx - fx * this.stance, gz - fz * this.stance);
      gy = Math.min(l, r, heightAt(gx, gz));
    }
    this.root.position.set(gx, gy, gz);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(fx, 0, fz), UP, new THREE.Vector3(rx, 0, rz));
    this.root.quaternion.setFromRotationMatrix(m);
  }

  seg(name, a, b) {
    const m = this.segs[name];
    v1.subVectors(b, a);
    const len = v1.length();
    m.position.addVectors(a, b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, v1.normalize());
    const r = m.userData.r;
    m.scale.set(r, Math.max(0.001, len), r);
  }
  joint(name, p) { this.segs[name].position.copy(p); }

  // pose du swing : phi > 0 = montée (rad), phi < 0 = traversée/finish
  setPose(phi) {
    this.phi = phi;
    const put = this.putter;
    const P = this.pivot;
    const maxTurn = put ? 0 : 1.55;
    // rotation des épaules autour de la colonne
    let turn = put ? 0 : phi > 0 ? Math.min(phi * 0.42, maxTurn) : Math.max(phi * 0.5, -1.75);
    const hipTurn = turn * 0.45;
    // mains
    const hinge = put ? 0 : phi > 0 ? 1.45 * smooth(0.0, 3.1, phi) : -1.3 * smooth(0, -2.6, phi);
    q1.setFromAxisAngle(this.axis, phi);
    const hands = v2.copy(this.armVec).applyQuaternion(q1).add(P);
    // léger déplacement du poids vers la cible au finish
    const shift = put ? 0 : phi < 0 ? smooth(0, -2.5, phi) * 0.12 : -smooth(0, 3, phi) * 0.03;
    hands.x += shift * 0.5;
    const handsW = hands.clone();
    // club
    q1.setFromAxisAngle(this.axis, phi + hinge);
    const cdir = v3.copy(this.shaftDir).applyQuaternion(q1);
    this.club.position.copy(handsW).addScaledVector(cdir, -0.05);
    this.club.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), cdir);
    // bassin, colonne, épaules
    const hips = new THREE.Vector3(shift, 0.9, -0.17);
    const spineTop = new THREE.Vector3(P.x + shift * 0.6, P.y, P.z);
    const spineDir = new THREE.Vector3().subVectors(spineTop, hips).normalize();
    const sh = new THREE.Vector3(0.19, 0, 0).applyAxisAngle(spineDir, turn);
    const shL = new THREE.Vector3().addVectors(spineTop, sh);
    const shR = new THREE.Vector3().subVectors(spineTop, sh);
    this.segs.pelvis.position.copy(hips);
    this.segs.pelvis.quaternion.setFromAxisAngle(UP, hipTurn);
    const torso = this.segs.torso;
    torso.position.addVectors(hips, spineTop).multiplyScalar(0.5).addScaledVector(spineDir, 0.05);
    torso.quaternion.setFromUnitVectors(UP, spineDir);
    q1.setFromAxisAngle(spineDir, turn);
    torso.quaternion.premultiply(q1);
    torso.scale.set(1, 1, 0.78);
    // cou et tête
    const neckBase = spineTop.clone().addScaledVector(spineDir, 0.08);
    const headPos = spineTop.clone().addScaledVector(spineDir, 0.24).add(new THREE.Vector3(0, 0.02, 0.02));
    this.seg('neck', neckBase, headPos);
    const head = this.segs.head;
    head.position.copy(headPos);
    // la tête regarde la balle puis suit la cible
    const look = phi < -0.9 ? smooth(-0.9, -2.2, phi) : 0;
    head.quaternion.setFromEuler(new THREE.Euler(0.55 - look * 0.6, look * 1.25 + turn * 0.15, 0, 'YXZ'));
    // jambes (genoux fléchis)
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      const hip = new THREE.Vector3(hips.x + sg * 0.11, 0.87, hips.z);
      const foot = new THREE.Vector3(sg * this.stance, 0.08, 0.0);
      let knee = new THREE.Vector3((hip.x + foot.x) / 2 + sg * 0.015, 0.47, 0.13);
      if (s === 'R' && phi < -0.5) {
        // genou arrière qui pivote au finish
        const k = smooth(-0.5, -2.4, phi);
        knee.x += 0.12 * k; knee.z += 0.05 * k;
        foot.y += 0.04 * k;
      }
      this.seg('thigh' + s, hip, knee);
      this.seg('shin' + s, knee, foot);
      this.joint('knee' + s, knee);
      this.joint('hipj' + s, hip);
      const shoe = this.segs['shoe' + s];
      shoe.position.set(foot.x, 0.04 + (foot.y - 0.09), foot.z + 0.05);
      shoe.rotation.set(s === 'R' ? -0.5 * smooth(-0.5, -2.4, phi) : 0, sg * 0.25, 0);
    }
    // bras (coude plié selon la distance épaule-mains)
    const handL = handsW.clone().addScaledVector(cdir, -0.02);
    const handR = handsW.clone().addScaledVector(cdir, 0.075);
    this.arm('L', shL, handL, phi > 0 ? 0.15 : 0.6);
    this.arm('R', shR, handR, phi > 0 ? 0.85 : 0.25);
  }

  arm(s, sh, hand, bend) {
    const L1 = 0.3, L2 = 0.29;
    const d = sh.distanceTo(hand);
    const mid = new THREE.Vector3().addVectors(sh, hand).multiplyScalar(0.5);
    let off = 0;
    if (d < L1 + L2) off = Math.sqrt(Math.max(0, L1 * L1 - (d / 2) * (d / 2)));
    // direction de pliage : vers le bas et l'extérieur
    const dir = new THREE.Vector3().subVectors(hand, sh).normalize();
    const out = new THREE.Vector3(s === 'L' ? 0.4 : -0.4, -1, -0.6).normalize();
    out.addScaledVector(dir, -out.dot(dir)).normalize();
    const elbow = mid.addScaledVector(out, off * (0.35 + bend));
    this.seg('uarm' + s, sh, elbow);
    this.seg('farm' + s, elbow, hand);
    this.joint('shoulder' + s, sh);
    this.joint('elbow' + s, elbow);
    this.joint('hand' + s, hand);
  }

  // --- animation ---
  backswing(power) {
    this.state = 'swing';
    const top = this.putter ? 0.12 + 0.55 * power : 0.45 + 3.6 * Math.min(power, 1.1);
    this.target = top;
  }
  downswing(frac) {
    // frac : 1 = sommet, 0 = impact
    this.state = 'swing';
    this.target = this.topPhi * frac;
  }
  impact() {
    this.state = 'follow';
    this.anim = 0;
  }
  address() {
    this.state = 'address';
    this.anim = 0;
    this.setPose(0);
  }

  update(dt, swingPhi) {
    this.idleT += dt;
    if (this.state === 'address') {
      const w = Math.sin(this.idleT * 1.4) * 0.025;
      this.setPose(w);
      this.root.children.forEach(() => {});
    } else if (this.state === 'swing') {
      if (swingPhi !== undefined) this.setPose(swingPhi);
    } else if (this.state === 'follow') {
      this.anim += dt;
      const dur = this.putter ? 0.35 : 0.55;
      const fin = this.putter ? -(this.lastTop || 0.4) * 0.9 : -3.3;
      const k = Math.min(1, this.anim / dur);
      const e = 1 - Math.pow(1 - k, 3);
      this.setPose(fin * e);
      if (this.anim > dur + 2.2 && !this.hold) this.state = 'finish';
    }
  }
}

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
