import assert from 'node:assert/strict';
import { solve } from '../web/engine.js';
import { scenes } from '../web/scenes.mjs';

const run = (scene, mode = scene.mode) => JSON.parse(solve(JSON.stringify({...scene, mode})));
const [warehouse, crossing, bay] = scenes;
assert.equal(run(crossing).conflicts[0].tick, 2);
assert.equal(run(crossing, 'reserved').duration, 5);
assert.equal(run(bay, 'reserved').status, 'priority');
assert.equal(run(bay).duration, 6);
assert.equal(run({...bay, walls: [...bay.walls, 12]}).status, 'impossible');
assert.equal(run(warehouse, 'independent').conflicts.length, 2);
assert.equal(run(warehouse, 'joint').status, 'invalid');
for (const [scene, duration] of [[warehouse, 10], [crossing, 5], [bay, 6]]) {
  const result = run(scene, 'cbs');
  assert.equal(result.status, 'ok');
  assert.equal(result.duration, duration);
  assert.deepEqual(result.conflicts, []);
  const changes = result.revisions;
  assert.deepEqual(changes[0].before, run(scene, 'independent'));
  for (const [index, { robot, before }] of changes.entries()) {
    const after = changes[index + 1]?.before ?? result;
    const { first, second, tick, swap } = before.conflicts[0];
    assert.ok(robot === first || robot === second);
    const at = (plan, t) => plan.paths[robot][t] ?? plan.paths[robot].at(-1);
    assert.ok(at(before, tick) !== at(after, tick) ||
      (swap && at(before, tick - 1) !== at(after, tick - 1)));
    before.paths.forEach((path, i) => {
      if (i !== robot) assert.deepEqual(after.paths[i], path);
    });
  }
}
assert.equal(run({...bay, walls: [...bay.walls, 12]}, 'cbs').status, 'impossible');
assert.equal(JSON.parse(solve('bad input')).status, 'invalid');

function* permutations(indices) {
  if (!indices.length) yield [];
  for (const first of indices) {
    for (const rest of permutations(indices.filter(i => i !== first))) yield [first, ...rest];
  }
}

const durations = [];
for (const order of permutations([0, 1, 2, 3])) {
  const jobs = {
    ...warehouse,
    starts: order.map(i => warehouse.starts[i]),
    goals: order.map(i => warehouse.goals[i]),
  };
  const plan = run(jobs);
  assert.equal(plan.status, 'ok');
  assert.deepEqual(plan.conflicts, []);
  plan.paths.forEach((path, i) => {
    assert.equal(path[0], jobs.starts[i]);
    assert.equal(path.at(-1), jobs.goals[i]);
    assert.ok(path.every(cell => !warehouse.walls.includes(cell)));
  });
  durations.push(plan.duration);
}
assert.equal(durations.length, 24);
console.log('Warehouse: all 24 orders feasible, durations', Math.min(...durations), 'to', Math.max(...durations));

// Every robot owns one row. Checking the complete output catches stale cell
// lists between ticks and accidental reservations carried over between runs.
const width = 16;
const height = 256;
const starts = Array.from({ length: height }, (_, row) => row * width);
const lanes = run({
  width, height, starts, walls: [], mode: 'reserved',
  goals: starts.map(start => start + width - 1),
});
assert.equal(lanes.status, 'ok');
assert.equal(lanes.duration, width - 1);
assert.deepEqual(lanes.conflicts, []);
assert.deepEqual(lanes.paths, starts.map(start =>
  Array.from({ length: width }, (_, step) => start + step)
));

// Independent oracle for three labelled cars on a 2×2 loop. Enumerate the
// complete joint state graph, including rotations and permanently parked cars.
const placements = [...permutations([0, 1, 2, 3])].map(order => order.slice(0, 3));
function loopOptimum(starts, goals) {
  const queue = [{ cells: starts, tick: 0 }];
  const seen = new Set([starts.join()]);
  for (const { cells, tick } of queue) {
    if (cells.every((cell, i) => cell === goals[i])) return tick;
    for (const next of placements) {
      if (seen.has(next.join())) continue;
      const legal = cells.every((cell, i) => {
        if (cell === next[i]) return true;
        if (cell === goals[i] || (cell ^ next[i]) === 3) return false;
        return !cells.some((other, j) => other === next[i] && next[j] === cell);
      });
      if (legal) {
        seen.add(next.join());
        queue.push({ cells: next, tick: tick + 1 });
      }
    }
  }
  return null;
}
let verified = 0;
for (const starts of placements) {
  for (const goals of placements) {
    const optimal = loopOptimum(starts, goals);
    if (optimal === null) continue;
    const plan = run({ width: 2, height: 2, walls: [], starts, goals, mode: 'cbs' });
    assert.equal(plan.status, 'ok');
    assert.equal(plan.duration, optimal);
    verified++;
  }
}
assert.equal(verified, 288);
console.log('CBS matches joint BFS on', verified, 'solvable three-car loop cases');
