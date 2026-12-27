///|
/// A collision at tick `tick`. For swaps, cell is the first robot's arrival cell.
#derive(ToJson)
pub struct Conflict {
  tick : Int32
  first : Int32
  second : Int32
  cell : Int32
  swap : Bool
}

///|
/// Trajectories include the initial position. Shorter routes stay parked.
fn position(path : Array[Int32], t : Int32) -> Int32 {
  path[t.min(path.length() - 1)]
}

///|
/// Validate a supplied set of paths independently of the planner.
/// Returns None for malformed inputs, or every pairwise collision in time order.
pub fn audit(
  width : Int32,
  height : Int32,
  walls : Array[Int32],
  jobs : Array[Job],
  paths : Array[Array[Int32]],
) -> Array[Conflict]? {
  guard make_board(width, height, walls) is Some(board) else { return None }
  if jobs.is_empty() || jobs.length() != paths.length() {
    return None
  }
  let mut duration = 0
  for i, path in paths {
    if path.is_empty() ||
      path[0] != jobs[i].start ||
      path[path.length() - 1] != jobs[i].goal {
      return None
    }
    for t, cell in path {
      if !board.open(cell) {
        return None
      }
      if t > 0 {
        let prev = path[t - 1]
        if board.distance(prev, cell) > 1 ||
          (prev == jobs[i].goal && cell != prev) {
          return None
        }
      }
    }
    duration = duration.max(path.length())
  }
  Some(collisions(board, paths, duration))
}

///|
fn collisions(
  board : Board,
  paths : Array[Array[Int32]],
  duration : Int32,
) -> Array[Conflict] {
  let result = []
  let count = paths.length()
  if count == 1 {
    return result
  }
  // Each cell owns a linked list of arriving robots, sorted by input index.
  // Removing each robot as it is checked clears every list for the next tick.
  let head = Array::make(board.free.length(), count)
  let next = Array::make(count, count)
  for t in 0..<duration {
    for i = count - 1; i >= 0; i = i - 1 {
      let cell = position(paths[i], t)
      next[i] = head[cell]
      head[cell] = i
    }
    for i, path in paths {
      let cell = position(path, t)
      let previous = if t == 0 { cell } else { position(path, t - 1) }
      head[cell] = next[i]
      // Merge arrivals at our current and previous cells in robot order.
      // Only arrivals from our current cell constitute reverse-edge swaps.
      let mut same = head[cell]
      let mut back = if previous == cell { count } else { head[previous] }
      while same < count || back < count {
        let j = same.min(back)
        let swap = j == back
        if swap {
          back = next[j]
          if position(paths[j], t - 1) != cell {
            continue
          }
        } else {
          same = next[j]
        }
        result.push({ tick: t, first: i, second: j, cell, swap, })
      }
    }
  }
  result
}

///|
test "different ways to collide" {
  let cases : Array[Job] = [{ start: 0, goal: 2, }, { start: 2, goal: 0, }]
  let clash = audit(3, 1, [], cases, [[0, 1, 2], [2, 1, 0]]).unwrap()
  assert_eq(clash.length(), 1)
  assert_eq(clash[0].tick, 1)
  assert_false(clash[0].swap)
  let swap = audit(3, 1, [], cases, [[0, 1, 2], [2, 2, 1, 0]]).unwrap()
  assert_true(swap[0].swap)
  let parked = audit(
    3,
    1,
    [],
    [{ start: 1, goal: 1, }, { start: 0, goal: 2, }],
    [[1], [0, 1, 2]],
  ).unwrap()
  assert_eq(parked[0].cell, 1)
}

///|
test "reject jumps, illegal walls, early departure and missing paths" {
  let trips : Array[Job] = [{ start: 0, goal: 2, }]
  assert_true(audit(3, 1, [], trips, [[0, 2]]) is None)
  assert_true(audit(3, 1, [1], trips, [[0, 1, 2]]) is None)
  assert_true(audit(3, 1, [], trips, [[0, 1, 2, 1, 2]]) is None)
  assert_true(audit(3, 1, [], trips, []) is None)
}

///|
test "same-cell and swap conflicts remain ordered when several cars arrive together" {
  let jobs : Array[Job] = [
    { start: 0, goal: 1, },
    { start: 1, goal: 0, },
    { start: 2, goal: 1, },
    { start: 3, goal: 0, },
    { start: 4, goal: 1, },
  ]
  let paths = [[0, 1], [1, 0], [2, 1], [3, 0], [4, 1]]
  let conflicts = audit(3, 2, [], jobs, paths).unwrap()
  let pairs = conflicts.map(c => (c.first, c.second, c.swap))
  assert_eq(pairs, [
    (0, 1, true),
    (0, 2, false),
    (0, 4, false),
    (1, 3, false),
    (2, 4, false),
  ])
}
