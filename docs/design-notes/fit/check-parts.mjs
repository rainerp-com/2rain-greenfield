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
  for (const letter of LETTERS)
    need(ANSWERS.includes(one[letter]), `${one.id} has no answer for ${letter}`);
  const under = all.get(one.id);
  need(!under.has(one.id), `${one.id} needs itself in a circle`);
  const whole = [one.id, ...under];
  for (const a of whole)
    for (const b of whole)
      need(!apart(a, b), `${one.id} needs ${a} and ${b}, which cannot stand together`);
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
for (const one of packets) {
  for (const id of one.waitsFor) {
    need(packet.has(id), `${one.id} waits for ${id}, which is no packet`);
    need(
      packet.get(id)?.step <= one.step,
      `${one.id} waits for ${id}, which comes in a later step`,
    );
  }
  need(!waits.get(one.id).has(one.id), `${one.id} waits for itself`);
  need(one.closes.length > 0 || one.branch || one.step < 4, `${one.id} closes nothing`);
  for (const file of one.files)
    need(
      file.startsWith('new:') || stands(file),
      `${one.id} names ${file}, which is not there`,
    );
}
const same = (a, b) => {
  const [fileA, partA] = a.split('#');
  const [fileB, partB] = b.split('#');
  return fileA === fileB && (!partA || !partB || partA === partB);
};
packets.forEach((a, at) => {
  for (const b of packets.slice(at + 1))
    for (const file of a.files)
      if (b.files.some((other) => same(file, other)))
        need(
          waits.get(a.id).has(b.id) || waits.get(b.id).has(a.id),
          `${a.id} and ${b.id} both write ${file} and have no order`,
        );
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
if (wrong.length) {
  console.error(wrong.join('\n'));
  console.error(`FAILED: ${wrong.length}`);
  process.exit(1);
}
console.log('PASSED');
