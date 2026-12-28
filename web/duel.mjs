// Both lanes use the same input snapshot and the same playback clock.
const dock = {
  width: 3, height: 2, walls: [], starts: [0, 2], goals: [2], horizon: 8,
  orders: [{ release: 0, pickup: 1, delivery: 2, priority: 1 }],
};

function position(path, tick) {
  return path[tick] ?? path.at(-1);
}

function summarize(a, b) {
  if (a.events) return '1 号车到中间取货，再去右上角卸货。2 号车停在卸货点。';
  if (a.status !== 'ok' || b.status !== 'ok') return '只有两边都找到无冲突路线时才比较完工时间';
  const delta = a.duration - b.duration;
  if (!delta) return `两种策略均在第 ${a.duration} 步完成`;
  const winner = delta > 0 ? 'B' : 'A';
  const saved = Math.abs(delta);
  const percent = (100 * saved / Math.max(a.duration, b.duration)).toFixed(1);
  return `${winner} 提前 ${saved} 步完成 · 用时减少 ${percent}%`;
}

export function comparePlans(input, modes, solve, dockDemo) {
  const board = dockDemo ? dock : input;
  const plans = modes.map((mode, lane) => {
    const request = dockDemo ? { ...dock, mode: 'shift', yield_idle: lane === 1 } : { ...board, mode };
    const result = JSON.parse(solve(JSON.stringify(request)));
    return { conflicts: [], ...(result.plan ?? result) };
  });
  const [a, b] = plans;
  const duration = Math.max(a.duration, b.duration);
  const collisions = plans.flatMap(plan => plan.conflicts.map(c => c.tick)).sort((x, y) => x - y);
  let difference = null;
  if (a.paths.length && b.paths.length) {
    for (let tick = 1; tick <= duration; tick++) {
      const robot = a.paths.findIndex((path, i) => position(path, tick) !== position(b.paths[i], tick));
      if (robot >= 0) {
        difference = { tick, robot };
        break;
      }
    }
  }
  return { board, plans, duration, collisions, difference, summary: summarize(a, b) };
}

export function laneStatus(plan, tick, statuses) {
  if (plan.events) {
    if (plan.completed && tick >= plan.duration) return `第 ${plan.duration} 步送达`;
    if (!tick) return '1 号车出发取货';
    if (plan.events.some(e => e.kind === 'yield' && e.tick <= tick)) return '已取货 · 2 号车让位';
    return tick >= plan.duration ? `${tick} 步仍未送达` : '已取货 · 卸货点被占用';
  }
  if (!plan.paths.length) return statuses[plan.status][0];
  const conflict = plan.conflicts.find(c => c.tick <= tick);
  if (conflict) return `第 ${conflict.tick} 步 · ${conflict.first + 1} 号与 ${conflict.second + 1} 号冲突`;
  const arrived = plan.paths.filter(path => position(path, tick) === path.at(-1)).length;
  return arrived === plan.paths.length ? '全队已到站' : `已到站 ${arrived} / ${plan.paths.length} 台`;
}
