// Apex Valley GP — shared constants: view size, physics tuning, the car
// roster and the chase camera. One pixel is one world unit; speeds are px/s
// and the HUD converts to km/h.

export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60; // fixed simulation step (seconds)
export const KMH_PER_PX = 0.58; // px/s -> km/h for the speedometer

export const ROAD = {
  halfWidth: 54, // asphalt half-width from the centreline
  barrier: 84, // distance from centreline where the tyre wall sits
  kerb: 9, // red/white kerb width drawn at the asphalt edge
};

export const CAR_BODY = { length: 38, width: 19, radius: 15 };

// Chase camera: sits this far behind the car and this high above the road,
// looking along a smoothed heading. focal is derived from the field of view.
export const CAMERA = {
  back: 68, // px behind the player's centre
  height: 30, // px above the road surface
  fovDeg: 74,
  horizon: 0.40, // horizon height as a fraction of the view height
  drawDistance: 2500, // px of centreline drawn ahead
  lag: 3.4, // heading follow rate (1/s); lower = lazier camera
};

// The three cars the player can pick. Each is a different silhouette and trade-off:
// topSpeed and accel in px/s and px/s^2, grip is lateral velocity damping (1/s),
// turn is peak steering rate (rad/s).
export const CARS = [
  {
    id: 'falcon',
    name: 'Falcon GT',
    blurb: 'Balanced grand tourer',
    topSpeed: 415,
    accel: 235,
    brake: 340,
    grip: 7.5,
    turn: 2.9,
    shape: 'gt',
    colors: ['#e8b13c', '#7a4d12'],
  },
  {
    id: 'viper',
    name: 'Viper R',
    blurb: 'Top-speed king, tail-happy',
    topSpeed: 452,
    accel: 252,
    brake: 330,
    grip: 5.6,
    turn: 3.1,
    shape: 'wedge',
    colors: ['#d63a2f', '#5d130d'],
  },
  {
    id: 'rhino',
    name: 'Rhino 4x4',
    blurb: 'Huge grip, launches hard',
    topSpeed: 388,
    accel: 268,
    brake: 360,
    grip: 9.5,
    turn: 2.7,
    shape: 'buggy',
    colors: ['#3f7fd1', '#173a63'],
  },
];

// AI rivals: names, paint and skill (0..1 scales their target speeds).
export const RIVALS = [
  { name: 'MARA', colors: ['#e8e8ec', '#55565e'], skill: 0.95, shape: 'gt' },
  { name: 'JUN', colors: ['#57b06a', '#1e4d2b'], skill: 0.92, shape: 'wedge' },
  { name: 'OTTO', colors: ['#8a5fc0', '#3c2560'], skill: 0.90, shape: 'buggy' },
  { name: 'LENA', colors: ['#e07bb0', '#6e2c4e'], skill: 0.88, shape: 'gt' },
  { name: 'PIOTR', colors: ['#4fb8c9', '#1d5563'], skill: 0.86, shape: 'wedge' },
];

export const RACE = {
  lapsChoices: [1, 3, 5],
  defaultLaps: 3,
  countdownSeconds: 3.2,
  gridGap: 46, // px between grid rows
  gridCol: 26, // px between the two grid columns
};
