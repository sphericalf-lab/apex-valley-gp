// Apex Valley GP — the heads-up display: lap counter and race clock (top
// left), track minimap with live car dots (top right), an analog+digital
// speedometer (bottom right), countdown lights and centre banners. All
// panels are translucent and kept at the screen edges, off the road.

import { KMH_PER_PX, VIEW } from './config.js';
import { forwardSpeed } from './car.js';
import { formatTime, PHASE_COUNTDOWN } from './race.js';

const MAX_KMH = 280;

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,14,22,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,180,210,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Top-left race panel: lap counter, position, clock and lap times. */
function drawRacePanel(ctx, race) {
  const p = race.player;
  panel(ctx, 16, 14, 218, 118);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd34d';
  ctx.font = '800 30px "Segoe UI", sans-serif';
  ctx.fillText(`LAP ${Math.min(p.lap, race.totalLaps)}/${race.totalLaps}`, 30, 50);
  ctx.fillStyle = '#e8eef7';
  ctx.font = '700 19px "Segoe UI", sans-serif';
  ctx.fillText(`POS ${race.playerPosition()}/6`, 30, 78);
  ctx.font = '600 14px "Segoe UI", sans-serif';
  ctx.fillStyle = '#a9bcd6';
  ctx.fillText(`TIME ${formatTime(race.clock)}`, 30, 100);
  ctx.fillText(`LAST ${formatTime(p.lastLap)}   BEST ${formatTime(p.bestLap)}`, 30, 120);
  if (p.offRoad) {
    ctx.fillStyle = '#ffb04d';
    ctx.font = '700 13px "Segoe UI", sans-serif';
    ctx.fillText('OFF TRACK', 150, 78);
  }
}

/** Top-right minimap: circuit outline, start tick and one dot per car. */
function drawMinimap(ctx, race, minimap) {
  const x = VIEW.width - 236;
  const y = 14;
  const w = 220;
  const h = 150;
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#dfe7f3';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  minimap.points.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  const [sx, sy] = minimap.points[0];
  ctx.fillStyle = '#ffd34d';
  ctx.fillRect(sx - 3, sy - 3, 6, 6);
  for (const car of race.cars) {
    const [mx, my] = minimap.toMap(car.x, car.y);
    ctx.fillStyle = car.colors[0];
    ctx.beginPath();
    ctx.arc(mx, my, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = '#a9bcd6';
  ctx.font = '600 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(race.track.def.name.toUpperCase(), x + 12, y + h - 8);
}

/** Bottom-right analog speedometer with a digital readout. */
function drawSpeedometer(ctx, race) {
  const cx = VIEW.width - 118;
  const cy = VIEW.height - 104;
  const r = 86;
  const kmh = Math.abs(forwardSpeed(race.player)) * KMH_PER_PX;
  ctx.fillStyle = 'rgba(10,14,22,0.78)';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,180,210,0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const startAngle = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const angleFor = (v) => startAngle + (v / MAX_KMH) * sweep;
  // Red zone and ticks.
  ctx.strokeStyle = '#d63a2f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 6, angleFor(240), angleFor(MAX_KMH));
  ctx.stroke();
  ctx.fillStyle = '#c9d6ea';
  ctx.font = '600 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  for (let v = 0; v <= MAX_KMH; v += 20) {
    const a = angleFor(v);
    const inner = v % 40 === 0 ? r - 16 : r - 11;
    ctx.strokeStyle = '#c9d6ea';
    ctx.lineWidth = v % 40 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
    ctx.stroke();
    if (v % 40 === 0) {
      ctx.fillText(String(v), cx + Math.cos(a) * (r - 27), cy + Math.sin(a) * (r - 27) + 4);
    }
  }
  // Needle and hub.
  const na = angleFor(Math.min(MAX_KMH, kmh));
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * 10, cy - Math.sin(na) * 10);
  ctx.lineTo(cx + Math.cos(na) * (r - 14), cy + Math.sin(na) * (r - 14));
  ctx.stroke();
  ctx.fillStyle = '#e8eef7';
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();
  // Digital readout.
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "Segoe UI", sans-serif';
  ctx.fillText(String(Math.round(kmh)), cx, cy + 40);
  ctx.fillStyle = '#a9bcd6';
  ctx.font = '600 11px "Segoe UI", sans-serif';
  ctx.fillText('km/h', cx, cy + 56);
}

/** Three start lights above the centre of the screen. */
function drawCountdownLights(ctx, race) {
  const lit = race.lights();
  const cx = VIEW.width / 2;
  const cy = 86;
  panel(ctx, cx - 86, cy - 30, 172, 60);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = lit === 'green' ? '#3ddc68' : i < lit ? '#ff3b30' : '#3a3f4a';
    ctx.beginPath();
    ctx.arc(cx - 44 + i * 44, cy, 15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e8eef7';
  ctx.font = '700 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(lit === 'green' ? 'GO!' : 'GET READY', cx, cy + 48);
}

/** Big centre banner (GO!, FINAL LAP, FINISH!, WRONG WAY). */
export function drawBanner(ctx, banner) {
  if (!banner) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, banner.alpha));
  ctx.textAlign = 'center';
  ctx.font = '900 64px "Segoe UI", sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(8,10,16,0.85)';
  const y = VIEW.height * 0.3;
  ctx.strokeText(banner.text, VIEW.width / 2, y);
  ctx.fillStyle = banner.color;
  ctx.fillText(banner.text, VIEW.width / 2, y);
  if (banner.sub) {
    ctx.font = '700 20px "Segoe UI", sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeText(banner.sub, VIEW.width / 2, y + 34);
    ctx.fillStyle = '#e8eef7';
    ctx.fillText(banner.sub, VIEW.width / 2, y + 34);
  }
  ctx.restore();
}

/** Draw the whole HUD for the current race state. banner may be null. */
export function drawHud(ctx, race, minimap, banner, time) {
  drawRacePanel(ctx, race);
  drawMinimap(ctx, race, minimap);
  drawSpeedometer(ctx, race);
  if (race.phase === PHASE_COUNTDOWN) drawCountdownLights(ctx, race);
  if (race.player.wrongWay && Math.floor(time * 3) % 2 === 0) {
    drawBanner(ctx, { text: 'WRONG WAY', color: '#ff5147', alpha: 1 });
  } else {
    drawBanner(ctx, banner);
  }
  ctx.fillStyle = 'rgba(200,214,234,0.75)';
  ctx.font = '600 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WASD/arrows drive · Space handbrake · P pause · R restart · M mute', 16, VIEW.height - 14);
}
