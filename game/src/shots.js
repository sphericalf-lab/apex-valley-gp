// Apex Valley GP — deterministic screenshot scenes behind ?shot=<name>.
// Each scene builds a real race and plays it forward with the AI driving the
// player's car, the chase camera following throughout, then freezes on a
// frame worth photographing: the start grid under the gantry, mid-race
// action in a corner with rivals ahead, the final lap, the results table,
// or the title screen. Same seed, same frame, every time.

import { STEP } from './config.js';
import { aiInput } from './ai.js';
import { forwardSpeed } from './car.js';
import { Race, PHASE_DONE, PHASE_RACING } from './race.js';
import { ChaseCamera, ChaseRenderer } from './render3d.js';
import { TRACKS } from './tracks.js';
import { minimapPath } from './trackbuild.js';

const MAX_STEPS = 60 * 320; // safety cap: ~5.3 minutes of simulated race

function freshRace(seed, carId = 'falcon') {
  const race = new Race(TRACKS[0], carId, 3, seed);
  const renderer = new ChaseRenderer(race.track, seed);
  const minimap = minimapPath(race.track, 220, 150);
  const camera = new ChaseCamera();
  camera.snap(race.player, race.track);
  return { race, renderer, minimap, camera };
}

/** Run the race with an autopilot until `until(race)` or the step cap. */
function driveUntil(staged, until, maxSteps = MAX_STEPS) {
  const { race, renderer, camera } = staged;
  race.phase = PHASE_RACING;
  race.countdown = 0;
  for (let i = 0; i < maxSteps; i++) {
    const input = aiInput(race.player, race.track, race.cars, null);
    race.update(STEP, input);
    renderer.updateEffects(STEP, race);
    camera.update(STEP, race.player, race.track);
    if (until(race)) break;
    if (race.phase === PHASE_DONE) break;
  }
}

/** True when a rival sits ahead of the player, inside the chase camera's view. */
function rivalAhead(race) {
  const p = race.player;
  const fx = Math.cos(p.heading);
  const fy = Math.sin(p.heading);
  return race.cars.some((c) => {
    if (c === p) return false;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const ahead = dx * fx + dy * fy;
    const side = dx * -fy + dy * fx;
    return ahead > 26 && ahead < 430 && Math.abs(side) < ahead * 0.75;
  });
}

/**
 * Stage the named scene. Returns everything main.js needs to draw one frame:
 * { screen, race, renderer, minimap, camera, banner }.
 */
export function stageShot(name, seed) {
  if (name === 'menu') return { screen: 'title', race: null, renderer: null, minimap: null, camera: null, banner: null };
  const staged = freshRace(seed);
  const { race, renderer, minimap, camera } = staged;

  if (name === 'start') {
    race.countdown = 1.5; // two red lights lit, field on the grid under the gantry
    return { screen: 'race', race, renderer, minimap, camera, banner: null };
  }
  if (name === 'cover') {
    const fight = freshRace(seed, 'viper');
    fight.race.player.skill = 1.08; // a strong drive for the cover frame
    const inTheFight = (r, needPosition) => {
      const p = r.player;
      const speed = Math.abs(forwardSpeed(p));
      const curve = Math.abs(r.track.samples[p.sampleIdx].curve);
      return speed > 215 && curve > 0.0019 && rivalAhead(r) && (!needPosition || r.playerPosition() <= 4);
    };
    driveUntil(fight, (r) => r.clock > 5 && inTheFight(r, true), 60 * 26);
    if (!inTheFight(fight.race, false)) driveUntil(fight, (r) => inTheFight(r, false), 60 * 30);
    return { screen: 'race', race: fight.race, renderer: fight.renderer, minimap: fight.minimap, camera: fight.camera, banner: null };
  }
  if (name === 'final') {
    driveUntil(staged, (r) => r.player.lap >= r.totalLaps && r.clock > 5);
    // A beat after crossing the line so the banner moment reads clearly.
    for (let i = 0; i < 70; i++) {
      race.update(STEP, aiInput(race.player, race.track, race.cars, null));
      renderer.updateEffects(STEP, race);
      camera.update(STEP, race.player, race.track);
    }
    return {
      screen: 'race', race, renderer, minimap, camera,
      banner: { text: 'FINAL LAP', sub: 'Bring it home', color: '#ffd34d', alpha: 1 },
    };
  }
  // results (and anything else): run the whole race out.
  driveUntil(staged, () => false);
  return { screen: 'results', race, renderer, minimap, camera, banner: null };
}
