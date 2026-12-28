import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { solve } from '../web/engine.js';

const [directory, prefix = 'benchmark', variant] = process.argv.slice(2);
if (!directory) throw new Error('Usage: node scripts/benchmark.mjs <zip-directory> [output-prefix]');
const reader = fileURLToPath(new URL('movingai.py', import.meta.url));
const fleet = variant === 'fleet';
const data = execFileSync('python3', fleet ? [reader, directory, '--fleet'] : [reader, directory], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });

function validate(scene, plan) {
  const { width, height, walls, starts, goals } = scene;
  const blocked = new Set(walls);
  assert.equal(plan.paths.length, starts.length);
  assert.equal(plan.duration, Math.max(...plan.paths.map(path => path.length - 1)));
  let previous = [];
  for (let tick = 0; tick <= plan.duration; tick++) {
    const cells = plan.paths.map(path => path[tick] ?? path.at(-1));
    if (tick === 0) assert.deepEqual(cells, starts);
    if (tick === plan.duration) assert.deepEqual(cells, goals);
    assert.equal(new Set(cells).size, cells.length);
    for (const [i, cell] of cells.entries()) {
      assert(Number.isInteger(cell) && cell >= 0 && cell < width * height && !blocked.has(cell));
      if (!tick) continue;
      const prev = previous[i];
      if (prev === goals[i]) assert.equal(cell, prev);
      const dx = Math.abs(cell % width - prev % width);
      const dy = Math.abs(Math.floor(cell / width) - Math.floor(prev / width));
      assert(dx + dy <= 1);
      for (let j = 0; j < i; j++) assert(cell !== previous[j] || cells[j] !== prev);
    }
    previous = cells;
  }
}

// Independent check of the two robots in the maze's disputed corridor.
// Explore every reachable pair of positions with all other robots removed.
function pairCanFinish({ width, height, starts, goals, walls }, i, j) {
  const size = width * height;
  const blocked = new Set(walls);
  const moves = Array.from({ length: size }, (_, cell) => {
    const options = [cell, cell - width, cell + width];
    if (cell % width > 0) options.push(cell - 1);
    if (cell % width < width - 1) options.push(cell + 1);
    return options.filter(next => next >= 0 && next < size && !blocked.has(next));
  });
  const queue = [starts[i] * size + starts[j]];
  const seen = new Uint8Array(size * size);
  seen[queue[0]] = 1;
  for (let head = 0; head < queue.length; head++) {
    const a = Math.floor(queue[head] / size);
    const b = queue[head] % size;
    if (a === goals[i] && b === goals[j]) return true;
    for (const u of a === goals[i] ? [a] : moves[a]) {
      for (const v of b === goals[j] ? [b] : moves[b]) {
        const key = u * size + v;
        if (u === v || (u === b && v === a) || seen[key]) continue;
        seen[key] = 1;
        queue.push(key);
      }
    }
  }
  return false;
}

function measure(scene, mode) {
  const input = JSON.stringify({ ...scene, mode, safe_intervals: variant !== 'timed' });
  const start = performance.now();
  const result = JSON.parse(solve(input));
  const ms = performance.now() - start;
  const plan = result.plan ?? result;
  if (plan.status === 'ok') validate(scene, plan);
  else assert(['budget', 'impossible'].includes(plan.status));
  if (mode === 'adaptive') {
    assert(result.states <= scene.budget);
    if (plan.status === 'ok') assert(plan.duration >= result.lower_bound);
  }
  return { result, plan, ms };
}

const rows = [];
for (const line of data.trim().split('\n')) {
  const input = JSON.parse(line);
  const { name, group, number } = input;
  for (const cars of fleet ? [32, 64] : [4, 8, 16]) {
    const budget = cars === 64 ? 250000 : 50000;
    const scene = { ...input, budget, starts: input.starts.slice(0, cars), goals: input.goals.slice(0, cars) };
    const cbs = measure(scene, 'cbs');
    const { result, plan, ms } = measure(scene, 'adaptive');
    if (name === 'maze-32-32-2' && group === 'even' && number === 21 && cars === 16) {
      assert.equal(pairCanFinish(scene, 9, 14), false);
      assert.equal(plan.status, 'impossible');
    } else {
      assert.notEqual(plan.status, 'impossible');
    }
    if (cbs.plan.status === 'ok' && result.optimal) assert.equal(plan.duration, cbs.plan.duration);
    rows.push({ name, group, number, cars, budget, cbs: cbs.plan.status, cbs_ms: cbs.ms,
      cbs_steps: cbs.plan.duration, adaptive: plan.status, adaptive_ms: ms,
      steps: plan.duration, cost: plan.paths.reduce((sum, path) => sum + path.length - 1, 0),
      states: result.states, strategy: result.strategy, bound: result.lower_bound, optimal: result.optimal });
  }
}
assert.equal(rows.length, fleet ? 50 : 600);
writeFileSync(`${prefix}.json`, JSON.stringify(rows, null, 2));
const csv = [Object.keys(rows[0]), ...rows.map(Object.values)].map(values => values.join(','));
writeFileSync(`${prefix}.csv`, csv.join('\n') + '\n');
console.table([...new Set(rows.map(row => row.name)), 'all'].map(name => {
  const subset = rows.filter(row => name === 'all' || row.name === name);
  return { name, cases: subset.length, cbs: subset.filter(r => r.cbs === 'ok').length,
    adaptive: subset.filter(r => r.adaptive === 'ok').length, impossible: subset.filter(r => r.adaptive === 'impossible').length, optimal: subset.filter(r => r.optimal).length };
}));
