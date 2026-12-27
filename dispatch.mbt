///|
/// One candidate's CBS result. Times are relative to the dispatch instant.
#derive(ToJson)
pub struct Bid {
  robot : Int32
  status : String
  duration : Int32
  arrival : Int32
}

///|
/// A suffix starting at the supplied positions. Only a successful order
/// changes an assignment. The original jobs remain owned by the caller.
#derive(ToJson)
pub struct Dispatch {
  plan : Plan
  assigned : Int32?
  bids : Array[Bid]
}

///|
/// Replan after a map change, or allocate a new destination to a parked
/// robot. For an order, compare feasible schedules by fleet completion,
/// then the assigned robot's arrival, then its input index. Each candidate
/// has its own CBS budget. A budget-limited bid is not proof of infeasibility.
pub fn dispatch_next(
  width : Int32,
  height : Int32,
  walls : Array[Int32],
  jobs : Array[Job],
  order? : Int32,
  budget~ : Int32 = 50000,
) -> Dispatch {
  let bids = []
  guard order is Some(goal) else {
    return {
      plan: plan(width, height, walls, jobs, Cbs, budget~),
      assigned: None,
      bids,
    }
  }
  let invalid : Dispatch = {
    plan: failure("invalid", None),
    assigned: None,
    bids,
  }
  guard make_board(width, height, walls) is Some(board) else { return invalid }
  if budget < 1 || jobs.is_empty() || !board.open(goal) {
    return invalid
  }
  let occupied : Map[Int32, Bool] = Map([])
  let destinations : Map[Int32, Bool] = Map([])
  for job in jobs {
    if !board.open(job.start) ||
      !board.open(job.goal) ||
      occupied.contains(job.start) ||
      destinations.contains(job.goal) ||
      job.goal == goal {
      return invalid
    }
    occupied[job.start] = true
    destinations[job.goal] = true
  }
  let mut best : Dispatch? = None
  let mut score = (2147483647, 2147483647)
  let mut limited = false
  for robot, job in jobs {
    if job.start != job.goal {
      continue
    }
    let candidate = jobs.copy()
    candidate[robot] = { start: job.start, goal, }
    let route = cbs(board, candidate, budget, None)
    let arrival = if route.status == "ok" {
      route.paths[robot].length() - 1
    } else {
      -1
    }
    bids.push({
      robot,
      status: route.status,
      duration: route.duration,
      arrival,
    })
    if route.status == "budget" {
      limited = true
    }
    if route.status == "ok" && (route.duration, arrival) < score {
      score = (route.duration, arrival)
      best = Some({ plan: route, assigned: Some(robot), bids, })
    }
  }
  if best is Some(result) {
    return result
  }
  let status = if bids.is_empty() {
    "busy"
  } else if limited {
    "budget"
  } else {
    "impossible"
  }
  { plan: failure(status, None), assigned: None, bids, }
}

///|
test "choose a reachable idle robot without changing active destinations" {
  let jobs : Array[Job] = [
    { start: 0, goal: 0, },
    { start: 4, goal: 4, },
    { start: 5, goal: 9, },
  ]
  let result = dispatch_next(5, 2, [], jobs, order=3)
  assert_eq(result.assigned, Some(1))
  assert_eq(result.bids.length(), 2)
  assert_eq(result.plan.duration, 4)
  assert_eq(result.plan.paths[1], [4, 3])
  assert_eq(result.plan.paths[2], [5, 6, 7, 8, 9])
  assert_eq(jobs[1].goal, 4)
  let tied = dispatch_next(5, 2, [], jobs, order=2)
  assert_eq(tied.assigned, Some(0))
  let blocked = dispatch_next(5, 1, [2], [jobs[0], jobs[1]], order=3)
  assert_eq(blocked.bids[0].status, "impossible")
  assert_eq(blocked.assigned, Some(1))
}

///|
test "busy, invalid and budget failures leave the snapshot intact" {
  let busy : Job = { start: 0, goal: 1, }
  let parked : Job = { start: 3, goal: 3, }
  assert_eq(dispatch_next(4, 1, [], [busy], order=2).plan.status, "busy")
  assert_eq(
    dispatch_next(4, 1, [], [busy, parked], order=1).plan.status,
    "invalid",
  )
  assert_eq(
    dispatch_next(4, 1, [2], [busy, parked], order=2).plan.status,
    "invalid",
  )
  assert_eq(
    dispatch_next(4, 1, [], [busy, parked], order=2, budget=1).plan.status,
    "budget",
  )
  assert_eq(dispatch_next(4, 1, [0], [busy]).plan.status, "invalid")
  assert_eq(
    dispatch_next(4, 1, [1], [{ start: 0, goal: 3, }]).plan.status,
    "impossible",
  )
}
