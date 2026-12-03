// Apex Valley GP — the chase camera and its pseudo-3D renderer. The world is
// the same flat centreline the physics drives on, plus a visual elevation
// profile; the camera rides behind the player's car and every road quad,
// tree, tyre stack and rival is projected through one pinhole model and
// painted far-to-near. Sky, sun, hills and clouds parallax off the camera
// heading, and distance fog fades the far end of the circuit.

import { CAMERA, CAR_BODY, ROAD, VIEW } from './config.js';
import { forwardSpeed } from './car.js';
import { buildDecorations, gridSlots, nearestSample, pointAt, wrapIndex } from './trackbuild.js';
import { drawNameTag, drawRearCar } from './carsprite.js';

const FOCAL = (VIEW.width / 2) / Math.tan(((CAMERA.fovDeg * Math.PI) / 180) / 2);
const HORIZON_Y = VIEW.height * CAMERA.horizon;
const NEAR = 6; // px in front of the camera where projection starts
const SKID_SLIP = 42; // lateral px/s above which tyres leave marks
const MAX_PARTICLES = 420;
const TREE_COLORS = ['#2c6e3e', '#35794a', '#276335', '#3f8a52'];

/** Shortest signed angle from a to b, in (-PI, PI]. */
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Distance fog: mix a hex colour toward the theme fog colour, cached by step.
const fogCache = new Map();
function fogged(hex, fogHex, f) {
  const q = Math.max(0, Math.min(12, Math.round(f * 12)));
  if (q === 0) return hex;
  const key = `${hex}|${fogHex}|${q}`;
  let out = fogCache.get(key);
  if (!out) {
    const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const b = [1, 3, 5].map((i) => parseInt(fogHex.slice(i, i + 2), 16));
    const t = q / 12;
    out = `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
    fogCache.set(key, out);
  }
  return out;
}

function fogFactor(forward) {
  return Math.max(0, Math.min(0.85, (forward - 800) / 1700));
}

/** A camera that trails the player's car with a lazy heading. */
export class ChaseCamera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.z = CAMERA.height;
    this.heading = 0;
    this.sampleIdx = 0;
    this.shake = 0; // set by main.js on scrapes and bumps
    this._sx = 0;
    this._sy = 0;
    this._setBasis();
  }

  _setBasis() {
    this.fx = Math.cos(this.heading);
    this.fy = Math.sin(this.heading);
    this.rx = -this.fy;
    this.ry = this.fx;
  }

  /** Place the camera behind the car at once (race start, screenshot staging). */
  snap(player, track) {
    this.heading = player.heading;
    this._setBasis();
    this.x = player.x - this.fx * CAMERA.back;
    this.y = player.y - this.fy * CAMERA.back;
    const near = nearestSample(track, this.x, this.y, player.sampleIdx);
    this.sampleIdx = near.index;
    this.z = track.samples[near.index].z + CAMERA.height;
  }

  /** Follow the car: heading lags a little so the car moves in frame. */
  update(dt, player, track) {
    this.heading += angleDiff(player.heading, this.heading) * (1 - Math.exp(-dt * CAMERA.lag));
    this._setBasis();
    const tx = player.x - this.fx * CAMERA.back;
    const ty = player.y - this.fy * CAMERA.back;
    const k = 1 - Math.exp(-dt * 7);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    const near = nearestSample(track, this.x, this.y, this.sampleIdx);
    this.sampleIdx = near.index;
    const targetZ = track.samples[near.index].z + CAMERA.height;
    this.z += (targetZ - this.z) * (1 - Math.exp(-dt * 5));
  }

  /** Project a world point; null when behind the near plane. */
  project(x, y, z) {
    const dx = x - this.x;
    const dy = y - this.y;
    const forward = dx * this.fx + dy * this.fy;
    if (forward < NEAR) return null;
    const right = dx * this.rx + dy * this.ry;
    const scale = FOCAL / forward;
    return {
      x: VIEW.width / 2 + right * scale + this._sx,
      y: HORIZON_Y - (z - this.z) * scale + this._sy,
      scale,
      forward,
    };
  }
}

export class ChaseRenderer {
  constructor(track, seed) {
    this.track = track;
    this.theme = track.def.theme;
    this.decor = buildDecorations(track, seed);
    this.particles = [];
    this.trails = new Map(); // car -> recent sliding rear-axle points
    this.time = 0;
    const s0 = track.samples[0];
    this.sunDir = Math.atan2(s0.ty, s0.tx) + 0.55;
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      this.clouds.push({
        ang: (i / 9) * Math.PI * 2 + (i % 3) * 0.4,
        y: 30 + (i % 4) * 22,
        size: 42 + (i % 3) * 24,
        drift: 0.0016 + (i % 3) * 0.0007,
      });
    }
  }

  /** Spawn effects from car states and age the particle pool. */
  updateEffects(dt, race) {
    this.time += dt;
    for (const car of race.cars) {
      const speed = Math.abs(forwardSpeed(car));
      const groundZ = race.track.samples[car.sampleIdx].z;
      // Skid trail while sliding on asphalt.
      let trail = this.trails.get(car);
      if (!trail) {
        trail = [];
        this.trails.set(car, trail);
      }
      if (car.slip > SKID_SLIP && !car.offRoad && speed > 60 && car.rearLeft) {
        trail.push({
          x: (car.rearLeft.x + car.rearRight.x) / 2,
          y: (car.rearLeft.y + car.rearRight.y) / 2,
          z: groundZ,
          t: this.time,
        });
        if (this.particles.length < MAX_PARTICLES) {
          this.particles.push({
            x: car.x, y: car.y, z: groundZ + 4,
            vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
            life: 0, maxLife: 0.7, size: 5 + Math.random() * 6, color: 'rgba(210,210,215,', grow: 14,
          });
        }
      }
      while (trail.length > 0 && this.time - trail[0].t > 2.4) trail.shift();
      if (trail.length > 110) trail.splice(0, trail.length - 110);
      // Dust kicked up off-road.
      if (car.offRoad && speed > 70 && this.particles.length < MAX_PARTICLES) {
        this.particles.push({
          x: car.x - Math.cos(car.heading) * 16, y: car.y - Math.sin(car.heading) * 16, z: groundZ + 3,
          vx: (Math.random() - 0.5) * 46, vy: (Math.random() - 0.5) * 46,
          life: 0, maxLife: 0.8, size: 4 + Math.random() * 6, color: 'rgba(176,152,104,', grow: 18,
        });
      }
      // Sparks on a wall scrape.
      if (car.scrape) {
        for (let i = 0; i < 7 && this.particles.length < MAX_PARTICLES; i++) {
          this.particles.push({
            x: car.x, y: car.y, z: groundZ + 5,
            vx: (Math.random() - 0.5) * 190, vy: (Math.random() - 0.5) * 190,
            life: 0, maxLife: 0.3, size: 1.6, color: 'rgba(255,176,66,', grow: 0,
          });
        }
      }
    }
    this.particles = this.particles.filter((p) => {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
      return p.life < p.maxLife;
    });
  }

  /** Draw the whole scene through the chase camera. */
  draw(ctx, race, cam) {
    cam._sx = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
    cam._sy = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
    this.drawSky(ctx, cam);
    this.drawRoad(ctx, cam);
    this.drawTrails(ctx, race, cam);
    this.drawSprites(ctx, race, cam);
    drawSpeedStreaks(ctx, race.player);
  }

  // -------------------------------------------------------------- sky

  drawSky(ctx, cam) {
    const t = this.theme;
    const grad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y + 30);
    grad.addColorStop(0, t.skyTop);
    grad.addColorStop(0.55, t.skyMid);
    grad.addColorStop(1, t.skyLow);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, HORIZON_Y + 30);
    // Base ground below the horizon (road bands refine it).
    ctx.fillStyle = t.grassB;
    ctx.fillRect(0, HORIZON_Y, VIEW.width, VIEW.height - HORIZON_Y);

    // Sun, placed by world direction so it swings as the car turns.
    const sunOff = angleDiff(this.sunDir, cam.heading);
    if (Math.abs(sunOff) < 1.25) {
      const sx = VIEW.width / 2 + Math.tan(sunOff) * FOCAL;
      const sy = VIEW.height * t.sunY;
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 90);
      glow.addColorStop(0, t.sun);
      glow.addColorStop(0.25, 'rgba(255,230,160,0.55)');
      glow.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 90, sy - 90, 180, 180);
      ctx.fillStyle = t.sun;
      ctx.beginPath();
      ctx.arc(sx, sy, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Clouds drifting slowly across the sky.
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    for (const cloud of this.clouds) {
      const off = angleDiff(cloud.ang + this.time * cloud.drift, cam.heading);
      if (Math.abs(off) > 1.2) continue;
      const cx = VIEW.width / 2 + Math.tan(off) * FOCAL;
      const cy = cloud.y;
      const s = cloud.size;
      ctx.beginPath();
      ctx.ellipse(cx, cy, s, s * 0.30, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - s * 0.5, cy + 4, s * 0.55, s * 0.22, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + s * 0.5, cy + 5, s * 0.6, s * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Two hill silhouettes whose ridge follows the view direction.
    this.drawRidge(ctx, cam, t.hillsFar, 46, 2.7, 0.8);
    this.drawRidge(ctx, cam, t.hillsNear, 26, 5.3, 2.9);
  }

  drawRidge(ctx, cam, color, amp, freq, phase) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON_Y + 2);
    for (let x = 0; x <= VIEW.width; x += 16) {
      const ang = cam.heading + Math.atan((x - VIEW.width / 2) / FOCAL);
      const h = amp * (0.55 + 0.45 * Math.sin(ang * freq + phase) * Math.sin(ang * 1.7 + phase * 2));
      ctx.lineTo(x, HORIZON_Y - h);
    }
    ctx.lineTo(VIEW.width, HORIZON_Y + 2);
    ctx.closePath();
    ctx.fill();
  }

  // -------------------------------------------------------------- road

  /** Project one sample's road cross-section (centre, edges, apron, kerbs). */
  projectSample(cam, s) {
    const at = (lat) => cam.project(s.x + s.nx * lat, s.y + s.ny * lat, s.z);
    return {
      s,
      c: at(0),
      e1: at(ROAD.halfWidth),
      e2: at(-ROAD.halfWidth),
      a1: at(ROAD.barrier + 7),
      a2: at(-ROAD.barrier - 7),
      k1: at(ROAD.halfWidth + ROAD.kerb),
      k2: at(-ROAD.halfWidth - ROAD.kerb),
      d1: at(2),
      d2: at(-2),
      g1: at(1100),
      g2: at(-1100),
    };
  }

  quad(ctx, p1, p2, p3, p4, style) {
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.fill();
  }

  drawRoad(ctx, cam) {
    const track = this.track;
    const samples = track.samples;
    const n = samples.length;
    const perSample = track.length / n;
    const count = Math.min(n - 1, Math.round(CAMERA.drawDistance / perSample));
    const start = cam.sampleIdx - 2;
    const pts = [];
    for (let k = 0; k <= count; k++) {
      pts.push(this.projectSample(cam, samples[wrapIndex(track, start + k)]));
    }
    const t = this.theme;
    for (let k = count - 1; k >= 0; k--) {
      const p = pts[k];
      const q = pts[k + 1];
      if (!p.c || !q.c) continue;
      const fog = fogFactor(p.c.forward);
      const band = Math.floor(p.s.s / 46) % 2 === 0;
      // Grass as a wide projected quad, so bands tile the ground plane and
      // never paint over the road on a bend (the base fill covers the rest).
      if (p.g1 && p.g2 && q.g1 && q.g2) {
        this.quad(ctx, p.g1, p.g2, q.g2, q.g1, fogged(band ? t.grassA : t.grassB, t.fog, fog));
      }
      if (!p.e1 || !p.e2 || !q.e1 || !q.e2) continue;
      // Run-off apron, kerbs on bends, asphalt, edge lines, centre dashes.
      if (p.a1 && p.a2 && q.a1 && q.a2) {
        this.quad(ctx, p.a1, p.a2, q.a2, q.a1, fogged('#7a6a4f', t.fog, fog));
      }
      if (Math.abs(p.s.curve) > 0.0016 && p.k1 && p.k2 && q.k1 && q.k2) {
        const kerbStyle = fogged(Math.floor(p.s.s / 26) % 2 === 0 ? '#c93b30' : '#e8e6df', t.fog, fog);
        this.quad(ctx, p.e1, p.k1, q.k1, q.e1, kerbStyle);
        this.quad(ctx, p.k2, p.e2, q.e2, q.k2, kerbStyle);
      }
      this.quad(ctx, p.e1, p.e2, q.e2, q.e1, fogged(band ? '#3a3d44' : '#43464f', t.fog, fog));
      ctx.strokeStyle = fogged('#e8e6df', t.fog, fog);
      ctx.lineWidth = Math.max(1, 2.4 * p.c.scale);
      ctx.beginPath();
      ctx.moveTo(p.e1.x, p.e1.y);
      ctx.lineTo(q.e1.x, q.e1.y);
      ctx.moveTo(p.e2.x, p.e2.y);
      ctx.lineTo(q.e2.x, q.e2.y);
      ctx.stroke();
      if (Math.floor(p.s.s / 56) % 2 === 0 && p.d1 && p.d2 && q.d1 && q.d2) {
        this.quad(ctx, p.d1, p.d2, q.d2, q.d1, fogged('#d8d5cc', t.fog, fog));
      }
      // The checkered finish band where the samples wrap past the line.
      if (q.s === samples[0]) this.drawFinishBand(ctx, cam, fog);
    }
    this.drawGridBoxes(ctx, cam);
  }

  /** Checkered start/finish band across the road at arc length 0. */
  drawFinishBand(ctx, cam, fog) {
    const track = this.track;
    const rows = [-11, 0, 11];
    const cols = 8;
    const cell = (ROAD.halfWidth * 2) / cols;
    for (let r = 0; r < rows.length - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const lat0 = -ROAD.halfWidth + c * cell;
        const corners = [
          pointAt(track, rows[r], lat0),
          pointAt(track, rows[r], lat0 + cell),
          pointAt(track, rows[r + 1], lat0 + cell),
          pointAt(track, rows[r + 1], lat0),
        ].map((p) => cam.project(p.x, p.y, p.z));
        if (corners.some((p) => !p)) continue;
        const style = fogged((r + c) % 2 === 0 ? '#15161a' : '#f2f0e9', this.theme.fog, fog);
        this.quad(ctx, corners[0], corners[1], corners[2], corners[3], style);
      }
    }
  }

  /** Painted grid boxes behind the line. */
  drawGridBoxes(ctx, cam) {
    const track = this.track;
    ctx.strokeStyle = 'rgba(240,240,235,0.85)';
    for (const slot of gridSlots(track)) {
      const near = nearestSample(track, slot.x, slot.y, 0);
      const z = track.samples[near.index].z;
      const fx = Math.cos(slot.heading);
      const fy = Math.sin(slot.heading);
      const rx = -fy;
      const ry = fx;
      const corners = [[24, 13], [24, -13], [-24, -13], [-24, 13]].map(([f, r]) =>
        cam.project(slot.x + fx * f + rx * r, slot.y + fy * f + ry * r, z));
      if (corners.some((p) => !p)) continue;
      ctx.lineWidth = Math.max(1, 2.2 * corners[0].scale);
      ctx.beginPath();
      corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
    }
  }

  /** Fading skid trails left by sliding cars. */
  drawTrails(ctx, race, cam) {
    ctx.lineCap = 'round';
    for (const car of race.cars) {
      const trail = this.trails.get(car);
      if (!trail || trail.length < 2) continue;
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1];
        const b = trail[i];
        if (b.t - a.t > 0.12) continue;
        const pa = cam.project(a.x, a.y, a.z);
        const pb = cam.project(b.x, b.y, b.z);
        if (!pa || !pb) continue;
        const alpha = 0.5 * Math.max(0, 1 - (this.time - b.t) / 2.4);
        ctx.strokeStyle = `rgba(18,18,22,${alpha})`;
        ctx.lineWidth = Math.max(1, 7 * pb.scale);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
    }
  }

  // -------------------------------------------------------------- sprites

  drawSprites(ctx, race, cam) {
    const items = [];
    const add = (kind, x, y, z, extra = {}) => {
      const p = cam.project(x, y, z);
      if (!p || p.forward > 2900) return;
      if (p.x < -260 || p.x > VIEW.width + 260) return;
      items.push({ kind, p, ...extra });
    };
    for (const tree of this.decor.trees) add('tree', tree.x, tree.y, tree.z, { tree });
    for (const stack of this.decor.stacks) add('stack', stack.x, stack.y, stack.z);
    const stand = this.decor.grandstand;
    add('stand', stand.x, stand.y, stand.z, { stand });
    const line = this.track.samples[0];
    add('gantry', line.x, line.y, line.z, { line });
    for (const car of race.cars) {
      add('car', car.x, car.y, race.track.samples[car.sampleIdx].z, { car });
    }
    for (const particle of this.particles) add('particle', particle.x, particle.y, particle.z, { particle });
    items.sort((a, b) => b.p.forward - a.p.forward);
    for (const item of items) {
      if (item.kind === 'tree') this.drawTree(ctx, item);
      else if (item.kind === 'stack') this.drawStack(ctx, item);
      else if (item.kind === 'stand') this.drawGrandstand(ctx, item, cam);
      else if (item.kind === 'gantry') this.drawGantry(ctx, item, cam);
      else if (item.kind === 'car') this.drawCarSprite(ctx, item);
      else if (item.kind === 'particle') this.drawParticle(ctx, item);
    }
  }

  drawTree(ctx, { p, tree }) {
    const s = p.scale;
    const trunkH = tree.size * 0.9 * s;
    ctx.fillStyle = '#5d4630';
    ctx.fillRect(p.x - 1.6 * s, p.y - trunkH, 3.2 * s, trunkH);
    const cy = p.y - trunkH - tree.size * 0.55 * s;
    ctx.fillStyle = TREE_COLORS[tree.shade];
    ctx.beginPath();
    ctx.arc(p.x, cy, tree.size * s, 0, Math.PI * 2);
    ctx.arc(p.x - tree.size * 0.55 * s, cy + tree.size * 0.3 * s, tree.size * 0.62 * s, 0, Math.PI * 2);
    ctx.arc(p.x + tree.size * 0.55 * s, cy + tree.size * 0.3 * s, tree.size * 0.62 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath();
    ctx.arc(p.x - tree.size * 0.3 * s, cy - tree.size * 0.3 * s, tree.size * 0.45 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  drawStack(ctx, { p }) {
    const s = p.scale;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#22242a' : '#c93b30';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - (3 + i * 4.4) * s, 7 * s, 3.4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawGrandstand(ctx, { stand }, cam) {
    const fx = Math.cos(stand.heading);
    const fy = Math.sin(stand.heading);
    const half = 85;
    const height = 44;
    const bl = cam.project(stand.x - fx * half, stand.y - fy * half, stand.z);
    const br = cam.project(stand.x + fx * half, stand.y + fy * half, stand.z);
    const tr = cam.project(stand.x + fx * half, stand.y + fy * half, stand.z + height);
    const tl = cam.project(stand.x - fx * half, stand.y - fy * half, stand.z + height);
    if (!bl || !br || !tr || !tl) return;
    this.quad(ctx, bl, br, tr, tl, '#39465e');
    // Roof band and crowd dots, interpolated inside the face.
    const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const roofL = lerp(tl, bl, 0.18);
    const roofR = lerp(tr, br, 0.18);
    this.quad(ctx, tl, tr, roofR, roofL, '#55688a');
    const dotColors = ['#e8b13c', '#d63a2f', '#3f7fd1', '#e8e6df'];
    for (let i = 0; i < 46; i++) {
      const u = ((i * 37) % 100) / 100;
      const v = 0.3 + ((i * 53) % 60) / 100;
      const top = lerp(tl, tr, u);
      const bot = lerp(bl, br, u);
      const dot = lerp(top, bot, v);
      ctx.fillStyle = dotColors[i % 4];
      const d = Math.max(1.4, 2.6 * bl.scale);
      ctx.fillRect(dot.x, dot.y, d, d);
    }
  }

  /** Start gantry over the finish line, with the event banner. */
  drawGantry(ctx, { line }, cam) {
    const postLat = ROAD.halfWidth + 16;
    const height = 102;
    const base1 = cam.project(line.x + line.nx * postLat, line.y + line.ny * postLat, line.z);
    const base2 = cam.project(line.x - line.nx * postLat, line.y - line.ny * postLat, line.z);
    const top1 = cam.project(line.x + line.nx * postLat, line.y + line.ny * postLat, line.z + height);
    const top2 = cam.project(line.x - line.nx * postLat, line.y - line.ny * postLat, line.z + height);
    if (!base1 || !base2 || !top1 || !top2) return;
    ctx.strokeStyle = '#2b3444';
    ctx.lineWidth = Math.max(2, 5 * base1.scale);
    ctx.beginPath();
    ctx.moveTo(base1.x, base1.y);
    ctx.lineTo(top1.x, top1.y);
    ctx.moveTo(base2.x, base2.y);
    ctx.lineTo(top2.x, top2.y);
    ctx.stroke();
    // Banner between the post tops.
    const drop = 30;
    const b1 = cam.project(line.x + line.nx * postLat, line.y + line.ny * postLat, line.z + height - drop);
    const b2 = cam.project(line.x - line.nx * postLat, line.y - line.ny * postLat, line.z + height - drop);
    if (!b1 || !b2) return;
    this.quad(ctx, top1, top2, b2, b1, '#1d2739');
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = Math.max(1, 1.6 * base1.scale);
    ctx.beginPath();
    ctx.moveTo(top1.x, top1.y);
    ctx.lineTo(top2.x, top2.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.lineTo(b1.x, b1.y);
    ctx.closePath();
    ctx.stroke();
    const cx = (top1.x + top2.x) / 2;
    const cy = (top1.y + b1.y) / 2;
    const bannerW = Math.abs(top2.x - top1.x);
    if (bannerW > 70) {
      ctx.fillStyle = '#ffd34d';
      ctx.font = `900 ${Math.min(30, bannerW / 11)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('APEX VALLEY GP', cx, cy + Math.min(30, bannerW / 11) * 0.36);
    }
  }

  drawCarSprite(ctx, { p, car }) {
    const w = CAR_BODY.width * p.scale * 1.12;
    if (w < 3) return;
    const tilt = -car.steerVis * 0.045;
    drawRearCar(ctx, car, p.x, p.y, w, { tilt });
    if (!car.isPlayer && w > 30) {
      drawNameTag(ctx, car.name, p.x, p.y - w * 0.66, w, false);
    }
  }

  drawParticle(ctx, { p, particle }) {
    const alpha = 0.5 * (1 - particle.life / particle.maxLife);
    ctx.fillStyle = `${particle.color}${alpha})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.8, particle.size * p.scale), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** White streaks rushing past the screen edges once the player is really moving. */
function drawSpeedStreaks(ctx, player) {
  const speed = Math.abs(forwardSpeed(player));
  if (speed < 300) return;
  const alpha = Math.min(0.35, (speed - 300) / 500);
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const edge = Math.random();
    const y = Math.random() * VIEW.height;
    const len = 40 + Math.random() * 90;
    const x = edge < 0.5 ? Math.random() * 130 : VIEW.width - Math.random() * 130 - len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
}
