// Positions use the same row-major cell numbers as the MoonBit engine.
function scene(name, rows, starts, goals, mode) {
  const walls = [];
  for (const [i, tile] of [...rows.join('')].entries()) {
    if (tile === '#') walls.push(i);
  }
  return { name, width: rows[0].length, height: rows.length, walls, starts, goals, mode };
}

export const scenes = [
  scene('仓储调度', [
    '.........',
    '.#.#.#.#.',
    '.#.#.#.#.',
    '.........',
    '.#.#.#.#.',
    '.#.#.#.#.',
    '.........',
  ], [27, 4, 35, 58], [35, 58, 27, 4], 'reserved'),
  scene('十字路口', [
    '##.##',
    '##.##',
    '.....',
    '##.##',
    '##.##',
  ], [10, 2], [14, 22], 'independent'),
  scene('窄道会车', [
    '#####',
    '.....',
    '##.##',
    '#####',
  ], [5, 9], [9, 5], 'joint'),
];

// Moving AI warehouse-10-20-10-2-1, random scenario 5, first 16 jobs.
// https://www.movingai.com/benchmarks/mapf/index.html
const shelves = '#'+ '.'.repeat(25) + Array(10).fill('#'.repeat(10)).join('.') + '.'.repeat(25) + '#';
const aisle = '#' + '.'.repeat(159) + '#';
const border = '#'.repeat(161);
scenes.push(scene('大型仓库', [border, aisle, ...Array(20).fill([shelves, shelves, aisle]).flat(), border],
  [6281, 2434, 7988, 5625, 4562, 9962, 8391, 3694, 4818, 6775, 2608, 6026, 729, 1673, 4727, 4011],
  [2700, 7001, 9129, 8194, 7955, 4539, 8549, 756, 5626, 8687, 3130, 7531, 9362, 7336, 7027, 8681], 'adaptive'));

export const orders = [
  [0, 29, 8], [0, 6, 54], [0, 33, 0], [0, 56, 62],
  [1, 18, 44], [2, 36, 26], [3, 24, 38], [5, 42, 20],
  [6, 8, 56], [7, 54, 6], [8, 62, 29], [9, 0, 33],
].map(([release, pickup, delivery], i) => ({ release, pickup, delivery, priority: i === 7 ? 5 : 1 }));
