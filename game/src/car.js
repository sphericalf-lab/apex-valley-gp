// Apex Valley GP — car physics shared by the player and the AI field.
// Arcade model: velocity is split into forward and lateral parts along the
// car's heading; grip bleeds off the lateral part, so braking late into a
// corner (or holding the handbrake) makes the car slide. Grass drags hard,
// the tyre wall at the road's edge pushes back with a scrape.

import { CAR_BODY, ROAD } from './config.js';
import { nearestSample, wrapIndex } from './trackbuild.js';

const REVERSE_MAX = 95; // px/s backwards
const OFFROAD_DRAG = 1.7; // extra forward damping on grass (1/s)

/** Create a car at a grid slot. spec comes from config CARS or a rival entry. */
export function createCar({ name, spec, colors, shape, isPlayer, skill = 1, slot }) {
  return {
    name,
    spec,
    colors,
    shape,
    isPlayer,
    skill,
    x: slot.x,
    y: slot.y,
    vx: 0,
    vy: 0,
    heading: slot.heading,
    steerVis: 0, // smoothed steering for drawing the front wheels
    sampleIdx: 0,
    lateral: 0,
    progress: 0, // total centreline samples covered (float, wrap-aware)
    lap: 1,
    sector: 0,
    sectorsDone: 0,
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    finished: false,
    finishTime: null,
    offRoad: false,
    slip: 0, // lateral speed, drives skid marks and smoke
    scrape: false, // set for one step when the tyre wall is hit
    bump: false, // set for one step on a car-to-car hit
    wrongWay: false,
    rearLeft: null, // last rear-wheel positions, for skid marks
    rearRight: null,
  };
}

/** Forward speed along the heading (px/s, negative in reverse). */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

/**
 * Advance one car by dt. input = { gas: 0..1, brake: 0..1, steer: -1..1, handbrake: bool }.
 * track is used for surface, barrier and progress bookkeeping.
 */
export function stepCar(car, input, dt, track) {
  const spec = car.spec;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vr = car.vx * rx + car.vy * ry;

  // Engine, brake and reverse.
  const engineFade = Math.max(0, 1 - vf / spec.topSpeed);
  vf += input.gas * spec.accel * engineFade * dt;
  if (input.brake > 0) {
    if (vf > 4) vf -= input.brake * spec.brake * dt;
    else vf = Math.max(-REVERSE_MAX, vf - input.brake * spec.accel * 0.55 * dt);
  }
  // Rolling drag, plus heavy drag off the asphalt.
  vf -= vf * 0.32 * dt;
  if (car.offRoad) vf -= vf * OFFROAD_DRAG * dt;
  if (input.handbrake) vf -= vf * 0.9 * dt;
  vf = Math.max(-REVERSE_MAX, Math.min(spec.topSpeed, vf));

  // Steering: needs some speed to bite, calmer at top speed, sharper on the handbrake.
  const speedFactor = Math.min(1, Math.abs(vf) / 110) * (1 - 0.3 * Math.min(1, Math.abs(vf) / spec.topSpeed));
  const turnRate = input.steer * spec.turn * speedFactor * (input.handbrake ? 1.55 : 1);
  car.heading += turnRate * dt * (vf < 0 ? -1 : 1);
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 10);

  // Grip: bleed lateral velocity; the handbrake keeps the slide alive.
  const gripRate = spec.grip * (input.handbrake ? 0.22 : 1);
  vr *= Math.exp(-gripRate * dt);
  car.slip = Math.abs(vr);

  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  car.vx = vf * nfx + vr * -nfy;
  car.vy = vf * nfy + vr * nfx;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Surface, tyre wall and progress from the centreline.
  const near = nearestSample(track, car.x, car.y, car.sampleIdx);
  const n = track.samples.length;
  let delta = near.index - car.sampleIdx;
  if (delta > n / 2) delta -= n;
  if (delta < -n / 2) delta += n;
  car.progress += delta;
  car.sampleIdx = near.index;
  car.lateral = near.lateral;
  car.offRoad = Math.abs(near.lateral) > ROAD.halfWidth;
  car.wrongWay = delta < 0 && Math.abs(vf) > 30;

  car.scrape = false;
  if (Math.abs(near.lateral) > ROAD.barrier) {
    const s = track.samples[near.index];
    const side = Math.sign(near.lateral);
    car.x = s.x + s.nx * side * ROAD.barrier;
    car.y = s.y + s.ny * side * ROAD.barrier;
    const outward = car.vx * s.nx + car.vy * s.ny;
    car.vx -= s.nx * outward * 1.35;
    car.vy -= s.ny * outward * 1.35;
    car.vx *= 0.82;
    car.vy *= 0.82;
    car.scrape = true;
  }

  // Rear wheel world positions for skid marks (kept one step behind).
  const backX = car.x - nfx * (CAR_BODY.length / 2 - 6);
  const backY = car.y - nfy * (CAR_BODY.length / 2 - 6);
  const halfW = CAR_BODY.width / 2 - 2;
  car.rearLeft = { x: backX - nfy * halfW, y: backY + nfx * halfW };
  car.rearRight = { x: backX + nfy * halfW, y: backY - nfx * halfW };
  return car;
}

/** Simple circle collisions between every pair of cars: push apart, trade a little speed. */
export function collideCars(cars) {
  const minDist = CAR_BODY.radius * 2;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (minDist - d) / 2;
      const ux = dx / d;
      const uy = dy / d;
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        const impulse = -rel * 0.55;
        a.vx -= ux * impulse;
        a.vy -= uy * impulse;
        b.vx += ux * impulse;
        b.vy += uy * impulse;
        a.bump = true;
        b.bump = true;
      }
    }
  }
}

/** Index of the sample `dist` px ahead of the car's current sample. */
export function sampleAhead(track, car, dist) {
  const perSample = track.length / track.samples.length;
  return wrapIndex(track, car.sampleIdx + Math.round(dist / perSample));
}
