import assert from 'node:assert/strict';
import { comparePlans } from '../web/duel.mjs';
import { solve } from '../web/engine.js';
import { createShift, demoShift, applyEvent, positions, atTick } from '../web/live.mjs';
import { scenes, orders, fleet, readBoard } from '../web/scenes.mjs';

const run = (scene, mode = scene.mode) => JSON.parse(solve(JSON.stringify({...scene, mode})));
const [warehouse, crossing, bay, large] = scenes;
const restored = readBoard(JSON.parse(JSON.stringify({ board: warehouse, rows: [] })));
assert.deepEqual(run(restored), run(warehouse));
assert.throws(() => readBoard({ ...warehouse, starts: [0, 0, 1, 2] }));
assert.throws(() => readBoard({ ...warehouse, walls: [warehouse.starts[0]] }));
assert.throws(() => readBoard({ ...warehouse, mode: 'joint' }));
const duel = comparePlans(warehouse, ['reserved', 'adaptive'], solve, false);
assert.deepEqual(duel.difference, { tick: 1, robot: 1 });
assert.deepEqual(duel.plans.map(plan => plan.duration), [13, 10]);
assert.equal(duel.duration, 13);
assert.equal(comparePlans(bay, ['reserved', 'joint'], solve, false).difference, null);
assert.deepEqual(comparePlans(crossing, ['independent', 'adaptive'], solve, false).collisions, [2]);
const dockDemo = comparePlans(warehouse, ['reserved', 'adaptive'], solve, true);
assert.deepEqual(dockDemo.plans.map(plan => plan.completed), [0, 1]);
assert.equal(dockDemo.difference.tick, 2);
const baseline = run(large, 'independent');
assert.deepEqual(baseline.conflicts, [{ tick: 146, first: 9, second: 15, cell: 8681, swap: false }]);
const adaptive = run(large);
assert.equal(adaptive.plan.duration, 152);
assert.equal(adaptive.lower_bound, adaptive.plan.duration);
assert.equal(adaptive.optimal, true);
assert.equal(adaptive.strategy, 'reverse');
assert.deepEqual(adaptive.plan.conflicts, []);
assert(adaptive.states <= 50000);
for (const [i, path] of adaptive.plan.paths.entries()) {
  if (i === 9) assert.notDeepEqual(path, baseline.paths[i]);
  else assert.deepEqual(path, baseline.paths[i]);
}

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
    const schedule = run({ width: 2, height: 2, walls: [], starts, goals }, 'adaptive');
    assert(schedule.optimal);
    assert.equal(schedule.plan.duration, optimal);
    verified++;
  }
}
assert.equal(verified, 288);
console.log('CBS matches joint BFS on', verified, 'solvable three-car loop cases');

// Replay only committed prefixes. Replanning must never move a robot at the
// event boundary or change a wall on an earlier frame.
const shift = demoShift(warehouse, solve);
assert.deepEqual(shift.map(e => e.finish), [10, 14, 14]);
assert.equal(shift[2].assigned, 3);
assert.deepEqual(shift[2].bids.map(b => [b.robot, b.duration]), [[1, 10], [3, 4]]);
for (const [i, entry] of shift.entries()) {
  if (i) assert.deepEqual(entry.board.starts, positions(shift[i - 1], entry.tick));
  assert.equal(entry.plan.status, 'ok');
  assert.deepEqual(entry.plan.conflicts, []);
}
let previous = warehouse.starts;
for (let tick = 0; tick <= shift.at(-1).finish; tick++) {
  const entry = atTick(shift, tick);
  assert.equal(entry.board.walls.includes(32), tick >= 2);
  const current = positions(entry, tick);
  assert.equal(new Set(current).size, current.length);
  current.forEach((cell, i) => {
    assert.ok(!entry.board.walls.includes(cell));
    const dx = Math.abs(cell % warehouse.width - previous[i] % warehouse.width);
    const dy = Math.abs(Math.floor(cell / warehouse.width) - Math.floor(previous[i] / warehouse.width));
    assert.ok(dx + dy <= 1);
    assert.ok(!current.some((other, j) => i !== j && other === previous[i] && previous[j] === cell));
  });
  previous = current;
}
assert.deepEqual(previous, [35, 58, 27, 0]);
const active = structuredClone(shift);
assert.ok(applyEvent(shift, 10, 'road', 15, solve));
assert.ok(applyEvent(shift, 1, 'order', 8, solve));
assert.deepEqual(shift, active);
assert.equal(applyEvent(shift, 10, 'road', 32, solve), null);
assert.deepEqual(shift.at(-1).board.closed, []);
const queued = createShift(warehouse, solve);
assert.equal(applyEvent(queued, 1, 'order', 0, solve), null);
assert.equal(queued[1].tick, 6);
assert.equal(queued[1].assigned, 3);
const corridor = createShift(bay, solve);
assert.ok(applyEvent(corridor, 0, 'road', 12, solve));
assert.equal(corridor.length, 1);
console.log('Live route verified: closure, dispatch, deferred order, reopening and rejected edits');

// Verify a full shift, including occupied cells after a failure and ownership
// transfers. A single robot can only carry one order at a time.
for (const outage of [undefined, { robot: 0, start: 1, end: 18 }]) {
  const batch = run({ ...warehouse, orders, horizon: 100, outage }, 'shift');
  assert.equal(batch.status, 'ok');
  assert.equal(batch.completed, orders.length);
  assert.equal(batch.duration, outage ? 59 : 54);
  const owners = new Map();
  const delivered = new Set();
  const loaded = new Set();
  for (const event of batch.events) {
    const { robot, order, tick, kind } = event;
    const job = orders[order];
    const cell = batch.paths[robot][tick];
    if (kind === 'assign') {
      assert(!owners.has(order) && !delivered.has(order) && tick >= job.release);
      assert(![...owners.values()].includes(robot));
      owners.set(order, robot);
    } else if (kind === 'pickup') {
      assert.equal(owners.get(order), robot);
      assert.equal(cell, job.pickup);
      loaded.add(order);
    } else if (kind === 'delivery') {
      assert.equal(owners.get(order), robot);
      assert(loaded.delete(order));
      assert.equal(cell, job.delivery);
      delivered.add(order);
      owners.delete(order);
    } else if (kind === 'requeue') {
      assert(!loaded.has(order));
      assert(owners.delete(order));
    }
  }
  assert.equal(delivered.size, orders.length);
  if (outage) {
    assert(batch.events.some(e => e.order === 0 && e.robot === 2 && e.kind === 'assign'));
    assert.equal(new Set(batch.paths[0].slice(1, 19)).size, 1);
  }
  let previous = warehouse.starts;
  for (let tick = 0; tick <= batch.duration; tick++) {
    const now = batch.paths.map(path => path[tick]);
    assert.equal(new Set(now).size, now.length);
    for (const [i, cell] of now.entries()) {
      const dx = Math.abs(cell % warehouse.width - previous[i] % warehouse.width);
      const dy = Math.abs(Math.floor(cell / warehouse.width) - Math.floor(previous[i] / warehouse.width));
      assert(dx + dy <= 1 && !warehouse.walls.includes(cell));
      for (let j = 0; j < i; j++) assert(cell !== previous[j] || now[j] !== previous[i]);
    }
    previous = now;
  }
}

// Two independent aisles must clear both docks in the same safe plan.
const docks = {
  width: 3, height: 5, walls: [6, 7, 8], starts: [0, 12, 2, 14], goals: [], horizon: 12,
  orders: [1, 13].map(pickup => ({ pickup, delivery: pickup + 1, release: 0, priority: 1 })),
};
const cleared = run(docks, 'shift');
assert.deepEqual(cleared.paths, [[0, 1, 2], [12, 13, 14], [2, 2, 5], [14, 14, 11]]);
assert.equal(cleared.completed, 2);
assert.equal(run({ ...docks, yield_idle: false }, 'shift').completed, 0);

const waves = Array.from({ length: 20 }, (_, wave) =>
  orders.map(order => ({ ...order, release: wave * 70 + order.release }))).flat();
const longShift = run({ ...warehouse, orders: waves, horizon: 1400 }, 'shift');
assert.equal(longShift.status, 'ok');
assert.equal(longShift.completed, 240);
console.log('Continuous pickup and delivery:', longShift.completed, 'orders in', longShift.duration, 'ticks');

for (const [cars, budget, duration] of [[32, 50000, 165], [64, 250000, 175]]) {
  const result = run({ ...large, budget, starts: fleet.starts.slice(0, cars), goals: fleet.goals.slice(0, cars) });
  assert(result.optimal && result.states <= budget);
  assert.equal(result.plan.duration, duration);
  assert.equal(result.plan.paths.length, cars);
  assert.deepEqual(result.plan.conflicts, []);
}
