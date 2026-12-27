export const colors = ['#68dcff', '#ffb657', '#cf9bff', '#8aef9b'];
const alarm = '#ff6865';

export function layout(canvas, board) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const margin = board.closed ? 42 : 24;
  const size = Math.min((width - margin) / board.width, (height - margin - 34) / board.height);
  return {
    size,
    left: (width - board.width * size) / 2,
    top: (height - board.height * size) / 2 - 16,
  };
}

// All drawing below uses one grid cell as the unit of length.
function box(ctx, x, y, width, height, radius, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function rack(ctx, x, y) {
  box(ctx, x + 0.06, y + 0.09, 0.88, 0.9, 0.07, '#0e1319');
  box(ctx, x + 0.07, y + 0.04, 0.86, 0.88, 0.06, '#343e48', '#566572');
  for (const offset of [0.11, 0.51]) {
    box(ctx, x + 0.14, y + offset, 0.72, 0.32, 0.03, '#495662', '#222b33');
    box(ctx, x + 0.16, y + offset + 0.01, 0.68, 0.025, 0.01, '#6d7984');
    box(ctx, x + 0.22, y + offset + 0.12, 0.16, 0.07, 0.01, '#89949c');
    box(ctx, x + 0.7, y + offset + 0.07, 0.04, 0.2, 0.01, '#394650');
  }
}

function robot(ctx, x, y, id) {
  const color = colors[id];
  ctx.save();
  ctx.translate(x, y);
  box(ctx, -0.36, -0.29, 0.72, 0.66, 0.15, '#080d13');
  for (const side of [-0.39, 0.29]) {
    for (const end of [-0.25, 0.09]) box(ctx, side, end, 0.1, 0.15, 0.03, '#10161b', '#8998a6');
  }
  box(ctx, -0.33, -0.34, 0.66, 0.64, 0.13, color, '#0e171d');
  box(ctx, -0.24, -0.22, 0.48, 0.42, 0.09, '#19232a');
  box(ctx, -0.11, -0.3, 0.22, 0.04, 0.012, 'white');
  for (const side of [-0.23, 0.14]) box(ctx, side, 0.23, 0.09, 0.035, 0.01, '#26313a');
  ctx.font = 'bold .29px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(String(id + 1).padStart(2, '0'), 0, 0);
  ctx.restore();
}

export function draw(canvas, board, plan, time, focus) {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round(canvas.clientHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  const { size, left, top } = layout(canvas, board);
  ctx.resetTransform();
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(size * ratio, 0, 0, size * ratio, left * ratio, top * ratio);
  const point = (cell) => [(cell % board.width) + 0.5, Math.floor(cell / board.width) + 0.5];
  const tick = Math.floor(time);
  const progress = time - tick;
  if (board.closed) {
    ctx.save();
    ctx.fillStyle = '#9faeb8';
    ctx.font = `500 ${Math.min(12, size * 0.31) / size}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let x = 0; x < board.width; x++) {
      ctx.fillText(String.fromCharCode(65 + x), x + 0.5, -10 / size);
    }
    for (let y = 0; y < board.height; y++) {
      ctx.fillText(String(y + 1), -10 / size, y + 0.5);
    }
    ctx.restore();
  }
  ctx.lineWidth = 0.017;
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      box(ctx, x, y, 1, 1, 0, '#20292f', '#39454e');
      const cell = x + y * board.width;
      if (board.closed?.includes(cell)) {
        box(ctx, x + .06, y + .06, .88, .88, .08, '#482b27', '#ff835e');
        ctx.save();
        ctx.translate(x + .5, y + .5);
        ctx.rotate(-Math.PI / 4);
        for (let i = 0; i < 2; i++) {
          box(ctx, -.39, -.054, .78, .108, .03, '#ff9269');
          ctx.rotate(Math.PI / 2);
        }
        ctx.restore();
      } else if (board.walls.includes(cell)) rack(ctx, x, y);
      else box(ctx, x + 0.48, y + 0.48, 0.04, 0.04, 0.02, '#4b5962');
    }
  }
  board.goals.forEach((goal, id) => {
    const [x, y] = point(goal);
    ctx.lineWidth = 0.03;
    ctx.setLineDash([0.1, 0.055]);
    box(ctx, x - 0.43, y - 0.43, 0.86, 0.86, 0.18, colors[id] + '19', colors[id]);
    ctx.setLineDash([]);
  });
  plan.paths.forEach((path, id) => {
    ctx.save();
    ctx.globalAlpha = focus === null || focus === id ? 0.94 : 0.13;
    ctx.strokeStyle = colors[id];
    ctx.lineWidth = 0.047;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([0.11, 0.12]);
    const offset = id < 2 ? -0.07 : 0.07;
    ctx.translate(offset, offset);
    ctx.beginPath();
    for (const cell of path.slice(tick)) ctx.lineTo(...point(cell));
    ctx.stroke();
    ctx.restore();
  });
  ctx.lineWidth = 0.018;
  board.starts.forEach((start, id) => {
    const path = plan.paths[id] ?? [start];
    const [x, y] = point(path[tick] ?? path.at(-1));
    const [nx, ny] = point(path[tick + 1] ?? path.at(-1));
    const clash = plan.conflicts.find(
      (c) => c.tick === tick && !c.swap && (c.first === id || c.second === id),
    );
    ctx.save();
    ctx.translate(x + (nx - x) * progress, y + (ny - y) * progress);
    if (clash) {
      const scale = 0.55 + progress * 0.45;
      ctx.translate((clash.first === id ? -0.22 : 0.22) * (1 - progress), 0);
      ctx.scale(scale, scale);
    }
    robot(ctx, 0, 0, id);
    ctx.restore();
  });
  for (const conflict of plan.conflicts) {
    if (conflict.tick < tick) continue;
    const [x, y] = point(conflict.cell);
    const [u, v] = point(
      plan.paths[conflict.second][conflict.tick] ?? plan.paths[conflict.second].at(-1),
    );
    ctx.lineWidth = 0.04;
    box(ctx, (x + u) / 2 - 0.45, (y + v) / 2 - 0.45, 0.9, 0.9, 0.15, alarm + '30', alarm);
    if (conflict.tick === tick && !conflict.swap) continue;
    ctx.fillStyle = alarm;
    ctx.font = 'bold .34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('!', (x + u) / 2, (y + v) / 2 + 0.12);
  }
}
