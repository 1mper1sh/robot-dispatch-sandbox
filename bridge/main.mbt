///|
/// JSON isolates the rendering layer from MoonBit's internal runtime layout.
#derive(FromJson)
priv struct Request {
  width : Int32
  height : Int32
  walls : Array[Int32]
  starts : Array[Int32]
  goals : Array[Int32]
  mode : String
  order : Int32?
  orders : Array[@dispatch.Order]?
  outage : @dispatch.Outage?
  horizon : Int32?
  yield_idle : Bool?
  budget : Int32?
  safe_intervals : Bool?
}

///|
#export_name("solve")
pub fn solve(input : String) -> String {
  let invalid = "{\"status\":\"invalid\"}"
  let request : Request = @json.from_json(@json.parse(input)) catch {
    _ => return invalid
  }
  if request.mode == "shift" {
    guard request.orders is Some(orders) && request.horizon is Some(horizon) else {
      return invalid
    }
    let result = @dispatch.run_shift(
      request.width,
      request.height,
      request.walls,
      request.starts,
      orders,
      horizon~,
      outage?=request.outage,
      yield_idle=request.yield_idle.unwrap_or(true),
      budget=request.budget.unwrap_or(50000),
    )
    return @json.ToJson::to_json(result).stringify()
  }
  if request.starts.length() != request.goals.length() {
    return invalid
  }
  let jobs : Array[@dispatch.Job] = []
  for i, start in request.starts {
    jobs.push({ start, goal: request.goals[i], })
  }
  if request.mode == "dispatch" {
    let result = @dispatch.dispatch_next(
      request.width,
      request.height,
      request.walls,
      jobs,
      order?=request.order,
    )
    return @json.ToJson::to_json(result).stringify()
  }
  if request.mode == "adaptive" {
    let result = @dispatch.plan_adaptive(
      request.width,
      request.height,
      request.walls,
      jobs,
      budget=request.budget.unwrap_or(50000),
      safe_intervals=request.safe_intervals.unwrap_or(true),
    )
    return @json.ToJson::to_json(result).stringify()
  }
  let mode : @dispatch.Mode = match request.mode {
    "independent" => Independent
    "reserved" => Reserved
    "joint" => Joint
    "cbs" => Cbs
    _ => return invalid
  }
  let trace = []
  let plan = @dispatch.plan(
    request.width,
    request.height,
    request.walls,
    jobs,
    mode,
    budget=request.budget.unwrap_or(50000),
    trace~,
  )
  let output = @json.ToJson::to_json(plan)
  if !trace.is_empty() && output is Object(fields) {
    fields["revisions"] = @json.ToJson::to_json(trace)
  }
  output.stringify()
}
