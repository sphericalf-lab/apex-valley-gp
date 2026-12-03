// Apex Valley GP — the AI driver. Each rival steers toward a point on the
// racing line (biased to the inside of the bend ahead), brakes for corners
// based on the sharpest curvature in its braking zone, avoids cars in front,
// and gets a gentle rubber-band so the field stays close for the whole race.

import { ROAD } from './config.js';
import { forwardSpeed, sampleAhead } from './car.js';
import { wrapIndex } from './trackbuild.js';

const LAT_ACCEL_BASE = 200; // px/s^2 of cornering before the car's grip bonus
const LAT_ACCEL_PER_GRIP = 14; // grippier cars may carry more corner speed
const RACING_LINE_GAIN = 5200; // curvature -> lateral offset toward the apex

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Mean signed curvature over the next `dist` px of centreline. */
function meanCurveAhead(track, car, dist) {
  const perSample = track.length / track.samples.length;
  const count = Math.max(2, Math.round(dist / perSample));
  let sum = 0;
  for (let k = 0; k < count; k++) sum += track.samples[wrapIndex(track, car.sampleIdx + k)].curve;
  return sum / count;
}

/** Sharpest |curvature| over the next `dist` px — what the braking zone must handle. */
function maxCurveAhead(track, car, dist) {
  const perSample = track.length / track.samples.length;
  const count = Math.max(2, Math.round(dist / perSample));
  let max = 0;
  for (let k = 0; k < count; k++) {
    const c = Math.abs(track.samples[wrapIndex(track, car.sampleIdx + k)].curve);
    if (c > max) max = c;
  }
  return max;
}

/**
 * Produce one step of driver input for an AI car.
 * playerProgress (samples) drives the rubber band; pass null to disable it.
 */
export function aiInput(car, track, cars, playerProgress) {
  const vf = forwardSpeed(car);
  const lookahead = 70 + Math.abs(vf) * 0.62;
  const targetIdx = sampleAhead(track, car, lookahead);
  const targetSample = track.samples[targetIdx];

  // Racing line: drift toward the inside of the bend that is coming up.
  let lateral = Math.max(-34, Math.min(34, meanCurveAhead(track, car, 150) * RACING_LINE_GAIN));

  // Overtake/avoid: a slower car close ahead pushes the target to the other side.
  let liftOff = false;
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
    const side = dx * -Math.sin(car.heading) + dy * Math.cos(car.heading);
    if (ahead > 6 && ahead < 58 && Math.abs(side) < 24) {
      lateral += side >= 0 ? -26 : 26;
      if (ahead < 34) liftOff = true;
    }
  }
  lateral = Math.max(-ROAD.halfWidth + 10, Math.min(ROAD.halfWidth - 10, lateral));

  const tx = targetSample.x + targetSample.nx * lateral;
  const ty = targetSample.y + targetSample.ny * lateral;
  const steer = Math.max(-1, Math.min(1, angleDiff(Math.atan2(ty - car.y, tx - car.x), car.heading) * 2.4));

  // Corner speed from curvature in the braking zone, scaled by skill + rubber band.
  const brakeZone = 60 + Math.abs(vf) * 1.05;
  const sharpest = maxCurveAhead(track, car, brakeZone);
  const latAccel = LAT_ACCEL_BASE + car.spec.grip * LAT_ACCEL_PER_GRIP;
  let targetSpeed = sharpest > 0.0004 ? Math.sqrt(latAccel / sharpest) : car.spec.topSpeed;
  targetSpeed = Math.min(car.spec.topSpeed, targetSpeed) * car.skill;
  if (playerProgress !== null && !car.isPlayer) {
    const perLap = track.samples.length;
    const gap = Math.max(-0.6, Math.min(0.6, (playerProgress - car.progress) / perLap));
    targetSpeed *= 1 + gap * 0.12;
  }
  if (car.offRoad) targetSpeed = Math.min(targetSpeed, 150);

  const gas = !liftOff && vf < targetSpeed - 4 ? 1 : 0;
  const brake = vf > targetSpeed + 10 ? 1 : 0;
  return { gas, brake, steer, handbrake: false };
}
