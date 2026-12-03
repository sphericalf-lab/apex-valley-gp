// Apex Valley GP — rear-view car sprites for the chase camera. Each of the
// three shapes reads from behind: the GT's rounded tail and spoiler lip, the
// wedge's low wide body under a big wing, the buggy's roll cage and spare
// wheel. Drawn in a 100-unit-wide local space with the ground at y = 0 and
// scaled to the projected size, so the same code serves the race view and
// the title-screen car cards.

const OUTLINE = 'rgba(8,10,14,0.45)';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Rear wheels: chunky on the buggy, slim on the wedge. */
function drawWheels(ctx, shape) {
  const w = shape === 'buggy' ? 19 : 14;
  const h = shape === 'buggy' ? 24 : 20;
  ctx.fillStyle = '#101116';
  for (const side of [-1, 1]) {
    const x = side * 40 - w / 2;
    rr(ctx, x, -h, w, h, 3);
    ctx.fill();
    ctx.fillStyle = '#2c2f36';
    rr(ctx, x + 2, -h + 3, w - 4, 4, 2);
    ctx.fill();
    ctx.fillStyle = '#101116';
  }
}

/** Brake lights at both corners; they flare when the driver brakes. */
function drawBrakeLights(ctx, braking, y) {
  for (const side of [-1, 1]) {
    const x = side * 33 - 8;
    if (braking) {
      ctx.save();
      ctx.shadowColor = '#ff3b30';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ff5147';
      rr(ctx, x, y, 16, 6, 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#8c2b24';
      rr(ctx, x, y, 16, 6, 2);
      ctx.fill();
    }
  }
}

/** Twin exhaust tips under the bumper. */
function drawExhausts(ctx) {
  ctx.fillStyle = '#3a3d44';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 14, -3, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#14151a';
    ctx.beginPath();
    ctx.arc(side * 14, -3, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3d44';
  }
}

/** Falcon GT from behind: rounded tail, cabin glass, spoiler lip, stripe. */
function drawGtRear(ctx, main, dark, braking) {
  // Cabin and rear window.
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-31, -36);
  ctx.lineTo(-24, -52);
  ctx.lineTo(24, -52);
  ctx.lineTo(31, -36);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1c2433';
  ctx.beginPath();
  ctx.moveTo(-25, -38);
  ctx.lineTo(-20, -49);
  ctx.lineTo(20, -49);
  ctx.lineTo(25, -38);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(170,210,255,0.5)';
  ctx.fillRect(-19, -48, 12, 3);
  // Body.
  ctx.fillStyle = main;
  rr(ctx, -47, -40, 94, 34, 9);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Spoiler lip on the tail edge.
  ctx.fillStyle = dark;
  rr(ctx, -49, -44, 98, 6, 3);
  ctx.fill();
  // Centre stripe over the tail.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-4, -40, 8, 30);
  // Bumper and diffuser.
  ctx.fillStyle = dark;
  rr(ctx, -45, -13, 90, 8, 3);
  ctx.fill();
  drawBrakeLights(ctx, braking, -31);
  drawExhausts(ctx);
}

/** Viper R from behind: low wide wedge under a tall wing. */
function drawWedgeRear(ctx, main, dark, braking) {
  // Wing on two struts.
  ctx.fillStyle = dark;
  ctx.fillRect(-32, -56, 5, 18);
  ctx.fillRect(27, -56, 5, 18);
  rr(ctx, -54, -62, 108, 7, 3);
  ctx.fill();
  ctx.fillStyle = main;
  ctx.fillRect(-54, -62, 108, 2.4);
  // Cabin bump.
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-17, -34);
  ctx.lineTo(-12, -44);
  ctx.lineTo(12, -44);
  ctx.lineTo(17, -34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1c2433';
  ctx.fillRect(-11, -42, 22, 5);
  // Low wide body.
  ctx.fillStyle = main;
  ctx.beginPath();
  ctx.moveTo(-50, -6);
  ctx.lineTo(-44, -34);
  ctx.lineTo(44, -34);
  ctx.lineTo(50, -6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillRect(-3.5, -34, 7, 24);
  // Diffuser fins.
  ctx.fillStyle = '#14151a';
  for (let i = -2; i <= 2; i++) ctx.fillRect(i * 11 - 1.5, -12, 3, 7);
  drawBrakeLights(ctx, braking, -27);
  drawExhausts(ctx);
}

/** Rhino 4x4 from behind: boxy tail, roll cage, spare wheel. */
function drawBuggyRear(ctx, main, dark, braking) {
  // Roll cage over the cabin.
  ctx.strokeStyle = '#14151a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-27, -38);
  ctx.lineTo(-20, -57);
  ctx.lineTo(20, -57);
  ctx.lineTo(27, -38);
  ctx.moveTo(-20, -57);
  ctx.lineTo(27, -38);
  ctx.moveTo(20, -57);
  ctx.lineTo(-27, -38);
  ctx.stroke();
  // Boxy body.
  ctx.fillStyle = main;
  rr(ctx, -45, -42, 90, 36, 4);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = dark;
  ctx.fillRect(-45, -42, 90, 6);
  // Spare wheel on the tailgate.
  ctx.fillStyle = '#101116';
  ctx.beginPath();
  ctx.arc(0, -24, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a3d44';
  ctx.beginPath();
  ctx.arc(0, -24, 5, 0, Math.PI * 2);
  ctx.fill();
  drawBrakeLights(ctx, braking, -33);
  drawExhausts(ctx);
}

/**
 * Draw one car from behind. (x, y) is the ground contact centre on screen,
 * w the sprite width in px. tilt rolls the body a touch with steering.
 */
export function drawRearCar(ctx, car, x, y, w, { tilt = 0 } = {}) {
  const [main, dark] = car.colors;
  const s = w / 100;
  ctx.save();
  ctx.translate(x, y);
  // Soft shadow under the car.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(0, -1, w * 0.52, w * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(tilt);
  ctx.scale(s, s);
  drawWheels(ctx, car.shape);
  if (car.shape === 'wedge') drawWedgeRear(ctx, main, dark, car.braking);
  else if (car.shape === 'buggy') drawBuggyRear(ctx, main, dark, car.braking);
  else drawGtRear(ctx, main, dark, car.braking);
  ctx.restore();
}

/** Small name pill floating above a rival car. */
export function drawNameTag(ctx, label, x, y, carWidth, isPlayer) {
  const fontSize = Math.max(8, Math.min(15, carWidth * 0.17));
  ctx.save();
  ctx.font = `700 ${fontSize}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  const w = ctx.measureText(label).width + 10;
  const h = fontSize + 5;
  ctx.fillStyle = isPlayer ? 'rgba(232,177,60,0.92)' : 'rgba(12,16,24,0.72)';
  rr(ctx, x - w / 2, y - h, w, h, 4);
  ctx.fill();
  ctx.fillStyle = isPlayer ? '#191204' : '#e8eef7';
  ctx.fillText(label, x, y - h / 2 + fontSize * 0.36);
  ctx.restore();
}
