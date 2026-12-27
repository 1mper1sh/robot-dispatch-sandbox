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
