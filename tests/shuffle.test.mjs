// T-006 solvability + shuffler tests. The solvability invariant is
// release-blocking (CLAUDE.md), so it gets ground truth, not just properties:
// the parity checker is verified against exhaustive BFS reachability on 2×2
// and 3×3 (every one of the 24 / 362880 permutations classified), against an
// independently-constructed parity oracle on the bigger grids, and the
// generator is asserted solvable across 1000 seeds per grid size at both ends
// of the campaign's shuffle-depth band (the tasks.md acceptance line).
// Verification criterion #5 runs this file as the release-blocking solvability
// gate (DEC-012).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractEngine } from './helpers.mjs';

const {
  GRID_SIZES, solvedBoard, hashSeed, createRng, rngInt, seededShuffle,
  blankIndex, isSolved, canSlide, slideTap, blankNeighbors,
  countInversions, isSolvable, solveEstimate, SHUFFLE_CONFIG, shuffleBoard
} = extractEngine();

function isPermutation(cells) {
  return new Set(cells).size === cells.length &&
    cells.every((v) => Number.isInteger(v) && v >= 0 && v < cells.length);
}

// Independent solvability oracle, deliberately a different construction from
// the engine's inversion-count formula: every legal move transposes the blank
// with one tile (flipping the permutation's sign) and changes the blank's
// taxicab distance from its home corner by exactly 1 — so "sign parity ===
// distance parity" is move-invariant, and the solved state satisfies it. Every
// reachable state therefore satisfies it; the exhaustive 2×2/3×3 tests below
// confirm the converse direction against raw BFS.
function oracleSolvable(cells) {
  const n = Math.round(Math.sqrt(cells.length));
  const seen = new Array(cells.length).fill(false);
  let transpositions = 0;
  for (let i = 0; i < cells.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = cells[j]) { seen[j] = true; len++; }
    transpositions += len - 1;
  }
  const b = cells.indexOf(cells.length - 1);
  const dist = (n - 1 - Math.floor(b / n)) + (n - 1 - (b % n));
  return transpositions % 2 === dist % 2;
}

// All states reachable from solved by single-tile moves, with their BFS depth
// (= the true optimal move count, used to check solveEstimate's admissibility).
function bfsDepths(n) {
  const key = (c) => String.fromCharCode.apply(null, c);
  const start = solvedBoard(n);
  const depths = new Map([[key(start), 0]]);
  let frontier = [start];
  let d = 0;
  while (frontier.length > 0) {
    d++;
    const next = [];
    for (const cells of frontier) {
      for (const t of blankNeighbors(cells)) {
        const moved = slideTap(cells, t).cells;
        const k = key(moved);
        if (!depths.has(k)) {
          depths.set(k, d);
          next.push(moved);
        }
      }
    }
    frontier = next;
  }
  return depths;
}

const decodeKey = (k) => Array.from(k, (ch) => ch.charCodeAt(0));

// Swapping the contents of two non-blank cells flips permutation parity while
// leaving the blank in place — it maps each solvable state to a distinct
// unsolvable one and vice versa (an involution), so checking every reachable
// state plus its twin covers ALL permutations of the grid.
function unsolvableTwin(cells) {
  const blank = cells.length - 1;
  const twin = cells.slice();
  let i = 0;
  while (twin[i] === blank) i++;
  let j = i + 1;
  while (twin[j] === blank) j++;
  const t = twin[i]; twin[i] = twin[j]; twin[j] = t;
  return twin;
}

function permutations(arr) {
  if (arr.length <= 1) return [arr];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    for (const rest of permutations(arr.slice(0, i).concat(arr.slice(i + 1)))) {
      out.push([arr[i]].concat(rest));
    }
  }
  return out;
}

// --- parity checker ------------------------------------------------------------

test('countInversions pinned values', () => {
  assert.equal(countInversions([0, 1, 2, 3, 4, 5, 6, 7, 8]), 0);
  assert.equal(countInversions([1, 0, 2, 3, 4, 5, 6, 7, 8]), 1);
  // Tiles 0..7 fully reversed = C(8,2) inversions; the blank's position is
  // irrelevant to the count.
  assert.equal(countInversions([7, 6, 5, 4, 3, 2, 1, 0, 8]), 28);
  assert.equal(countInversions([7, 6, 5, 4, 8, 3, 2, 1, 0]), 28);
});

test('isSolvable pinned: solved and 1-tap boards are solvable, classic swapped boards are not', () => {
  for (const n of GRID_SIZES) {
    const solved = solvedBoard(n);
    assert.equal(isSolvable(solved), true, `${n}×${n} solved`);
    // Every legal tap target produces a reachable (= solvable) board.
    for (let idx = 0; idx < n * n; idx++) {
      if (!canSlide(solved, idx)) continue;
      assert.equal(isSolvable(slideTap(solved, idx).cells), true, `${n}×${n} tap@${idx}`);
    }
    // Swapping any two tiles of a solvable board makes it unsolvable —
    // includes Sam Loyd's famous 14-15 swap on 4×4.
    const swapped = solved.slice();
    swapped[0] = 1; swapped[1] = 0;
    assert.equal(isSolvable(swapped), false, `${n}×${n} 0-1 swap`);
  }
  // Sam Loyd's 14-15 board, pinned literally:
  assert.equal(isSolvable([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 13, 15]), false);
});

test('isSolvable rejects non-permutations and corrupt shapes', () => {
  assert.throws(() => isSolvable([0, 0, 2, 3]), /not a permutation/);
  assert.throws(() => isSolvable([0, 1, 2, 9]), /not a permutation/);
  assert.throws(() => isSolvable([0, 1, 2.5, 3]), /not a permutation/);
  assert.throws(() => isSolvable([0, 1, 2]), /not a square board/);
});

test('2×2 exhaustive solvability: isSolvable matches BFS reachability on all 24 permutations', () => {
  const depths = bfsDepths(2);
  assert.equal(depths.size, 12, 'half of 4! states are reachable');
  for (const p of permutations([0, 1, 2, 3])) {
    const reachable = depths.has(String.fromCharCode.apply(null, p));
    assert.equal(isSolvable(p), reachable, `2×2 [${p}]`);
    assert.equal(oracleSolvable(p), reachable, `oracle 2×2 [${p}]`);
  }
});

test('3×3 exhaustive solvability ground truth: all 362880 permutations classified correctly', () => {
  const depths = bfsDepths(3);
  assert.equal(depths.size, 181440, 'exactly 9!/2 states are reachable');
  for (const [k, depth] of depths) {
    const cells = decodeKey(k);
    assert.equal(isSolvable(cells), true);
    // Admissibility: the linear-conflict Manhattan estimate never exceeds the
    // true optimal distance — required for the S/2 reject rule to make sense.
    assert.ok(solveEstimate(cells) <= depth, `estimate>${depth} for [${cells}]`);
    const twin = unsolvableTwin(cells);
    assert.equal(depths.has(String.fromCharCode.apply(null, twin)), false);
    assert.equal(isSolvable(twin), false);
    assert.equal(oracleSolvable(twin), false);
  }
});

test('isSolvable agrees with the independent parity oracle on random permutations, solvable and not (all grids)', () => {
  for (const n of GRID_SIZES) {
    const rng = createRng(hashSeed('t006-oracle-' + n));
    let solvable = 0;
    for (let i = 0; i < 2000; i++) {
      const p = seededShuffle(solvedBoard(n), rng);
      const want = oracleSolvable(p);
      assert.equal(isSolvable(p), want, `${n}×${n} [${p}]`);
      if (want) solvable++;
    }
    // Uniform permutations split ~50/50; both classes must be well represented
    // for the agreement above to mean anything.
    assert.ok(solvable > 800 && solvable < 1200, `${n}×${n}: ${solvable}/2000 solvable`);
  }
});

test('solvability is invariant under legal moves, including multi-slides (all grids)', () => {
  for (const n of GRID_SIZES) {
    const rng = createRng(hashSeed('t006-closure-' + n));
    for (let s = 0; s < 10; s++) {
      let cells = seededShuffle(solvedBoard(n), rng);
      const verdict = isSolvable(cells); // starting class: solvable OR not
      for (let m = 0; m < 60; m++) {
        const legal = [];
        for (let idx = 0; idx < n * n; idx++) {
          if (canSlide(cells, idx)) legal.push(idx);
        }
        cells = slideTap(cells, legal[rngInt(rng, legal.length)]).cells;
        assert.equal(isSolvable(cells), verdict, `${n}×${n} run ${s} move ${m}`);
      }
    }
  }
});

// --- distance estimate -----------------------------------------------------------

test('solveEstimate pinned values', () => {
  for (const n of GRID_SIZES) {
    assert.equal(solveEstimate(solvedBoard(n)), 0, `${n}×${n} solved`);
    // A full-row slide displaces n−1 tiles by one cell each, no conflicts.
    assert.equal(solveEstimate(slideTap(solvedBoard(n), n * (n - 1)).cells), n - 1);
  }
  // One adjacent tap = exactly 1.
  assert.equal(solveEstimate([0, 1, 2, 3, 4, 5, 6, 8, 7]), 1);
  // Top row reversed: Manhattan 2+0+2, plus 2 tiles that must leave the row
  // (LIS of goal columns [2,1,0] is 1) at 2 moves each ⇒ 4 + 4 = 8.
  assert.equal(solveEstimate([2, 1, 0, 3, 4, 5, 6, 7, 8]), 8);
  // Loyd 14-15 swap: Manhattan 2, one leaver in the bottom row ⇒ 2 + 2 = 4.
  assert.equal(solveEstimate([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 13, 15]), 4);
});

// --- shuffler --------------------------------------------------------------------

test('every generated board is solvable: 1000 seeds per grid size at both shuffle-depth band ends', () => {
  for (const n of GRID_SIZES) {
    // spec/02 knob 4: S = round(k·n²), k from 3 to 10 — test both extremes.
    for (const k of [3, 10]) {
      const S = k * n * n;
      const threshold = Math.max(1, Math.min(Math.ceil(S / 2), SHUFFLE_CONFIG.estimateCaps[n]));
      let firstTry = 0;
      for (let seed = 1; seed <= 1000; seed++) {
        const rng = createRng(hashSeed(`t006-${n}-${S}-${seed}`));
        const r = shuffleBoard(n, S, rng);
        const tag = `${n}×${n} S=${S} seed ${seed}`;
        assert.ok(isPermutation(r.cells), `${tag}: permutation`);
        assert.equal(isSolvable(r.cells), true, `${tag}: solvable`);
        assert.equal(oracleSolvable(r.cells), true, `${tag}: oracle solvable`);
        assert.equal(isSolved(r.cells), false, `${tag}: not already solved`);
        assert.equal(r.steps, S, `${tag}: par = walk length`);
        assert.equal(r.estimate, solveEstimate(r.cells), `${tag}: estimate reported`);
        assert.ok(r.attempts >= 1 && r.attempts <= SHUFFLE_CONFIG.maxAttempts, `${tag}: attempts`);
        // Below-threshold boards may only ship via the bounded-attempts fallback.
        assert.ok(r.estimate >= threshold || r.attempts === SHUFFLE_CONFIG.maxAttempts,
          `${tag}: estimate ${r.estimate} < threshold ${threshold}`);
        if (r.attempts === 1) firstTry++;
      }
      // The caps are tuned so rejection is a rare anti-fluke pass, not a grind
      // (DEC-010). Deterministic seeds make this a frozen expectation, not flake.
      assert.ok(firstTry >= 900, `${n}×${n} S=${S}: only ${firstTry}/1000 first-try accepts`);
    }
  }
});

test('shuffleBoard is deterministic: same seed ⇒ same board, and the seeded contract is pinned', () => {
  for (const n of GRID_SIZES) {
    const S = 5 * n * n;
    const a = shuffleBoard(n, S, createRng(hashSeed(`t006-det-${n}`)));
    const b = shuffleBoard(n, S, createRng(hashSeed(`t006-det-${n}`)));
    assert.deepEqual(a, b, `${n}×${n}: identical rng state ⇒ identical result`);
    const c = shuffleBoard(n, S, createRng(hashSeed(`t006-det-${n}-other`)));
    assert.notDeepEqual(a.cells, c.cells, `${n}×${n}: different seed ⇒ different board`);
  }
  // Frozen contract board (3×3, S=27, seed string 'bhq-T006-pin'): any change
  // to rng consumption order, the walk, or the reject rule reshuffles every
  // shipped level — this literal makes such a change loud and deliberate.
  const pin = shuffleBoard(3, 27, createRng(hashSeed('bhq-T006-pin')));
  assert.deepEqual(pin.cells, [0, 7, 1, 2, 4, 8, 3, 6, 5]);
  assert.equal(pin.attempts, 1);
  assert.equal(pin.estimate, 11);
});

test('the walk never undoes its previous move: depth-2 shuffles always leave solved on attempt 1', () => {
  // With the no-undo rule two moves can never cancel, so the very first walk is
  // non-solved and accepted (threshold at steps=2 is 1 ⇒ attempts must be 1).
  // If an undo could slip through, the walk would return to solved with
  // probability ≈1/4–1/3 per seed and need a re-walk; the chance a broken
  // implementation passes all 500×4 seeds is (≈3/4)^2000 ≈ 0.
  for (const n of GRID_SIZES) {
    for (let seed = 1; seed <= 500; seed++) {
      const r = shuffleBoard(n, 2, createRng(hashSeed(`t006-undo-${n}-${seed}`)));
      assert.equal(r.attempts, 1, `${n}×${n} seed ${seed}`);
      assert.equal(isSolved(r.cells), false);
      assert.ok(r.estimate >= 2, 'two non-cancelling moves displace two tiles');
      assert.equal(isSolvable(r.cells), true);
    }
  }
});

test('shuffleBoard minimal depth: a 1-step shuffle is one tap from solved', () => {
  for (const n of GRID_SIZES) {
    const r = shuffleBoard(n, 1, createRng(hashSeed(`t006-one-${n}`)));
    assert.equal(r.estimate, 1);
    assert.equal(r.attempts, 1);
    assert.equal(isSolved(r.cells), false);
    assert.equal(isSolvable(r.cells), true);
    // Undoing the single move (tap the blank's old home, bottom-right) re-solves.
    assert.equal(isSolved(slideTap(r.cells, n * n - 1).cells), true);
  }
});

test('shuffleBoard validates grid size and step count', () => {
  const rng = createRng(1);
  for (const n of [2, 7, 0, -3, 3.5]) {
    assert.throws(() => shuffleBoard(n, 10, rng), /unsupported grid size/, `n=${n}`);
  }
  for (const steps of [0, -1, 1.5, NaN, '27']) {
    assert.throws(() => shuffleBoard(3, steps, rng), /positive integer/, `steps=${steps}`);
  }
});
