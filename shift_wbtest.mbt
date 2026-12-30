///|
// Reconstruct ownership from the public event log. A stopped car can give
// up a reservation, but a parcel that is on board must stay with that car.
fn check_shift_log(
  shift : ShiftResult,
  orders : Array[Order],
  stop : Outage,
) -> Unit raise Error {
  let owners : Array[Int32?] = Array::make(orders.length(), None)
  let loaded = Array::make(orders.length(), false)
  let delivered = Array::make(orders.length(), false)
  let mut last_tick = 0
  for event in shift.events {
    let { tick, robot, kind, order, } = event
    assert_true(tick >= last_tick && tick <= shift.duration)
    last_tick = tick
    if robot == stop.robot && tick >= stop.start && tick < stop.end {
      assert_true(kind == "stop" || kind == "requeue")
    }
    guard order is Some(id) else { continue }
    let cell = shift.paths[robot][tick]
    let job = orders[id]
    assert_true(tick >= job.release && !delivered[id])
    match kind {
      "assign" => {
        assert_eq(owners[id], None)
        assert_false(owners.contains(Some(robot)))
        owners[id] = Some(robot)
      }
      "requeue" => {
        assert_eq(owners[id], Some(robot))
        assert_false(loaded[id])
        owners[id] = None
      }
      "pickup" => {
        assert_eq(owners[id], Some(robot))
        assert_false(loaded[id])
        assert_eq(cell, job.pickup)
        loaded[id] = true
      }
      "delivery" => {
        assert_eq(owners[id], Some(robot))
        assert_true(loaded[id])
        assert_eq(cell, job.delivery)
        delivered[id] = true
        owners[id] = None
      }
      "stop" | "resume" | "blocked" => assert_eq(owners[id], Some(robot))
      _ => fail("Unexpected order event: \{kind}")
    }
  }
  assert_true(delivered.all(done => done))
  assert_eq(shift.completed, orders.length())
}

///|
test "outages at assignment, pickup and delivery preserve cargo and safe movement" {
  let starts = [0, 11]
  let orders : Array[Order] = [
    { release: 0, pickup: 1, delivery: 7, priority: 1, },
    { release: 0, pickup: 10, delivery: 4, priority: 1, },
    { release: 2, pickup: 3, delivery: 8, priority: 5, },
    { release: 5, pickup: 9, delivery: 2, priority: 1, },
  ]
  for robot in 0..<2 {
    for start in 0..<8 {
      for length in [1, 4, 10] {
        let stop : Outage = { robot, start, end: start + length, }
        let shift = run_shift(4, 3, [], starts, orders, horizon=80, outage=stop)
        assert_eq(shift.status, "ok")
        check_shift_log(shift, orders, stop)
        for i, path in shift.paths {
          assert_eq(path.length(), shift.duration + 1)
          assert_eq(path[0], starts[i])
          for tick in 1..<=shift.duration {
            let prev = path[tick - 1]
            let cell = path[tick]
            assert_true(cell >= 0 && cell < 12)
            let dx = (cell % 4 - prev % 4).abs()
            let dy = (cell / 4 - prev / 4).abs()
            assert_true(dx + dy <= 1)
            if i == robot && tick > start && tick <= stop.end {
              assert_eq(cell, prev)
            }
            let other = shift.paths[1 - i]
            assert_false(cell == other[tick])
            assert_false(cell == other[tick - 1] && prev == other[tick])
          }
        }
      }
    }
  }
}
