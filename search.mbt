///|
/// Space-time A*. At the last reservation tick all scheduled robots are parked.
/// Later visits to the same cell cannot improve the earliest arrival there.
fn search(
  board : Board,
  job : Job,
  reserved : Array[Array[Int32]],
  budget : Int32,
) -> (String, Array[Int32]) {
  let mut horizon = 0
  for path in reserved {
    horizon = horizon.max(path.length() - 1)
  }
  let initial = (job.start, 0)
  let parents : Map[(Int32, Int32), (Int32, Int32)] = Map([])
  let distance : Map[(Int32, Int32), Int32] = Map([])
  distance[initial] = 0
  // The standard queue is a max-heap. Prefer lower f and break ties with larger g.
  let queue = @priority_queue.PriorityQueue([(0, 0, job.start)])
  while queue.pop() is Some((_, t, cell)) {
    let key = (cell, t.min(horizon))
    if distance[key] != t {
      continue
    }
    if cell == job.goal {
      let path = [cell]
      let mut cursor = key
      while cursor != initial {
        cursor = parents[cursor]
        path.push(cursor.0)
      }
      path.rev_in_place()
      return ("ok", path)
    }
    for next in board.moves(cell) {
      let tick = t + 1
      let target = (next, tick.min(horizon))
      if distance.get(target).unwrap_or(2147483647) <= tick {
        continue
      }
      let mut blocked = false
      for route in reserved {
        if position(route, tick) == next ||
          (position(route, t) == next && position(route, tick) == cell) {
          blocked = true
          break
        }
        if next == job.goal {
          for k in tick..<route.length() {
            if route[k] == next {
              blocked = true
              break
            }
          }
        }
      }
      if blocked {
        continue
      }
      if distance.length() >= budget {
        return ("budget", [])
      }
      distance[target] = tick
      parents[target] = key
      queue.push((-(tick + board.distance(next, job.goal)), tick, next))
    }
  }
  (if reserved.is_empty() { "impossible" } else { "priority" }, [])
}

///|
test "return the shortest path around blocked cells or certify unreachable" {
  let job : Job = { start: 0, goal: 2, }
  let board = make_board(3, 2, [1]).unwrap()
  assert_eq(search(board, job, [], 100).1, [0, 3, 4, 5, 2])
  assert_eq(search(board, job, [], 1).0, "budget")
  assert_eq(
    search(make_board(3, 2, [1, 4]).unwrap(), job, [], 100).0,
    "impossible",
  )
}

///|
test "wait at an intersection, avoid future reservations at the goal" {
  let board = make_board(3, 3, []).unwrap()
  let east : Job = { start: 3, goal: 5, }
  let south : Job = { start: 1, goal: 7, }
  let first = search(board, east, [], 100).1
  let second = search(board, south, [first], 100).1
  assert_eq(second, [1, 1, 4, 7])
  let through = search(board, { start: 1, goal: 4, }, [[3, 3, 4, 5]], 100).1
  assert_eq(through.length(), 4)
}
