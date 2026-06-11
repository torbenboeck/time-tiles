// T-005 n-puzzle move-engine tests: state shape, tap moves, row/column
// multi-slide, keyboard-direction moves, solved detection. Coverage contract
// (tasks.md): ALL move cases on every campaign grid 3×3..6×6 — so the core
// suites iterate exhaustively over (grid size × blank position × tap cell)
// and compare against an independent reference implementation, with a few
// literal hand-pinned boards so the oracle itself is cross-checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine } from './helpers.mjs';

const {
  GRID_SIZES, solvedBoard, createRng, rngInt,
  gridSizeOf, blankIndex, isSolved, canSlide, slideTap, slideDir, blankNeighbors
} = extractEngine();

// A valid (not necessarily solvable — moves don't care) permutation with the
// blank parked at cell p: start solved, swap the blank with whatever sits at p.
function boardWithBlankAt(n, p) {
  const cells = solvedBoard(n);
  const b = cells.length - 1;
  cells[b] = cells[p];
  cells[p] = b;
  return cells;
}

// Independent oracle for the spec/01 tap rule: repeated single-cell swaps of
// the blank toward the tapped cell. Deliberately written swap-by-swap (the
// "sequence of adjacent moves" reading) so it derives the same outcome as the
// engine's block-shift by a different construction.
function refSlide(cells, idx) {
  const n = Math.round(Math.sqrt(cells.length));
  let b = cells.indexOf(cells.length - 1);
  const sameRow = Math.floor(idx / n) === Math.floor(b / n);
  const sameCol = idx % n === b % n;
  if (idx === b || (!sameRow && !sameCol)) return null;
  const step = sameRow ? Math.sign(idx - b) : Math.sign(idx - b) * n;
  const next = cells.slice();
  let moves = 0;
  while (b !== idx) {
    next[b] = next[b + step];
    next[b + step] = cells.length - 1;
    b += step;
    moves++;
  }
  return { cells: next, moves };
}

function isPermutation(cells) {
  return new Set(cells).size === cells.length &&
    cells.every((v) => Number.isInteger(v) && v >= 0 && v < cells.length);
}

// --- state shape ------------------------------------------------------------------

test('gridSizeOf recovers n for every campaign grid and rejects corrupt lengths', () => {
  assert.deepEqual(GRID_SIZES, [3, 4, 5, 6]);
  for (const n of GRID_SIZES) assert.equal(gridSizeOf(solvedBoard(n)), n);
  for (const len of [0, 1, 3, 8, 15, 24, 35]) { // n²−1 lengths catch off-by-one states
    assert.throws(() => gridSizeOf(new Array(len).fill(0)), /not a square board/);
  }
});

test('blankIndex finds the blank anywhere and throws when it is missing', () => {
  for (const n of GRID_SIZES) {
    assert.equal(blankIndex(solvedBoard(n)), n * n - 1);
    for (let p = 0; p < n * n; p++) {
      assert.equal(blankIndex(boardWithBlankAt(n, p)), p);
    }
  }
  // Length 4 ⇒ blank id 3; a duplicated tile in its place must throw.
  assert.throws(() => blankIndex([0, 1, 2, 2]), /blank tile missing/);
});

// --- solved detection ---------------------------------------------------------------

test('isSolved: true only for the identity permutation, on every grid', () => {
  for (const n of GRID_SIZES) {
    const solved = solvedBoard(n);
    assert.equal(isSolved(solved), true, `${n}×${n} solved board`);
    // Any single transposition breaks it — exhaustive over all pairs.
    for (let i = 0; i < solved.length; i++) {
      for (let j = i + 1; j < solved.length; j++) {
        const s = solved.slice();
        const t = s[i]; s[i] = s[j]; s[j] = t;
        assert.equal(isSolved(s), false, `${n}×${n} swap(${i},${j})`);
      }
    }
  }
});

test('isSolved flips back to true when the last tile slides home', () => {
  for (const n of GRID_SIZES) {
    const one = slideTap(solvedBoard(n), n * n - 2); // slide last tile out
    assert.equal(isSolved(one.cells), false);
    const back = slideTap(one.cells, n * n - 1); // and home again
    assert.equal(isSolved(back.cells), true);
  }
});

// --- tap legality -------------------------------------------------------------------

test('canSlide: exactly the blank row/column (minus the blank), all grids, all blanks', () => {
  for (const n of GRID_SIZES) {
    for (let p = 0; p < n * n; p++) {
      const cells = boardWithBlankAt(n, p);
      let legal = 0;
      for (let idx = 0; idx < n * n; idx++) {
        const expected = idx !== p &&
          (Math.floor(idx / n) === Math.floor(p / n) || idx % n === p % n);
        assert.equal(canSlide(cells, idx), expected, `${n}×${n} blank@${p} tap@${idx}`);
        if (expected) legal++;
      }
      assert.equal(legal, 2 * (n - 1), `${n}×${n} blank@${p}: row+col tap count`);
    }
  }
});

test('canSlide rejects out-of-range and non-integer indices', () => {
  const cells = solvedBoard(4);
  for (const idx of [-1, 16, 1.5, NaN, Infinity]) {
    assert.equal(canSlide(cells, idx), false, `idx ${idx}`);
  }
});

// --- tap moves: exhaustive over grid × blank × tap ----------------------------------

test('slideTap matches the adjacent-swap oracle for every (grid, blank, tap) case', () => {
  for (const n of GRID_SIZES) {
    for (let p = 0; p < n * n; p++) {
      const cells = boardWithBlankAt(n, p);
      const frozen = cells.slice();
      for (let idx = 0; idx < n * n; idx++) {
        const got = slideTap(cells, idx);
        const want = refSlide(cells, idx);
        assert.deepEqual(got, want, `${n}×${n} blank@${p} tap@${idx}`);
        assert.deepEqual(cells, frozen, 'input must not be mutated');
        if (got === null) continue;
        // Properties the oracle and engine could only violate together:
        assert.ok(isPermutation(got.cells), 'result is a permutation');
        assert.equal(blankIndex(got.cells), idx, 'blank lands on the tapped cell');
        assert.equal(got.cells[p], cells[p + Math.sign(idx - p) *
          (Math.floor(idx / n) === Math.floor(p / n) ? 1 : n)],
          'old blank cell receives its neighbour toward the tap');
        const dist = Math.floor(idx / n) === Math.floor(p / n)
          ? Math.abs(idx - p) : Math.abs(idx - p) / n;
        assert.equal(got.moves, dist, 'multi-slide counts one move per shifted tile');
      }
    }
  }
});

test('slideTap pinned literals (3×3 solved board, blank bottom-right)', () => {
  const solved = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  // Adjacent tap (distance 1): plain swap.
  assert.deepEqual(slideTap(solved, 7), { cells: [0, 1, 2, 3, 4, 5, 6, 8, 7], moves: 1 });
  // Row multi-slide: tiles 6,7 both shift right, 2 moves.
  assert.deepEqual(slideTap(solved, 6), { cells: [0, 1, 2, 3, 4, 5, 8, 6, 7], moves: 2 });
  // Column multi-slide: tiles 2,5 both shift down, 2 moves.
  assert.deepEqual(slideTap(solved, 2), { cells: [0, 1, 8, 3, 4, 2, 6, 7, 5], moves: 2 });
  // Diagonal and blank-self taps are illegal.
  assert.equal(slideTap(solved, 4), null);
  assert.equal(slideTap(solved, 8), null);
});

test('slideTap full-length multi-slide shifts a whole row/column on every grid', () => {
  for (const n of GRID_SIZES) {
    const solved = solvedBoard(n);
    const r = slideTap(solved, n * (n - 1)); // leftmost cell of the blank's row
    assert.equal(r.moves, n - 1);
    const expected = solved.slice();
    expected[n * n - 1] = solved[n * n - 2];
    for (let c = n * (n - 1) + 1; c < n * n - 1; c++) expected[c] = solved[c - 1];
    expected[n * (n - 1)] = n * n - 1;
    assert.deepEqual(r.cells, expected, `${n}×${n} full row slide`);

    const c0 = slideTap(solved, n - 1); // topmost cell of the blank's column
    assert.equal(c0.moves, n - 1, `${n}×${n} full column slide`);
    assert.equal(blankIndex(c0.cells), n - 1);
  }
});

// --- keyboard-direction moves --------------------------------------------------------

test('slideDir convention pinned: the tile moves in the pressed direction', () => {
  // 3×3, blank at center: [0,1,2,3,8,5,6,7,4].
  const center = boardWithBlankAt(3, 4);
  // Up moves the tile BELOW the blank (cell 7) up into it.
  assert.deepEqual(slideDir(center, 'up'), { cells: [0, 1, 2, 3, 7, 5, 6, 8, 4], moves: 1 });
  // Down moves the tile above (cell 1) down.
  assert.deepEqual(slideDir(center, 'down'), { cells: [0, 8, 2, 3, 1, 5, 6, 7, 4], moves: 1 });
  // Left moves the tile right of the blank (cell 5) left.
  assert.deepEqual(slideDir(center, 'left'), { cells: [0, 1, 2, 3, 5, 8, 6, 7, 4], moves: 1 });
  // Right moves the tile left of the blank (cell 3) right.
  assert.deepEqual(slideDir(center, 'right'), { cells: [0, 1, 2, 8, 3, 5, 6, 7, 4], moves: 1 });
});

test('slideDir: every (grid, blank, dir) case — legal iff the source cell exists', () => {
  const offs = { up: [1, 0], down: [-1, 0], left: [0, 1], right: [0, -1] };
  for (const n of GRID_SIZES) {
    for (let p = 0; p < n * n; p++) {
      const cells = boardWithBlankAt(n, p);
      const frozen = cells.slice();
      for (const dir of Object.keys(offs)) {
        const row = Math.floor(p / n) + offs[dir][0];
        const col = (p % n) + offs[dir][1];
        const got = slideDir(cells, dir);
        assert.deepEqual(cells, frozen, 'input must not be mutated');
        if (row < 0 || row >= n || col < 0 || col >= n) {
          assert.equal(got, null, `${n}×${n} blank@${p} ${dir}: blank on that edge`);
        } else {
          assert.deepEqual(got, slideTap(cells, row * n + col),
            `${n}×${n} blank@${p} ${dir}`);
          assert.equal(got.moves, 1, 'direction moves are always single-step');
        }
      }
    }
  }
});

test('slideDir throws on unknown directions', () => {
  assert.throws(() => slideDir(solvedBoard(3), 'north'), /unknown direction/);
  assert.throws(() => slideDir(solvedBoard(3), ''), /unknown direction/);
});

// --- blank neighbourhood (the T-006 random-walk contract) ----------------------------

test('blankNeighbors: correct cells in a fixed order for every blank position', () => {
  for (const n of GRID_SIZES) {
    for (let p = 0; p < n * n; p++) {
      const got = blankNeighbors(boardWithBlankAt(n, p));
      const row = Math.floor(p / n);
      const col = p % n;
      const want = [];
      if (row > 0) want.push(p - n);
      if (row < n - 1) want.push(p + n);
      if (col > 0) want.push(p - 1);
      if (col < n - 1) want.push(p + 1);
      assert.deepEqual(got, want, `${n}×${n} blank@${p}`);
      const onEdge = (row === 0) + (row === n - 1) + (col === 0) + (col === n - 1);
      assert.equal(got.length, 4 - onEdge, `${n}×${n} blank@${p}: corner 2 / edge 3 / inner 4`);
      for (const q of got) assert.equal(slideTap(boardWithBlankAt(n, p), q).moves, 1);
    }
  }
});

// --- composition: seeded walk + reverse replay ----------------------------------------

test('a seeded random walk replayed in reverse returns to solved (all grids)', () => {
  for (const n of GRID_SIZES) {
    for (let seed = 1; seed <= 10; seed++) {
      const rng = createRng(seed * 1000 + n);
      let cells = solvedBoard(n);
      const trail = []; // blank position before each move = the undo tap target
      for (let i = 0; i < 200; i++) {
        const opts = blankNeighbors(cells);
        trail.push(blankIndex(cells));
        cells = slideTap(cells, opts[rngInt(rng, opts.length)]).cells;
        assert.ok(isPermutation(cells), 'walk preserves the permutation');
      }
      for (let i = trail.length - 1; i >= 0; i--) {
        cells = slideTap(cells, trail[i]).cells;
      }
      assert.equal(isSolved(cells), true, `${n}×${n} seed ${seed}: undo walk re-solves`);
    }
  }
});
