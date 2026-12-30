// FIT-WHOLE: checks PARTS.json against the sixteen reports, and counts what
// stands in WHOLE.md section C. Plain Node, no packages. Run from anywhere in
// the repository: node docs/design-notes/fit/check-parts.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
const LANES =
  'STOCK COST TRADE OWED BOOKS COMPANIES BOOKING BILLING WORK FLOW RECORDS SCREENS PAPER PEOPLE ASSIST SEEN'.split(
    ' ',
  );
const report = (lane) => {
  const file = `docs/design-notes/fit/${lane}.json`;
  for (const ref of [
    `origin/claude/fit-${lane.toLowerCase()}`,
    `claude/fit-${lane.toLowerCase()}`,
  ])
    try {
      return JSON.parse(git('show', `${ref}:${file}`));
    } catch {
      /* the next place */
    }
  throw new Error(`The report of ${lane} cannot be read: fetch claude/fit-*`);
};
const { main, parts, leaks, doors, packets, screens, walks } = JSON.parse(
  readFileSync(new URL('./PARTS.json', import.meta.url), 'utf8'),
);
const wrong = [];
const need = (ok, words) => ok || wrong.push(words);
const once = (all, what) => {
  const seen = new Set();
  for (const one of all) {
    need(!seen.has(one), `${what} ${one} stands twice`);
    seen.add(one);
  }
  return seen;
};
const byId = (rows) => new Map(rows.map((one) => [one.id, one]));
const branchIs = (branch) => {
  try {
    return git('rev-parse', '--verify', `origin/${branch}^{commit}`).length > 0;
  } catch {
    return false;
  }
};
/** All that one reaches over a list of names; itself only by a circle. */
const reach = (map, id, key) => {
  const seen = new Set();
  const go = (one) => {
    for (const next of map.get(one)?.[key] ?? [])
      if (!seen.has(next)) {
        seen.add(next);
        go(next);
      }
  };
  go(id);
  return seen;
};

// 1. Every part of every lane stands in exactly one `from`.
const reports = new Map(LANES.map((lane) => [lane, report(lane)]));
const theirs = new Set(
  LANES.flatMap((lane) =>
    (reports.get(lane).parts ?? []).map(({ id }) => `${lane}:${id}`),
  ),
);
const from = once(
  parts.flatMap((part) => part.from),
  'The lane part',
);
for (const id of theirs) need(from.has(id), `${id} stands in no part`);
for (const id of from) need(theirs.has(id), `${id} is of no report`);

// 2. Needs exist, no circle, and nothing needs what cannot stand beside it.
const LETTERS = 'ABCDEFGH'.split('');
const ANSWERS = ['needs', 'never', 'later', 'only some people', 'missing'];
// How each width is held: by the design, by what is declared, or by a row.
const WIDTHS = new Map([
  ['customer', 'design'],
  ...['record type', 'action', 'place', 'role', 'price rule'].map((one) => [one, 'declared']),
  ...['own company', 'item', 'item in a company'].map((one) => [one, 'row']),
]);
const part = byId(parts);
once(
  parts.map(({ id }) => id),
  'The part',
);
const all = new Map(parts.map(({ id }) => [id, reach(part, id, 'needs')]));
const apart = (a, b) =>
  part.get(a)?.notBeside.includes(b) || part.get(b)?.notBeside.includes(a);
for (const one of parts) {
  for (const key of ['needs', 'notBeside', 'better'])
    for (const id of one[key])
      need(part.has(id), `${one.id} ${key} ${id}, which is no part`);
  for (const key of ['name', 'engine', 'width', 'keptWhileOff', 'addLater', 'takeOff'])
    need(one[key]?.length > 0, `${one.id} says no ${key}`);
  need(WIDTHS.has(one.width), `${one.id} has the width ${one.width}, which is none`);
  for (const letter of LETTERS)
    need(ANSWERS.includes(one[letter]), `${one.id} has no answer for ${letter}`);
  const under = all.get(one.id);
  need(!under.has(one.id), `${one.id} needs itself in a circle`);
  const whole = [one.id, ...under];
  for (const a of whole)
    for (const b of whole)
      need(!apart(a, b), `${one.id} needs ${a} and ${b}, which cannot stand together`);
}

// 2b. What the read asked for and a script can see.
// The list of all kinds of change that a test of the project keeps complete.
const kinds = new Set(
  git('show', `${main}:test/helpers/block-pairs.ts`).match(/'[a-z][A-Za-z]+'/gu).map((one) => one.slice(1, -1)),
);
// What a part brings, by its first word, and what closes it for one company.
const CLOSES = [
  [/^(button|step|confirm step):/u, 'operation'],
  [/^(menu|page|tile|first page|record page|section|setting|switch):/u, 'page'],
  [/^(report|list|list source|source|view):/u, 'query'],
  [/^(field|column|form|question|choice):/u, 'field'],
];
const UNTIL = ['act', 'away', 'open', 'never'];
for (const one of parts) {
  const held = WIDTHS.get(one.width);
  // A part held by what is declared has a mark by which an upgrade knows it.
  if (held === 'declared')
    need(
      Array.isArray(one.mark)
        ? one.mark.length > 0 && one.mark.every((kind) => kinds.has(kind))
        : ['part and type in placedThings', 'none yet: its packet makes the kind of change'].includes(one.mark),
      `${one.id} has no mark in the design that main knows`,
    );
  // A part of one company or item says how each thing of it is closed, and
  // which acts still finish while it is ending.
  if (held === 'row') {
    for (const [brought, by] of CLOSES)
      if (one.brings.some((words) => brought.test(words)))
        need(one.closedBy?.includes(by), `${one.id} brings a ${by} and does not say how a company without it is kept out`);
    need(one.finishes?.length > 0, `${one.id} does not say what finishes while it is ending`);
  }
  // A part that stops an act names the condition and how long it holds.
  if (one.brings.some((words) => /^(rule|refusal):|^step: refuses/u.test(words)))
    need(one.stops?.length > 0, `${one.id} stops an act and names no condition`);
  for (const stop of one.stops ?? [])
    need(
      stop.act && stop.condition && UNTIL.includes(stop.until),
      `${one.id} names a condition without its act, or not how long it holds`,
    );
  // What a business needs and we lack has a packet, an open branch or a reason.
  if (LETTERS.some((letter) => one[letter] === 'missing')) {
    const { packet: by, branch, because } = one.lack ?? {};
    need(by || branch || because, `${one.id} is missing and has no packet, branch or reason`);
    if (by)
      need(
        packets.find(({ id }) => id === by)?.gives?.includes(one.id),
        `${one.id} is said to come with ${by}, which does not give it`,
      );
    if (branch) need(branchIs(branch), `${one.id} waits for ${branch}, which is no branch`);
  }
}

// 3. Every leak and door has a packet or a reason; none is forgotten.
const packet = byId(packets);
once(
  packets.map(({ id }) => id),
  'The packet',
);
const leakKeys = once(
  leaks.map(({ lane, n }) => `${lane} ${n}`),
  'The leak',
);
for (const lane of LANES) {
  const { leaks: count, leaksForThoseWhoBook = 0 } = reports.get(lane);
  const want = count + leaksForThoseWhoBook;
  for (let n = 1; n <= want; n++)
    need(leakKeys.has(`${lane} ${n}`), `Leak ${n} of ${lane} is forgotten`);
  const have = leaks.filter((one) => one.lane === lane).length;
  need(have === want, `${lane} counts ${want} leaks, here stand ${have}`);
}
for (const one of [...leaks, ...doors]) {
  const name = one.lane ? `Leak ${one.lane} ${one.n}` : `Door ${one.n}`;
  need(
    one.packet ? packet.has(one.packet) : one.because?.length > 0,
    `${name} has neither a packet nor a reason`,
  );
}
for (const { id, closes } of packets) {
  const said = closes.filter((one) => one.startsWith('door ')).join();
  const real = doors.filter((one) => one.packet === id).map(({ n }) => `door ${n}`).join();
  need(said === real, `${id} says it closes ${said || 'no door'}, the doors say ${real || 'none'}`);
}

// 4. No packet waits for itself; two that write one file have an order; the
// files are there on the commit all of this is about.
const waits = new Map(
  packets.map(({ id }) => [id, reach(packet, id, 'waitsFor')]),
);
const trees = new Map();
/** Whether a path is there on main, or on the branch written before it. */
const stands = (file) => {
  const [path] = file.split('#');
  const at = path.indexOf(':');
  const ref = at < 0 ? main : `origin/${path.slice(0, at)}`;
  if (!trees.has(ref))
    trees.set(ref, new Set(git('ls-tree', '-r', '--name-only', ref).split('\n')));
  return trees.get(ref).has(path.slice(at + 1));
};
/** The product files a branch changes: tests and records are its own. */
const SHIPPED = /^(packages|apps)\/[^/]+\/src\/|^db\/migrations\//u;
const moved = [];
for (const one of packets.filter(({ branch }) => branch)) {
  const { id, base, head, files, branch } = one;
  const real = git('diff', '--name-only', base, head).split('\n').filter((file) => SHIPPED.test(file));
  need(real.join() === files.join() && files.length > 0, `${id} does not name the files of its branch at ${head.slice(0, 10)}`);
  const now = git('rev-parse', `origin/${branch}`).trim();
  if (now !== head) moved.push(`${branch} has moved on from ${head.slice(0, 10)} to ${now.slice(0, 10)}: read its files again`);
}
// The owner's questions as WHOLE.md puts them: at most eight now.
const whole = readFileSync(new URL('./WHOLE.md', import.meta.url), 'utf8').split('\n---\n')[0];
const [nowPart, laterPart = ''] = whole.split('**Later');
const asked = new Set([
  ...[...nowPart.split('**Your decisions')[1].matchAll(/^(\d+)\. /gmu)].map(([, n]) => n),
  ...[...laterPart.matchAll(/^(\d+)\. /gmu)].map(([, n]) => `later ${n}`),
]);
const nowAsked = [...asked].filter((one) => !one.startsWith('later')).length;
need(nowAsked <= 8, `${nowAsked} questions for the owner, at most 8`);
for (const one of packets) {
  for (const n of one.asks ?? [])
    need(asked.has(String(n)), `${one.id} waits for question ${n}, which nobody asks`);
  if (one.step <= 2)
    need(!(one.asks ?? []).some((n) => String(n).startsWith('later')), `${one.id} is of the first two steps and waits for a later question`);
  for (const id of one.gives ?? [])
    need(part.has(id), `${one.id} gives ${id}, which is no part`);
  for (const id of one.waitsFor) {
    need(packet.has(id), `${one.id} waits for ${id}, which is no packet`);
    need(
      packet.get(id)?.step <= one.step,
      `${one.id} waits for ${id}, which comes in a later step`,
    );
  }
  need(!waits.get(one.id).has(one.id), `${one.id} waits for itself`);
  need(one.closes.length > 0 || one.gives?.length > 0 || one.branch || one.step < 4, `${one.id} closes nothing`);
  for (const file of one.files)
    need(
      one.branch || file.startsWith('new:') || stands(file),
      `${one.id} names ${file}, which is not there`,
    );
}
const same = (a, b) => {
  // The same file, whether it is named on main or on a branch before it.
  const [fileA, partA] = a.replace(/^packet\/[^:]+:/u, '').split('#');
  const [fileB, partB] = b.replace(/^packet\/[^:]+:/u, '').split('#');
  return fileA === fileB && (!partA || !partB || partA === partB);
};
packets.forEach((a, at) => {
  for (const b of packets.slice(at + 1))
    for (const file of a.files)
      if (
        b.files.some((other) => same(file, other)) &&
        !waits.get(a.id).has(b.id) &&
        !waits.get(b.id).has(a.id)
      )
        need(false, `${a.id} and ${b.id} both write ${file} and have no order`);
});

// What stands in WHOLE.md, counted.
const has = new Map(
  LETTERS.map((letter) => {
    const own = parts
      .filter(
        (one) => one.core || ['needs', 'only some people'].includes(one[letter]),
      )
      .map(({ id }) => id);
    return [letter, new Set(own.flatMap((id) => [id, ...all.get(id)]))];
  }),
);
/** `a+b` is there when both are; `a/b` when one of them is. */
const there = (set, name) =>
  name.split('+').every((both) => both.split('/').some((id) => set.has(id)));
for (const { part: name, page, words } of screens)
  need(
    ['gone', 'filled'].includes(name) ||
      name.split(/[+/]/u).every((id) => part.has(id)),
    `“${words}” on ${page} is of ${name}, which is no part`,
  );
const line = (name, cells) =>
  console.log(`| ${[name, ...cells].join(' | ')} |`);
const each = (count) => LETTERS.map((letter) => count(has.get(letter), letter));
console.log(
  `${parts.length} parts from ${theirs.size}, ${leaks.length} leaks, ${doors.length} doors, ${packets.length} packets (${packets.filter((one) => one.branch).length} are branches that exist)`,
);
line('', LETTERS);
line('---', LETTERS.map(() => '---'));
line('Parts it has', each((set) => set.size));
line(
  'Parts it may want later',
  each((set, letter) => parts.filter((one) => one[letter] === 'later' && !set.has(one.id)).length),
);
line(
  'It needs and we lack',
  each((_, letter) => parts.filter((one) => one[letter] === 'missing').length),
);
const pages = [...new Set(screens.map(({ page }) => page))];
for (const page of pages) {
  const rows = screens.filter((one) => one.page === page);
  line(
    `${page}: ${rows.length} today`,
    each((set) => rows.filter((one) => there(set, one.part)).length),
  );
}
line(
  'First page: lines that parts bring',
  each((set) => parts.filter(({ id }) => set.has(id)).flatMap((one) => one.today).length),
);
// As section B of WHOLE.md puts them before a person.
const TOGETHER = {
  billing: 'docgen',
  records: 'workflow',
  assistant: 'people',
};
const areaOf = ({ engine }) => TOGETHER[engine] ?? engine;
const areas = [...new Set(parts.map(areaOf))];
const fits = (set, area) =>
  parts.filter(
    (one) =>
      areaOf(one) === area &&
      !set.has(one.id) &&
      one.needs.every((id) => set.has(id)),
  ).length;
line(
  'Most lines “Add a part” shows in one area',
  each((set) => Math.max(...areas.map((area) => fits(set, area)))),
);
for (const { who, walk, before, after } of walks) {
  const sum = (key) => after.reduce((total, one) => total + one[key], 0);
  console.log(
    `Walk ${who}, ${walk}: ` +
      ['pages', 'clicks', 'values', 'yes']
        .map((key) => `${key} ${before[key]} -> ${sum(key)}`)
        .join(', '),
  );
}
const waves = (id) =>
  1 + Math.max(0, ...packet.get(id).waitsFor.map((one) => waves(one)));
if (!wrong.length)
  console.log(`The longest chain of packets is ${Math.max(...packets.map(({ id }) => waves(id)))}`);
console.log(
  `Never goes, whatever part is put away: ${parts.flatMap((one) => (one.stops ?? []).filter(({ until }) => until === 'never').map(() => one.id)).join(', ')}`,
);
console.log(
  `Can start on main alone: ${packets.filter((one) => !one.branch && !one.waitsFor.length).map(({ id }) => id).join(', ')}`,
);
for (const words of moved) console.log(`Note: ${words}`);
if (wrong.length) {
  console.error(wrong.join('\n'));
  console.error(`FAILED: ${wrong.length}`);
  process.exit(1);
}
console.log('PASSED');
