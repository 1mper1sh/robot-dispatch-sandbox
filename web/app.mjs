import { solve } from './engine.js';
import { scenes } from './scenes.mjs';
import { colors, draw, layout } from './map.mjs';

const byId = (id) => document.getElementById(id);
const canvas = document.querySelector('canvas');
const modes = [
  ['independent', '独立寻路', '各走最短路，检查途中冲突'],
  ['reserved', '时空预约', '按编号规划，后车避让前车'],
  ['joint', '双车联合搜索', '同时决策，寻找最快完成方案'],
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

let sceneIndex = 0;
let editing = false;
function selectScene(index) {
  sceneIndex = index;
  setEditing(false);
  byId('reset').disabled = true;
  byId('tool').value = 'walls';
  byId('target').replaceChildren();
  board = structuredClone(scenes[index]);
  focus = null;
  sceneButtons.forEach((el, i) => el.setAttribute('aria-pressed', i === index));
  byId('fleetSize').textContent = `${board.starts.length} 台`;
  byId('fleet').replaceChildren();
  board.starts.forEach((_, i) => {
    byId('target').add(new Option(`${i + 1} 号车`, i));
    const unit = button(
      'fleet',
      `AGV-0${i + 1}`,
      () => {
        focus = focus === i ? null : i;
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
    showTool();
    seek(0);
  }
}

byId('edit').onclick = () => setEditing(!editing);
byId('tool').onchange = byId('target').onchange = showTool;
byId('reset').onclick = () => {
  const mode = board.mode;
  board = structuredClone(scenes[sceneIndex]);
  board.mode = mode;
  byId('reset').disabled = true;
  showTool();
  compute();
};
canvas.onclick = (event) => {
  if (!editing) return;
  const { size, left, top } = layout(canvas, board);
  const x = Math.floor((event.offsetX - left) / size);
  const y = Math.floor((event.offsetY - top) / size);
  if (x < 0 || x >= board.width || y < 0 || y >= board.height) return;
  const cell = x + y * board.width;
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
  pause();
  time = 0;
  plan = JSON.parse(solve(JSON.stringify(board)));
  modeButtons.forEach((el, i) => {
    const [mode, , detail] = modes[i];
    el.disabled = mode === 'joint' && board.starts.length !== 2;
    el.setAttribute('aria-pressed', board.mode === mode);
    el.querySelector('small').textContent = el.disabled ? '仅适用于两台机器人' : detail;
  });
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
  byId('time').value = tick;
  byId('tick').textContent = `${tick} / ${plan.duration}`;
  byId('back').disabled = time <= 0;
  byId('next').disabled = time >= plan.duration;
  const clash = plan.conflicts.find((c) => c.tick >= tick) ?? plan.conflicts.at(-1);
  const hint =
    plan.status === 'priority' && board.starts.length > 2
      ? '当前顺序无法通过，试试打开一条通道'
      : statuses[plan.status][1];
  const message = clash
    ? `第 ${clash.tick} 步 · ${clash.first + 1} 号与 ${clash.second + 1} 号${clash.swap ? '相向对穿' : '占用同一格'}`
    : hint;
  if (byId('message').textContent !== message) byId('message').textContent = message;
  for (const [i, unit] of Array.from(byId('fleet').children).entries()) {
    unit.setAttribute('aria-pressed', i === focus);
    const path = plan.paths[i];
    let text = '未规划';
    if (path) {
      const arrival = path.indexOf(board.goals[i]);
      if (tick >= arrival) text = '已到达';
      else if (path[tick] === path[tick + 1]) text = '等待避让';
      else text = `第 ${arrival} 步到达`;
    }
    unit.querySelector('span').textContent = text;
  }
  draw(canvas, board, plan, time, focus);
}

function pause() {
  cancelAnimationFrame(animation);
  animation = null;
  byId('play').textContent = '▶';
  byId('play').setAttribute('aria-label', '播放');
}

function seek(tick) {
  pause();
  time = Math.min(plan.duration, Math.max(0, tick));
  render();
}

function advance(now) {
  const elapsed = Math.max(0, Math.min(now - lastFrame, 120));
  lastFrame = now;
  const nextTime = time + (elapsed * Number(byId('speed').value)) / 650;
  if (nextTime >= plan.duration) return seek(plan.duration);
  const tick = Math.floor(time);
  time = nextTime;
  if (tick !== Math.floor(time)) render();
  else draw(canvas, board, plan, time, focus);
  animation = requestAnimationFrame(advance);
}

byId('play').onclick = () => {
  if (animation !== null) return pause();
  setEditing(false);
  if (time >= plan.duration) seek(0);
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
selectScene(0);
new ResizeObserver(render).observe(canvas);
