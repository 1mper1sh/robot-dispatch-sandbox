///|
/// Larger priority values go first, ties use release time then input order.
#derive(FromJson, ToJson)
pub(all) struct Order {
  release : Int32
  pickup : Int32
  delivery : Int32
  priority : Int32
}

///|
/// A robot is stationary on [start, end). Loaded cargo stays with it.
#derive(FromJson, ToJson)
pub(all) struct Outage {
  robot : Int32
  start : Int32
  end : Int32
}

///|
#derive(ToJson)
pub struct ShiftEvent {
  tick : Int32
  kind : String
  robot : Int32
  order : Int32?
}

///|
#derive(ToJson)
pub struct ShiftResult {
  status : String
  paths : Array[Array[Int32]]
  events : Array[ShiftEvent]
  completed : Int32
  duration : Int32
}

///|
/// Simulate online pickup and delivery. Only released orders can be assigned.
/// A planning failure preserves the previous safe suffix. At breakdown we
/// invalidate that suffix first, since the stopped robot now occupies a cell.
pub fn run_shift(
  width : Int32,
  height : Int32,
  walls : Array[Int32],
  starts : Array[Int32],
  orders : Array[Order],
  horizon~ : Int32,
  outage? : Outage,
  budget~ : Int32 = 50000,
) -> ShiftResult {
  let invalid : ShiftResult = {
    status: "invalid",
    paths: [],
    events: [],
    completed: 0,
    duration: 0,
  }
  guard make_board(width, height, walls) is Some(board) else { return invalid }
  let jobs : Array[Job] = starts.map(cell => { start: cell, goal: cell, })
  if horizon < 0 || validate_jobs(board, jobs, budget) is Some(_) {
    return invalid
  }
  for order in orders {
    if order.release < 0 ||
      !board.open(order.pickup) ||
      !board.open(order.delivery) {
      return invalid
    }
  }
  if outage is Some(stop) &&
    (
      stop.robot < 0 ||
      stop.robot >= starts.length() ||
      stop.start < 0 ||
      stop.end <= stop.start
    ) {
    return invalid
  }
  let paths = starts.map(cell => [cell])
  let events : Array[ShiftEvent] = []
  let active : Array[Int32?] = Array::make(starts.length(), None)
  let loaded = Array::make(starts.length(), false)
  let claimed = Array::make(orders.length(), false)
  let mut completed = 0
  let mut suffix = starts.map(cell => [cell])
  let mut offset = 0
  let mut down : Int32? = None
  for tick = 0; ; tick = tick + 1 {
    if outage is Some(stop) {
      let robot = stop.robot
      if tick == stop.start {
        down = Some(robot)
        events.push({ tick, kind: "stop", robot, order: active[robot], })
        if active[robot] is Some(id) && !loaded[robot] {
          claimed[id] = false
          active[robot] = None
          events.push({ tick, kind: "requeue", robot, order: Some(id), })
        }
        suffix = jobs.map(job => [job.start])
        offset = 0
      } else if tick == stop.end {
        down = None
        events.push({ tick, kind: "resume", robot, order: active[robot], })
      }
    }
    // Advance pickup and delivery before offering newly freed vehicles.
    for robot, job in jobs {
      if down == Some(robot) {
        continue
      }
      if active[robot] is Some(id) {
        let order = orders[id]
        if !loaded[robot] && job.start == order.pickup {
          loaded[robot] = true
          events.push({ tick, kind: "pickup", robot, order: Some(id), })
        }
        if loaded[robot] && job.start == order.delivery {
          events.push({ tick, kind: "delivery", robot, order: Some(id), })
          active[robot] = None
          loaded[robot] = false
          completed += 1
        }
      }
    }
    if completed == orders.length() || tick == horizon {
      return {
        status: if completed == orders.length() {
          "ok"
        } else {
          "horizon"
        },
        paths,
        events,
        completed,
        duration: tick,
      }
    }
    // Keep the current plan until a whole replacement has been validated.
    for robot, job in jobs {
      let target = match active[robot] {
        None => job.start
        Some(id) =>
          if loaded[robot] {
            orders[id].delivery
          } else {
            orders[id].pickup
          }
      }
      let goal = if down == Some(robot) { job.start } else { target }
      jobs[robot] = { start: job.start, goal, }
    }
    let mut reroute = false
    for robot, job in jobs {
      let path = suffix[robot]
      if path[path.length() - 1] != job.goal {
        reroute = true
      }
    }
    if reroute {
      let next = plan_adaptive(width, height, walls, jobs, budget~).plan
      if next.status == "ok" {
        suffix = next.paths
        offset = 0
      } else {
        // Park blocked jobs at the end of their existing path for this tick.
        for robot, job in jobs {
          let path = suffix[robot]
          jobs[robot] = { start: job.start, goal: path[path.length() - 1], }
        }
      }
    }
    let pending = @priority_queue.PriorityQueue([])
    for id, order in orders {
      if !claimed[id] && order.release <= tick {
        pending.push((order.priority, -order.release, -id))
      }
    }
    while pending.pop() is Some((_, _, key)) {
      let id = -key
      let mut winner : (Int32, Plan)? = None
      let mut score = (2147483647, 2147483647)
      let mut available = false
      for robot, job in jobs {
        if active[robot] is Some(_) || down == Some(robot) {
          continue
        }
        available = true
        let candidate = jobs.copy()
        candidate[robot] = { start: job.start, goal: orders[id].pickup, }
        let route = plan_adaptive(width, height, walls, candidate, budget~).plan
        if route.status != "ok" {
          continue
        }
        let cost = (route.duration, route.paths[robot].length())
        if cost < score {
          score = cost
          winner = Some((robot, route))
        }
      }
      if !available {
        break
      }
      if winner is Some((robot, route)) {
        active[robot] = Some(id)
        claimed[id] = true
        jobs[robot] = { start: jobs[robot].start, goal: orders[id].pickup, }
        events.push({ tick, kind: "assign", robot, order: Some(id), })
        suffix = route.paths
        offset = 0
      }
    }
    offset += 1
    for robot, job in jobs {
      let cell = position(suffix[robot], offset)
      paths[robot].push(cell)
      jobs[robot] = { start: cell, goal: job.goal, }
    }
  }
}

///|
test "a failure before pickup requeues the urgent job without moving the stopped car" {
  let order : Order = { release: 0, pickup: 2, delivery: 7, priority: 1, }
  let result = run_shift(5, 2, [], [0, 4], [order], horizon=20, outage={
    robot: 0,
    start: 1,
    end: 6,
  })
  assert_eq(result.status, "ok")
  assert_eq(result.events[0].robot, 0)
  assert_eq(result.events[2].kind, "requeue")
  assert_eq(result.events[3].robot, 1)
  assert_eq(result.paths[0], [0, 1, 1, 1, 1])
  assert_eq(result.completed, 1)
}

///|
test "a loaded robot resumes with its cargo and servicing respects priority" {
  let normal : Order = { release: 0, pickup: 4, delivery: 0, priority: 1, }
  let urgent : Order = { release: 0, pickup: 1, delivery: 3, priority: 5, }
  let result = run_shift(5, 1, [], [0], [normal, urgent], horizon=20, outage={
    robot: 0,
    start: 2,
    end: 5,
  })
  assert_eq(result.events[0].order, Some(1))
  assert_eq(result.events[1].kind, "pickup")
  assert_eq(result.events[3].kind, "resume")
  assert_eq(result.paths[0], [0, 1, 2, 2, 2, 2, 3, 4, 3, 2, 1, 0])
  assert_eq(result.completed, 2)
  let cutoff = run_shift(5, 1, [], [0], [normal], horizon=2)
  assert_eq(cutoff.status, "horizon")
  assert_eq(cutoff.completed, 0)
  assert_eq(run_shift(5, 1, [4], [0], [normal], horizon=8).status, "invalid")
}
