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
