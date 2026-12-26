///|
/// Independent shortest paths, prioritized reservations, or exact two-agent BFS.
#derive(Eq)
pub(all) enum Mode {
  Independent
  Reserved
  Joint
}

///|
/// `status` is one of ok, collision, priority, impossible, budget or invalid.
/// Only completed plans carry paths. `duration` excludes the initial frame.
#derive(ToJson)
pub struct Plan {
  status : String
  paths : Array[Array[Int32]]
  conflicts : Array[Conflict]
  duration : Int32
  waits : Array[Int32]
  failed : Int32?
}

///|
fn failure(status : String, failed : Int32?) -> Plan {
  { status, paths: [], conflicts: [], duration: 0, waits: [], failed, }
}

///|
/// Plan jobs in input order. The node limit applies separately to each search.
pub fn plan(
  width : Int32,
  height : Int32,
  walls : Array[Int32],
  jobs : Array[Job],
  mode : Mode,
  budget~ : Int32 = 50000,
) -> Plan {
  guard make_board(width, height, walls) is Some(board) else {
    return failure("invalid", None)
  }
  if budget < 1 || jobs.is_empty() || (mode == Joint && jobs.length() != 2) {
    return failure("invalid", None)
  }
  let occupied : Map[Int32, Bool] = Map([])
  for i, job in jobs {
    if !board.open(job.start) ||
      !board.open(job.goal) ||
      occupied.contains(job.start) {
      return failure("invalid", Some(i))
    }
    occupied[job.start] = true
  }
  let paths = []
  if mode == Joint {
    let (status, pair) = pair_search(board, jobs[0], jobs[1], budget)
    if status != "ok" {
      return failure(status, None)
    }
    for path in pair {
      paths.push(path)
    }
  } else {
    for i, job in jobs {
      let prior = if mode == Independent { [] } else { paths }
      if job.start == job.goal && prior.any(p => p.contains(job.goal)) {
        return failure("priority", Some(i))
      }
      let (status, path) = search(board, job, prior, budget)
      if status != "ok" {
        return failure(status, Some(i))
      }
      paths.push(path)
    }
  }
  let mut duration = 0
  let waits = []
  for i, path in paths {
    let mut count = 0
    for t in 1..<path.length() {
      if path[t] == path[t - 1] && path[t] != jobs[i].goal {
        count += 1
      }
    }
    waits.push(count)
    duration = duration.max(path.length() - 1)
  }
  let conflicts = audit(width, height, walls, jobs, paths).unwrap()
  let status = if conflicts.is_empty() { "ok" } else { "collision" }
  { status, paths, conflicts, duration, waits, failed: None, }
}

///|
test "same intersection, two strategies" {
  let jobs : Array[Job] = [{ start: 10, goal: 14, }, { start: 2, goal: 22, }]
  let walls = []
  for cell in 0..<25 {
    if cell % 5 != 2 && cell / 5 != 2 {
      walls.push(cell)
    }
  }
  let fast = plan(5, 5, walls, jobs, Independent)
  assert_eq(fast.status, "collision")
  assert_eq(fast.conflicts[0].tick, 2)
  let safe = plan(5, 5, walls, jobs, Reserved)
  assert_eq(safe.status, "ok")
  assert_eq(safe.duration, 5)
  assert_eq(safe.waits, [0, 1])
}

///|
test "priority failure does not prove impossibility" {
  let jobs : Array[Job] = [{ start: 0, goal: 4, }, { start: 4, goal: 0, }]
  let walls = [5, 6, 8, 9]
  assert_eq(plan(5, 2, walls, jobs, Reserved).status, "priority")
  assert_eq(plan(5, 2, walls, jobs, Joint).duration, 6)
  assert_eq(plan(5, 1, [], jobs, Joint).status, "impossible")
  assert_eq(plan(5, 2, walls, jobs, Joint, budget=2).status, "budget")
}
