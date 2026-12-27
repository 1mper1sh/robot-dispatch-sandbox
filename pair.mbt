///|
/// Static distances to one goal, including detours around walls. Every move
/// can shorten this distance by at most one, even when the other car is absent.
fn Board::distances_to(self : Board, goal : Int32) -> Array[Int32] {
  let distance = Array::make(self.free.length(), -1)
  distance[goal] = 0
  let queue = [goal]
  let mut head = 0
  while head < queue.length() {
    let cell = queue[head]
    head += 1
    for next in self.moves(cell) {
      if distance[next] == -1 {
        distance[next] = distance[cell] + 1
        queue.push(next)
      }
    }
  }
  distance
}

///|
/// A joint step advances both robots. The larger remaining distance is a
/// consistent lower bound on time until both are parked. Only use the sum
/// to break ties, since the two trips can overlap.
fn pair_search(
  board : Board,
  a : Job,
  b : Job,
  budget : Int32,
) -> (String, Array[Array[Int32]]) {
  if a.goal == b.goal {
    return ("impossible", [])
  }
  let left_dist = board.distances_to(a.goal)
  let right_dist = board.distances_to(b.goal)
  if left_dist[a.start] < 0 || right_dist[b.start] < 0 {
    return ("impossible", [])
  }
  let start = (a.start, b.start)
  let finish = (a.goal, b.goal)
  let reached : Map[(Int32, Int32), (Int32, (Int32, Int32))] = Map([])
  reached[start] = (0, start)
  let queue = @priority_queue.PriorityQueue([(0, 0, 0, start)])
  while queue.pop() is Some((_, tick, _, pair)) {
    if reached[pair].0 != tick {
      continue
    }
    if pair == finish {
      let left = []
      let right = []
      let mut cursor = finish
      while true {
        left.push(cursor.0)
        right.push(cursor.1)
        if cursor == start {
          break
        }
        cursor = reached[cursor].1
      }
      left.rev_in_place()
      right.rev_in_place()
      return ("ok", [left, right])
    }
    let (x, y) = pair
    let xs = if x == a.goal { [x] } else { board.moves(x) }
    let ys = if y == b.goal { [y] } else { board.moves(y) }
    let arrival = tick + 1
    for u in xs {
      for v in ys {
        if u == v || (u == y && v == x) {
          continue
        }
        let next = (u, v)
        match reached.get(next) {
          Some((best, _)) => if best <= arrival { continue }
          None => if reached.length() >= budget { return ("budget", []) }
        }
        reached[next] = (arrival, pair)
        let remaining = left_dist[u].max(right_dist[v])
        queue.push(
          (
            -(arrival + remaining),
            arrival,
            -(left_dist[u] + right_dist[v]),
            next,
          ),
        )
      }
    }
  }
  ("impossible", [])
}

///|
test "one passing bay changes feasibility" {
  let a : Job = { start: 0, goal: 4, }
  let b : Job = { start: 4, goal: 0, }
  let walls = [5, 6, 8, 9]
  let bay = make_board(5, 2, walls).unwrap()
  let (status, paths) = pair_search(bay, a, b, 100)
  assert_eq(status, "ok")
  assert_eq(paths[0].length(), 7)
  assert_true(paths[0][3] == 7 || paths[1][3] == 7)
  assert_true(audit(5, 2, walls, [a, b], paths).unwrap().is_empty())
  assert_eq(pair_search(bay, a, b, 2).0, "budget")
  assert_eq(
    pair_search(make_board(5, 1, []).unwrap(), a, b, 100).0,
    "impossible",
  )
}
