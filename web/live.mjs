// Each entry holds the route valid from its tick until the next event. Seeking
// to a previous step restores the map and goals that were known at that time.
export function createShift(scene, solve) {
  const board = { ...scene, mode: 'dispatch', closed: [] };
  const { plan } = JSON.parse(solve(JSON.stringify(board)));
  if (plan.status !== 'ok') throw new Error('初始仓库无法通行');
  return [{ tick: 0, board, plan, finish: plan.duration, kind: 'start', bids: [] }];
}

export function atTick(shift, tick) {
  return shift.findLast(entry => entry.tick <= tick);
}

export function positions(entry, tick) {
  return entry.plan.paths.map(path => path[tick - entry.tick] ?? path.at(-1));
}

const reasons = {
  budget: '搜索达到上限，暂时无法确认可行路线',
  impossible: '无法安排全队通行，请换一个格子',
  invalid: '这个位置不可用',
  busy: '所有车辆都在执行任务',
};

// Only append when a complete safe suffix is available. An order with no
// free car advances to the first arrival, following the previous plan until then.
export function applyEvent(shift, tick, kind, cell, solve) {
  const last = shift.at(-1);
  if (!Number.isInteger(tick) || tick < last.tick || tick > last.finish) {
    return '请先回到最近一次调度，或撤销后续事件';
  }
  const { goals, walls, closed, width, height } = last.board;
  if (!Number.isInteger(cell) || cell < 0 || cell >= width * height) return '请选择地图内的格子';
  if (goals.includes(cell)) return '终点需要留空';
  if (walls.includes(cell) && !closed.includes(cell)) return '这里是固定货架';
  const requested = tick;
  if (kind === 'order') {
    if (walls.includes(cell)) return '请先解封这个格子';
    const firstFree = Math.min(...last.plan.paths.map(path => last.tick + path.length - 1));
    tick = Math.max(tick, firstFree);
  }
  const starts = positions(last, tick);
  const board = { ...last.board, starts, goals: goals.slice() };
  if (kind === 'road') {
    if (starts.includes(cell)) return '车辆所在的格子不能封路';
    if (closed.includes(cell)) {
      board.closed = closed.filter(c => c !== cell);
      board.walls = walls.filter(c => c !== cell);
      kind = 'open';
    } else {
      board.closed = [...closed, cell];
      board.walls = [...walls, cell];
      kind = 'close';
    }
  } else if (kind !== 'order') {
    return '未知事件';
  }
  const request = kind === 'order' ? { ...board, order: cell } : board;
  const { plan, bids, assigned } = JSON.parse(solve(JSON.stringify(request)));
  if (plan.status !== 'ok') return reasons[plan.status] ?? '本次调度失败';
  if (kind === 'order') board.goals[assigned] = cell;
  shift.push({ tick, requested, cell, kind, board, assigned, bids, plan, finish: tick + plan.duration });
  return null;
}

export function demoShift(scene, solve) {
  const shift = createShift(scene, solve);
  for (const [tick, kind, cell] of [[2, 'road', 32], [10, 'order', 0]]) {
    const error = applyEvent(shift, tick, kind, cell, solve);
    if (error) throw new Error(error);
  }
  return shift;
}
