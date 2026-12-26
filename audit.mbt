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
  let result = []
  for t in 0..<duration {
    for i, a in paths {
      let cell = position(a, t)
      for j in (i + 1)..<paths.length() {
        let b = paths[j]
        let other = position(b, t)
        let swap = t > 0 &&
          cell != other &&
          position(a, t - 1) == other &&
          position(b, t - 1) == cell
        if cell == other || swap {
          result.push({ tick: t, first: i, second: j, cell, swap, })
        }
      }
    }
  }
  Some(result)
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
