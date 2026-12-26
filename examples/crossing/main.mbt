///|
fn main {
  let walls = [0, 1, 3, 4, 5, 6, 8, 9, 15, 16, 18, 19, 20, 21, 23, 24]
  let jobs : Array[@dispatch.Job] = [
    { start: 10, goal: 14, },
    { start: 2, goal: 22, },
  ]
  for mode in [@dispatch.Independent, @dispatch.Reserved] {
    let result = @dispatch.plan(5, 5, walls, jobs, mode)
    println(@json.ToJson::to_json(result).stringify())
    if result.status == "ok" || result.status == "collision" {
      let checked = @dispatch.audit(5, 5, walls, jobs, result.paths)
      guard checked is Some(conflicts) else { abort("Malformed paths") }
      println("Verified collisions: \{conflicts.length()}")
    }
  }
}
