/**
 * PLAN-DATES-1: which of two days decides a start, and work that begins
 * together. The tables are the brief's own, in June 2026: 1 June is a Monday,
 * Monday to Friday, 8 hours a day from 08:00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { workPlanBody } from '../../apps/web/src/work-plan.js';
import {
  planWork,
  workDayAfter,
  type WorkItem,
  type WorkPlanPage,
  type WorkResource,
} from '../../packages/canonical-model/src/index.js';
import {
  planAroundDiary,
  type BookedSpan,
  type WorkRow,
} from '../../packages/postgres-provider/src/work-plan-read.js';

const H = 3600;
const MONDAY = '2026-06-01';
type Booked = Record<
  string,
  readonly (Partial<BookedSpan> & {
    readonly on: string;
    readonly hours: readonly [number, number];
  })[]
>;
const job = (
  recordId: string,
  resourceId: string,
  needed: number,
  more: Partial<WorkRow> = {},
): WorkRow => ({
  recordId,
  phase: 'agreed',
  resourceId,
  needed: String(needed),
  afterId: null,
  earliest: null,
  fixed: null,
  due: null,
  priority: null,
  since: null,
  label: recordId[0]!.toUpperCase() + recordId.slice(1),
  visible: true,
  clocked: 0,
  diary: 0,
  inCompany: true,
  ...more,
});
/** The page as it is read, on places of 8 hours a day, with these bookings. */
async function read(
  work: readonly WorkRow[],
  booked: Booked = {},
  more: {
    readonly atOnce?: Readonly<Record<string, string>>;
    readonly finished?: readonly string[];
  } = {},
): Promise<WorkPlanPage> {
  const page = await planAroundDiary(
    {
      zone: 'UTC',
      now: Date.parse(MONDAY + 'T05:00:00Z'),
      from: undefined,
      shown: 14,
      calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '16:00' },
      work,
      finished: new Set(more.finished ?? []),
      resources: [...new Set(work.map((w) => w.resourceId!))]
        .sort()
        .map((id) => ({
          recordId: id,
          label: id,
          atOnce: more.atOnce?.[id] ?? null,
          hours: null,
        })),
      timeOff: [],
      clocked: false,
      quotedLeftOut: false,
      unlisted: 0,
      outside: { count: 0, more: false },
    },
    ({ resourceIds }) =>
      Promise.resolve({
        spans: resourceIds.flatMap((resourceId) =>
          (booked[resourceId] ?? []).map(({ on, hours, ...span }) => ({
            from: Date.parse(on + 'T00:00:00Z') + hours[0] * H * 1000,
            until: Date.parse(on + 'T00:00:00Z') + hours[1] * H * 1000,
            whole: false,
            work: null,
            diary: 0,
            owner: null,
            ...span,
            resourceId,
          })),
        ),
        down: [],
        cursor: null,
        named: true,
      }),
    () => Promise.resolve(new Map()),
  );
  assert.ok(typeof page !== 'string', JSON.stringify(page));
  return page;
}
const line = (page: WorkPlanPage, id: string) =>
  page.lines.find((l) => l.recordId === id)!;
/** `day hours` of one piece of work. */
const hoursOf = (page: WorkPlanPage, id: string) =>
  page.rows.flatMap((r) =>
    r.days.flatMap((d, n) =>
      d.work
        .filter((w) => w.recordId === id)
        .map((w) => `${page.days[n]!.slice(5)} ${String(w.seconds / H)}`),
    ),
  );
/** What the page says of one piece of work, without its marks of HTML. */
const words = (page: WorkPlanPage, id: string) => {
  const html = workPlanBody(page, { resource: 'Station' }, (r) => '/?r=' + r);
  const row = new RegExp(`<(tr|li) data-record="${id}">.*?</\\1>`, 'su').exec(
    html,
  );
  assert.ok(row, id + ' is on the page');
  return row[0].replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\s+/gu, ' ');
};

const cutting = (hours: number) => job('cutting', 'saw', hours);
const welding = (more: Partial<WorkRow> = {}) =>
  job('welding', 'bench', 8, {
    afterId: 'cutting',
    earliest: '2026-06-08',
    ...more,
  });
const painting = (more: Partial<WorkRow> = {}) =>
  job('painting', 'booth', 8, { withId: 'welding', ...more });
const BOOTH: Booked = { booth: [{ on: '2026-06-08', hours: [8, 12] }] };

test('cutting ends on 2 June, welding not before the 8th: the 8th, decided by the day', async () => {
  const page = await read([cutting(16), welding()]);
  assert.equal(line(page, 'cutting').end, '2026-06-02');
  assert.equal(line(page, 'welding').start, '2026-06-08');
  assert.deepEqual(line(page, 'welding').begins, {
    by: 'day',
    waited: false,
    asked: '2026-06-08',
    fixed: false,
    late: 0,
    early: null,
  });
  assert.match(
    words(page, 'welding'),
    /Decided by its “not before” day 2026-06-08/u,
  );
  assert.doesNotMatch(words(page, 'welding'), /later than asked/u);
});

test('cutting ends on 9 June: the 10th, decided by the one before, 2 days later than asked', async () => {
  const page = await read([cutting(56), welding()]);
  assert.equal(line(page, 'cutting').end, '2026-06-09');
  assert.equal(line(page, 'welding').start, '2026-06-10');
  assert.equal(line(page, 'welding').begins?.by, 'before');
  assert.equal(line(page, 'welding').begins?.late, 2);
  assert.match(
    words(page, 'welding'),
    /Decided by the work before it 2 calendar days later than asked \(“not before” day 2026-06-08\)/u,
  );
  // A fixed date that cannot be kept says its days as well.
  const fixed = await read([
    cutting(56),
    welding({ earliest: null, fixed: '2026-06-08' }),
  ]);
  assert.equal(line(fixed, 'welding').start, '2026-06-10');
  assert.match(
    words(fixed, 'welding'),
    /2 calendar days later than asked \(fixed date 2026-06-08\)/u,
  );
});

test('the day asked for has no free hours: the days are said, with the reason', async () => {
  const page = await read([cutting(16), welding({ earliest: '2026-06-06' })]);
  // 6 June is a Saturday.
  assert.equal(line(page, 'welding').start, '2026-06-08');
  assert.match(
    words(page, 'welding'),
    /day 2026-06-06 No free hours before that 2 calendar days later than asked/u,
  );
});

test('a fixed date earlier than the “not before” day is said, never passed over', async () => {
  const page = await read([
    cutting(8),
    welding({ fixed: '2026-06-03', earliest: '2026-06-08' }),
  ]);
  assert.equal(line(page, 'welding').start, '2026-06-03');
  assert.match(
    words(page, 'welding'),
    /Starts before its “not before” day 2026-06-08 , because its fixed date is earlier/u,
  );
});

test('painting starts with welding: both that morning, and the page says whose day it is', async () => {
  const page = await read([cutting(16), welding(), painting()]);
  for (const id of ['welding', 'painting']) {
    assert.deepEqual(hoursOf(page, id), ['06-08 8'], id);
    assert.equal(line(page, id).together?.at, '08:00', id);
  }
  assert.match(
    words(page, 'painting'),
    /Starts together with Welding , at 08:00 Decided by the day asked for Welding/u,
  );
  assert.match(words(page, 'welding'), /Starts together with Painting/u);
  // The end of what one of them waits for holds both.
  const late = await read([cutting(56), welding(), painting()]);
  for (const id of ['welding', 'painting'])
    assert.equal(line(late, id).start, '2026-06-10', id);
  assert.match(words(late, 'painting'), /Decided by the work before Welding/u);
});

test('the booth is taken until noon: both at noon, and the page says for which one', async () => {
  const page = await read([cutting(16), welding(), painting()], BOOTH);
  for (const id of ['welding', 'painting']) {
    assert.deepEqual(hoursOf(page, id), ['06-08 4', '06-09 4'], id);
    assert.equal(line(page, id).together?.at, '12:00', id);
  }
  assert.match(
    words(page, 'welding'),
    /at 12:00 No free hours for Painting before that/u,
  );
  assert.match(
    words(page, 'painting'),
    /at 12:00 No free hours for this work before that/u,
  );
});

test('the morning left free is given to other work; work behind the pair starts after it', async () => {
  const short = welding({ needed: '2' });
  const page = await read(
    [
      cutting(16),
      short,
      painting(),
      job('grinding', 'bench', 3, { afterId: 'welding' }),
      job('small', 'bench', 4, { earliest: '2026-06-08', due: '2026-12-01' }),
    ],
    BOOTH,
  );
  assert.deepEqual(hoursOf(page, 'welding'), ['06-08 2']);
  // Welding ends at 14:00: two hours are left behind it that day, not six.
  assert.deepEqual(hoursOf(page, 'grinding'), ['06-08 2', '06-09 1']);
  assert.deepEqual(hoursOf(page, 'small'), ['06-08 4']);
});

test('two places at once: the pair may stand side by side there, and never on one place', async () => {
  const pair = [
    job('left', 'bay', 6),
    job('right', 'bay', 6, { withId: 'left' }),
  ];
  const both = await read(pair, {}, { atOnce: { bay: '2' } });
  for (const id of ['left', 'right'])
    assert.deepEqual(hoursOf(both, id), ['06-01 6'], id);
  // One place is taken until 11:00: not one at 08:00 and one at 11:00.
  const later = await read(
    pair,
    { bay: [{ on: MONDAY, hours: [8, 11] }] },
    { atOnce: { bay: '2' } },
  );
  assert.deepEqual(
    ['left', 'right'].map((id) => line(later, id).together?.at),
    ['11:00', '11:00'],
  );
  const one = await read(pair);
  for (const id of ['left', 'right']) {
    assert.equal(line(one, id).notPlanned, 'togetherSamePlace', id);
    assert.match(words(one, id), /cannot do that many at once/u);
  }
});

test('a circle is refused with the names in it, also over both kinds of link', async () => {
  const mixed = await read([
    job('cutting', 'saw', 8, { afterId: 'welding' }),
    welding({ afterId: null }),
    painting({ afterId: 'cutting' }),
    job('free', 'saw', 8),
  ]);
  for (const id of ['cutting', 'welding', 'painting']) {
    assert.equal(line(mixed, id).notPlanned, 'circle', id);
    assert.match(
      words(mixed, id),
      /In the circle: Cutting , Painting , Welding \./u,
    );
  }
  assert.equal(line(mixed, 'free').start, MONDAY);
  const itself = await read([painting({ withId: 'painting' })]);
  assert.match(words(itself, 'painting'), /In the circle: Painting \./u);
  // Each naming the other says one thing twice.
  const each = await read([
    welding({ afterId: null, withId: 'painting' }),
    painting(),
  ]);
  assert.equal(line(each, 'painting').start, '2026-06-08');
});

test('started work is not moved, nor is a booking; both are said', async () => {
  const begun = await read([
    welding({ phase: 'started', afterId: null }),
    painting({ earliest: '2026-06-03' }),
  ]);
  assert.equal(line(begun, 'welding').start, MONDAY);
  assert.equal(line(begun, 'painting').start, '2026-06-03');
  assert.match(
    words(begun, 'painting'),
    /Starts with Welding , which has already begun/u,
  );
  // Done work holds nobody.
  const done = await read([painting()], {}, { finished: ['welding'] });
  assert.equal(line(done, 'painting').start, MONDAY);
  // Painting is booked for Thursday 10:00: welding comes to it.
  const own: Booked = {
    booth: [{ on: '2026-06-04', hours: [10, 16], work: 'painting' }],
  };
  const booked = await read([job('welding', 'bench', 8), painting()], own);
  assert.deepEqual(hoursOf(booked, 'painting'), ['06-04 6', '06-05 2']);
  assert.deepEqual(hoursOf(booked, 'welding'), ['06-04 6', '06-05 2']);
  assert.equal(line(booked, 'welding').together?.at, '10:00');
  assert.match(
    words(booked, 'welding'),
    /Decided by a booking: that of Painting/u,
  );
  // Welding cannot be there on Thursday: the booking stays, and both say so.
  const apart = await read([cutting(16), welding(), painting()], own);
  assert.equal(line(apart, 'painting').start, '2026-06-04');
  assert.equal(line(apart, 'welding').start, '2026-06-08');
  for (const id of ['welding', 'painting'])
    assert.match(words(apart, id), /Does not start together with/u);
});

test('a partner that cannot be planned holds the other, by name', async () => {
  const page = await read([
    welding({ afterId: null, needed: null }),
    painting(),
    job('alone', 'saw', 8, { withId: 'cancelled' }),
    job('huge', 'bench', 9999),
    job('beside', 'lathe', 2, { withId: 'huge' }),
  ]);
  assert.deepEqual(
    ['welding', 'painting', 'alone', 'huge', 'beside'].map(
      (id) => line(page, id).notPlanned,
    ),
    [
      'noHours',
      'togetherUnplanned',
      'togetherOutside',
      'noRoom',
      'togetherUnplanned',
    ],
  );
  assert.match(words(page, 'painting'), /It is about: Welding \./u);
  // What a refused group tried to take is free again.
  assert.deepEqual(
    page.rows.flatMap((r) => r.days.flatMap((d) => d.work)),
    [],
  );
});

test('a partner or a circle the reader may not read leaves no name', async () => {
  const page = await read(
    [
      cutting(16),
      welding({ visible: false, label: 'SECRET', inCompany: false }),
      painting(),
      job('waits', 'saw', 8, { afterId: 'hidden' }),
      job('hidden', 'saw', 8, {
        afterId: 'waits',
        visible: false,
        label: 'SECRET',
      }),
    ],
    BOOTH,
  );
  const sent = JSON.stringify(page);
  for (const secret of ['SECRET', '"welding"', '"hidden"'])
    assert.ok(!sent.includes(secret), secret);
  assert.match(
    words(page, 'painting'),
    /Starts together with other work, at 12:00/u,
  );
  assert.match(words(page, 'waits'), /In the circle: Waits , other work\./u);
});

test('without a typed day beside a link, and without a partner, nothing new is on the page', async () => {
  const page = await read([
    cutting(16),
    welding({ earliest: null }),
    job('dated', 'booth', 8, { earliest: '2026-06-06' }),
  ]);
  assert.doesNotMatch(JSON.stringify(page), /"begins"|"together"|"stoppedBy"/u);
});

/** A small repeatable generator: a failing shop is named by its seed. */
function random(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
}
test('1,500 made-up shops with pairs: one moment each, exact hours, no hour twice', () => {
  let pairs = 0;
  for (let seed = 1; seed <= 1500; seed += 1) {
    const pick = random(seed);
    const say = 'seed ' + String(seed);
    const resources: WorkResource[] = Array.from(
      { length: 2 + pick(3) },
      (_, n) => {
        const atOnce = 1 + pick(2);
        return {
          id: 'r' + String(n),
          atOnce,
          down: false,
          days: Array.from({ length: 366 }, () => {
            const from = 8 * H + pick(3) * H;
            const until = pick(4) === 0 ? from : from + (1 + pick(6)) * H;
            const free = until > from ? [{ from, until, places: atOnce }] : [];
            const open = until - from;
            return {
              left: open * atOnce,
              open,
              most: open,
              opens: 8 * H,
              free,
            };
          }),
        };
      },
    );
    const count = 2 + pick(9);
    const items = Array.from({ length: count }, (_, n): WorkItem => ({
      id: 'w' + String(n),
      phase: (['quoted', 'agreed', 'agreed', 'started'] as const)[pick(4)]!,
      resourceId: 'r' + String(pick(resources.length)),
      needed: (1 + pick(12)) * H,
      done: 0,
      after:
        pick(3) === 0
          ? { id: 'w' + String(pick(count)), finished: false }
          : null,
      with:
        pick(2) === 0
          ? { id: 'w' + String(pick(count)), finished: false }
          : null,
      earliest: pick(4) === 0 ? workDayAfter(MONDAY, pick(12)) : null,
      fixed: null,
      due: null,
      priority: pick(3),
      since: null,
      name: 'w' + String(n),
    }));
    const input = { today: MONDAY, work: items, resources };
    const result = planWork(input);
    assert.deepEqual(
      planWork({ ...input, work: [...items].reverse() }),
      result,
      say,
    );
    assert.equal(result.planned.length + result.notPlanned.length, count, say);
    const byId = new Map(result.planned.map((p) => [p.id, p]));
    const used = new Map<string, number>();
    for (const p of result.planned) {
      const item = items.find((w) => w.id === p.id)!;
      assert.equal(
        p.days.reduce((sum, d) => sum + d.seconds, 0),
        item.needed,
        say,
      );
      for (const d of p.days) {
        const key = p.resourceId + ' ' + d.day;
        used.set(key, (used.get(key) ?? 0) + d.seconds);
      }
      if (item.phase === 'started') continue;
      if (item.earliest) assert.ok(p.start >= item.earliest, say);
      if (item.after) {
        const before = byId.get(item.after.id)!;
        const same =
          before.resourceId === p.resourceId &&
          resources.find((r) => r.id === p.resourceId)!.atOnce === 1;
        assert.ok(same ? p.start >= before.end : p.start > before.end, say);
      }
      for (const other of p.together?.ids ?? []) {
        const partner = byId.get(other);
        assert.ok(partner, say + ': never one without the other');
        assert.deepEqual(
          [partner.start, partner.together!.at],
          [p.start, p.together!.at],
          say + ': one moment',
        );
        pairs += 1;
      }
    }
    for (const [key, seconds] of used) {
      const [id, day] = key.split(' ');
      const at = (Date.parse(day!) - Date.parse(MONDAY)) / 86_400_000;
      assert.ok(
        seconds <= resources.find((r) => r.id === id)!.days[at]!.left,
        say + ': ' + key,
      );
    }
  }
  assert.ok(pairs > 500, String(pairs) + ' pairs were met');
});

test('2,000 open pieces of work, 600 of them in pairs, within a second', () => {
  const resources: WorkResource[] = Array.from({ length: 40 }, (_, n) => ({
    id: 'r' + String(n),
    atOnce: 1,
    down: false,
    days: Array.from({ length: 366 }, (_x, d) => {
      const open = d % 7 < 5 ? 8 * H : 0;
      return {
        left: open,
        open,
        most: open,
        opens: 0,
        free: open ? [{ from: 0, until: open, places: 1 }] : [],
      };
    }),
  }));
  const work = Array.from({ length: 2000 }, (_, n): WorkItem => ({
    id: 'w' + String(n),
    phase: 'agreed',
    resourceId: 'r' + String(n % 40),
    needed: (1 + (n % 9)) * H,
    done: 0,
    after: n % 5 === 4 ? { id: 'w' + String(n - 3), finished: false } : null,
    with:
      n % 20 < 3 && n > 0 ? { id: 'w' + String(n + 7), finished: false } : null,
    earliest: null,
    fixed: null,
    due: null,
    priority: null,
    since: null,
    name: 'w' + String(n),
  }));
  const began = performance.now();
  const result = planWork({ today: MONDAY, work, resources });
  const took = performance.now() - began;
  assert.equal(result.planned.length, 2000);
  assert.ok(took < 1000, 'took ' + String(Math.round(took)) + ' ms');
});
