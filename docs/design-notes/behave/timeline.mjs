// BEHAVE plan: hours from the owner's yes. node timeline.mjs
// MEASURED (READ.md 2.5, the two LOG.md): a batch takes 14 / 19 / 26 h from join to merge;
// 8 batches in 42 h = one place in the queue each 5.25 h; two acts with their contract 62 min, of it
// 8 to 10 min an act on PostgreSQL; the independent read 36 min.
// ASSUMED (marked A): hours of writing per packet; a red run = already in the 14/19/26.
const MERGE = [14, 19, 26], SLOT = 42 / 8;
const F = Number(process.argv[2] ?? 1), OURS = Number(process.argv[3] ?? 1 / 3); // writing times F; our share of the queue
// TOLD on 30 December by the session that runs the main program: one small batch of ours between two of theirs;
// about 30 accepted pieces go first, one after another. How many batches that is: ASSUMED 6 / 9 / 12.
const FRONT = (process.argv[4] ?? '6,9,12').split(',').map(Number), THEIRS = new Set(['BOOKS1', 'CURR', 'BOOKS2']);
// name: [what, waits for, writing hours best/middle/slow (A), acts or kinds in it]
const P = {
  FAULTS:  ['faults of today: a program that empties a must or never ends', [], [1, 2, 4]],
  WORD:    ['one contract, all musts of the read cured', [], [3, 6, 12]],
  BOOKS1:  ['BOOKS-PARTS-1 (branch exists), behind the pieces in front of it', [], FRONT.map((n) => (n * SLOT) / (1 - OURS))],
  CURR:    ['CURRENCY-1 (branch exists)', ['BOOKS1'], [0, 2, 6]],
  COMP2:   ['COMPANY-2, ADOPT-1, BOOKS-WORDS-1', ['CURR'], [3, 6, 12]],
  BOOKS2:  ['BOOKS-START-1 (branch exists)', ['COMP2'], [0, 2, 6]],
  PARTS1:  ['PARTS-1: boxes and choices belong to a part', ['BOOKS2'], [3, 6, 12]],
  PARTS2:  ['PARTS-2 and STOCK-ADD-1: an answer per company', ['PARTS1'], [3, 6, 12]],
  CHANGE:  ['whatever can be added can be changed and taken off', ['WORD', 'CURR'], [3, 6, 12]],
  GATE:    ['the check in Customize, warning only', ['WORD', 'CURR'], [2, 4, 8]],
  RING:    ['the ring around own code, and going on without it', ['WORD', 'CURR'], [2, 4, 8]],
  STAR:    ['forms drawn from the contract: every must marked', ['WORD', 'BOOKS2'], [2, 4, 8]],
  PEOPLE:  ['the check when people or rights change', ['WORD', 'BOOKS2'], [2, 4, 8]],
  KIND1:   ['kinds of block, easy ones and one of each hard group', ['WORD'], [3, 5, 9]],
  KIND2:   ['kinds of block, the rest', ['KIND1'], [3, 5, 9]],
  CURE:    ['the cure, always asking', ['GATE', 'CHANGE'], [2, 4, 8]],
  SAY1:    ['5 engines nobody holds say what they need, as they are: 5 acts, one an engine', ['WORD'], [2, 4, 8]],
  SAY2:    ['the same 5 engines: the other 43 acts', ['SAY1'], [4, 7, 14]],
  SAY3:    ['stock, ledger, open papers: 48 acts', ['SAY1', 'CURR'], [4, 7, 14]],
  PICK1:   ['choices open: stock, bookings, billing', ['SAY2', 'SAY3', 'PARTS2', 'STAR'], [3, 6, 12]],
  PICK2:   ['choices open: the other engines', ['PICK1'], [3, 6, 12]],
  STOP:    ['a fault stops an approval; small cures go in alone', ['PICK2', 'KIND2', 'CURE', 'PEOPLE', 'RING'], [1, 3, 6]],
};
const names = Object.keys(P), out = {};
for (const c of [0, 1, 2]) {
  const end = {}, via = {}; let slots = [];
  const todo = new Set(names);
  while (todo.size) {
    const ready = [...todo].filter((n) => P[n][1].every((d) => d in end))
      .map((n) => ({ n, code: Math.max(0, ...P[n][1].map((d) => end[d])) + P[n][2][c] * (n === 'BOOKS1' ? 1 : F) })).sort((a, b) => a.code - b.code);
    const { n, code } = ready[0];
    let t = code + MERGE[c];
    // a place in the queue: ours are SLOT / OURS apart
    const gap = SLOT / OURS;
    for (let moved = true; moved; ) { moved = false; for (const s of THEIRS.has(n) ? [] : slots) if (Math.abs(s - t) < gap - 1e-9) { t = s + gap; moved = true; } }
    if (!THEIRS.has(n)) slots.push(t); end[n] = t; via[n] = P[n][1].reduce((a, d) => (a === null || end[d] > end[a] ? d : a), null); todo.delete(n);
  }
  const last = names.reduce((a, n) => (end[n] > end[a] ? n : a)); const path = []; for (let n = last; n; n = via[n]) path.unshift(n);
  out[c] = { end, path };
}
const d = (h) => (h / 24).toFixed(1).padStart(5);
console.log('days after the yes   best middle slow   packet');
for (const n of names.sort((a, b) => out[1].end[a] - out[1].end[b])) console.log(n.padEnd(20), d(out[0].end[n]), d(out[1].end[n]), d(out[2].end[n]), ' ', P[n][0]);
console.log('longest chain (middle):', out[1].path.join(' > '));
console.log('packets:', names.length);
