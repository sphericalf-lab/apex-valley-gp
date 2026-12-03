// Apex Valley GP — the two circuits, defined as closed loops of control points
// (world pixels, in driving order). trackbuild.js turns them into drivable roads.
// The start/finish line sits on the first point; cars drive toward the second.
// Each circuit also carries a sky theme and a hill profile (visual only: the
// physics stays on the flat centreline, the chase camera rides the hills).

export const TRACKS = [
  {
    id: 'sunset',
    name: 'Sunset Circuit',
    blurb: 'Fast sweepers and one long straight',
    points: [
      [950, 1360], [1480, 1320], [1880, 1180], [2060, 880], [1980, 560],
      [1660, 360], [1240, 300], [920, 380], [700, 560], [520, 640],
      [360, 850], [330, 1100], [420, 1330],
    ],
    theme: {
      skyTop: '#3a4a8f', skyMid: '#c65f7a', skyLow: '#f7a856',
      sun: '#ffd98a', sunY: 0.30,
      hillsFar: '#7a5a7e', hillsNear: '#4c5a52',
      grassA: '#4c9455', grassB: '#43854b',
      fog: '#e8a06a',
    },
    hills: [ // [cycles per lap, amplitude px, phase]
      [3, 16, 0.4],
      [7, 7, 2.1],
    ],
  },
  {
    id: 'harbor',
    name: 'Harbor Hairpins',
    blurb: 'Tight hairpins, late braking wins',
    points: [
      [1050, 1410], [1680, 1340], [1980, 1120], [1820, 860], [1380, 800],
      [1330, 520], [1660, 330], [1250, 230], [760, 300], [480, 520],
      [760, 760], [520, 1010], [380, 1200], [420, 1380],
    ],
    theme: {
      skyTop: '#2f6fb4', skyMid: '#6fb3e0', skyLow: '#cfe8f5',
      sun: '#fff3c4', sunY: 0.16,
      hillsFar: '#7d9bb5', hillsNear: '#55755f',
      grassA: '#4f9a58', grassB: '#458a4e',
      fog: '#bcd9ea',
    },
    hills: [
      [4, 13, 1.2],
      [9, 6, 0.3],
    ],
  },
];
