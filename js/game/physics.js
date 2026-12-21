// Moteur physique de la balle de golf.
// Vol : gravité + traînée + portance (effet Magnus) avec vent dépendant de l'altitude.
// Impact : modèle de type Penner (cratère dans le gazon, restitution dépendant de la vitesse,
//          frottement de Coulomb → la balle peut « mordre » ou revenir avec du rétro).
// Roulé : balle roulante (5/7 g sinθ) + résistance propre à chaque surface.
import { S } from './surfaces.js';
import { mulberry32 } from '../core/rng.js';

export const BALL_R = 0.021335; // m
export const BALL_M = 0.04593; // kg
export const BALL_A = Math.PI * BALL_R * BALL_R;
export const CUP_R = 0.054;
export const PIN_R = 0.0125;
export const PIN_H = 2.13;
export const G = 9.81;

// Coefficients aérodynamiques (calibrés sur des données de vol TrackMan, voir tools/calibrate.mjs)
export const AERO = {
  cd0: 0.24,
  cd1: 0.214,
  clMax: 0.31,
  clS0: 0.129,
  clLin: 0.056,
  spinTau: 22, // s — décroissance de la rotation
};

const DT = 1 / 240;
const SAMPLE_EVERY = 4; // 60 échantillons/s
const SKID_V = 3.2; // m/s — au-delà, la balle glisse/sautille dans l'herbe
const MAX_SAMPLES = 60 * 75;

export const STATE = { FLY: 1, ROLL: 2, REST: 3, HOLED: 4, WATER: 5, OB: 6 };

// Vent : profil logarithmique (quasi nul au ras du sol, plus fort en hauteur)
export function windProfile(h) {
  const z0 = 0.03;
  const hh = h < 0.05 ? 0.05 : h;
  const f = Math.log(hh / z0) / Math.log(10 / z0);
  return f < 0 ? 0 : f > 1.3 ? 1.3 : f;
}

// Coefficient de restitution normal (Penner 2002) en fonction de la vitesse d'impact
function pennerE(vn) {
  if (vn > 20) return 0.12;
  return 0.510 - 0.0375 * vn + 0.000903 * vn * vn;
}

/**
 * Simule un coup complet.
 * @param world  monde physique (voir HoleWorld) : heightAt, normalAt, surfaceAt, waterLevelAt,
 *               isOB, inBounds, treesNear, cup, surf, rho
 * @param init   {x,y,z, vx,vy,vz, wx,wy,wz, rolling}
 * @param opts   {wind:{x,z}, seed, pinIn, record, maxTime, carryOnly, noTrees}
 */
export function simulate(world, init, opts = {}) {
  const wind = opts.wind || { x: 0, z: 0 };
  const rho = world.rho || 1.225;
  const rnd = mulberry32((opts.seed || 1) >>> 0);
  const pinIn = !!opts.pinIn;
  const record = opts.record !== false;
  const maxTime = opts.maxTime || 60;
  const carryOnly = !!opts.carryOnly;
  const cup = world.cup || null;
  const surf = world.surf;
  const n = { x: 0, y: 1, z: 0 };

  let x = init.x, y = init.y, z = init.z;
  let vx = init.vx, vy = init.vy, vz = init.vz;
  let wx = init.wx || 0, wy = init.wy || 0, wz = init.wz || 0;
  let state = init.rolling ? STATE.ROLL : STATE.FLY;

  const samples = record ? new Float32Array(MAX_SAMPLES * 3) : null;
  const sstates = record ? new Uint8Array(MAX_SAMPLES) : null;
  let ns = 0;
  const events = [];

  const k = (0.5 * rho * BALL_A) / BALL_M;
  const spinDecay = Math.exp(-DT / AERO.spinTau);
  const startX = x, startY = y, startZ = z;
  let apex = y;
  let land = null;
  let flightTime = 0;
  let t = 0;
  let step = 0;
  let lastDryX = x, lastDryZ = z;
  let inCup = false;
  let bounces = 0;
  let restSurface = -1;
  let stillTime = 0;
  let skidding = false; // vrai après un atterrissage, jusqu'à ce que la balle ralentisse

  const push = () => {
    if (!record || ns >= MAX_SAMPLES) return;
    samples[ns * 3] = x; samples[ns * 3 + 1] = y; samples[ns * 3 + 2] = z;
    sstates[ns] = state;
    ns++;
  };
  push();

  const finish = (st) => {
    state = st;
    push();
  };

  while (t < maxTime) {
    t += DT;
    step++;

    if (state === STATE.FLY) {
      const gh = world.heightAt(x, z);
      const hag = y - gh;
      const wf = windProfile(hag);
      const rvx = vx - wind.x * wf, rvy = vy, rvz = vz - wind.z * wf;
      const sp = Math.sqrt(rvx * rvx + rvy * rvy + rvz * rvz);
      const om = Math.sqrt(wx * wx + wy * wy + wz * wz);
      const Sp = sp > 0.5 ? (BALL_R * om) / sp : 0;
      // légère crise de traînée à basse vitesse (balles lentes freinent plus)
      const cd = AERO.cd0 + AERO.cd1 * Sp + (sp < 25 ? 0.06 * (1 - sp / 25) : 0);
      const cl = AERO.clMax * (1 - Math.exp(-Sp / AERO.clS0)) + AERO.clLin * Sp;
      let ax = -k * cd * sp * rvx;
      let ay = -k * cd * sp * rvy - G;
      let az = -k * cd * sp * rvz;
      if (om > 1e-3 && sp > 0.5) {
        const lx = wy * rvz - wz * rvy;
        const ly = wz * rvx - wx * rvz;
        const lz = wx * rvy - wy * rvx;
        const lm = Math.sqrt(lx * lx + ly * ly + lz * lz);
        if (lm > 1e-9) {
          const f = (k * cl * sp * sp) / lm;
          ax += lx * f; ay += ly * f; az += lz * f;
        }
      }
      vx += ax * DT; vy += ay * DT; vz += az * DT;
      x += vx * DT; y += vy * DT; z += vz * DT;
      wx *= spinDecay; wy *= spinDecay; wz *= spinDecay;
      if (y > apex) apex = y;
      if (!land) flightTime = t;

      if (!world.inBounds(x, z)) { finish(STATE.OB); break; }

      // Arbres
      if (!opts.noTrees && world.treesNear) {
        const trees = world.treesNear(x, z);
        for (let i = 0; i < trees.length; i++) {
          const tr = trees[i];
          const top = Math.max(tr.cy + tr.cry, tr.gy + tr.th);
          if (y > top + BALL_R) continue;
          const dx = x - tr.x, dz = z - tr.z;
          const d2 = dx * dx + dz * dz;
          // tronc
          if (y < tr.gy + tr.th) {
            const rr = tr.tr + BALL_R;
            if (d2 < rr * rr) {
              const d = Math.sqrt(d2) || 1e-6;
              const nx = dx / d, nz = dz / d;
              const vn = vx * nx + vz * nz;
              if (vn < 0) {
                vx -= 1.5 * vn * nx; vz -= 1.5 * vn * nz;
                vx *= 0.75; vy *= 0.75; vz *= 0.75;
                wx *= 0.5; wy *= 0.5; wz *= 0.5;
                x = tr.x + nx * rr; z = tr.z + nz * rr;
                events.push({ t, type: 'tree', x, y, z, hard: true });
              }
            }
          }
          // feuillage : freine et dévie la balle
          if (tr.cry <= 0) continue;
          const ey = (y - tr.cy) / tr.cry;
          const e2 = d2 / (tr.crx * tr.crx) + ey * ey;
          if (e2 < 1) {
            const spd = Math.sqrt(vx * vx + vy * vy + vz * vz);
            const damp = Math.exp(-tr.leaf * DT);
            vx *= damp; vy *= damp; vz *= damp;
            const j = spd * 1.6 * DT;
            vx += (rnd() - 0.5) * j; vy += (rnd() - 0.5) * j; vz += (rnd() - 0.5) * j;
            if (rnd() < 2.2 * DT) {
              // branche : grosse déviation
              const s2 = spd * (0.25 + 0.3 * rnd());
              let rx = rnd() - 0.5, ry = rnd() - 0.6, rz = rnd() - 0.5;
              const rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
              vx = (rx / rl) * s2; vy = (ry / rl) * s2; vz = (rz / rl) * s2;
              wx *= 0.3; wy *= 0.3; wz *= 0.3;
              events.push({ t, type: 'tree', x, y, z });
            }
          }
        }
      }

      // Mât du drapeau
      if (pinIn && cup) {
        const dx = x - cup.x, dz = z - cup.z;
        const rr = PIN_R + BALL_R;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && y < cup.y + PIN_H && y > cup.y - 0.05) {
          const d = Math.sqrt(d2) || 1e-6;
          const nx = dx / d, nz = dz / d;
          const vn = vx * nx + vz * nz;
          if (vn < 0) {
            vx -= 1.35 * vn * nx; vz -= 1.35 * vn * nz;
            vx *= 0.7; vz *= 0.7;
            x = cup.x + nx * rr; z = cup.z + nz * rr;
            events.push({ t, type: 'pin', x, y, z });
          }
        }
      }

      // Eau
      const wl = world.waterLevelAt(x, z);
      if (wl === wl /* !NaN */) {
        if (y - BALL_R <= wl) {
          y = wl;
          events.push({ t, type: 'water', x, y, z });
          if (!land) land = { x, y, z };
          finish(STATE.WATER);
          break;
        }
      } else if (!world.isOB(x, z) && (step & 3) === 0) {
        lastDryX = x; lastDryZ = z;
      }

      // Sol
      const g2 = world.heightAt(x, z);
      if (y - BALL_R <= g2) {
        y = g2 + BALL_R;
        if (!land) {
          land = { x, y, z };
          if (carryOnly) { finish(STATE.REST); break; }
        }
        const sid = world.surfaceAt(x, z);
        if (sid === S.WATER) {
          events.push({ t, type: 'water', x, y, z });
          finish(STATE.WATER);
          break;
        }
        // balle qui plonge directement dans le trou
        if (cup) {
          const dcx = x - cup.x, dcz = z - cup.z;
          const sp2 = Math.sqrt(vx * vx + vy * vy + vz * vz);
          if (dcx * dcx + dcz * dcz < (CUP_R - BALL_R * 0.4) ** 2 && sp2 < 14) {
            x = cup.x; z = cup.z; y = cup.y - 0.06;
            events.push({ t, type: 'holed', x, y, z, dunk: true });
            finish(STATE.HOLED);
            break;
          }
        }
        world.normalAt(x, z, n);
        const P = surf[sid];
        const res = impact(P);
        bounces++;
        events.push({ t, type: 'bounce', x, y, z, surf: sid, v: res });
        if (!world.isOB(x, z)) { lastDryX = x; lastDryZ = z; }
        if (state === STATE.ROLL) {
          skidding = true;
          // projette la vitesse sur le plan tangent
          const vdn = vx * n.x + vy * n.y + vz * n.z;
          vx -= vdn * n.x; vy -= vdn * n.y; vz -= vdn * n.z;
        }
      }
    } else if (state === STATE.ROLL) {
      world.normalAt(x, z, n);
      const sid = world.surfaceAt(x, z);
      if (sid === S.WATER) {
        events.push({ t, type: 'water', x, y, z });
        finish(STATE.WATER);
        break;
      }
      const P = surf[sid];
      const gdot = -G * n.y;
      const gTx = -gdot * n.x;
      const gTy = -G - gdot * n.y;
      const gTz = -gdot * n.z;
      let ax = (5 / 7) * gTx, ay = (5 / 7) * gTy, az = (5 / 7) * gTz;
      const slopeA = Math.sqrt(ax * ax + ay * ay + az * az);
      let sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      // résistance au roulé + « glissade » de la balle qui arrive vite dans l'herbe
      if (skidding && sp < SKID_V) skidding = false;
      const dec = (P.roll + (skidding ? P.skid * (sp - SKID_V) : 0)) * n.y;
      if (sp < 0.012) {
        if (slopeA <= dec * 1.02) {
          stillTime += DT;
          vx = vy = vz = 0;
          if (stillTime > 0.05) { restSurface = sid; finish(STATE.REST); break; }
          continue;
        }
      } else {
        stillTime = 0;
        const ovx = vx, ovy = vy, ovz = vz;
        ax -= (dec * vx) / sp; ay -= (dec * vy) / sp; az -= (dec * vz) / sp;
        vx += ax * DT; vy += ay * DT; vz += az * DT;
        // la décélération ne doit pas inverser le mouvement si la pente ne l'impose pas
        if (vx * ovx + vy * ovy + vz * ovz < 0 && slopeA <= dec) {
          vx = vy = vz = 0;
        }
      }
      if (sp < 0.012) {
        // départ d'une balle immobile sur une pente forte
        vx += ax * DT; vy += ay * DT; vz += az * DT;
      }
      x += vx * DT; y += vy * DT; z += vz * DT;

      if (!world.inBounds(x, z)) { finish(STATE.OB); break; }

      const g2 = world.heightAt(x, z);
      const gap = y - BALL_R - g2;
      sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (gap > 0.004 && sp > 1.0) {
        // la balle décolle (crête, lèvre de bunker…)
        state = STATE.FLY;
      } else {
        y = g2 + BALL_R;
        world.normalAt(x, z, n);
        const vdn = vx * n.x + vy * n.y + vz * n.z;
        vx -= vdn * n.x; vy -= vdn * n.y; vz -= vdn * n.z;
        // conserve la norme (petites variations de pente)
        const sp2 = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (sp2 > 1e-6 && vdn > -0.5) {
          const f = sp / sp2;
          vx *= f; vy *= f; vz *= f;
        }
      }

      // Trou (modèle de Holmes : vitesse de capture selon le décentrage de la trajectoire)
      if (cup) {
        const dcx = x - cup.x, dcz = z - cup.z;
        const dc = Math.sqrt(dcx * dcx + dcz * dcz);
        const sp3 = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (dc < CUP_R) {
          if (!inCup) {
            inCup = true;
            const vh = Math.sqrt(vx * vx + vz * vz);
            const b = vh > 1e-4 ? Math.abs((dcx * vz - dcz * vx) / vh) : dc;
            const q = 1 - (b / CUP_R) * (b / CUP_R);
            const capture = (pinIn ? 2.6 : 1.6) * Math.sqrt(q > 0 ? q : 0) + 0.25;
            if (sp3 < capture) {
              x = cup.x + dcx * 0.3; z = cup.z + dcz * 0.3; y = cup.y - 0.05;
              events.push({ t, type: 'holed', x, y, z });
              finish(STATE.HOLED);
              break;
            } else if (b > CUP_R * 0.45) {
              // tour de trou : déviation et perte de vitesse
              const cross = vx * dcz - vz * dcx;
              const ang = (cross > 0 ? 1 : -1) * (0.2 + 0.6 * (1 - b / CUP_R));
              const c = Math.cos(ang), s = Math.sin(ang);
              const nvx = vx * c - vz * s, nvz = vx * s + vz * c;
              vx = nvx * 0.6; vz = nvz * 0.6; vy *= 0.6;
              events.push({ t, type: 'lip', x, y, z });
            } else {
              // trop fort : la balle saute par-dessus le trou
              vx *= 0.75; vz *= 0.75;
              events.push({ t, type: 'lip', x, y, z, over: true });
            }
          }
        } else {
          if (dc > CUP_R + 0.01) inCup = false;
          if (dc < CUP_R + BALL_R * 0.7 && sp3 < 0.25) {
            x = cup.x; z = cup.z; y = cup.y - 0.05;
            events.push({ t, type: 'holed', x, y, z, drop: true });
            finish(STATE.HOLED);
            break;
          }
        }
      }

      // Eau
      const wl = world.waterLevelAt(x, z);
      if (wl === wl) {
        if (y - BALL_R * 0.5 <= wl) {
          events.push({ t, type: 'water', x, y: wl, z });
          y = wl;
          finish(STATE.WATER);
          break;
        }
      } else if (!world.isOB(x, z)) {
        lastDryX = x; lastDryZ = z;
      }
    }

    if (step % SAMPLE_EVERY === 0) push();
  }

  if (state === STATE.FLY || state === STATE.ROLL) {
    restSurface = world.surfaceAt(x, z);
    finish(STATE.REST);
  }
  if (state === STATE.REST && world.isOB(x, z)) state = STATE.OB;
  if (restSurface < 0) restSurface = world.surfaceAt(x, z);

  const result = {
    state,
    x, y, z,
    land: land || { x, y, z },
    carry: land ? Math.hypot(land.x - startX, land.z - startZ) : 0,
    total: Math.hypot(x - startX, z - startZ),
    apex: apex - startY,
    flightTime,
    time: t,
    events,
    bounces,
    surface: restSurface,
    lastDry: { x: lastDryX, z: lastDryZ },
    samples,
    states: sstates,
    count: ns,
  };
  return result;

  // --- impact avec le sol (modifie l'état local) ---
  function impact(P) {
    const nx = n.x, ny = n.y, nz = n.z;
    const vn0 = -(vx * nx + vy * ny + vz * nz);
    if (vn0 <= 0) return 0;
    let tx = vx + vn0 * nx, ty = vy + vn0 * ny, tz = vz + vn0 * nz;
    const vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const thI = Math.atan2(vn0, vt);
    let thC = 0;
    if (vt > 1e-4) {
      tx /= vt; ty /= vt; tz /= vt;
      thC = 0.2688 * P.crater * (speed / 18.6) * (thI / 0.775);
      if (thC > 0.42) thC = 0.42;
    }
    const cc = Math.cos(thC), sc = Math.sin(thC);
    // normale inclinée par le cratère
    const px = nx * cc - tx * sc, py = ny * cc - ty * sc, pz = nz * cc - tz * sc;
    let vn = -(vx * px + vy * py + vz * pz);
    if (vn < 0.01) vn = 0.01;
    const vtx = vx + vn * px, vty = vy + vn * py, vtz = vz + vn * pz;
    let e = pennerE(vn) * P.e;
    if (e < 0.02) e = 0.02;
    if (e > 0.85) e = 0.85;
    // vitesse du point de contact u = vt - R (ω × n')
    const cx = wy * pz - wz * py, cy = wz * px - wx * pz, cz = wx * py - wy * px;
    const ux = vtx - BALL_R * cx, uy = vty - BALL_R * cy, uz = vtz - BALL_R * cz;
    const um = Math.sqrt(ux * ux + uy * uy + uz * uz);
    const jlim = P.mu * (1 + e) * vn;
    let jx = 0, jy = 0, jz = 0;
    if (um > 1e-6) {
      if ((2 / 7) * um <= jlim) {
        jx = -(2 / 7) * ux; jy = -(2 / 7) * uy; jz = -(2 / 7) * uz;
      } else {
        jx = (-jlim * ux) / um; jy = (-jlim * uy) / um; jz = (-jlim * uz) / um;
      }
    }
    vx = vtx + jx + e * vn * px;
    vy = vty + jy + e * vn * py;
    vz = vtz + jz + e * vn * pz;
    // Δω = -(5 / 2R) (n' × J)
    const njx = py * jz - pz * jy, njy = pz * jx - px * jz, njz = px * jy - py * jx;
    const f = 5 / (2 * BALL_R);
    wx -= f * njx; wy -= f * njy; wz -= f * njz;
    if (P.tDamp < 1) {
      vx *= P.tDamp; vy *= P.tDamp; vz *= P.tDamp;
      wx *= P.tDamp; wy *= P.tDamp; wz *= P.tDamp;
    }
    // rebond résiduel normal (par rapport à la vraie normale)
    const out = vx * nx + vy * ny + vz * nz;
    if (out < 0.45) state = STATE.ROLL;
    return speed;
  }
}

/** Vitesse initiale + rotation pour un coup donné.
 * dir : azimut (rad, 0 = +z), launch : angle de départ (rad), speed (m/s),
 * spinRpm : rotation arrière, tilt : inclinaison de l'axe (rad, + = la balle tourne à droite)
 */
export function launchVector(dir, launch, speed, spinRpm, tilt) {
  const fx = Math.sin(dir), fz = Math.cos(dir);
  const cl = Math.cos(launch), sl = Math.sin(launch);
  const vx = fx * cl * speed, vy = sl * speed, vz = fz * cl * speed;
  // droite du joueur = avant × haut
  const rx = -fz, rz = fx; // (avant × y)
  // « haut » perpendiculaire à la vitesse : u = r × v̂
  const vhx = fx * cl, vhy = sl, vhz = fz * cl;
  const ux = 0 * vhz - rz * vhy, uy = rz * vhx - rx * vhz, uz = rx * vhy - 0 * vhx;
  const om = (spinRpm * 2 * Math.PI) / 60;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  // axe = cos(t)·droite − sin(t)·haut  → tilt > 0 : la balle part vers la droite
  const ax = ct * rx - st * ux, ay = -st * uy, az = ct * rz - st * uz;
  return { vx, vy, vz, wx: ax * om, wy: ay * om, wz: az * om };
}

/** Monde plat (tests et tables de distances) */
export function flatWorld(surfTable, opts = {}) {
  const sid = opts.surface ?? S.FAIRWAY;
  return {
    rho: opts.rho || 1.225,
    surf: surfTable,
    cup: opts.cup || null,
    heightAt: () => 0,
    normalAt: (x, z, out) => { out.x = 0; out.y = 1; out.z = 0; return out; },
    surfaceAt: () => sid,
    waterLevelAt: () => NaN,
    isOB: () => false,
    inBounds: () => true,
    treesNear: null,
  };
}
