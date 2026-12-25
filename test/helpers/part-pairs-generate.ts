/**
 * PAIRS-1: answers what `part-pairs.json` does not answer yet, after a part was
 * added or a refusal went away. Run it, then read what it adds:
 *
 *   node --import tsx test/helpers/part-pairs-generate.ts
 *
 * It tries each open order in a design of up to thirty-two parts, compiled
 * once, so one new part takes minutes. When a design fails, the two that do
 * not go together are tried on their own and kept with the sentence. It never
 * takes an answer away: an order that worked and is refused now is a failed
 * test, and only a person may say that it is right.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { createChainApplier } from '../../packages/customization/src/index.js';
import { PARTS, type Part } from './part-pairs-parts.js';
import {
  compiles,
  differences,
  orderOf,
  partOf,
  seededNumbers,
  tryParts,
  type Tried,
} from './part-pairs-run.js';
import { answeredOrders, pairSays, type Refused } from './part-pairs-sets.js';

const FILE = 'test/helpers/part-pairs.json';
const LARGEST = 32;
const data = JSON.parse(readFileSync(FILE, 'utf8')) as {
  sets: string[][];
  alone: [string, string][];
  differs: [string, string][];
  refused: Refused[];
};
const key = (first: string, second: string) => `${first} > ${second}`;
const open = new Set(
  PARTS.flatMap((a) =>
    PARTS.filter((b) => b !== a && typeof orderOf(a, b) !== 'string').map((b) =>
      key(a.id, b.id),
    ),
  ),
);
const refused = new Set(
  data.refused.map(({ first, second }) => key(first, second)),
);
/** Pairs whose two orders were compared; the kept ones all were. */
const before = answeredOrders(data);
const compared = new Set([...open].filter((pair) => before.has(pair)));
/** Closes what is answered now; a new pair is compared before one order
 * stands for both. */
const answer = () => {
  const now = answeredOrders(data);
  for (const pair of open)
    if (!compared.has(pair) && now.has(pair))
      compare(...(pair.split(' > ') as [string, string]));
  const answered = answeredOrders(data);
  for (const pair of [...open]) if (answered.has(pair)) open.delete(pair);
};
const compare = (a: string, b: string) => {
  compared.add(key(a, b)).add(key(b, a));
  const known = data.differs.some(
    ([one, other]) =>
      key(one, other) === key(a, b) || key(other, one) === key(a, b),
  );
  if (known) return;
  const made = [
    [a, b],
    [b, a],
  ].map(([one, other]) => {
    const order = orderOf(partOf(one!), partOf(other!));
    return typeof order === 'string' ? undefined : tryParts(order).authored;
  });
  if (made[0] && made[1] && differences(made[0], made[1]).length)
    data.differs.push([a, b]);
};
answer();

const save = () => {
  const lines = (all: readonly unknown[]) =>
    all.map((one) => `    ${JSON.stringify(one)}`).join(',\n');
  writeFileSync(
    FILE,
    `{\n  "sets": [\n${lines(data.sets)}\n  ],\n  "alone": [\n${lines(data.alone)}\n  ],\n  "differs": [\n${lines(data.differs)}\n  ],\n  "refused": [\n${lines(data.refused)}\n  ]\n}\n`,
  );
};
/** One order on its own, kept as it is. */
const single = (first: string, second: string) => {
  const says = pairSays(first, second);
  if (says) {
    refused.add(key(first, second));
    data.refused.push({ first, second, ...says } as Refused);
  } else data.alone.push([first, second]);
  answer();
};

const next = seededNumbers(264);
while (open.size) {
  const ids: string[] = [];
  const skipped = new Set<string>();
  const applier = createChainApplier();
  let at: Tried | undefined;
  const add = (part: Part): boolean => {
    const tried = tryParts([part], at, applier);
    if (tried.stage !== 'worked') {
      skipped.add(part.id);
      return false;
    }
    at = tried;
    ids.push(part.id);
    return true;
  };
  const fits = (part: Part) =>
    !ids.includes(part.id) &&
    !skipped.has(part.id) &&
    !(part.slot && ids.some((id) => partOf(id).slot === part.slot)) &&
    !ids.some((id) => refused.has(key(id, part.id))) &&
    (part.needs ?? []).every((need) =>
      ids.some((id) => id === need || partOf(id).slot === need),
    );
  const [pair] = [...open].slice(Math.floor(next() * open.size));
  const [first, second] = pair!.split(' > ') as [string, string];
  const start = orderOf(partOf(first), partOf(second)) as readonly Part[];
  if (start.every(add))
    while (ids.length < LARGEST) {
      const best = PARTS.filter(fits)
        .map((part) => ({
          part,
          gain: ids.filter((id) => open.has(key(id, part.id))).length,
        }))
        .sort((a, b) => b.gain - a.gain)[0];
      if (!best?.gain) break;
      add(best.part);
    }
  if (ids.length > start.length && !compiles(at!.chain)) {
    data.sets.push(ids);
    answer();
  } else single(first, second);
  save();
  console.log(`${String(open.size)} orders open`);
}
save();
