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

// The same scenario, extended by the following 48 start/goal pairs.
export const fleet = {
  starts: [
    ...scenes[3].starts,
    1667, 8394, 1641, 8514, 4181, 3636, 5506, 6298, 6020, 7086, 4180, 4139,
    1163, 8382, 2861, 1144, 1207, 1105, 5308, 4686, 1460, 168, 5477, 3165,
    5054, 5593, 8837, 8185, 2850, 3827, 9001, 7438, 2887, 5642, 7041, 1752,
    1152, 3034, 6444, 7864, 5947, 5035, 3564, 1529, 8807, 3888, 3662, 6771,
  ],
  goals: [
    ...scenes[3].goals,
    3577, 5107, 6007, 4046, 4071, 4554, 7883, 5646, 5612, 2553, 2034, 9634,
    2227, 3104, 5608, 1918, 311, 3062, 2432, 5781, 7936, 6103, 9027, 345,
    4149, 980, 5026, 6260, 6932, 9407, 8000, 1729, 8445, 5657, 1462, 4965,
    3209, 4171, 5463, 3267, 9950, 661, 9458, 8867, 681, 4650, 3709, 8035,
  ],
};

// Accept a saved board or a previous comparison export. Ignore measured results.
export function readBoard(data) {
  const { width, height, walls, starts, goals, mode, budget } = data?.board ?? data ?? {};
  const integer = (n, limit) => Number.isInteger(n) && n > 0 && n <= limit;
  if (!integer(width, 256) || !integer(height, 256)) throw new Error('地图宽高应在 1 到 256 之间');
  const valid = cells => Array.isArray(cells) && new Set(cells).size === cells.length &&
    cells.every(cell => Number.isInteger(cell) && cell >= 0 && cell < width * height);
  if (!valid(walls) || !valid(starts) || !valid(goals)) throw new Error('请检查格子编号和重复位置');
  if (!integer(starts.length, 64) || starts.length !== goals.length) throw new Error('请为 1 到 64 台车分别设置起点和终点');
  const blocked = new Set(walls);
  if ([...starts, ...goals].some(cell => blocked.has(cell))) throw new Error('起点和终点不能在货架内');
  const known = ['independent', 'reserved', 'cbs', 'adaptive'];
  if (starts.length === 2) known.push('joint');
  if (mode !== undefined && !known.includes(mode)) throw new Error('所选策略与场景不匹配');
  if (budget !== undefined && !integer(budget, 250000)) throw new Error('搜索预算应在 1 到 250000 之间');
  return { name: '导入地图', width, height, walls, starts, goals, mode: mode ?? 'adaptive', budget: budget ?? 50000 };
}
