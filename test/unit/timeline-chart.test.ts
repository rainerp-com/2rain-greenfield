import assert from 'node:assert/strict';
import test from 'node:test';
import {
  barSpan,
  barWarnings,
  drawBar,
  percentDone,
  proposedDates,
  timelineAxis,
  timelineScale,
  type IntervalSource,
  type TimelineBar,
} from '../../apps/web/src/timeline-chart.js';
import type { TimelinePage } from '../../packages/runtime/src/timeline-read.js';

// SCREENS-UPGRADE-1: what a timeline's bars show, warn about and change.
const START = 'x:field.start',
  FINISH = 'x:field.finish',
  DONE = 'x:field.done';
const source = (
  extra: Partial<IntervalSource> = {},
  endConvention: 'inclusiveCivil' | 'exclusive' = 'inclusiveCivil',
) =>
  ({
    kind: 'relatedInterval',
    interval: {
      kind: 'pair',
      start: { fieldId: START, granularity: 'date' },
      end: { fieldId: FINISH, granularity: 'date' },
      endConvention,
    },
    ...extra,
  }) as unknown as IntervalSource;
/** Fourteen days across the autumn clock change in Edmonton. */
const page = {
  zone: 'America/Edmonton',
  boundary: '00:00:00',
  date: '2025-10-27',
  nextDate: '2025-11-10',
  start: '2025-10-27T06:00:00.000Z',
  end: '2025-11-10T07:00:00.000Z',
} as TimelinePage;
const scale = timelineScale(page);
const bar = (
  label: string,
  start: string,
  end: string,
  after?: unknown,
  src = source(),
): TimelineBar => {
  const entry = {
    kind: 'interval',
    allDay: true,
    recordId: 'r',
    ownerId: label,
    start,
    end,
    facts: {},
    ...(after ? { after } : {}),
  } as unknown as TimelineBar['entry'];
  return { entry, label, ...barSpan(scale, src, entry) };
};

test('a day keeps its place across a clock change', () => {
  assert.equal(scale.days.length, 14);
  // November 2 has 25 hours; a bar over it ends where November 3 starts.
  const span = barSpan(
    scale,
    source(),
    bar('A', '2025-11-02', '2025-11-02').entry,
  );
  assert.equal((span.to - span.from) / 3_600_000, 25);
  assert.equal(span.to, scale.boundary('2025-11-03'));
  assert.match(timelineAxis(scale, page.zone, 0), />Nov 2025</u);
});

test('percent done is held between 0 and 100 and blank stays blank', () => {
  const s = source({
    progress: { fieldId: DONE, fieldType: 'integerFieldType' },
  });
  assert.equal(percentDone(s, { [DONE]: '40' }), 40);
  assert.equal(percentDone(s, { [DONE]: '140' }), 100);
  assert.equal(percentDone(s, { [DONE]: '-5' }), 0);
  assert.equal(percentDone(s, { [DONE]: '' }), null);
  assert.equal(percentDone(source(), { [DONE]: '40' }), null);
  assert.doesNotMatch(
    drawBar(scale, bar('A', '2025-10-28', '2025-11-04'), null, false, false),
    /%<\/text>/u,
  );
});

test('a bar that starts before what it waits for is finished says so', () => {
  const weld = { recordId: 'w', label: 'Weld', end: '2025-10-30' };
  const early = (start: string, src = source()) =>
    barWarnings(src, bar('Paint', start, '2025-11-05', weld, src), []);
  assert.deepEqual(early('2025-10-30'), ['Starts before Weld finishes']);
  assert.deepEqual(early('2025-10-31'), []);
  // An exclusive finish is over when its day begins.
  assert.deepEqual(early('2025-10-30', source({}, 'exclusive')), []);
  assert.deepEqual(
    barWarnings(
      source(),
      bar('Paint', '2025-10-28', '2025-10-29', 'hidden'),
      [],
    ),
    [],
  );
});

test('an overlap is said only where the timeline asks for it', () => {
  const row = [
    bar('A', '2025-10-28', '2025-10-30'),
    bar('B', '2025-10-30', '2025-10-31'),
    bar('C', '2025-11-01', '2025-11-02'),
  ];
  assert.deepEqual(barWarnings(source(), row[0]!, row), []);
  const warn = source({ overlap: 'warn' });
  assert.deepEqual(barWarnings(warn, row[0]!, row), ['Overlaps B']);
  assert.deepEqual(barWarnings(warn, row[2]!, row), []);
});

test('a name is escaped inside the drawing', () => {
  const html = drawBar(
    scale,
    bar('<b>&', '2025-10-27', '2025-11-08'),
    10,
    true,
    true,
  );
  assert.match(html, /&lt;b&gt;&amp; · 10 %/u);
  assert.doesNotMatch(html, /<b>/u);
  assert.match(html, /data-tone="late"/u);
});

const timeline = {
  surfaceId: 'x:surface.plan',
  calendarResourceRows: {
    body: { entityId: 'x:entity.step', sources: [source()] },
  },
} as unknown as Parameters<typeof proposedDates>[0];
const moved = (
  query: string,
  values: Record<string, string> = {},
  of = timeline,
) =>
  proposedDates(
    of,
    {
      entityId: 'x:entity.step',
      recordId: 'r',
      values: { [START]: '2025-11-01', [FINISH]: '2025-11-03', ...values },
    } as unknown as Parameters<typeof proposedDates>[1],
    new URLSearchParams(query),
    (id) => (id === START ? 'Start' : 'Finish'),
  );

test('a drag is counted from the dates the record has now', () => {
  assert.deepEqual(moved('move=both&by=-2')?.values, {
    [START]: '2025-10-30',
    [FINISH]: '2025-11-01',
  });
  assert.deepEqual(moved('move=end&by=2')?.values, {
    [START]: '2025-11-01',
    [FINISH]: '2025-11-05',
  });
  assert.deepEqual(moved('move=start&by=2')?.values, {
    [START]: '2025-11-03',
    [FINISH]: '2025-11-03',
  });
  // Nothing turns around, and nothing else can be filled in this way.
  assert.deepEqual(moved('move=start&by=3')?.values, {});
  assert.match(moved('move=start&by=3')!.words, /finish before it starts/u);
  assert.equal(moved('move=both&by=9999'), null);
  assert.equal(moved('move=both&by=1e3'), null);
  assert.equal(moved('move=title&by=1'), null);
  assert.deepEqual(moved('move=both&by=1', { [START]: '' })?.values, {});
  assert.equal(moved('shown=javascript:1')?.shown, null);
});

test('a timeline of another record type fills nothing', () => {
  const other = structuredClone(timeline) as unknown as {
    calendarResourceRows: { body: { entityId: string } };
  };
  other.calendarResourceRows.body.entityId = 'x:entity.other';
  assert.equal(moved('move=both&by=1', {}, other as never), null);
});
