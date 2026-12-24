/**
 * Level 1: 12:30 AM "The Warm-Up" (data-driven ground-floor hostel wing).
 * Features: concrete corridor, tiled water-cooler & bathroom entrance zone,
 * rusty metal pipes & door frames, student rooms (101, 102, 103, WC),
 * 1 creaky corridor door, hiding spots, bonus loot, and Room 104 goal!
 */

export const LEVEL_1 = {
  id: 'level1',
  index: 0,
  time: '12:30 AM',
  title: 'The Warm-Up',
  subtitle: 'Sneak the cold pizza down the ground-floor wing to Room 104.',
  parTime: 65,
  slippers: 1,
  maggi: 1,
  grid: [
    '#########',
    '#...#..T#',
    '#.#.#.#T#',
    '#...#...#',
    '###.#.###',
    '#...T...#',
    '#.#####.#',
    '#...#...#',
    '#...#...#',
    '#########',
  ],
  spawn: { col: 1, row: 8, yaw: 0 },
  wardenPatrol: [
    { col: 7, row: 5 },
    { col: 1, row: 5 },
    { col: 5, row: 5 },
    { col: 5, row: 3 },
    { col: 5, row: 5 },
  ],
  navGraph: {
    nodes: [
      { id: 's1', col: 1, row: 8 },
      { id: 's2', col: 3, row: 8 },
      { id: 's3', col: 5, row: 8 },
      { id: 's4', col: 7, row: 8 },
      { id: 'm1', col: 1, row: 5 },
      { id: 'm2', col: 3, row: 5 },
      { id: 'm3', col: 5, row: 5 },
      { id: 'm4', col: 7, row: 5 },
      { id: 'n1', col: 1, row: 3 },
      { id: 'n2', col: 3, row: 3 },
      { id: 'n3', col: 5, row: 3 },
      { id: 'n4', col: 7, row: 3 },
      { id: 't1', col: 5, row: 1 },
      { id: 't2', col: 6, row: 1 },
      { id: 't3', col: 7, row: 1 },
    ],
    edges: [
      ['s1', 's2'], ['s3', 's4'], ['s1', 'm1'], ['s4', 'm4'],
      ['m1', 'm2'], ['m2', 'm3'], ['m3', 'm4'],
      ['m2', 'n2'], ['m3', 'n3'],
      ['n1', 'n2'], ['n3', 'n4'], ['n3', 't1'],
      ['t1', 't2'], ['t2', 't3'], ['n4', 't3'],
    ],
  },
  doors: [
    // Interactive creaky door in corridor throat
    { col: 3, row: 4, oz: 0, yaw: 0, creaky: true },
    // Decorative locked student room doors along the wing
    { col: 1, row: 8, ox: -1.36, oz: -0.2, yaw: Math.PI / 2, locked: true, label: '101' },
    { col: 1, row: 5, ox: -1.36, oz: 0, yaw: Math.PI / 2, locked: true, label: '102' },
    { col: 7, row: 5, ox: 1.36, oz: 0, yaw: -Math.PI / 2, locked: true, label: '103' },
    { col: 7, row: 1, oz: -1.36, yaw: 0, locked: true, label: 'WC' },
    // Goal door: Room 104 at the end of the wing
    { col: 6, row: 1, oz: -1.36, yaw: 0, isGoal: true, label: 'ROOM 104' },
  ],
  pipes: [
    { col: 2, row: 5, oz: -1.1, yaw: 0 },
    { col: 3, row: 5, oz: -1.1, yaw: 0 },
    { col: 4, row: 5, oz: -1.1, yaw: 0 },
    { col: 5, row: 5, oz: -1.1, yaw: 0 },
    { col: 6, row: 5, oz: -1.1, yaw: 0 },
    { col: 1, row: 7, ox: -1.1, yaw: Math.PI / 2 },
    { col: 1, row: 6, ox: -1.1, yaw: Math.PI / 2 },
  ],
  puddles: [
    {
      col: 4,
      row: 5,
      radius: 1.0,
      ox: 0.25,
      oz: 0.35,
      cooler: { col: 4, row: 5, ox: 0.15, oz: -1.18, yaw: 0 },
    },
  ],
  buckets: [],
  randomBucketSpots: [
    { col: 2, row: 5, ox: 0.65, oz: 0.55 },
    { col: 6, row: 7, ox: -0.4, oz: 0.2 },
  ],
  hidingSpots: [
    { type: 'bed', col: 1, row: 1, ox: -0.65, oz: 0.2, yaw: Math.PI / 2 },
    { type: 'closet', col: 7, row: 8, ox: 0.92, oz: 0.1, yaw: -Math.PI / 2 },
    { type: 'bed', col: 2, row: 7, ox: 0.45, oz: 0.4, yaw: Math.PI },
  ],
  loot: [
    { name: "Friend's Charger", col: 1, row: 3, ox: 0.1, oz: 0 },
  ],
  lights: [
    { col: 1, row: 8, flicker: false, tint: 0xdbeeff },
    { col: 4, row: 5, flicker: true, tint: 0xfff0d4 },
    { col: 1, row: 5, flicker: true, tint: 0xddeeff },
    { col: 6, row: 1, flicker: false, tint: 0xbaffd4 },
    { col: 7, row: 5, flicker: true, tint: 0xcce8ff },
  ],
};
