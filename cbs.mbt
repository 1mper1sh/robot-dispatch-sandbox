///|
/// A constraint belongs to one robot. Edge constraints apply only in the
/// indicated direction, at the tick when the move would end.
priv struct Bans {
  vertices : Map[(Int32, Int32), Bool]
  edges : Map[(Int32, Int32, Int32), Bool]
  mut last_goal : Int32
  mut horizon : Int32
}

///|
fn Bans::blocks(
  self : Bans,
  from : Int32,
  to : Int32,
  tick : Int32,
  goal : Int32,
) -> Bool {
  (to == goal && tick <= self.last_goal) ||
  self.vertices.contains((to, tick)) ||
  self.edges.contains((from, to, tick))
}

///|
/// A plan on the winning branch before rerouting the indicated robot.
/// Its first conflict is the reason for this revision.
#derive(ToJson)
pub struct Revision {
  robot : Int32
  before : Plan
}

///|
priv struct Branch {
  plan : Plan
  parent : Int32
  robot : Int32
}

///|
/// The parent plan records the exact move that this branch forbids. Keep
/// constraints on the ancestor chain so siblings never share mutable rules.
fn restrictions(
  tree : Array[Branch],
  parent : Int32,
  robot : Int32,
  goal : Int32,
) -> Bans {
  let rules : Bans = {
    vertices: Map([]),
    edges: Map([]),
    last_goal: -1,
    horizon: 0,
  }
  let mut index = parent
  let mut changed = robot
  while index >= 0 {
    let node = tree[index]
    if changed == robot {
      let conflict = node.plan.conflicts[0]
      let tick = conflict.tick
      let path = node.plan.paths[robot]
      let cell = position(path, tick)
      rules.horizon = rules.horizon.max(tick)
      if conflict.swap {
        rules.edges[(position(path, tick - 1), cell, tick)] = true
      } else {
        rules.vertices[(cell, tick)] = true
        if cell == goal {
          rules.last_goal = rules.last_goal.max(tick)
        }
      }
    }
    changed = node.robot
    index = node.parent
  }
  rules
}

///|
/// In an unbranched corridor the order of the robots cannot change. Follow
/// the line from an endpoint. A junction or loop invalidates this shortcut.
fn reversed_in_corridor(board : Board, a : Job, b : Job) -> Bool {
  let mut cell = a.start
  let mut previous = -1
  for _ in 0..<board.free.length() {
    let moves = board.moves(cell)
    if moves.length() > 3 {
      return false
    }
    if moves.length() <= 2 {
      break
    }
    let next = if moves[0] == previous { moves[1] } else { moves[0] }
    if next == a.start {
      return false
    }
    previous = cell
    cell = next
  }
  previous = -1
  let ranks : Map[Int32, Int32] = Map([])
  while true {
    ranks[cell] = ranks.length()
    let moves = board.moves(cell)
    if moves.length() > 3 {
      return false
    }
    let next = if moves[0] == previous { moves[1] } else { moves[0] }
    if next == cell {
      break
    }
    previous = cell
    cell = next
  }
  // Both valid routes intersect, so all four endpoints belong to this line.
  (ranks[a.start] < ranks[b.start]) != (ranks[a.goal] < ranks[b.goal])
}

///|
fn independent_root(
  board : Board,
  jobs : Array[Job],
  pool : SearchBudget,
) -> Plan {
  let goals : Map[Int32, Bool] = Map([])
  for i, job in jobs {
    if goals.contains(job.goal) {
      return failure("impossible", Some(i))
    }
    goals[job.goal] = true
  }
  let empty = Reservations::new()
  let paths = []
  for i, job in jobs {
    let (status, path) = find_path(board, job, empty, pool)
    if status != "ok" {
      return failure(status, Some(i))
    }
    paths.push(path)
  }
  let root = summarize(board, jobs, paths)
  if root.conflicts.is_empty() {
    return root
  }
  let first = root.conflicts[0]
  if reversed_in_corridor(board, jobs[first.first], jobs[first.second]) {
    return failure("impossible", None)
  }
  root
}

///|
fn cbs(
  board : Board,
  jobs : Array[Job],
  budget : Int32,
  trace : Array[Revision]?,
) -> Plan {
  let pool : SearchBudget = { remaining: budget, }
  let root = independent_root(board, jobs, pool)
  if root.status != "collision" {
    return root
  }
  resolve_conflicts(board, jobs, root, pool, trace, false)
}

///|
/// Nodes are ordered by makespan. Keep the original tie breaking for Cbs.
/// Adaptive planning caches exact wall distances on the first replan per car.
fn resolve_conflicts(
  board : Board,
  jobs : Array[Job],
  root : Plan,
  pool : SearchBudget,
  trace : Array[Revision]?,
  cache_distances : Bool,
) -> Plan {
  let empty = Reservations::new()
  let tables : Map[Int32, Array[Int32]] = Map([])
  let tree : Array[Branch] = [{ plan: root, parent: -1, robot: -1, }]
  let queue = @priority_queue.PriorityQueue([
    (-root.duration, -root.conflicts.length(), 0),
  ])
  while queue.pop() is Some((_, _, key)) {
    let index = -key
    let current = tree[index].plan
    if current.conflicts.is_empty() {
      if trace is Some(steps) {
        let mut branch = tree[index]
        while branch.parent >= 0 {
          let parent = tree[branch.parent]
          steps.push({ robot: branch.robot, before: parent.plan, })
          branch = parent
        }
        steps.rev_in_place()
      }
      return current
    }
    let clash = current.conflicts[0]
    for robot in [clash.first, clash.second] {
      let job = jobs[robot]
      let bans = restrictions(tree, index, robot, job.goal)
      let distances = if cache_distances {
        if !tables.contains(robot) {
          tables[robot] = board.distances_to(job.goal)
        }
        tables.get(robot)
      } else {
        None
      }
      let (status, path) = find_path(board, job, empty, pool, bans~, distances?)
      // Dropping an unresolved branch could silently sacrifice optimality.
      if status == "budget" {
        return failure("budget", None)
      }
      if status == "impossible" {
        continue
      }
      let updated = current.paths.copy()
      updated[robot] = path
      let child = summarize(board, jobs, updated)
      queue.push((-child.duration, -child.conflicts.length(), -tree.length()))
      tree.push({ plan: child, parent: index, robot, })
    }
  }
  failure("impossible", None)
}
