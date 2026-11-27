// Fast drop-in for makefun-diff 1.0.0 (make.fun's own line diff), v2.
//
// Returns exactly makefun-diff's patch of { old, new } as one JSON string.
// The rule, from the competition's description and the house baseline's header:
// lines are cut after every "\n" (a last line with no "\n" is a line too; two
// lines are equal only when the same code units, newline or its absence
// included); the common prefix of lines is kept, then the common suffix of
// the lines left; between them Myers's greedy search from the first lines,
// which keeps on each diagonal the path reaching furthest into the old text
// and, when a deletion and an insertion reach the same point, the deletion's,
// never moves past either text's end, prunes no edge diagonal, and follows
// every run of lines equal in both as far as it goes; the first path to reach
// both ends is the script. The patch: a header line, then hunks of at most 3
// kept lines of context, change runs listing deletions before insertions,
// two runs at most 6 kept lines apart sharing a hunk, a line with no newline
// written with one and followed by a "%" line.
//
// Speed, v2: lines are interned to integer ids (one Map lookup per line,
// integer compares in the hot loop); the search keeps one Int32Array row per
// edit count (no separate V arrays, no flat trace to grow), the two edge
// diagonals of each step are handled outside the interior loop, and the
// interior is unrolled two diagonals at a time; the backtrack replays the
// same choice (deletion wins ties, no step past either text's end) from the
// rows to recover the exact script. No object is allocated inside the search
// loop.

const FORMAT = "makefun-diff/1";
const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;
const OPS = ["=", "-", "+"];

/**
 * A text's lines as integer ids; identical lines share one id. The lookup
 * keys are the split parts, in two maps (lines ending in "\n" and the one
 * bare last line), so no "\n" is concatenated just to look a line up: the
 * full line string is built only the first time a line is seen.
 */
function tokenizeIds(text, mapN, mapB, idToLine) {
  const parts = text.split("\n");
  const last = parts.length - 1;
  const ids = new Int32Array(last + (parts[last] !== "" ? 1 : 0));
  let w = 0;
  for (let i = 0; i < last; i++) {
    const part = parts[i];
    let id = mapN.get(part);
    if (id === undefined) {
      id = idToLine.length;
      mapN.set(part, id);
      idToLine.push(part + "\n");
    }
    ids[w++] = id;
  }
  if (parts[last] !== "") {
    const part = parts[last];
    let id = mapB.get(part);
    if (id === undefined) {
      id = idToLine.length;
      mapB.set(part, id);
      idToLine.push(part);
    }
    ids[w++] = id;
  }
  return ids;
}

/**
 * The edit-script runs of the middle slices a into b, as [kind, count] in
 * order, by the header's rule. The forward pass stores, for every edit
 * count d, the furthest old-line count reached on each diagonal in its own
 * row (row d holds d+1 entries, diagonal k at column (k+d)/2), and the
 * backtrack replays the same choice to recover the exact script.
 */
function myersRuns(a, b) {
  const N = a.length;
  const M = b.length;
  if (N === 0 && M === 0) return [];
  // rows[d] holds the furthest x on each diagonal after d edits; row 0 is
  // the snake from the first lines on diagonal 0.
  const rows = [new Int32Array(1)];
  let x = 0;
  while (x < N && x < M && a[x] === b[x]) x++;
  rows[0][0] = x;
  let D = 0;
  let done = x >= N && x >= M;
  for (let d = 1; d <= N + M && !done; d++) {
    const prev = rows[d - 1];
    const cur = new Int32Array(d + 1);
    rows[d] = cur;
    // Diagonal k = -d (column 0): insertion only, from diagonal -d+1.
    // The deletion's path does not exist here, and the insertion is
    // allowed while its landing new count is at most M.
    {
      const p2 = prev[0];
      const xi = p2 >= 0 && p2 + d <= M ? p2 : -2;
      if (xi === -2) {
        cur[0] = -1;
      } else {
        let xx = xi;
        let yy = xx + d;
        while (xx < N && yy < M && a[xx] === b[yy]) {
          xx++;
          yy++;
        }
        cur[0] = xx;
        if (xx >= N && yy >= M) {
          D = d;
          done = true;
        }
      }
    }
    if (!done) {
      // Interior diagonals, two at a time: for diagonal k the deletion
      // reaches one old line past the (d-1)-point on k-1 and the insertion
      // the (d-1)-point on k+1, whichever lies further into the old text,
      // the deletion when both reach one point; a step past the end of
      // either text is no candidate. Then the snake follows every run of
      // lines equal in both as far as it goes.
      let i = 1;
      let k = 2 - d;
      for (; i + 1 < d; i += 2, k += 4) {
        {
          const p1 = prev[i - 1];
          const p2 = prev[i];
          const xd = p1 >= 0 && p1 < N ? p1 + 1 : -2;
          const xi = p2 >= 0 && p2 - k <= M ? p2 : -2;
          if (xd === -2 && xi === -2) {
            cur[i] = -1;
          } else {
            let xx = xd >= xi ? xd : xi;
            let yy = xx - k;
            while (xx < N && yy < M && a[xx] === b[yy]) {
              xx++;
              yy++;
            }
            cur[i] = xx;
            if (xx >= N && yy >= M) {
              D = d;
              done = true;
              break;
            }
          }
        }
        if (done) break;
        {
          const k2 = k + 2;
          const i2 = i + 1;
          const p1 = prev[i2 - 1];
          const p2 = prev[i2];
          const xd = p1 >= 0 && p1 < N ? p1 + 1 : -2;
          const xi = p2 >= 0 && p2 - k2 <= M ? p2 : -2;
          if (xd === -2 && xi === -2) {
            cur[i2] = -1;
          } else {
            let xx = xd >= xi ? xd : xi;
            let yy = xx - k2;
            while (xx < N && yy < M && a[xx] === b[yy]) {
              xx++;
              yy++;
            }
            cur[i2] = xx;
            if (xx >= N && yy >= M) {
              D = d;
              done = true;
              break;
            }
          }
        }
      }
      for (; i < d && !done; i++, k += 2) {
        const p1 = prev[i - 1];
        const p2 = prev[i];
        const xd = p1 >= 0 && p1 < N ? p1 + 1 : -2;
        const xi = p2 >= 0 && p2 - k <= M ? p2 : -2;
        if (xd === -2 && xi === -2) {
          cur[i] = -1;
          continue;
        }
        let xx = xd >= xi ? xd : xi;
        let yy = xx - k;
        while (xx < N && yy < M && a[xx] === b[yy]) {
          xx++;
          yy++;
        }
        cur[i] = xx;
        if (xx >= N && yy >= M) {
          D = d;
          done = true;
          break;
        }
      }
    }
    if (!done) {
      // Diagonal k = d (column d): deletion only, from diagonal d-1.
      const p1 = prev[d - 1];
      const xd = p1 >= 0 && p1 < N ? p1 + 1 : -2;
      if (xd === -2) {
        cur[d] = -1;
      } else {
        let xx = xd;
        let yy = xx - d;
        while (xx < N && yy < M && a[xx] === b[yy]) {
          xx++;
          yy++;
        }
        cur[d] = xx;
        if (xx >= N && yy >= M) {
          D = d;
          done = true;
        }
      }
    }
  }
  if (!done) throw new Error("diff: the search ended without reaching both ends");

  // Backtrack from (N, M): at each d the step into diagonal k was the
  // deletion or the insertion by the same rule, the snake before it the
  // kept lines between the step's landing point and the current point.
  const rev = [];
  let cx = N;
  let cy = M;
  for (let d = D; d >= 1; d--) {
    const prev = rows[d - 1];
    const k = cx - cy;
    // The predecessor diagonals k-1 and k+1 live on row d-1, which only
    // holds diagonals -(d-1)..(d-1): at the edges (k = -d or k = d) one of
    // them does not exist, so read -1 (no path) there instead.
    const p1 = k === -d ? -1 : prev[(k + d - 2) >> 1];
    const p2 = k === d ? -1 : prev[(k + d) >> 1];
    const xd = p1 >= 0 && p1 < N ? p1 + 1 : -2;
    const xi = p2 >= 0 && p2 - k <= M ? p2 : -2;
    let del;
    let xEdit;
    let xPrev;
    let kPrev;
    if (xd >= xi) {
      del = true;
      xEdit = xd;
      xPrev = p1;
      kPrev = k - 1;
    } else {
      del = false;
      xEdit = xi;
      xPrev = p2;
      kPrev = k + 1;
    }
    const keep = cx - xEdit;
    if (keep > 0) rev.push([KEEP, keep]);
    rev.push([del ? DELETE : INSERT, 1]);
    cx = xPrev;
    cy = xPrev - kPrev;
  }
  if (cx > 0) rev.push([KEEP, cx]);
  const runs = [];
  for (let i = rev.length - 1; i >= 0; i--) {
    const r = rev[i];
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === r[0]) last[1] += r[1];
    else runs.push([r[0], r[1]]);
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(kind, line) {
  return line.endsWith("\n") ? `${OPS[kind]}${line}` : `${OPS[kind]}${line}\n%\n`;
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== "object" || typeof input.old !== "string" || typeof input.new !== "string") {
    throw new TypeError("makefun-diff: the input is { old, new }, two strings");
  }
  const mapN = new Map();
  const mapB = new Map();
  const idToLine = [];
  const a = tokenizeIds(input.old, mapN, mapB, idToLine);
  const b = tokenizeIds(input.new, mapN, mapB, idToLine);
  const n = a.length;
  const m = b.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  const mid = myersRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix));
  for (const r of mid) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === r[0]) last[1] += r[1];
    else runs.push([r[0], r[1]]);
  }
  if (suffix > 0) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === KEEP) last[1] += suffix;
    else runs.push([KEEP, suffix]);
  }

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r[0] === KEEP) {
      o += r[1];
      p += r[1];
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r[0] === DELETE) {
      c.dels += r[1];
      o += r[1];
      deleted += r[1];
    } else {
      c.ins += r[1];
      p += r[1];
      inserted += r[1];
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, idToLine[a[at]]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, idToLine[a[c.o + i]]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, idToLine[b[c.p + i]]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, idToLine[a[at]]));
  }
  return out.join("");
}
