///|
/// A row-major grid. Cell x + y * width, with origin at the top left.
priv struct Board {
  width : Int32
  free : Array[Bool]
}

///|
/// Each robot stays at its destination after arrival.
#derive(Eq, ToJson)
pub(all) struct Job {
  start : Int32
  goal : Int32
}

///|
/// Reject malformed boards before converting cell numbers into array offsets.
fn make_board(width : Int32, height : Int32, walls : Array[Int32]) -> Board? {
  if width <= 0 || height <= 0 || width > 256 || height > 256 {
    return None
  }
  let free = Array::make(width * height, true)
  for cell in walls {
    if cell < 0 || cell >= free.length() {
      return None
    }
    free[cell] = false
  }
  Some({ width, free, })
}

///|
fn Board::open(self : Board, cell : Int32) -> Bool {
  cell >= 0 && cell < self.free.length() && self.free[cell]
}

///|
fn Board::distance(self : Board, a : Int32, b : Int32) -> Int32 {
  (a % self.width - b % self.width).abs() +
  (a / self.width - b / self.width).abs()
}

///|
/// Stable order makes ties reproducible across targets.
fn Board::moves(self : Board, cell : Int32) -> Array[Int32] {
  let out = []
  let x = cell % self.width
  if x > 0 && self.free[cell - 1] {
    out.push(cell - 1)
  }
  if x + 1 < self.width && self.free[cell + 1] {
    out.push(cell + 1)
  }
  if cell >= self.width && self.free[cell - self.width] {
    out.push(cell - self.width)
  }
  if cell + self.width < self.free.length() && self.free[cell + self.width] {
    out.push(cell + self.width)
  }
  out.push(cell)
  out
}

///|
test "row boundaries, walls and waits" {
  let board = make_board(3, 2, [1]).unwrap()
  assert_eq(board.moves(2), [5, 2])
  assert_eq(board.distance(2, 3), 3)
  assert_false(board.open(-1))
  assert_false(board.open(6))
  assert_true(make_board(2, 2, [4]) is None)
  assert_true(make_board(0, 2, []) is None)
}
