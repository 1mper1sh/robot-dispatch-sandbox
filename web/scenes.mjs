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
