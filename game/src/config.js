// Game configuration: tracks, cars and handling profiles for Midnight Neon Grand Prix.
// Three distinct handling profiles: BALANCED, SPEEDSTER (fast, loose) and SPRINTER (quick, slower top end).

export const TOTAL_LAPS = 3;
export const CAR_COUNT = 6;

export const HANDLING = {
  balanced: { name: 'Balanced', topSpeed: 470, accel: 270, brake: 520, grip: 1.0, steer: 2.55, driftGrip: 0.42, nitroPower: 190 },
  speedster: { name: 'Speedster', topSpeed: 525, accel: 225, brake: 470, grip: 0.8, steer: 2.3, driftGrip: 0.3, nitroPower: 210 },
  sprinter: { name: 'Sprinter', topSpeed: 425, accel: 345, brake: 560, grip: 0.94, steer: 2.8, driftGrip: 0.5, nitroPower: 170 },
};

export const CARS = [
  { name: 'YOU', fullName: 'Vortex GT', color: '#22d3ee', dark: '#0e7490', profile: 'balanced', isPlayer: true },
  { name: 'NOVA', fullName: 'Nova Comet', color: '#f0f', dark: '#a21caf', profile: 'speedster' },
  { name: 'PULSE', fullName: 'Pulse Dart', color: '#facc15', dark: '#a16207', profile: 'sprinter' },
  { name: 'ORION', fullName: 'Orion Blade', color: '#4ade80', dark: '#15803d', profile: 'balanced' },
  { name: 'LUMEN', fullName: 'Lumen Streak', color: '#fb923c', dark: '#c2410c', profile: 'speedster' },
  { name: 'ECHO', fullName: 'Echo Spark', color: '#a78bfa', dark: '#6d28d9', profile: 'sprinter' },
];

// Control points of each circuit's centreline (world units). Catmull-Rom smooths them into the road.
export const TRACKS = [
  {
    name: 'NEON DOWNTOWN',
    sub: 'Twisty city loop',
    lengthKm: '3.9 km',
    halfWidth: 58,
    points: [
      [420, 420], [1000, 360], [1580, 390], [2040, 470], [2140, 760],
      [1990, 1060], [1740, 1150], [1590, 1360], [1180, 1410], [790, 1350],
      [500, 1150], [350, 850], [310, 610],
    ],
    skyline: 'downtown',
  },
  {
    name: 'SKYLINE HARBOR',
    sub: 'Sweepers & hairpin',
    lengthKm: '4.4 km',
    halfWidth: 62,
    points: [
      [520, 320], [1120, 260], [1700, 310], [2100, 520], [2040, 920],
      [1790, 1010], [1900, 1310], [1490, 1460], [990, 1400], [690, 1200],
      [400, 1260], [300, 900], [360, 560],
    ],
    skyline: 'harbor',
  },
];
