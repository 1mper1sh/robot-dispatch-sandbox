///|
/// Each occupied (cell, tick) has one outgoing move. Store the final parking
/// time separately so a short route never needs to be padded to the horizon.
priv struct Reservations {
  moves : Map[(Int32, Int32), Int32]
  parked : Map[Int32, Int32]
  last_visit : Map[Int32, Int32]
  mut horizon : Int32
}

///|
fn Reservations::new() -> Reservations {
  { moves: Map([]), parked: Map([]), last_visit: Map([]), horizon: 0, }
}

///|
fn Reservations::add(self : Reservations, path : Array[Int32]) -> Unit {
  let end = path.length() - 1
  for t in 0..<end {
    let cell = path[t]
    self.moves[(cell, t)] = path[t + 1]
    self.last_visit[cell] = t.max(self.last_visit.get(cell).unwrap_or(-1))
  }
  self.parked[path[end]] = end
  self.horizon = self.horizon.max(end)
}

///|
/// Parking must be safe for every future tick, including later passes.
fn Reservations::can_park(
  self : Reservations,
  cell : Int32,
  tick : Int32,
) -> Bool {
  !self.parked.contains(cell) && self.last_visit.get(cell).unwrap_or(-1) < tick
}

///|
fn Reservations::blocks(
  self : Reservations,
  cell : Int32,
  next : Int32,
  tick : Int32,
) -> Bool {
  if self.parked.get(next) is Some(arrival) && arrival <= tick {
    return true
  }
  if tick > self.horizon || !self.last_visit.contains(next) {
    return false
  }
  // A car departing our target at tick-1 may cross our edge in reverse.
  self.moves.contains((next, tick)) ||
  self.moves.get((next, tick - 1)) == Some(cell)
}

///|
priv struct SearchBudget {
  mut remaining : Int32
}

///|
fn search(
  board : Board,
  job : Job,
  reserved : Reservations,
  budget : Int32,
) -> (String, Array[Int32]) {
  find_path(board, job, reserved, { remaining: budget, })
}

///|
/// After the last reservation or CBS restriction, later visits to the same
/// cell cannot improve its earliest arrival. CBS shares one budget across calls.
fn find_path(
  board : Board,
  job : Job,
  reserved : Reservations,
  budget : SearchBudget,
  bans? : Bans,
  distances? : Array[Int32],
) -> (String, Array[Int32]) {
  if job.start == job.goal && !reserved.can_park(job.goal, 0) {
    return ("priority", [])
  }
  if job.start == job.goal && bans is Some(rules) && rules.last_goal >= 0 {
    return ("impossible", [])
  }
  if budget.remaining == 0 {
    return ("budget", [])
  }
  budget.remaining -= 1
  let horizon = match bans {
    Some(rules) => reserved.horizon.max(rules.horizon)
    None => reserved.horizon
  }
  let initial = (job.start, 0)
  let reached : Map[(Int32, Int32), (Int32, (Int32, Int32))] = Map([])
  reached[initial] = (0, initial)
  // The standard queue is a max-heap. Prefer lower f and break ties with larger g.
  let queue = @priority_queue.PriorityQueue([(0, 0, job.start)])
  while queue.pop() is Some((_, t, cell)) {
    let key = (cell, t.min(horizon))
    if reached[key].0 != t {
      continue
    }
    if cell == job.goal {
      let path = [cell]
      let mut cursor = key
      while cursor != initial {
        cursor = reached[cursor].1
        path.push(cursor.0)
      }
      path.rev_in_place()
      return ("ok", path)
    }
    for next in board.moves(cell) {
      let tick = t + 1
      let target = (next, tick.min(horizon))
      let previous = reached.get(target)
      if previous is Some((best, _)) && best <= tick {
        continue
      }
      if !reserved.parked.is_empty() &&
        (
          reserved.blocks(cell, next, tick) ||
          (next == job.goal && !reserved.can_park(next, tick))
        ) {
        continue
      }
      if bans is Some(rules) && rules.blocks(cell, next, tick, job.goal) {
        continue
      }
      if previous is None {
        if budget.remaining == 0 {
          return ("budget", [])
        }
        budget.remaining -= 1
      }
      reached[target] = (tick, key)
      let remaining = match distances {
        Some(table) => table[next]
        None => board.distance(next, job.goal)
      }
      queue.push((-(tick + remaining), tick, next))
    }
  }
  (if reserved.parked.is_empty() { "impossible" } else { "priority" }, [])
}

///|
test "return the shortest path around blocked cells or certify unreachable" {
  let job : Job = { start: 0, goal: 2, }
  let board = make_board(3, 2, [1]).unwrap()
  assert_eq(search(board, job, Reservations::new(), 100).1, [0, 3, 4, 5, 2])
  assert_eq(search(board, job, Reservations::new(), 1).0, "budget")
  assert_eq(
    search(make_board(3, 2, [1, 4]).unwrap(), job, Reservations::new(), 100).0,
    "impossible",
  )
}

///|
test "wait at an intersection, avoid future reservations at the goal" {
  let board = make_board(3, 3, []).unwrap()
  let east : Job = { start: 3, goal: 5, }
  let south : Job = { start: 1, goal: 7, }
  let first = search(board, east, Reservations::new(), 100).1
  let busy = Reservations::new()
  busy.add(first)
  let second = search(board, south, busy, 100).1
  assert_eq(second, [1, 1, 4, 7])
  let delayed = Reservations::new()
  delayed.add([3, 3, 4, 5])
  let through = search(board, { start: 1, goal: 4, }, delayed, 100).1
  assert_eq(through.length(), 4)
}

///|
test "a later reservation can visit a shared cell earlier in time" {
  let table = Reservations::new()
  table.add([0, 0, 0, 1, 2])
  table.add([4, 1, 4, 5])
  assert_false(table.can_park(1, 2))
  assert_true(table.can_park(1, 4))
  assert_true(table.blocks(1, 0, 3))
  assert_false(table.blocks(3, 0, 3))
  assert_false(table.blocks(5, 2, 1))
  assert_true(table.blocks(5, 2, 100))
  assert_false(table.can_park(2, 1))
}
