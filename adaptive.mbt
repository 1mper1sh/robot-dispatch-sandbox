///|
/// `states` counts low-level search states across all passes. `lower_bound`
/// is the slowest individual shortest trip. `optimal` certifies makespan.
#derive(ToJson)
pub struct Schedule {
  plan : Plan
  lower_bound : Int32?
  optimal : Bool
  strategy : String
  states : Int32
}

///|
/// Try input, reversed and longest-first reservation orders before CBS. A safe fallback has status "ok"
/// and optimal=false when the remaining budget cannot prove a minimum.
/// The optional trace contains only revisions on a winning CBS branch.
pub fn plan_adaptive(
  width : Int32,
  height : Int32,
  walls : Array[Int32],
  jobs : Array[Job],
  budget~ : Int32 = 50000,
  trace? : Array[Revision],
  safe_intervals~ : Bool = true,
) -> Schedule {
  if trace is Some(steps) {
    steps.clear()
  }
  let pool : SearchBudget = { remaining: budget, }
  fn report(
    plan : Plan,
    strategy : String,
    lower_bound : Int32?,
    optimal : Bool,
  ) -> Schedule {
    { plan, strategy, lower_bound, optimal, states: budget - pool.remaining, }
  }
  guard make_board(width, height, walls) is Some(board) else {
    return report(failure("invalid", None), "none", None, false)
  }
  if validate_jobs(board, jobs, budget) is Some(error) {
    return report(error, "none", None, false)
  }
  let root = independent_root(board, jobs, pool)
  if root.status == "ok" {
    return report(root, "independent", Some(root.duration), true)
  }
  if root.status != "collision" {
    return report(root, "none", None, false)
  }
  let bound = Some(root.duration)
  let mut best : (Plan, String)? = None
  let order = Array::makei(jobs.length(), i => i)
  for strategy in ["forward", "reverse", "longest"] {
    if strategy == "reverse" {
      order.rev_in_place()
    } else if strategy == "longest" {
      // With per-tick search, preserve the CBS budget when both orders
      // have failed. An extra pass can otherwise consume the fallback.
      if (!safe_intervals && best is None) ||
        jobs.length() <= 2 ||
        (best is Some((route, _)) && route.duration == root.duration) {
        break
      }
      order.sort_by((a, b) => {
        let delta = root.paths[b].length() - root.paths[a].length()
        if delta == 0 {
          a - b
        } else {
          delta
        }
      })
    }
    let allowance = pool.remaining.min(budget / 5)
    let pass : SearchBudget = { remaining: allowance, }
    let attempt = try_order(
      board,
      jobs,
      root.paths,
      order,
      pass,
      safe_intervals,
    )
    pool.remaining -= allowance - pass.remaining
    if attempt is Some(candidate) {
      if best is Some((previous, _)) &&
        route_score(previous) <= route_score(candidate) {
        continue
      }
      best = Some((candidate, strategy))
    }
  }
  if best is Some((candidate, strategy)) && candidate.duration == root.duration {
    return report(candidate, strategy, bound, true)
  }
  if best is None && crossed_corridor(board, jobs, root.paths, pool) {
    return report(failure("impossible", None), "corridor", bound, false)
  }
  let result = resolve_conflicts(board, jobs, root, pool, trace, true)
  if result.status == "budget" && best is Some((candidate, strategy)) {
    return report(candidate, strategy, bound, false)
  }
  report(result, "cbs", bound, result.status == "ok")
}

///|
fn try_order(
  board : Board,
  jobs : Array[Job],
  independent : Array[Array[Int32]],
  order : Array[Int32],
  pool : SearchBudget,
  safe_intervals : Bool,
) -> Plan? {
  let busy = Reservations::new()
  let paths = independent.copy()
  for index in order {
    let original = independent[index]
    let path = if can_reuse(busy, original) {
      original
    } else {
      let (status, rerouted) = if safe_intervals {
        interval_path(board, jobs[index], busy, pool)
      } else {
        find_path(board, jobs[index], busy, pool)
      }
      if status != "ok" {
        return None
      }
      rerouted
    }
    paths[index] = path
    busy.add(path)
  }
  let result = summarize(board, jobs, paths)
  if result.status == "ok" {
    Some(result)
  } else {
    None
  }
}

///|
fn can_reuse(busy : Reservations, path : Array[Int32]) -> Bool {
  let arrival = path.length() - 1
  if !busy.can_park(path[arrival], arrival) {
    return false
  }
  for t in 1..<path.length() {
    if busy.blocks(path[t - 1], path[t], t) {
      return false
    }
  }
  true
}

///|
test "adaptive planning separates a valid fallback from a proved optimum" {
  let jobs : Array[Job] = [
    { start: 27, goal: 35, },
    { start: 4, goal: 58, },
    { start: 35, goal: 27, },
    { start: 58, goal: 4, },
  ]
  let walls = [10, 12, 14, 16, 19, 21, 23, 25, 37, 39, 41, 43, 46, 48, 50, 52]
  let trace = []
  let full = plan_adaptive(9, 7, walls, jobs, trace~)
  assert_true(full.optimal && !trace.is_empty())
  assert_eq(full.plan.duration, 10)
  assert_eq(full.lower_bound, Some(8))
  let limited = plan_adaptive(9, 7, walls, jobs, budget=3000, trace~)
  assert_true(trace.is_empty() && !limited.optimal)
  assert_eq(limited.plan.status, "ok")
  assert_true(audit(9, 7, walls, jobs, limited.plan.paths) is Some([]))
  assert_eq(limited.states, 3000)
  let tiny = plan_adaptive(9, 7, walls, jobs, budget=1)
  assert_eq(tiny.plan.status, "budget")
  assert_eq(tiny.lower_bound, None)
  assert_eq(tiny.states, 1)
}

///|
test "adaptive validation and direct path certificate" {
  let job : Job = { start: 0, goal: 3, }
  assert_eq(plan_adaptive(4, 1, [], [job, job]).plan.status, "invalid")
  assert_eq(plan_adaptive(4, 1, [], [job], budget=0).states, 0)
  assert_eq(plan_adaptive(4, 1, [2], [job]).plan.status, "impossible")
  let direct = plan_adaptive(4, 1, [], [job])
  assert_eq(direct.strategy, "independent")
  assert_true(direct.optimal)
  assert_eq(direct.lower_bound, Some(3))
}

///|
/// Prefer earlier individual arrivals when the fleet finishes at the same time.
fn route_score(plan : Plan) -> (Int32, Int64) {
  let mut total = 0L
  for path in plan.paths {
    total += (path.length() - 1).to_int64()
  }
  (plan.duration, total)
}

///|
/// Both shortest paths cross the other goal. If the segment between
/// goals has no side cell and no bypass, reaching both goals requires
/// reversing the robots' order. Neither robot may leave its own goal.
fn crossed_corridor(
  board : Board,
  jobs : Array[Job],
  paths : Array[Array[Int32]],
  pool : SearchBudget,
) -> Bool {
  let owners : Map[Int32, Int32] = Map([])
  for i, job in jobs {
    owners[job.goal] = i
  }
  for i, path in paths {
    for step, cell in path {
      guard owners.get(cell) is Some(j) &&
        j > i &&
        paths[j].contains(jobs[i].goal) else {
        continue
      }
      let mut narrow = true
      for k in (step + 1)..<(path.length() - 1) {
        // moves includes waiting in the current cell.
        if board.moves(path[k]).length() != 3 {
          narrow = false
          break
        }
      }
      if !narrow {
        continue
      }
      // Remove the first edge of the segment. A flood fill from this
      // endpoint must exhaust its component before we can certify the cut.
      let neighbor = path[step + 1]
      let queue = [cell]
      let seen = Array::make(board.free.length(), false)
      seen[cell] = true
      let mut head = 0
      while head < queue.length() && !seen[neighbor] {
        if pool.remaining == 0 {
          return false
        }
        pool.remaining -= 1
        let current = queue[head]
        head += 1
        for next in board.moves(current) {
          if seen[next] || (current == cell && next == neighbor) {
            continue
          }
          queue.push(next)
          seen[next] = true
        }
      }
      if !seen[neighbor] {
        return true
      }
    }
  }
  false
}

///|
test "crossed goals need a genuine cut without a passing bay" {
  let jobs : Array[Job] = [{ start: 0, goal: 3, }, { start: 4, goal: 1, }]
  let trapped = plan_adaptive(5, 2, [5, 7, 8, 9], jobs)
  assert_eq(trapped.strategy, "corridor")
  assert_eq(trapped.plan.status, "impossible")
  assert_eq(plan_adaptive(5, 2, [5, 6, 8, 9], jobs).plan.status, "ok")
  assert_eq(plan_adaptive(5, 2, [], jobs).plan.status, "ok")
}
