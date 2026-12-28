///|
/// Inclusive free intervals for one reservation snapshot. Occupied instants
/// split intervals, and permanent parking cuts off all later arrivals.
fn free_windows(busy : Reservations, cell : Int32) -> Array[(Int32, Int32)] {
  let end = busy.parked.get(cell).unwrap_or(2147483647) - 1
  let windows = []
  let mut first = 0
  if busy.last_visit.get(cell) is Some(last) {
    for tick in 0..<(last + 1) {
      if busy.moves.contains((cell, tick)) {
        if first < tick {
          windows.push((first, tick - 1))
        }
        first = tick + 1
      }
    }
  }
  if first <= end {
    windows.push((first, end))
  }
  windows
}

///|
/// Earliest arrival dominates later arrivals in the same free window: the
/// robot can wait there. Store the waiting time implicitly until traceback.
fn interval_path(
  board : Board,
  job : Job,
  busy : Reservations,
  pool : SearchBudget,
) -> (String, Array[Int32]) {
  if job.start == job.goal && busy.can_park(job.goal, 0) {
    return ("ok", [job.start])
  }
  if busy.parked.contains(job.goal) || job.start == job.goal {
    return ("priority", [])
  }
  if pool.remaining == 0 {
    return ("budget", [])
  }
  let windows : Map[Int32, Array[(Int32, Int32)]] = Map([])
  fn intervals(cell : Int32) -> Array[(Int32, Int32)] {
    if !windows.contains(cell) {
      windows[cell] = free_windows(busy, cell)
    }
    windows[cell]
  }
  let start = (job.start, 0)
  let reached : Map[(Int32, Int32), (Int32, (Int32, Int32))] = Map([])
  reached[start] = (0, start)
  pool.remaining -= 1
  let queue = @priority_queue.PriorityQueue([(0, 0, start)])
  while queue.pop() is Some((_, tick, key)) {
    if reached[key].0 != tick {
      continue
    }
    let (cell, window) = key
    if cell == job.goal {
      let path = [cell]
      let mut cursor = key
      while cursor != start {
        let (arrival, previous) = reached[cursor]
        for _ in reached[previous].0..<arrival {
          path.push(previous.0)
        }
        cursor = previous
      }
      path.rev_in_place()
      return ("ok", path)
    }
    let latest = intervals(cell)[window].1 + 1
    for next in board.moves(cell) {
      if next == cell {
        continue
      }
      for index, span in intervals(next) {
        let arrival = (tick + 1).max(span.0)
        if arrival > latest {
          break
        }
        if arrival > span.1 {
          continue
        }
        if next == job.goal && !busy.can_park(next, arrival) {
          continue
        }
        // A reverse move at this instant also occupies our current cell,
        // so waiting one more tick in this window is impossible.
        if busy.moves.get((next, arrival - 1)) == Some(cell) {
          continue
        }
        let target = (next, index)
        let previous = reached.get(target)
        if previous is Some((best, _)) && best <= arrival {
          continue
        }
        if previous is None {
          if pool.remaining == 0 {
            return ("budget", [])
          }
          pool.remaining -= 1
        }
        reached[target] = (arrival, key)
        queue.push(
          (-(arrival + board.distance(next, job.goal)), arrival, target),
        )
      }
    }
  }
  ("priority", [])
}

///|
test "interval search agrees with timed A* around moving and parked vehicles" {
  let board = make_board(3, 2, []).unwrap()
  for path in [[0, 1, 2], [1, 1, 0, 3, 4], [5, 4, 1, 2, 5], [2, 5, 4, 3], [3]] {
    let busy = Reservations::new()
    busy.add(path)
    for start in 0..<6 {
      if start == path[0] {
        continue
      }
      for goal in 0..<6 {
        let job : Job = { start, goal, }
        let timed = search(board, job, busy, 500)
        let by_window = interval_path(board, job, busy, { remaining: 500, })
        assert_eq(timed.0, by_window.0)
        assert_eq(timed.1.length(), by_window.1.length())
        if by_window.0 == "ok" {
          assert_true(can_reuse(busy, by_window.1))
        }
      }
    }
  }
}
