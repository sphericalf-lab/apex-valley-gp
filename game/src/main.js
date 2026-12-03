// Apex Valley GP — boot, screens and the game loop. Three screens share the
// canvas: the title/setup screen (pick a car, a circuit and the race length),
// the race itself (fixed-step simulation, chase camera, HUD, banners and
// sound), and the results table. With ?shot=<name> in the URL it instead
// stages one deterministic frame from shots.js for screenshots.

import { Sound } from './audio.js';
import { drawRearCar } from './carsprite.js';
import { CARS, RACE, STEP, VIEW } from './config.js';
import { drawBanner, drawHud } from './hud.js';
import { Input } from './input.js';
import { Race, formatTime, PHASE_COUNTDOWN, PHASE_DONE } from './race.js';
import { ChaseCamera, ChaseRenderer } from './render3d.js';
import { stageShot } from './shots.js';
import { TRACKS } from './tracks.js';
import { buildTrack, minimapPath } from './trackbuild.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const sound = new Sound();

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;

const state = {
  screen: 'title',
  carId: 'falcon',
  trackId: 'sunset',
  laps: RACE.defaultLaps,
  race: null,
  renderer: null,
  minimap: null,
  camera: new ChaseCamera(),
  paused: false,
  banner: null,
  bannerTimer: 0,
  lastLights: 0,
  lastThudAt: -1,
  resultsDelay: 0,
  shake: 0,
  time: 0,
  buttons: [],
  previews: new Map(),
};

// ------------------------------------------------------------------ helpers

function trackDef() {
  return TRACKS.find((t) => t.id === state.trackId) ?? TRACKS[0];
}

/** Cached title-screen preview: a staged grid scene per circuit. */
function previewFor(def) {
  if (!state.previews.has(def.id)) {
    const race = new Race(def, 'falcon', 3, seed);
    const camera = new ChaseCamera();
    camera.snap(race.player, race.track);
    state.previews.set(def.id, {
      race,
      renderer: new ChaseRenderer(race.track, seed),
      camera,
      minimap: minimapPath(race.track, 500, 150),
    });
  }
  return state.previews.get(def.id);
}

function showBanner(text, sub, color, seconds) {
  state.banner = { text, sub, color, alpha: 1 };
  state.bannerTimer = seconds;
}

function startRace() {
  state.race = new Race(trackDef(), state.carId, state.laps, seed);
  state.renderer = new ChaseRenderer(state.race.track, seed);
  state.minimap = minimapPath(state.race.track, 220, 150);
  state.camera.snap(state.race.player, state.race.track);
  state.screen = 'race';
  state.paused = false;
  state.banner = null;
  state.lastLights = 0;
  state.resultsDelay = 0;
  state.shake = 0;
}

function addButton(x, y, w, h, action) {
  state.buttons.push({ x, y, w, h, action });
}

function buttonHovered(b) {
  const m = input.mouse;
  return m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h;
}

function drawButton(b, label, { primary = false, selected = false } = {}) {
  const hover = buttonHovered(b);
  ctx.fillStyle = primary ? (hover ? '#ffcf4d' : '#e8b13c') : selected ? '#2c4a7c' : hover ? '#2a3850' : '#1d2739';
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 9);
  ctx.fill();
  ctx.strokeStyle = selected ? '#ffd34d' : 'rgba(160,180,210,0.45)';
  ctx.lineWidth = selected ? 2.4 : 1.2;
  ctx.stroke();
  ctx.fillStyle = primary ? '#191204' : '#e8eef7';
  ctx.font = primary ? '800 22px "Segoe UI", sans-serif' : '700 16px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + (primary ? 8 : 6));
}

// ------------------------------------------------------------------ title

function statBar(x, y, label, value01) {
  ctx.fillStyle = '#a9bcd6';
  ctx.font = '600 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  ctx.fillStyle = '#141b28';
  ctx.fillRect(x + 52, y - 6, 150, 9);
  ctx.fillStyle = '#ffd34d';
  ctx.fillRect(x + 52, y - 6, 150 * Math.max(0.08, Math.min(1, value01)), 9);
}

function drawTitle() {
  const def = trackDef();
  const preview = previewFor(def);
  // Backdrop: the selected circuit from the chase camera on the grid, dimmed.
  preview.renderer.draw(ctx, preview.race, preview.camera);
  ctx.fillStyle = 'rgba(8,12,20,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  ctx.textAlign = 'center';
  ctx.font = '900 58px "Segoe UI", sans-serif';
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(8,10,16,0.9)';
  ctx.strokeText('APEX VALLEY GP', VIEW.width / 2, 74);
  ctx.fillStyle = '#ffd34d';
  ctx.fillText('APEX VALLEY GP', VIEW.width / 2, 74);
  ctx.font = '600 17px "Segoe UI", sans-serif';
  ctx.fillStyle = '#dfe7f3';
  ctx.fillText('Chase-cam circuit racing · 6 cars · 2 circuits · brake late, drift hard', VIEW.width / 2, 102);

  state.buttons = [];
  // Car cards, each showing the car's rear as the chase camera sees it.
  CARS.forEach((car, i) => {
    const x = 70 + i * 390;
    const y = 128;
    const w = 360;
    const h = 196;
    const selected = state.carId === car.id;
    ctx.fillStyle = selected ? 'rgba(44,74,124,0.88)' : 'rgba(16,22,34,0.85)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd34d' : 'rgba(160,180,210,0.4)';
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();
    drawRearCar(ctx, { colors: car.colors, shape: car.shape, braking: false }, x + w / 2, y + 97, 138);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 21px "Segoe UI", sans-serif';
    ctx.fillText(car.name, x + w / 2, y + 116);
    ctx.fillStyle = '#a9bcd6';
    ctx.font = '600 13px "Segoe UI", sans-serif';
    ctx.fillText(car.blurb, x + w / 2, y + 134);
    statBar(x + 60, y + 152, 'SPEED', car.topSpeed / 460);
    statBar(x + 60, y + 168, 'ACCEL', car.accel / 285);
    statBar(x + 60, y + 184, 'GRIP', car.grip / 10);
    addButton(x, y, w, h, () => { state.carId = car.id; sound.beep(660, 0.06, 0.06); });
  });

  // Track cards.
  TRACKS.forEach((t, i) => {
    const x = 70 + i * 590;
    const y = 348;
    const w = 550;
    const h = 190;
    const selected = state.trackId === t.id;
    ctx.fillStyle = selected ? 'rgba(44,74,124,0.88)' : 'rgba(16,22,34,0.85)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd34d' : 'rgba(160,180,210,0.4)';
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();
    const map = previewFor(t).minimap;
    ctx.save();
    ctx.translate(x + 25, y + 12);
    ctx.strokeStyle = '#dfe7f3';
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    map.points.forEach(([px, py], j) => {
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.fillRect(map.points[0][0] - 3.5, map.points[0][1] - 3.5, 7, 7);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 21px "Segoe UI", sans-serif';
    ctx.fillText(t.name, x + w / 2, y + 186 - 22);
    ctx.fillStyle = '#a9bcd6';
    ctx.font = '600 13px "Segoe UI", sans-serif';
    ctx.fillText(t.blurb, x + w / 2, y + 186);
    addButton(x, y, w, h, () => { state.trackId = t.id; sound.beep(660, 0.06, 0.06); });
  });

  // Laps selector + start button.
  ctx.fillStyle = '#dfe7f3';
  ctx.font = '700 16px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('RACE LENGTH', 70, 592);
  RACE.lapsChoices.forEach((laps, i) => {
    const b = { x: 70 + i * 92, y: 606, w: 80, h: 40, action: () => { state.laps = laps; sound.beep(660, 0.06, 0.06); } };
    state.buttons.push(b);
    drawButton(b, `${laps} LAP${laps > 1 ? 'S' : ''}`, { selected: state.laps === laps });
  });
  const start = { x: VIEW.width - 390, y: 592, w: 320, h: 62, action: () => { sound.ensure(); startRace(); } };
  state.buttons.push(start);
  drawButton(start, 'START RACE', { primary: true });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb2cc';
  ctx.font = '600 14px "Segoe UI", sans-serif';
  ctx.fillText('Drive: WASD / arrows · Handbrake: Space · Pause: P · Restart: R · Mute: M · or hold the mouse to drive', VIEW.width / 2, 692);
}

// ------------------------------------------------------------------ results

function drawResults() {
  const race = state.race;
  state.renderer.draw(ctx, race, state.camera);
  ctx.fillStyle = 'rgba(8,12,20,0.66)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const rows = race.results();
  const mine = rows.find((r) => r.isPlayer);
  ctx.textAlign = 'center';
  ctx.font = '900 46px "Segoe UI", sans-serif';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(8,10,16,0.9)';
  const headline = mine.place === 1 ? 'VICTORY!' : `FINISHED P${mine.place}`;
  ctx.strokeText(headline, VIEW.width / 2, 92);
  ctx.fillStyle = mine.place === 1 ? '#ffd34d' : '#e8eef7';
  ctx.fillText(headline, VIEW.width / 2, 92);
  ctx.font = '600 16px "Segoe UI", sans-serif';
  ctx.fillStyle = '#a9bcd6';
  ctx.fillText(`${race.track.def.name} · ${race.totalLaps} laps · your best lap ${formatTime(mine.bestLap)}`, VIEW.width / 2, 120);

  const x = VIEW.width / 2 - 330;
  const y = 150;
  ctx.fillStyle = 'rgba(13,18,29,0.92)';
  ctx.beginPath();
  ctx.roundRect(x, y, 660, 330, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,180,210,0.4)';
  ctx.stroke();
  ctx.font = '700 14px "Segoe UI", sans-serif';
  ctx.fillStyle = '#8fa5c4';
  ctx.textAlign = 'left';
  ctx.fillText('POS', x + 26, y + 34);
  ctx.fillText('DRIVER', x + 110, y + 34);
  ctx.fillText('BEST LAP', x + 330, y + 34);
  ctx.fillText('TOTAL / GAP', x + 470, y + 34);
  rows.forEach((row, i) => {
    const ry = y + 62 + i * 44;
    if (row.isPlayer) {
      ctx.fillStyle = 'rgba(232,177,60,0.18)';
      ctx.fillRect(x + 10, ry - 24, 640, 38);
    }
    ctx.fillStyle = '#e8eef7';
    ctx.font = '800 19px "Segoe UI", sans-serif';
    ctx.fillText(String(row.place), x + 26, ry);
    ctx.fillStyle = row.colors[0];
    ctx.fillRect(x + 70, ry - 13, 26, 14);
    ctx.fillStyle = row.isPlayer ? '#ffd34d' : '#e8eef7';
    ctx.font = '700 18px "Segoe UI", sans-serif';
    ctx.fillText(row.name, x + 110, ry);
    ctx.fillStyle = '#c9d6ea';
    ctx.font = '600 16px "Segoe UI", sans-serif';
    ctx.fillText(formatTime(row.bestLap), x + 330, ry);
    ctx.fillText(row.place === 1 ? formatTime(row.totalTime) : row.gap !== null ? `+${row.gap.toFixed(2)}` : 'DNF', x + 470, ry);
  });

  state.buttons = [];
  const again = { x: VIEW.width / 2 - 330, y: 512, w: 310, h: 56, action: () => startRace() };
  const setup = { x: VIEW.width / 2 + 20, y: 512, w: 310, h: 56, action: () => { state.screen = 'title'; } };
  state.buttons.push(again, setup);
  drawButton(again, 'RACE AGAIN', { primary: true });
  drawButton(setup, 'CHANGE SETUP');
}

// ------------------------------------------------------------------ race step

function handleEvents() {
  const race = state.race;
  for (const ev of race.events) {
    if (ev === 'green') {
      showBanner('GO!', '', '#3ddc68', 1.0);
      sound.beep(880, 0.25, 0.14);
    } else if (ev === 'lap') {
      showBanner(`LAP ${race.player.lap}`, `Last lap ${formatTime(race.player.lastLap)}`, '#e8eef7', 1.5);
      sound.beep(740, 0.1, 0.08);
    } else if (ev === 'finalLap') {
      showBanner('FINAL LAP', 'Bring it home', '#ffd34d', 2.2);
      sound.beep(740, 0.12, 0.09);
    } else if (ev === 'playerFinish') {
      showBanner('FINISH!', '', '#ffd34d', 2.2);
      sound.jingle();
    } else if (ev === 'done') {
      state.resultsDelay = 1.2;
    } else if (ev === 'scrape' || ev === 'bump') {
      if (state.time - state.lastThudAt > 0.18) {
        sound.thud(ev === 'bump' ? 0.22 : 0.12);
        state.lastThudAt = state.time;
      }
      state.shake = Math.max(state.shake, ev === 'bump' ? 5 : 3);
    }
  }
  // Countdown beeps as each light comes on.
  if (race.phase === PHASE_COUNTDOWN) {
    const lit = race.lights();
    if (typeof lit === 'number' && lit > state.lastLights) {
      sound.beep(440, 0.12, 0.12);
      state.lastLights = lit;
    }
  }
}

function stepRace(dt) {
  const race = state.race;
  race.update(dt, input.driveInput());
  state.renderer.updateEffects(dt, race);
  handleEvents();
  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.banner) state.banner.alpha = Math.min(1, state.bannerTimer / 0.35);
    if (state.bannerTimer <= 0) state.banner = null;
  }
  if (race.phase === PHASE_DONE && state.resultsDelay > 0) {
    state.resultsDelay -= dt;
    if (state.resultsDelay <= 0) state.screen = 'results';
  }
}

function updateCamera(dt) {
  state.camera.update(dt, state.race.player, state.race.track);
  state.shake = Math.max(0, state.shake - dt * 14);
  state.camera.shake = state.shake;
}

function drawRace() {
  state.renderer.draw(ctx, state.race, state.camera);
  drawHud(ctx, state.race, state.minimap, state.banner, state.time);
  if (state.paused) {
    ctx.fillStyle = 'rgba(8,12,20,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawBanner(ctx, { text: 'PAUSED', sub: 'Press P to resume', color: '#e8eef7', alpha: 1 });
  }
}

// ------------------------------------------------------------------ input routing

function routeClicks() {
  let click = input.takeClick();
  while (click) {
    sound.ensure();
    for (const b of state.buttons) {
      if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
        b.action();
        break;
      }
    }
    click = input.takeClick();
  }
}

function routeKeys() {
  if (input.consumePress('m')) {
    sound.ensure();
    const muted = sound.toggleMute();
    showBanner(muted ? 'SOUND OFF' : 'SOUND ON', '', '#e8eef7', 0.8);
  }
  if (state.screen === 'title') {
    if (input.consumePress('enter')) {
      sound.ensure();
      startRace();
    }
    if (input.consumePress('arrowleft') || input.consumePress('a')) cycleCar(-1);
    if (input.consumePress('arrowright') || input.consumePress('d')) cycleCar(1);
    if (input.consumePress('arrowup') || input.consumePress('w')) cycleTrack(-1);
    if (input.consumePress('arrowdown') || input.consumePress('s')) cycleTrack(1);
  } else if (state.screen === 'race') {
    if (input.consumePress('p') || input.consumePress('escape')) state.paused = !state.paused;
    if (input.consumePress('r')) startRace();
  } else if (state.screen === 'results') {
    if (input.consumePress('enter')) startRace();
    if (input.consumePress('escape')) state.screen = 'title';
  }
}

function cycleCar(dir) {
  const i = CARS.findIndex((c) => c.id === state.carId);
  state.carId = CARS[(i + dir + CARS.length) % CARS.length].id;
}

function cycleTrack(dir) {
  const i = TRACKS.findIndex((t) => t.id === state.trackId);
  state.trackId = TRACKS[(i + dir + TRACKS.length) % TRACKS.length].id;
}

// ------------------------------------------------------------------ main loop

let last = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  state.time += dt;
  routeClicks();
  routeKeys();

  if (state.screen === 'title') {
    drawTitle();
  } else if (state.screen === 'race') {
    if (!state.paused) {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= STEP && steps < 6) {
        stepRace(STEP);
        accumulator -= STEP;
        steps++;
      }
      if (steps === 6) accumulator = 0;
      updateCamera(dt);
    }
    drawRace();
    const p = state.race.player;
    sound.update(Math.min(1, Math.abs(p.vx * Math.cos(p.heading) + p.vy * Math.sin(p.heading)) / p.spec.topSpeed), p.slip, p.offRoad);
  } else if (state.screen === 'results') {
    drawResults();
  }
}

if (shotName) {
  // Screenshot mode: stage one deterministic frame and keep drawing it.
  const staged = stageShot(shotName, seed);
  state.screen = staged.screen;
  state.race = staged.race;
  state.renderer = staged.renderer;
  state.minimap = staged.minimap;
  if (staged.camera) state.camera = staged.camera;
  state.banner = staged.banner;
  const drawStaged = () => {
    requestAnimationFrame(drawStaged);
    if (state.screen === 'title') drawTitle();
    else if (state.screen === 'results') drawResults();
    else drawRace();
  };
  requestAnimationFrame(drawStaged);
  window.__shotReady = true;
} else {
  window.addEventListener('pointerdown', () => sound.ensure(), { once: true });
  window.addEventListener('keydown', () => sound.ensure(), { once: true });
  requestAnimationFrame(frame);
}
