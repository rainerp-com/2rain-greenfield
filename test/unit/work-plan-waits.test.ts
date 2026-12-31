/**
 * SHOP-PLAN-3: work that waits for several others, for time to pass and for a
 * place to stand, against dates written by hand (June 2026, Monday to Friday
 * from 08:00 to 16:00).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  planWork,
  type WorkAwaited,
  type WorkItem,
  type WorkResource,
} from '../../packages/canonical-model/src/work-plan.js';

const MONDAY = '2026-06-08';
const H = 3600;
const machine = (id: string): WorkResource => ({
  id,
  atOnce: 1,
  down: false,
  days: Array.from({ length: 366 }, (_, n) => {
    const open = n % 7 < 5 ? 8 * H : 0;
    return { left: open, open, most: open };
  }),
});
const work = (
  id: string,
  resourceId: string,
  hours: number | null,
  more: Partial<WorkItem> = {},
): WorkItem => ({
  id,
  phase: 'agreed',
  resourceId,
  needed: hours === null ? null : hours * H,
  done: 0,
  after: null,
  waits: [],
  earliest: null,
  fixed: null,
  due: null,
  priority: null,
  since: null,
  name: id,
  ...more,
});
const open = (id: string) => ({ id, finished: false });
const quote = (id: string) => ({ ...open(id), quoteInto: true });
const machines = ['one', 'two', 'three', 'four', 'five'].map(machine);
const plan = (items: readonly WorkItem[]) => {
  const result = planWork({ today: MONDAY, work: items, resources: machines });
  // The same work in another order gives the same plan.
  assert.deepEqual(
    planWork({
      today: MONDAY,
      work: [...items].reverse().map((w) => ({
        ...w,
        ...(w.waits && { waits: [...w.waits].reverse() }),
      })),
      resources: machines,
    }),
    result,
  );
  return result;
};
const dates = (result: ReturnType<typeof plan>) =>
  Object.fromEntries([
    ...result.planned.map((p) => [p.id, `${p.start} to ${p.end}`]),
    ...result.notPlanned.map((n) => [
      n.id,
      n.reason + (n.of ? ': ' + n.of.join(', ') : ''),
    ]),
  ]);
const pieces = [
  work('leg', 'one', 8),
  work('top', 'two', 16),
  work('rail', 'three', 32),
];

test('a frame starts when its last piece is ready, however it is said', () => {
  const all = ['leg', 'top', 'rail'].map(open);
  const frame = (more: Partial<WorkItem>) =>
    plan([...pieces, work('frame', 'four', 4, more)]);
  assert.deepEqual(dates(frame({ waits: all })), {
    leg: '2026-06-08 to 2026-06-08',
    top: '2026-06-08 to 2026-06-09',
    rail: '2026-06-08 to 2026-06-11',
    frame: '2026-06-12 to 2026-06-12',
  });
  // Only the first of them named: Tuesday.
  assert.equal(
    dates(frame({ after: open('leg'), waits: [] })).frame,
    '2026-06-09 to 2026-06-09',
  );
  // One link and a list together; named twice counts once.
  const both = frame({ after: open('leg'), waits: [...all, open('rail')] });
  assert.equal(dates(both).frame, '2026-06-12 to 2026-06-12');
  assert.deepEqual(both.planned.find((p) => p.id === 'frame')!.last, ['rail']);
  // What is done holds nothing.
  assert.equal(
    dates(frame({ waits: [open('leg'), { id: 'rail', finished: true }] }))
      .frame,
    '2026-06-09 to 2026-06-09',
  );
  // Started work waits for nobody.
  assert.equal(
    dates(frame({ waits: all, phase: 'started' })).frame,
    '2026-06-08 to 2026-06-08',
  );
});

test('on the machine of the last piece it goes on the same day, behind it', () => {
  const last = plan([
    ...pieces,
    work('frame', 'three', 4, { waits: ['leg', 'top', 'rail'].map(open) }),
    work('coat', 'one', 2, { waits: [open('leg'), open('short')] }),
    work('short', 'one', 3, { priority: 1 }),
  ]);
  const got = dates(last);
  // The rail ends Thursday at the end of its day: the frame is on Friday.
  assert.equal(got.frame, '2026-06-12 to 2026-06-12');
  // Short 3 h and leg 8 h on one machine: Tuesday 11:00, and the coat then.
  assert.equal(got.leg, '2026-06-08 to 2026-06-09');
  assert.equal(got.coat, '2026-06-09 to 2026-06-09');
});

test('a quote that goes into agreed work does not hold it; one that work names does', () => {
  const cover = work('cover', 'five', 40, { phase: 'quoted' });
  const all = ['leg', 'top', 'rail'].map(open);
  const frame = (waits: readonly WorkAwaited[], more: Partial<WorkItem> = {}) =>
    dates(
      plan([...pieces, cover, work('frame', 'four', 4, { waits, ...more })]),
    ).frame;
  assert.equal(frame([...all, quote('cover')]), '2026-06-12 to 2026-06-12');
  // Also where that quote is not planned, or stands outside the plan.
  assert.equal(frame([...all, quote('gone')]), '2026-06-12 to 2026-06-12');
  // Its own list, or its own link, may name a quote, as today.
  assert.equal(frame([...all, open('cover')]), '2026-06-15 to 2026-06-15');
  assert.equal(
    frame([...all, quote('cover')], { after: open('cover') }),
    '2026-06-15 to 2026-06-15',
  );
  // A quote waits for the quotes that go into it.
  assert.equal(
    frame([...all, quote('cover')], { phase: 'quoted' }),
    '2026-06-15 to 2026-06-15',
  );
});

test('all that stops it is named: outside the plan, not to be planned, in a circle', () => {
  const none = work('bent', 'five', null);
  assert.deepEqual(
    dates(
      plan([
        ...pieces,
        none,
        work('frame', 'four', 4, {
          after: open('leg'),
          waits: [open('rail'), open('gone'), open('bent'), open('lost')],
        }),
        work('box', 'four', 4, { waits: [open('bent')] }),
      ]),
    ),
    {
      leg: '2026-06-08 to 2026-06-08',
      top: '2026-06-08 to 2026-06-09',
      rail: '2026-06-08 to 2026-06-11',
      bent: 'noHours',
      frame: 'waitsOutside: gone, lost, bent',
      box: 'waitsUnplanned: bent',
    },
  );
  // One link of each kind makes one circle.
  const circle = 'circle: a, b, c';
  assert.deepEqual(
    dates(
      plan([
        work('a', 'one', 1, { after: open('b') }),
        work('b', 'two', 1, { waits: [open('leg'), open('c')] }),
        work('c', 'three', 1, { waits: [open('a')] }),
        work('leg', 'one', 1),
        work('d', 'four', 1, { waits: [open('leg'), open('c')] }),
      ]),
    ),
    {
      a: circle,
      b: circle,
      c: circle,
      leg: '2026-06-08 to 2026-06-08',
      d: 'waitsUnplanned: c',
    },
  );
});

test('many links on one another are asked once each', () => {
  // 60 layers of 30, each waiting for all 30 before it: 53,100 links.
  const id = (layer: number, n: number) => `w${String(layer)}-${String(n)}`;
  const items = Array.from({ length: 60 * 30 }, (_, k) => {
    const [layer, n] = [Math.floor(k / 30), k % 30];
    return work(id(layer, n), machines[n % 5]!.id, 1, {
      // Hours used: such work holds others only by what it waits for itself.
      ...(layer > 0 && layer < 59 && { done: H }),
      waits: layer
        ? Array.from({ length: 30 }, (_x, m) => open(id(layer - 1, m)))
        : [],
    });
  });
  const result = planWork({
    today: MONDAY,
    work: items,
    resources: machines,
    most: 1,
  });
  assert.equal(result.planned.length, 1800);
  assert.equal(
    result.planned.find((p) => p.id === id(59, 0))!.start,
    '2026-06-09',
  );
});
