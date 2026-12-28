import { comparePlans, laneStatus } from './duel.mjs';
import { solve } from './engine.js';
import { createShift, demoShift, applyEvent, atTick } from './live.mjs';
import { scenes, orders, fleet, readBoard } from './scenes.mjs';
import { colors, draw, layout } from './map.mjs';

const byId = (id) => document.getElementById(id);
const canvas = document.querySelector('canvas');
const modes = [
  ['independent', '独立寻路', '各走最短路，检查途中冲突'],
  ['reserved', '时空预约', '按编号规划，后车避让前车'],
  ['joint', '双车联合搜索', '同时决策，寻找最快完成方案'],
  ['adaptive', '自适应调度', '复用安全路线，验证最短完工时间'],
  ['cbs', 'CBS 冲突搜索', '逐个处理冲突，让全队尽早到站'],
];
const statuses = {
  ok: ['无冲突', ''],
  collision: ['有冲突', ''],
  priority: ['预约失败', '当前顺序无法通过，尝试双车联合搜索或调整地图'],
  impossible: ['无解', '没有可行路径，试试打开一条通道'],
  budget: ['搜索达上限', '已用完搜索预算，能否通行仍未知'],
  invalid: ['输入有误', '请检查地图和机器人位置'],
};
let board, plan, focus, time, lastFrame, animation;

function button(parent, label, action, className = '') {
  const element = document.createElement('button');
  element.textContent = label;
  element.className = className;
  element.onclick = action;
  byId(parent).append(element);
  return element;
}

let solution;
let independent;
let schedule;
const camera = { zoom: 1, x: 0, y: 0, heat: false };
function centerOn(cell, zoom) {
  camera.zoom = zoom;
  camera.x = cell % board.width + 0.5;
  camera.y = Math.floor(cell / board.width) + 0.5;
}
function fit() {
  camera.zoom = 1;
  camera.x = board.width / 2;
  camera.y = board.height / 2;
}
byId('fit').onclick = () => { fit(); drawFrame(); };
byId('heat').onclick = () => {
  camera.heat = !camera.heat;
  byId('heat').setAttribute('aria-pressed', camera.heat);
  drawFrame();
};
function zoomBy(factor) {
  camera.zoom = Math.max(1, Math.min(32, camera.zoom * factor));
  if (camera.zoom === 1) fit();
  drawFrame();
}
byId('out').onclick = () => zoomBy(0.5);
byId('in').onclick = () => zoomBy(2);
let drag;
canvas.onpointerdown = event => {
  if (editing || board.width < 32 || camera.zoom === 1) return;
  canvas.setPointerCapture(event.pointerId);
  drag = { left: event.clientX, top: event.clientY, x: camera.x, y: camera.y };
};
canvas.onlostpointercapture = () => { drag = null; };
canvas.onpointermove = event => {
  if (!drag) return;
  const { size } = layout(canvas, board, camera);
  camera.x = Math.max(0, Math.min(board.width, drag.x + (drag.left - event.clientX) / size));
  camera.y = Math.max(0, Math.min(board.height, drag.y + (drag.top - event.clientY) / size));
  drawFrame();
};
let changeIndex = -1;
let batch = null;
let shift = null;
let liveTool = null;

function setLive(active) {
  batch = null;
  byId('batch').hidden = true;
  byId('reset').hidden = false;
  byId('queue').setAttribute('aria-pressed', false);
  if (active) byId('proof').hidden = true;
  shift = active ? createShift(scenes[0], solve) : null;
  byId('live').setAttribute('aria-pressed', active);
  byId('liveTools').hidden = byId('dispatch').hidden = !active;
  byId('staticModes').hidden = byId('staticStats').hidden = byId('edit').hidden = active;
  byId('reset').textContent = active ? '清空事件' : '还原';
  selectTool(null);
}

function selectTool(tool) {
  liveTool = tool;
  for (const name of ['road', 'order']) byId(name).setAttribute('aria-pressed', name === tool);
  canvas.classList.toggle('editing', Boolean(tool));
  const tips = {
    road: '点空地封路，点橙色路障解封',
    order: '点选新终点，忙时将快进至首辆车空闲',
  };
  byId('liveTip').textContent = tips[tool] ?? '选择工具可暂停并调度';
}

function describe(entry) {
  if (entry.kind === 'start') return '四车出发';
  const column = String.fromCharCode(65 + entry.cell % entry.board.width);
  const address = `${column}${1 + Math.floor(entry.cell / entry.board.width)}`;
  if (entry.kind === 'order') return `${entry.assigned + 1} 号车接单 → ${address}`;
  return `${address} ${entry.kind === 'close' ? '临时封路' : '恢复通行'}`;
}

function showShift(tick) {
  pause();
  selectTool(null);
  focus = null;
  byId('review').hidden = true;
  byId('events').replaceChildren();
  byId('undo').disabled = byId('reset').disabled = shift.length === 1;
  for (const entry of shift) {
    const item = button('events', '', () => seek(entry.tick), 'event');
    const step = document.createElement('span');
    step.textContent = `第 ${entry.tick} 步`;
    const detail = document.createElement('small');
    const deferred = entry.tick > entry.requested ? `第 ${entry.requested} 步下单 · ` : '';
    detail.textContent = `${deferred}预计第 ${entry.finish} 步完成`;
    item.append(step, describe(entry), detail);
    if (entry === shift.at(-1)) byId('events').scrollTop = byId('events').scrollHeight;
  }
  byId('time').max = shift.at(-1).finish;
  showBids(atTick(shift, tick));
  seek(tick);
}

function showBids(entry) {
  const items = byId('events').children;
  for (const [i, event] of shift.entries()) {
    items[i].setAttribute('aria-pressed', entry === event);
  }
  byId('bids').hidden = !entry.bids.length;
  byId('offers').replaceChildren();
  for (const bid of entry.bids) {
    const row = document.createElement('div');
    const value = document.createElement('strong');
    const picked = bid.robot === entry.assigned;
    row.classList.toggle('picked', picked);
    const result = bid.status === 'budget' ? '搜索达上限' : '无可行路线';
    value.textContent = bid.status === 'ok' ? `第 ${entry.tick + bid.duration} 步` : result;
    row.append(`${bid.robot + 1} 号车${picked ? ' · 已派单' : ''}`, value);
    byId('offers').append(row);
  }
}

const eventLabels = { assign: '接单', pickup: '取货', delivery: '送达', stop: '停机', resume: '恢复', requeue: '退回队列', blocked: '目标被占用', yield: '主动让位' };
function startBatch() {
  selectScene(0);
  sceneButtons[0].setAttribute('aria-pressed', false);
  byId('queue').setAttribute('aria-pressed', true);
  byId('batch').hidden = false;
  for (const id of ['staticModes', 'staticStats', 'edit', 'reset']) byId(id).hidden = true;
  const outage = byId('failure').checked ? { robot: 0, start: 1, end: 18 } : undefined;
  batch = JSON.parse(solve(JSON.stringify({ ...board, orders, outage, mode: 'shift', horizon: 100 })));
  byId('history').replaceChildren();
  for (const event of batch.events) {
    const row = button('history', '', () => seek(event.tick), 'event');
    const at = document.createElement('span');
    at.textContent = `第 ${event.tick} 步`;
    const order = orders[event.order];
    const detail = order ? ` · ${order.priority > 1 ? '急' : ''}单 ${event.order + 1}` : '';
    row.append(at, `${event.robot + 1} 号车${eventLabels[event.kind]}${detail}`);
  }
  byId('throughput').textContent = `${batch.duration} 步送达 ${batch.completed} 单 · 每百步 ${(100 * batch.completed / batch.duration).toFixed(1)} 单`;
  showPlan({ ...batch, waits: [], conflicts: [] }, 0);
}
byId('queue').onclick = startBatch;
byId('failure').onchange = startBatch;

function showBatch(tick) {
  const targets = batch.paths.map(path => path[tick]);
  const labels = targets.map(() => '空闲');
  let completed = 0;
  let assigned = 0;
  let latest = -1;
  for (const [index, event] of batch.events.entries()) {
    const { kind, robot, order } = event;
    byId('history').children[index].setAttribute('aria-pressed', event.tick === tick);
    if (event.tick > tick) continue;
    latest = index;
    if (kind === 'assign') {
      assigned++;
      targets[robot] = orders[order].pickup;
      labels[robot] = `取货 · 单 ${order + 1}`;
    } else if (kind === 'pickup') {
      targets[robot] = orders[order].delivery;
      labels[robot] = `送货 · 单 ${order + 1}`;
    } else if (kind === 'blocked' || kind === 'yield') labels[robot] = eventLabels[kind];
    else if (kind === 'requeue') assigned--;
    else {
      if (kind === 'delivery') completed++;
      labels[robot] = kind === 'stop' ? '停机' : '空闲';
      targets[robot] = batch.paths[robot][tick];
    }
  }
  board.goals = targets;
  const row = byId('history').children[latest];
  if (row && animation !== null) byId('history').scrollTop = row.offsetTop - 100;
  byId('progress').textContent = `${completed} / ${orders.length} 单`;
  const waiting = orders.filter(order => order.release <= tick).length - assigned;
  byId('message').textContent = `排队 ${waiting} 单 · 执行 ${assigned - completed} 单 · 已送达 ${completed} 单`;
  return labels;
}

byId('live').onclick = () => {
  if (shift) return;
  selectScene(0);
  setLive(true);
  sceneButtons[0].setAttribute('aria-pressed', false);
  showShift(0);
};
byId('demo').onclick = () => {
  shift = demoShift(scenes[0], solve);
  showShift(0);
  byId('play').click();
};
byId('undo').onclick = () => {
  const event = shift.pop();
  showShift(Math.min(event.tick, shift.at(-1).finish));
};
for (const tool of ['road', 'order']) {
  byId(tool).onclick = () => {
    seek(Math.floor(time));
    selectTool(liveTool === tool ? null : tool);
  };
}

function dispatchAt(cell) {
  if (!liveTool) return;
  const error = applyEvent(shift, Math.floor(time), liveTool, cell, solve);
  if (error) {
    byId('liveTip').textContent = error;
    return;
  }
  showShift(shift.at(-1).tick);
}

let duel = null;
const sides = ['A', 'B'];
function closeDuel() {
  duel = null;
  document.querySelector('main').classList.remove('paired');
  sceneButtons[sceneIndex].setAttribute('aria-pressed', true);
  byId('lanes').hidden = byId('verdict').hidden = true;
  byId('duel').setAttribute('aria-pressed', false);
  byId('dockDemo').setAttribute('aria-pressed', false);
}

function startDuel(dockDemo) {
  if (shift || batch) selectScene(0);
  setEditing(false);
  for (const side of sides) {
    const picker = byId(`mode${side}`);
    picker.replaceChildren();
    picker.disabled = dockDemo;
    if (dockDemo) {
      picker.add(new Option(side === 'A' ? '原地等待' : '主动让位'));
    } else {
      for (const [mode, title] of modes) {
        if (mode !== 'joint' || board.starts.length === 2) picker.add(new Option(title, mode));
      }
      picker.value = side === 'B' ? 'adaptive' : sceneIndex === 1 ? 'independent' : 'reserved';
    }
    picker.onchange = () => playMatch(false);
  }
  document.querySelector('main').classList.add('paired');
  sceneButtons[sceneIndex].setAttribute('aria-pressed', !dockDemo);
  byId('duel').setAttribute('aria-pressed', !dockDemo);
  byId('dockDemo').setAttribute('aria-pressed', dockDemo);
  byId('lanes').hidden = byId('verdict').hidden = false;
  playMatch(dockDemo);
}

function playMatch(dockDemo) {
  pause();
  duel = comparePlans(board, sides.map(side => byId(`mode${side}`).value), solve, dockDemo);
  byId('time').max = duel.duration;
  byId('play').disabled = byId('time').disabled = !duel.duration;
  byId('summary').textContent = duel.summary;
  const diff = duel.difference;
  byId('divergence').hidden = !diff;
  if (diff) {
    byId('divergence').textContent = `首次分歧 · 第 ${diff.tick} 步 · ${diff.robot + 1} 号车`;
    byId('divergence').onclick = () => seek(diff.tick);
  }
  byId('clash').hidden = !duel.collisions.length;
  byId('clash').onclick = () => seek(duel.collisions[0]);
  sides.forEach((side, i) => {
    const route = duel.plans[i];
    const complete = route.status === 'ok';
    byId(`score${side}`).textContent = complete ? `${route.duration} 步` :
      route.status === 'horizon' ? '未送达' : statuses[route.status][0];
    byId(`score${side}`).classList.toggle('warning', !complete);
    const stats = byId(`stats${side}`);
    if (dockDemo) stats.textContent = `观察 ${duel.duration} 步`;
    else if (!route.paths.length) stats.textContent = '';
    else stats.textContent = `等待 ${route.waits.reduce((a, b) => a + b, 0)} 步 · 冲突 ${route.conflicts.length} 次`;
  });
  seek(0);
}
byId('duel').onclick = () => startDuel(false);
byId('dockDemo').onclick = () => startDuel(true);
byId('exitDuel').onclick = () => {
  closeDuel();
  compute();
};

function finishTick() {
  if (duel) return duel.duration;
  return shift ? shift.at(-1).finish : plan.duration;
}

function drawFrame() {
  if (duel) {
    sides.forEach((side, i) => {
      const route = duel.plans[i];
      draw(byId(`map${side}`), duel.board, route, Math.min(time, route.duration), null);
    });
  } else if (shift) {
    const current = atTick(shift, time);
    draw(canvas, current.board, current.plan, time - current.tick, focus);
  } else {
    draw(canvas, board, plan, time, focus, camera);
  }
}

let sceneIndex = 0;
let editing = false;
function freshBoard(index) {
  const scene = structuredClone(scenes[index]);
  if (index === 3) {
    const count = Number(byId('fleetCount').value);
    scene.starts = fleet.starts.slice(0, count);
    scene.goals = fleet.goals.slice(0, count);
    scene.budget = count === 64 ? 250000 : 50000;
  }
  return scene;
}
byId('fleetCount').onchange = () => selectScene(3);
function selectScene(index) {
  closeDuel();
  setLive(false);
  sceneIndex = index;
  setEditing(false);
  byId('reset').disabled = true;
  byId('tool').value = 'walls';
  byId('target').replaceChildren();
  board = freshBoard(index);
  fit();
  camera.heat = false;
  byId('heat').setAttribute('aria-pressed', false);
  byId('camera').hidden = board.width < 32;
  byId('fleetCount').hidden = index !== 3;
  canvas.classList.toggle('large', board.width >= 32);
  focus = null;
  sceneButtons.forEach((el, i) => el.setAttribute('aria-pressed', i === index));
  byId('fleetSize').textContent = `${board.starts.length} 台`;
  byId('fleet').replaceChildren();
  board.starts.forEach((_, i) => {
    byId('target').add(new Option(`${i + 1} 号车`, i));
    const unit = button(
      'fleet',
      `AGV-${String(i + 1).padStart(2, '0')}`,
      () => {
        focus = focus === i ? null : i;
        if (board.width >= 32) {
          const path = plan.paths[i] ?? [board.starts[i]];
          if (focus === null) fit();
          else centerOn(path[Math.floor(time)] ?? path.at(-1), Math.max(4, camera.zoom));
        }
        render();
      },
      'unit',
    );
    unit.prepend(document.createElement('i'));
    unit.style.setProperty('--color', colors[i]);
    unit.append(document.createElement('span'));
    unit.title = '点击突出显示这台车的路线';
  });
  compute();
}

function download(data, type, extension) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = `dispatch.${extension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

byId('saveMap').onclick = () => download(JSON.stringify({ board }, null, 2), 'application/json', 'json');
byId('loadMap').onclick = () => byId('mapFile').click();
byId('mapFile').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  const current = board;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('请选择 2 MB 以内的场景文件');
    const imported = readBoard(JSON.parse(await file.text()));
    if (board !== current || !editing) return;
    scenes[4] = imported;
    if (!sceneButtons[4]) sceneButtons.push(button('scenes', imported.name, () => selectScene(4)));
    selectScene(4);
  } catch (error) {
    byId('tip').textContent = error instanceof SyntaxError ? '场景文件的 JSON 格式有误' : error.message;
  }
};

function showTool() {
  const walls = byId('tool').value === 'walls';
  byId('target').hidden = walls;
  byId('tip').textContent = walls ? '点格子添加或移除货架' : '点选新位置';
}

function setEditing(active) {
  editing = active;
  byId('tools').hidden = !active;
  byId('edit').setAttribute('aria-pressed', active);
  byId('edit').textContent = active ? '完成编辑' : '编辑地图';
  canvas.classList.toggle('editing', active);
  if (active) {
    if (changeIndex >= 0) showSolution();
    showTool();
    seek(0);
  }
}

byId('edit').onclick = () => setEditing(!editing);
byId('tool').onchange = byId('target').onchange = showTool;
byId('reset').onclick = () => {
  if (shift) {
    shift = createShift(scenes[0], solve);
    showShift(0);
    return;
  }
  const mode = board.mode;
  board = freshBoard(sceneIndex);
  board.mode = mode;
  byId('reset').disabled = true;
  showTool();
  compute();
};
canvas.onclick = (event) => {
  if (!editing && !shift) return;
  const { size, left, top } = layout(canvas, shift?.at(-1).board ?? board, camera);
  const x = Math.floor((event.offsetX - left) / size);
  const y = Math.floor((event.offsetY - top) / size);
  if (x < 0 || x >= board.width || y < 0 || y >= board.height) return;
  const cell = x + y * board.width;
  if (shift) return dispatchAt(cell);
  const tool = byId('tool').value;
  const tip = byId('tip');
  if (tool === 'walls') {
    if (board.starts.includes(cell) || board.goals.includes(cell)) {
      tip.textContent = '起点和终点需要留空';
      return;
    }
    const index = board.walls.indexOf(cell);
    if (index < 0) board.walls.push(cell);
    else board.walls.splice(index, 1);
  } else {
    const id = Number(byId('target').value);
    if (board[tool][id] === cell) return;
    if (board.walls.includes(cell) || board[tool].includes(cell)) {
      tip.textContent = '位置已占用';
      return;
    }
    board[tool][id] = cell;
  }
  byId('reset').disabled = false;
  showTool();
  compute();
};

function compute() {
  const result = JSON.parse(solve(JSON.stringify(board)));
  schedule = result.plan ? result : null;
  solution = result.plan ?? result;
  independent = schedule && solution.status === 'ok'
    ? JSON.parse(solve(JSON.stringify({ ...board, mode: 'independent' }))) : null;
  byId('proof').hidden = !independent;
  if (independent) {
    const names = { independent: '独立寻路', forward: '正序预约', reverse: '倒序预约', longest: '长路线优先', cbs: 'CBS' };
    const verdict = schedule.optimal ? '已确认最短' : '已找到可行路线，最优性未知';
    const changed = solution.paths.flatMap((path, i) =>
      path.join() === independent.paths[i].join() ? [] : [i + 1]);
    byId('decision').textContent = `${names[schedule.strategy]} · ${solution.duration} 步，${verdict}`;
    const change = changed.length ? ` · ${changed.join('、')} 号车改路` : '';
    byId('explanation').textContent = `全队至少需要 ${schedule.lower_bound} 步 · 搜索 ${schedule.states.toLocaleString('en-US')} / ${(board.budget ?? 50000).toLocaleString('en-US')} 个状态${changed.length > 4 ? ` · ${changed.length} 台车改路` : change}`;
    byId('compareRoutes').hidden = !independent.conflicts.length;
    byId('original').setAttribute('aria-pressed', false);
    byId('resolved').setAttribute('aria-pressed', false);
  }
  modeButtons.forEach((el, i) => {
    const [mode, , detail] = modes[i];
    el.disabled = mode === 'joint' && board.starts.length !== 2;
    el.setAttribute('aria-pressed', board.mode === mode);
    el.querySelector('small').textContent = el.disabled ? '仅适用于两台机器人' : detail;
  });
  showSolution();
}

function compareRoute(before) {
  setEditing(false);
  const conflict = independent.conflicts[0];
  if (board.width >= 32) centerOn(conflict.cell, canvas.clientWidth < 500 ? 24 : 10);
  focus = null;
  byId('original').setAttribute('aria-pressed', before);
  byId('resolved').setAttribute('aria-pressed', !before);
  showPlan(before ? independent : solution, conflict.tick);
}
byId('original').onclick = () => compareRoute(true);
byId('resolved').onclick = () => compareRoute(false);

byId('compare').onclick = () => {
  pause();
  const rows = [];
  byId('metrics').replaceChildren();
  for (const [mode, label] of modes) {
    if (mode === 'joint' && board.starts.length !== 2) continue;
    const input = JSON.stringify({ ...board, mode });
    const start = performance.now();
    const result = JSON.parse(solve(input));
    const elapsed = performance.now() - start;
    const route = result.plan ?? result;
    const cost = route.paths.reduce((sum, path, i) => sum + path.indexOf(board.goals[i]), 0);
    const record = { mode, status: route.status, duration: route.duration, cost,
      conflicts: route.conflicts.length, ms: elapsed.toFixed(2), states: result.states ?? null,
      optimal: result.optimal ?? null };
    rows.push(record);
    const tr = byId('metrics').insertRow();
    const values = route.paths.length ? [route.duration, cost, record.conflicts] : ['—','—','—'];
    for (const value of [label, statuses[route.status][0], ...values, record.ms]) {
      tr.insertCell().textContent = value;
    }
  }
  byId('csv').onclick = () => download([Object.keys(rows[0]), ...rows.map(Object.values)]
    .map(row => row.join(',')).join('\n'), 'text/csv', 'csv');
  byId('json').onclick = () => download(JSON.stringify({ board, rows }, null, 2), 'application/json', 'json');
  byId('results').showModal();
};
byId('dismiss').onclick = () => byId('results').close();

function showSolution() {
  changeIndex = -1;
  const changes = solution.revisions ?? [];
  byId('review').hidden = !changes.length;
  byId('steps').hidden = true;
  byId('inspect').hidden = false;
  if (changes.length) {
    byId('revisionTitle').textContent = `最终方案 · ${changes.length} 次改路`;
    byId('reason').textContent = `初始 ${changes[0].before.conflicts.length} 处冲突，全部解决`;
  }
  showPlan(solution, 0);
}

function inspectChange(index, after = false) {
  setEditing(false);
  const changes = solution.revisions;
  const { robot, before } = changes[index];
  const updated = changes[index + 1]?.before ?? solution;
  const { tick, first, second, swap } = before.conflicts[0];
  changeIndex = index;
  focus = null;
  byId('inspect').hidden = true;
  byId('steps').hidden = false;
  byId('previousChange').disabled = index === 0;
  byId('nextChange').disabled = index === changes.length - 1;
  byId('before').setAttribute('aria-pressed', !after);
  byId('after').setAttribute('aria-pressed', after);
  byId('revisionTitle').textContent = `改路 ${index + 1} / ${changes.length} · ${robot + 1} 号车调整路线`;
  byId('reason').textContent = `第 ${tick} 步，${first + 1} 号与 ${second + 1} 号${swap ? '相向换位' : '同格'} · 冲突 ${before.conflicts.length} → ${updated.conflicts.length}`;
  showPlan(after ? updated : before, tick);
}

byId('inspect').onclick = () => inspectChange(0);
byId('previousChange').onclick = () => inspectChange(changeIndex - 1);
byId('nextChange').onclick = () => inspectChange(changeIndex + 1);
byId('before').onclick = () => inspectChange(changeIndex);
byId('after').onclick = () => inspectChange(changeIndex, true);
byId('finish').onclick = showSolution;

function showPlan(selected, tick) {
  pause();
  plan = selected;
  time = Math.min(tick, plan.duration);
  byId('state').textContent = statuses[plan.status][0];
  byId('state').style.color = plan.status === 'ok' ? 'var(--accent)' : '#ff8986';
  byId('time').max = plan.duration;
  byId('play').disabled = byId('time').disabled = !plan.duration;
  byId('duration').textContent = plan.paths.length ? plan.duration : '—';
  byId('count').textContent = plan.paths.length ? plan.conflicts.length : '—';
  byId('waits').textContent = plan.paths.length ? plan.waits.reduce((a, b) => a + b, 0) : '—';
  render();
}

function render() {
  const tick = Math.floor(time);
  const entry = shift && atTick(shift, tick);
  const offset = entry?.tick ?? 0;
  if (entry) {
    if (entry.plan !== plan) showBids(entry);
    plan = entry.plan;
  }
  byId('time').value = tick;
  byId('tick').textContent = `${tick} / ${finishTick()}`;
  byId('back').disabled = time <= 0;
  byId('next').disabled = time >= finishTick();
  if (duel) {
    sides.forEach((side, i) => {
      byId(`state${side}`).textContent = laneStatus(duel.plans[i], tick, statuses);
    });
    drawFrame();
    return;
  }
  const clash = plan.conflicts.find((c) => c.tick >= tick) ?? plan.conflicts.at(-1);
  const hint =
    plan.status === 'priority' && board.starts.length > 2
      ? '当前顺序无法通过，试试 CBS 冲突搜索'
      : statuses[plan.status][1];
  let message = entry ? `${describe(entry)} · 预计第 ${entry.finish} 步完成` : hint;
  if (schedule && !entry && plan === solution && independent?.conflicts[0]?.tick === tick) {
    message = `第 ${tick} 步 · 已避开原路线上的冲突`;
  }
  if (!entry && !batch && schedule?.strategy === 'corridor') {
    message = '两车必须在单行窄道中交换顺序，终点之间没有岔路，也无法绕行';
  }
  if (entry && tick === finishTick()) message = '全队已到站 · 可继续追加订单';
  if (clash) {
    message = `第 ${clash.tick} 步 · ${clash.first + 1} 号与 ${clash.second + 1} 号${clash.swap ? '相向对穿' : '占用同一格'}`;
  }
  if (changeIndex >= 0) {
    const { before, robot } = solution.revisions[changeIndex];
    if (plan !== before && tick === before.conflicts[0].tick) {
      message = `第 ${tick} 步 · ${robot + 1} 号车已避开这次冲突`;
    }
  }
  if (byId('message').textContent !== message) byId('message').textContent = message;
  const labels = batch && showBatch(tick);
  for (const [i, unit] of Array.from(byId('fleet').children).entries()) {
    unit.setAttribute('aria-pressed', i === focus);
    const path = plan.paths[i];
    let text = '未规划';
    if (path) {
      const arrival = offset + path.indexOf((entry?.board ?? board).goals[i]);
      if (tick >= arrival) text = '已到达';
      else if (path[tick - offset] === path[tick - offset + 1]) text = '等待避让';
      else text = `第 ${arrival} 步到达`;
    }
    unit.querySelector('span').textContent = labels?.[i] ?? text;
  }
  drawFrame();
}

function pause() {
  cancelAnimationFrame(animation);
  animation = null;
  byId('play').textContent = '▶';
  byId('play').setAttribute('aria-label', '播放');
}

function seek(tick) {
  pause();
  time = Math.min(finishTick(), Math.max(0, tick));
  render();
}

function advance(now) {
  const elapsed = Math.max(0, Math.min(now - lastFrame, 120));
  lastFrame = now;
  const nextTime = time + (elapsed * Number(byId('speed').value)) / 650;
  const collision = duel?.collisions.find(step => time < step && step <= nextTime);
  if (collision !== undefined) return seek(collision);
  if (nextTime >= finishTick()) return seek(finishTick());
  const tick = Math.floor(time);
  time = nextTime;
  if (tick !== Math.floor(time)) render();
  else drawFrame();
  animation = requestAnimationFrame(advance);
}

byId('play').onclick = () => {
  if (animation !== null) return pause();
  setEditing(false);
  if (shift) selectTool(null);
  if (time >= finishTick()) seek(0);
  byId('play').textContent = 'Ⅱ';
  byId('play').setAttribute('aria-label', '暂停');
  lastFrame = performance.now();
  animation = requestAnimationFrame(advance);
};
byId('back').onclick = () => seek(Math.ceil(time) - 1);
byId('next').onclick = () => seek(Math.floor(time) + 1);
byId('time').oninput = (event) => seek(Number(event.target.value));
const sceneButtons = scenes.map((scene, i) => button('scenes', scene.name, () => selectScene(i)));
const modeButtons = modes.map(([mode, label]) => {
  const option = button(
    'strategies',
    '',
    () => {
      board.mode = mode;
      compute();
    },
    'choice',
  );
  const title = document.createElement('div');
  title.append(label, document.createElement('small'));
  option.append(title);
  return option;
});
function openDemo() {
  const demo = location.hash.slice(1);
  if (demo === 'fleet-64') {
    byId('fleetCount').value = '64';
    selectScene(3);
    byId('speed').value = '16';
    return;
  }
  selectScene(0);
  if (demo === 'race' || demo === 'yield') startDuel(demo === 'yield');
  if (demo === 'outage') {
    byId('failure').checked = true;
    startBatch();
  }
  if (demo === 'reroute') {
    byId('live').click();
    byId('demo').click();
  }
}
window.addEventListener('hashchange', openDemo);
openDemo();
const resize = new ResizeObserver(render);
resize.observe(canvas);
resize.observe(byId('mapA'));
