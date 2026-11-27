# Brief — diff-speed-01-run-20261126

Competition: "Diff two texts faster, 27 November 2026" (program/v1, $100 total,
$10 each for places 1–10). Entries close Sat 2026-11-29 13:07 WIB; final phase
draws the scored set from drand round 34376552. A reward needs beating the
house baseline (makefun-diff 1.0.0) at 95% confidence in the final CPU-time
heat. Two other submissions so far: one "passed" at 2,800,000 µs (slower than
the baseline), one still verifying.

## Entry shape

- `solve.js` — dependency-free ES module. `run({ old, new })` returns
  makefun-diff 1.0.0's patch as one JSON string, exactly.
- `main.ts` — the house driver, kept as shipped (reads /input/cases.json,
  answers each case alone with run, writes /output/answers.json), including
  `--no-incremental-marking`.

## The algorithm (my own code, written from the spec + the baseline's header)

- Tokenize lines (cut after every `\n`; a last line with no `\n` is a line
  too) and intern them to integer ids via two Maps (one for `\n`-lines, one
  for the bare last line), so line equality is one integer compare.
- Trim the common prefix, then the common suffix, of the id arrays.
- Myers greedy search on the middle slices with Int32Array V arrays and a
  flat per-d trace for exact backtracking. It reproduces makefun-diff's
  rule exactly: on each diagonal the path reaching furthest into the old
  text wins, a deletion wins a tie with an insertion, no step moves past
  either text's end, no edge diagonal is pruned, and every run of equal
  lines is followed as far as it goes. The guards are translated from the
  reference's last-consumed-index form (deletion allowed while the d-1
  count is below N; insertion while its landing new count is at most M).
- Render the patch exactly as the reference: header line, hunks with 3 kept
  lines of context, change runs listing deletions before insertions, runs at
  most 6 kept lines apart sharing a hunk, `%` after a line with no newline.

## Verification

- Fuzz vs the reference `diffPatch`: 3,527 small cases (edges, random,
  CRLF, mutated) + 40 large cases (1,500–3,000 lines, 150–400 edits) —
  0 mismatches. Two real bugs found and fixed by the fuzz (guard
  translation; flat-trace wrap-around at the backtrack edges).
- Practice set: all 4 answers identical to the kit's expected.json.
- Speed (local, node 24, in-process, warm): ~400 ms for the 4-case set vs
  ~1,220 ms for the house baseline — about 3x faster. The other entry on
  the board is slower than the baseline.
- Determinism: 2× runs byte-identical; /tmp-cwd test exit 0; grader-style
  2× as uid 65534 byte-identical (run before submitting).
- Repo size is a few KB (limit 1 MiB).

## v2 (this commit)

- Why: v1 ranked 427/1,064 at first, then drifted to 940/2,001 as the field
  doubled — outside the top-1,000 buffer (800). Same entry shape, faster
  Myers.
- Profiling the practice set (warm, node 24): tokenize ~25–35 ms/case,
  Myers ~180–230 ms/case, render ~4–14 ms — the search is the hot path
  (~7.2M diagonal visits per case, ~30 ns each; the snakes are only ~28k
  steps). So v2 attacks the search loop only.
- What changed in solve.js (fresh code, same rule): the V arrays and the
  flat trace are gone — one Int32Array row per edit count d (row d holds
  d+1 entries, diagonal k at column (k+d)/2), each step reads its two
  predecessors from row d-1, so there is no base arithmetic and no array
  growth; the two edge diagonals are handled outside the interior loop;
  the interior is unrolled two diagonals at a time. The backtrack replays
  the same choice (deletion wins ties, no step past either text's end)
  from the rows to recover the exact script. Tokenize and render are the
  v1 code, unchanged.
- Rejected (measured or proven, not guessed): a hash-based tokenizer
  (893 ms vs 642 ms — V8's native split + string Map is faster than a
  charCodeAt hash loop); a flat backing store with subarray row views
  (610 ms vs 509 ms search — views cost more than independent rows);
  bit-parallel Myers (tie-break equivalence to the greedy's deletion-wins
  rule unproven, BigInt ops not obviously faster than ~19 ns/visit);
  bidirectional / linear-space Myers (the meeting point may pick a
  different shortest script); patience/anchor reduction (a line unique in
  both texts need not be kept by the greedy's script).
- Verification: fuzz vs the reference `diffPatch` — 5,962 cases per seed
  (edges, small random, tiny-alphabet tie-heavy, large 1,500–3,000 lines,
  reversal/rotation), two seeds, plus 6 full practice-scale cases
  (20k–30k lines, 3,000–4,000 edits) — 0 mismatches, and v2's output
  equals v1's on every case. Practice set: all 4 answers identical to the
  kit's expected.json, identical to v1.
- Speed (local, node 24, `--no-incremental-marking`, in-process, warm,
  best of 5): v1 989 ms vs v2 660 ms for the 4-case practice set — about
  33% faster (search-only best: 509 ms vs 799 ms, ~36% faster).
- `main.ts` (the house driver) is unchanged.
