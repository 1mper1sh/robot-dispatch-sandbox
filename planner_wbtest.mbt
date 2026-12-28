///|
test "reject malformed jobs and keep parked vehicles stationary" {
  let parked : Job = { start: 1, goal: 1, }
  let crossing : Job = { start: 0, goal: 2, }
  assert_eq(plan(3, 1, [], [], Reserved).status, "invalid")
  assert_eq(plan(3, 1, [], [parked, parked], Joint).status, "invalid")
  assert_eq(plan(3, 1, [2], [crossing], Reserved).status, "invalid")
  assert_eq(plan(3, 1, [], [parked], Reserved).duration, 0)
  assert_eq(plan(3, 1, [], [crossing, parked], Reserved).status, "priority")
  assert_eq(plan(3, 1, [], [parked, crossing], Joint).status, "impossible")
  let detour = plan(3, 2, [], [parked, crossing], Joint)
  assert_eq(detour.duration, 4)
  assert_eq(detour.waits, [0, 0])
  assert_eq(detour.paths[0], [1, 1, 1, 1, 1])
}

///|
// Every 3×2 wall layout and every ordered pair of distinct starts and goals.
// A valid prioritized solution bounds joint A* from above. The longest
// independent shortest path bounds it from below, even when there is a clash.
test "cross-check cooperative planners on 6240 tiny instances" {
  let mut count = 0
  for mask in 0..<64 {
    let walls = []
    let pairs = []
    for cell in 0..<6 {
      if (mask & (1 << cell)) != 0 {
        walls.push(cell)
      }
    }
    for a in 0..<6 {
      for b in 0..<6 {
        if a != b && !walls.contains(a) && !walls.contains(b) {
          pairs.push((a, b))
        }
      }
    }
    for (a, b) in pairs {
      for (x, y) in pairs {
        count += 1
        let jobs : Array[Job] = [{ start: a, goal: x, }, { start: b, goal: y, }]
        let baseline = plan(3, 2, walls, jobs, Independent)
        let reserved = plan(3, 2, walls, jobs, Reserved)
        let joint = plan(3, 2, walls, jobs, Joint)
        let optimum = reference_duration(
          make_board(3, 2, walls).unwrap(),
          jobs[0],
          jobs[1],
        )
        if optimum >= 0 {
          let adaptive = plan_adaptive(3, 2, walls, jobs)
          assert_true(adaptive.optimal)
          assert_eq(adaptive.plan.duration, optimum)
          assert_true(audit(3, 2, walls, jobs, adaptive.plan.paths) is Some([]))
          let cooperative = plan(3, 2, walls, jobs, Cbs)
          assert_eq(cooperative.status, "ok")
          assert_eq(cooperative.duration, optimum)
          assert_true(
            audit(3, 2, walls, jobs, cooperative.paths).unwrap().is_empty(),
          )
        }
        if optimum < 0 {
          assert_eq(joint.status, "impossible")
        } else {
          assert_eq(joint.status, "ok")
          assert_eq(joint.duration, optimum)
        }
        assert_true(
          reserved.status == "ok" ||
          reserved.status == "impossible" ||
          reserved.status == "priority",
        )
        if joint.status == "ok" {
          assert_true(baseline.status == "ok" || baseline.status == "collision")
          assert_true(baseline.duration <= joint.duration)
        }
        if baseline.status == "ok" {
          assert_eq(joint.status, "ok")
          assert_eq(joint.duration, baseline.duration)
        }
        if reserved.status == "ok" {
          assert_eq(joint.status, "ok")
          assert_true(joint.duration <= reserved.duration)
        }
      }
    }
  }
  assert_eq(count, 6240)
}

///|
/// Uninformed breadth-first search for small test boards. Keep this independent
/// of the production queue, heuristic, pruning and path reconstruction.
fn reference_duration(board : Board, a : Job, b : Job) -> Int32 {
  let start = (a.start, b.start)
  let queue = [start]
  let depth : Map[(Int32, Int32), Int32] = Map([])
  depth[start] = 0
  let mut head = 0
  while head < queue.length() {
    let (x, y) = queue[head]
    head += 1
    let tick = depth[(x, y)]
    if x == a.goal && y == b.goal {
      return tick
    }
    for u in board.moves(x) {
      if x == a.goal && u != x {
        continue
      }
      for v in board.moves(y) {
        if (y == b.goal && v != y) || u == v || (u == y && v == x) {
          continue
        }
        if !depth.contains((u, v)) {
          depth[(u, v)] = tick + 1
          queue.push((u, v))
        }
      }
    }
  }
  -1
}

///|
test "joint search reaches opposite corners within the default budget" {
  let jobs : Array[Job] = [{ start: 0, goal: 4095, }, { start: 4095, goal: 0, }]
  let result = plan(64, 64, [], jobs, Joint)
  assert_eq(result.status, "ok")
  assert_eq(result.duration, 126)
  assert_true(result.conflicts.is_empty())
}

///|
test "CBS handles swap bans, fixed robots, impossible parking and bounded search" {
  let swap : Array[Job] = [{ start: 0, goal: 1, }, { start: 1, goal: 0, }]
  let around = plan(2, 2, [], swap, Cbs)
  assert_eq(around.duration, 3)
  assert_eq(around.status, "ok")
  assert_eq(plan(2, 2, [], swap, Cbs, budget=8).status, "budget")
  assert_eq(plan(2, 1, [], swap, Cbs).status, "impossible")
  let parked : Array[Job] = [{ start: 0, goal: 2, }, { start: 1, goal: 1, }]
  assert_eq(plan(3, 2, [], parked, Cbs).duration, 4)
  assert_eq(
    plan(3, 1, [], [{ start: 0, goal: 1, }, { start: 2, goal: 1, }], Cbs).status,
    "impossible",
  )
  // The first robot must delay parking until the second has passed its goal.
  let crossing : Array[Job] = [{ start: 1, goal: 4, }, { start: 3, goal: 5, }]
  let result = plan(3, 2, [0, 2], crossing, Cbs)
  assert_eq(result.duration, 2)
  assert_eq(result.paths[0], [1, 1, 4])
}
