///|
/// Small two-robot oracle. Both coordinates advance in a single BFS edge.
/// On arrival a robot stays parked, so future moves depend only on the pair.
fn pair_search(
  board : Board,
  a : Job,
  b : Job,
  budget : Int32,
) -> (String, Array[Array[Int32]]) {
  let start = (a.start, b.start)
  let finish = (a.goal, b.goal)
  let queue = [start]
  let parents : Map[(Int32, Int32), (Int32, Int32)] = Map([])
  parents[start] = start
  let mut head = 0
  while head < queue.length() {
    let pair = queue[head]
    head += 1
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
        cursor = parents[cursor]
      }
      left.rev_in_place()
      right.rev_in_place()
      return ("ok", [left, right])
    }
    let (x, y) = pair
    let xs = if x == a.goal { [x] } else { board.moves(x) }
    let ys = if y == b.goal { [y] } else { board.moves(y) }
    for u in xs {
      for v in ys {
        if u == v || (u == y && v == x) {
          continue
        }
        let next = (u, v)
        if parents.contains(next) {
          continue
        }
        if queue.length() >= budget {
          return ("budget", [])
        }
        parents[next] = pair
        queue.push(next)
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
