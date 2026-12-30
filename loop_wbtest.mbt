///|
// On the 2×2 ring each placement has one empty square. Generate placements
// without using the planner's move generator or collision detector.
fn loop_placements() -> Array[Array[Int32]] {
  let placements = []
  for a in 0..<4 {
    for b in 0..<4 {
      for c in 0..<4 {
        if a != b && a != c && b != c {
          placements.push([a, b, c])
        }
      }
    }
  }
  placements
}

///|
fn legal_loop_step(
  current : Array[Int32],
  next : Array[Int32],
  goals : Array[Int32],
) -> Bool {
  for i, cell in current {
    if cell == next[i] {
      continue
    }
    // Opposite corners are (0,3) and (1,2). Cars park on first arrival.
    if cell + next[i] == 3 || cell == goals[i] {
      return false
    }
    for j in 0..<i {
      if current[j] == next[i] && next[j] == cell {
        return false
      }
    }
  }
  true
}

///|
// Search by placement index. Distinct cells in each placement rule out
// vertex conflicts. A car can follow another into a just-vacated cell.
fn loop_duration(
  placements : Array[Array[Int32]],
  start : Int32,
  goal : Int32,
) -> Int32? {
  let queue = [start]
  let distance = Array::make(placements.length(), -1)
  distance[start] = 0
  for head = 0; head < queue.length(); head = head + 1 {
    let current = queue[head]
    if current == goal {
      return Some(distance[current])
    }
    for index, next in placements {
      if distance[index] < 0 &&
        legal_loop_step(placements[current], next, placements[goal]) {
        distance[index] = distance[current] + 1
        queue.push(index)
      }
    }
  }
  None
}

///|
test "CBS and adaptive plans match joint BFS on all solvable three-car rings" {
  let placements = loop_placements()
  assert_eq(placements.length(), 24)
  let mut solved = 0
  for from, starts in placements {
    for to, goals in placements {
      guard loop_duration(placements, from, to) is Some(optimum) else {
        continue
      }
      let jobs : Array[Job] = Array::makei(3, i => {
        start: starts[i],
        goal: goals[i],
      })
      let adaptive = plan_adaptive(2, 2, [], jobs)
      assert_true(adaptive.optimal)
      for route in [plan(2, 2, [], jobs, Cbs), adaptive.plan] {
        assert_eq(route.status, "ok")
        assert_eq(route.duration, optimum)
        assert_true(audit(2, 2, [], jobs, route.paths) is Some([]))
      }
      solved += 1
    }
  }
  assert_eq(solved, 288)
}
