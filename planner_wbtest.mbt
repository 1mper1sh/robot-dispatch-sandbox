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
// A valid prioritized solution bounds joint BFS from above. The longest
// independent shortest path bounds it from below, even when there is a clash.
test "cross-check both cooperative planners on 6240 tiny instances" {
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
        assert_true(joint.status == "ok" || joint.status == "impossible")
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
