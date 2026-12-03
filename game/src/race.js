// Apex Valley GP — race control: the starting grid, countdown lights, lap and
// sector timing, live positions and the finish. One Race owns the track and
// the six cars; main.js feeds it the player's input each fixed step.

import { CARS, RACE, RIVALS } from './config.js';
import { aiInput } from './ai.js';
import { collideCars, createCar, stepCar } from './car.js';
import { buildTrack, gridSlots, nearestSample } from './trackbuild.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_DONE = 'done';

const PLAYER_SLOT = 2; // the player starts third on the grid

export class Race {
  constructor(trackDef, playerCarId, totalLaps, seed) {
    this.track = buildTrack(trackDef);
    this.totalLaps = totalLaps;
    this.seed = seed;
    this.phase = PHASE_COUNTDOWN;
    this.countdown = RACE.countdownSeconds;
    this.clock = 0; // seconds since the green light
    this.events = [];
    this.finishOrder = [];

    const slots = gridSlots(this.track);
    const playerSpec = CARS.find((c) => c.id === playerCarId) ?? CARS[0];
    this.player = createCar({
      name: 'YOU',
      spec: playerSpec,
      colors: playerSpec.colors,
      shape: playerSpec.shape,
      isPlayer: true,
      slot: slots[PLAYER_SLOT],
    });
    this.cars = [this.player];
    const rivalSlots = slots.filter((_, i) => i !== PLAYER_SLOT);
    RIVALS.forEach((rival, i) => {
      const spec = CARS[i % CARS.length];
      this.cars.push(createCar({
        name: rival.name,
        spec,
        colors: rival.colors,
        shape: rival.shape,
        isPlayer: false,
        skill: rival.skill,
        slot: rivalSlots[i],
      }));
    });
    // Progress starts just behind the line so crossing it begins lap 1.
    const n = this.track.samples.length;
    for (const car of this.cars) {
      const near = nearestSample(this.track, car.x, car.y, 0);
      car.sampleIdx = near.index;
      car.lateral = near.lateral;
      car.progress = near.index - n;
      car.lap = 1;
      car.lapStart = 0;
    }
  }

  /** Countdown lights lit right now: 0..3 reds, or 'green'. */
  lights() {
    if (this.phase !== PHASE_COUNTDOWN) return 'green';
    const elapsed = RACE.countdownSeconds - this.countdown;
    return Math.min(3, Math.floor(elapsed / (RACE.countdownSeconds / 3.4)) + (elapsed > 0.15 ? 1 : 0));
  }

  /** Advance the race one fixed step. playerInput drives the player's car. */
  update(dt, playerInput) {
    this.events = [];
    if (this.phase === PHASE_COUNTDOWN) {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.phase = PHASE_RACING;
        this.events.push('green');
        for (const car of this.cars) car.lapStart = 0;
      }
      return;
    }
    if (this.phase === PHASE_DONE) return;
    this.clock += dt;

    const playerProgress = this.player.progress;
    for (const car of this.cars) {
      // Finished cars keep circulating on autopilot so they clear the line.
      const input = car.isPlayer && !car.finished
        ? playerInput
        : aiInput(car, this.track, this.cars, playerProgress);
      car.braking = input.brake > 0;
      stepCar(car, input, dt, this.track);
      if (car.scrape) this.events.push(car.isPlayer ? 'scrape' : 'scrape-ai');
    }
    collideCars(this.cars);
    if (this.player.bump) this.events.push('bump');
    for (const car of this.cars) car.bump = false;

    for (const car of this.cars) this.updateTiming(car);
    if (this.player.finished) {
      const allDone = this.cars.every((c) => c.finished);
      if (allDone || this.clock > this.player.finishTime + 25) {
        this.phase = PHASE_DONE;
        this.events.push('done');
      }
    }
  }

  /** Lap counting from continuous centreline progress, with sector checks. */
  updateTiming(car) {
    if (car.finished) return;
    const n = this.track.samples.length;
    const lapIndex = Math.floor(car.progress / n); // 0 during lap 1
    const sector = Math.floor((((car.progress % n) + n) % n) / n * 4);
    if (sector !== car.sector) {
      car.sector = sector;
      car.sectorsDone |= 1 << sector;
    }
    if (lapIndex + 1 > car.lap && car.sectorsDone === 0b1111) {
      const lapTime = this.clock - car.lapStart;
      car.lastLap = lapTime;
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapStart = this.clock;
      car.lap = lapIndex + 1;
      car.sectorsDone = 1 << sector;
      if (car.isPlayer) this.events.push(car.lap === this.totalLaps ? 'finalLap' : 'lap');
      if (car.lap > this.totalLaps) {
        car.finished = true;
        car.finishTime = this.clock;
        this.finishOrder.push(car);
        if (car.isPlayer) this.events.push('playerFinish');
      }
    } else if (lapIndex + 1 > car.lap) {
      // Crossed the line without visiting every sector (cut the course): no lap credit.
      car.lap = lapIndex + 1;
      car.sectorsDone = 1 << sector;
      car.lapStart = this.clock;
    }
  }

  /** Cars in current race order: finishers by time, then by progress. */
  standings() {
    return [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  /** The player's current position, 1-based. */
  playerPosition() {
    return this.standings().indexOf(this.player) + 1;
  }

  /** Final results rows for the results screen. */
  results() {
    return this.standings().map((car, i) => ({
      place: i + 1,
      name: car.name,
      isPlayer: car.isPlayer,
      colors: car.colors,
      bestLap: car.bestLap,
      totalTime: car.finishTime,
      gap: car.finishTime !== null && this.finishOrder.length > 0
        ? car.finishTime - this.finishOrder[0].finishTime
        : null,
    }));
  }
}

/** Format seconds as m:ss.mmm (or --:--.--- for null). */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
