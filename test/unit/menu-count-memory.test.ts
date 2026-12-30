/**
 * MENU-COUNT-1: how long the numbers of a menu are shown again, for whom, and
 * how many are counted at once for everybody together.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MENU_COUNTS_YOUNG_MS,
  MenuCountMemory,
  type MenuCountsShown,
  MenuTurns,
  pressBegins,
} from '../../apps/web/src/menu-count.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

const view = (more: object = {}) =>
  ({
    tenantId: 't',
    environmentId: 'e',
    principalId: 'ana',
    release: { contentHash: 'one' },
    pointer: { fence: 1 },
    entryPolicyVersion: '7',
    ...more,
  }) as unknown as RequestRuntimeView;
const COUNTS = { jobs: { text: '3', full: '3' } };
/** Counted at once, for a page that waits for it. */
const count = (
  kept: MenuCountMemory,
  session: string,
  company: string | null = 'a',
) =>
  kept.ask(
    view(),
    session,
    company,
    () => false,
    (_gone, begins) => {
      begins();
      return Promise.resolve(COUNTS);
    },
  );
/** A count that ends when the test says so. */
const held = () => {
  let end!: (counts: MenuCountsShown) => void;
  const counts = new Promise<MenuCountsShown>((done) => (end = done));
  let gone!: () => boolean;
  let times = 0;
  return {
    end,
    gone: () => gone(),
    times: () => times,
    count: (itsGone: () => boolean, begins: () => void) => {
      times += 1;
      gone = itsGone;
      begins();
      return counts;
    },
  };
};
const memory = () => {
  let now = 1_000;
  const kept = new MenuCountMemory(() => now);
  return { kept, later: (ms: number) => (now += ms) };
};

test('numbers are shown again for twenty seconds, with their age', async () => {
  const { kept, later } = memory();
  assert.equal(kept.recall(view(), 's', 'a'), null);
  const { count, end } = held();
  const asked = kept.ask(view(), 's', 'a', () => false, count);
  // They are as old as the first count, not as the answer.
  later(1_500);
  end(COUNTS);
  assert.deepEqual(await asked, { age: 1_500, counts: COUNTS });
  assert.deepEqual(kept.recall(view(), 's', 'a'), {
    age: 1_500,
    counts: COUNTS,
  });
  later(MENU_COUNTS_YOUNG_MS - 1_501);
  assert.ok(kept.recall(view(), 's', 'a'));
  later(1);
  assert.equal(kept.recall(view(), 's', 'a'), null);
});

test('another person, sign-in, company, design or right finds nothing, and coming back neither', async () => {
  const others: [string, RequestRuntimeView, string, string | null][] = [
    ['sign-in', view(), 's2', 'a'],
    ['company', view(), 's', 'b'],
    ['no company', view(), 's', null],
    ['design', view({ release: { contentHash: 'two' } }), 's', 'a'],
    ['right', view({ entryPolicyVersion: '8' }), 's', 'a'],
  ];
  for (const [what, seen, session, company] of others) {
    const { kept } = memory();
    await count(kept, 's');
    assert.equal(kept.recall(seen, session, company), null, what);
    assert.equal(kept.recall(view(), 's', 'a'), null, `back from ${what}`);
  }
  const { kept } = memory();
  await count(kept, 's');
  assert.equal(kept.recall(view({ principalId: 'ben' }), 's3', 'a'), null);
  assert.ok(kept.recall(view(), 's', 'a'), 'Ben took the numbers of Ana');
});

test('a press takes them away, from every window, and what was being counted beside it is not kept', async () => {
  const { kept } = memory();
  await count(kept, 'phone');
  kept.recall(view(), 'desk', 'a');
  await count(kept, 'desk');
  kept.pressed('phone');
  assert.equal(kept.recall(view(), 'desk', 'a'), null);
  const beside = held();
  const asked = kept.ask(view(), 'desk', 'a', () => false, beside.count);
  kept.pressed('desk');
  beside.end(COUNTS);
  await asked;
  assert.equal(kept.recall(view(), 'desk', 'a'), null);
  // A press of somebody nobody knows yet touches nobody.
  await count(kept, 'desk');
  kept.pressed('nobody');
  assert.ok(kept.recall(view(), 'desk', 'a'));
});

test('whoever goes from page to page keeps their place: what is counted is joined, finished and kept', async () => {
  const { kept } = memory();
  const first = held();
  let left = false;
  const page = (counted = first, gone = () => false) =>
    kept.ask(view(), 's', 'a', gone, counted.count);
  const answers = [page(first, () => left), page()];
  left = true;
  assert.equal(first.gone(), false);
  first.end(COUNTS);
  assert.equal((await Promise.all(answers))[1]?.counts, COUNTS);
  assert.equal(first.times(), 1, 'counted twice for one person');
  assert.ok(kept.recall(view(), 's', 'a'));
  // Nobody else joins it: another sign-in, or company, is counted for itself.
  kept.pressed('s');
  const own = held();
  void page(own, () => left);
  const others = [held(), held()];
  void kept.ask(view(), 's2', 'a', () => false, others[0]!.count);
  void kept.ask(view(), 's', 'b', () => false, others[1]!.count);
  assert.deepEqual(
    others.map((one) => one.times()),
    [1, 1],
    'joined by another sign-in or company',
  );
  // After a press it is stopped once no page waits for it, and not joined.
  assert.equal(own.gone(), false, 'the next page finds nothing kept');
  kept.pressed('s');
  assert.equal(own.gone(), true);
  const anew = held();
  void page(anew);
  assert.equal(anew.times(), 1, 'numbers from before the press');
});

/** Turns on a clock of the test: a count takes what it is said to take. */
const turnsOf = () => {
  const clock = { now: 0 };
  const turns = new MenuTurns(
    () => clock.now,
    () => Promise.resolve((clock.now += 10)),
  );
  const began: string[] = [];
  let running = 0;
  /** A menu of twelve: when it was done, and how many numbers it has. */
  const menu = (name: string, takes: number, gone = () => false) =>
    turns.menu(
      gone,
      () => began.push(name),
      async (one) => {
        let numbers = 0;
        for (let at = 0; at < 12; at++) {
          const number = await one(async () => {
            assert.equal(++running, 1, 'two numbers at once');
            await Promise.resolve();
            clock.now += takes;
            running -= 1;
            if (name === 'faulty') throw new Error('fault');
            return 1;
          });
          numbers += number ?? 0;
        }
        return { numbers, at: clock.now };
      },
    );
  return { clock, turns, began, menu };
};

test('twenty people with slow lists leave the others all their numbers, within the minute', async () => {
  const { began, menu } = turnsOf();
  const slow = Array.from({ length: 20 }, () => menu('slow', 2_000));
  const quick = await menu('quick', 20);
  assert.equal(quick.numbers, 12);
  assert.ok(quick.at < 45_000, `${String(quick.at)} ms`);
  // The slow ones share what is left, each at most six seconds of it.
  const numbers = (await Promise.all(slow)).map((one) => one.numbers);
  assert.ok(
    numbers.every((one) => one >= 1 && one <= 3),
    numbers.join(),
  );
  assert.ok(began.filter((one) => one === 'slow').length <= 31);
});

test('menus alike go one after the other as they were asked, a fault or a page that is gone holds up nobody', async () => {
  const { began, menu } = turnsOf();
  const all = await Promise.all([
    menu('first', 50),
    menu('faulty', 50),
    menu('gone', 50, () => true),
    menu('last', 50),
  ]);
  assert.deepEqual(
    all.map((one) => one.numbers),
    [12, 0, 0, 12],
  );
  assert.deepEqual([...new Set(began)], ['first', 'faulty', 'last']);
  assert.equal(began.lastIndexOf('first'), 11);
  assert.equal(began.indexOf('last'), 24);
});

test('a menu stands back 300 ms in all for a press that runs, and not for one that streams', async () => {
  for (const [kind, wait] of [
    ['press', 300],
    ['streamed', 0],
  ] as const) {
    const { turns, menu } = turnsOf();
    const { kept } = memory();
    await count(kept, 's');
    const ends = pressBegins('s', kind, kept, turns);
    assert.equal(kept.recall(view(), 's', 'a'), null, kind);
    assert.deepEqual(await menu('one', 50), { numbers: 12, at: 600 + wait });
    await count(kept, 's');
    ends();
    ends();
    assert.equal(kept.recall(view(), 's', 'a'), null, `${kind}, its end`);
    assert.equal((await menu('next', 50)).at, 1_200 + wait);
  }
});
