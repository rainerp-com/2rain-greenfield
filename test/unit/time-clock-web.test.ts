import assert from 'node:assert/strict';
import test from 'node:test';

import { timeAnswers } from '../../apps/web/src/engine-answers/time.js';
import { drawnByDefault, knownRows } from '../helpers/record-part-pages.js';
import {
  hours,
  timeClockResultSentence,
  timeClockSentence,
} from '../../apps/web/src/time-clock.js';
import {
  renderMyTimeEntries,
  renderTimeClockIndicator,
  withTimeClockIndicator,
} from '../../apps/web/src/surface-composition.js';

const entry = {
  entryId: '00000000-0000-4000-8000-000000000001',
  revision: 1,
  entityId: 'northstar.app:entity.custom_repair_order',
  recordId: '00000000-0000-4000-8000-000000000002',
  blockId: 'northstar.app:time.custom_repair_order',
  startedAt: '2031-03-04T08:15:00Z',
  zone: 'UTC',
  stale: false,
  title: 'RO-1042',
};

test('hours sum seconds and round once, half to even (the 17.45 h example)', () => {
  assert.equal(hours(14_280), '3.97 h');
  assert.equal(hours(14_280 + 16_440 + 32_100), '17.45 h');
  assert.equal(hours(0), '0.00 h');
  // 0.125 h = 450 s: exactly half a hundredth -> even (0.12).
  assert.equal(hours(450), '0.12 h');
  assert.equal(hours(1_350), '0.38 h'); // 0.375 -> 0.38 (7 is odd)
});

test('refusal sentences name the person and never promise a lead fix in slice 1', () => {
  const elsewhere = timeClockSentence('timeClock.alreadyClockedIn', {
    name: 'Ben Okafor',
    elsewhere: entry,
  });
  assert.equal(
    elsewhere,
    'Ben Okafor is clocked in to RO-1042 since 08:15. Clock out there first.',
  );
  assert.equal(
    timeClockSentence('timeClock.alreadyClockedIn', {
      name: 'Ben Okafor',
      elsewhere: { ...entry, title: null },
      elsewhereFallback: 'a Repair order',
    }),
    'Ben Okafor is clocked in to a Repair order since 08:15. Clock out there first.',
  );
  assert.equal(
    timeClockSentence('worker.notLinked', { name: 'Olive Owner' }),
    "Olive Owner's sign-in is not linked to a worker. Ask an owner to link it on the Staff page.",
  );
  assert.equal(
    timeClockSentence('timeClock.recordArchived', {
      name: 'Ana Ruiz',
      typeLabel: 'Repair order',
    }),
    'This Repair order is archived. Time cannot be added.',
  );
  for (const code of [
    'timeClock.alreadyClockedIn',
    'timeClock.alreadyHere',
    'timeClock.alreadyClockedOut',
    'timeClock.entryChanged',
    'timeClock.notThisRecord',
    'timeClock.notYourEntry',
    'timeClock.calendarUndeclared',
    'timeClock.rulesUndeclared',
    'worker.notLinked',
    'anything.else',
  ]) {
    const sentence = timeClockSentence(code, { name: 'Ana Ruiz' });
    assert.ok(!/lead/iu.test(sentence), `${code} promises a lead: ${sentence}`);
    assert.ok(sentence.endsWith('.') || sentence.endsWith('?'), sentence);
  }
});

test('result sentences name the person from the writer, with hours on clock out', () => {
  assert.equal(
    timeClockResultSentence(
      {
        personName: 'Ana Ruiz',
        state: 'open',
        startedAt: '2031-03-04T08:02:00Z',
        endedAt: null,
        seconds: null,
      },
      'UTC',
      'RO-1042',
    ),
    'Ana Ruiz clocked in at 08:02 on RO-1042.',
  );
  assert.equal(
    timeClockResultSentence(
      {
        personName: 'Ana Ruiz',
        state: 'closed',
        startedAt: '2031-03-04T08:02:00Z',
        endedAt: '2031-03-04T12:00:00Z',
        seconds: 14_280,
      },
      'UTC',
    ),
    'Ana Ruiz clocked out at 12:00 (3.97 h).',
  );
});

test("the indicator shows the viewer's clocks with Clock out, and names an unreadable record by its type only", () => {
  const label = () => 'Repair order';
  const now = new Date('2031-03-04T09:00:00Z');
  assert.equal(renderTimeClockIndicator(null, label, now), '');
  assert.equal(
    renderTimeClockIndicator(
      { name: 'Ana', flagOpenAfterHours: 12, entries: [] },
      label,
      now,
    ),
    '',
  );
  const html = renderTimeClockIndicator(
    { name: 'Ana', flagOpenAfterHours: 12, entries: [entry] },
    label,
    now,
  );
  assert.match(html, /Clocked in · RO-1042 · since 08:15/u);
  assert.match(html, /action="\/\?timeClock=clockOut"/u);
  assert.match(html, /name="entryRevision" value="1"/u);
  const hidden = renderTimeClockIndicator(
    {
      name: 'Ana',
      flagOpenAfterHours: 12,
      entries: [{ ...entry, title: null }],
    },
    label,
    now,
  );
  assert.match(hidden, /Clocked in · a Repair order · since 08:15/u);
  assert.doesNotMatch(hidden, /RO-1042/u);
  const stale = renderTimeClockIndicator(
    {
      name: 'Ana',
      flagOpenAfterHours: 12,
      entries: [{ ...entry, stale: true }],
    },
    label,
    new Date('2031-03-04T21:00:00Z'),
  );
  assert.match(stale, /Clocked in for 12 h 45 min\. Forgot to clock out\?/u);
});

const timeHtml = (rows: Parameters<typeof timeAnswers>[0]) =>
  drawnByDefault(timeAnswers(rows));
test('the Time list shows who, day, from, to (+1 day), hours, status and marks', () => {
  const html = timeHtml([
    {
      entryId: 'a',
      state: 'closed',
      personName: 'Ben Okafor',
      workDay: '2031-03-04',
      zone: 'UTC',
      startedAt: '2031-03-04T22:00:00Z',
      endedAt: '2031-03-05T02:00:00Z',
      seconds: 14_400,
      note: 'Replaced <b>seal</b> & hose',
      marks: [],
    },
    {
      entryId: 'b',
      state: 'open',
      personName: 'Ana Ruiz',
      workDay: '2031-03-05',
      zone: 'UTC',
      startedAt: '2031-03-05T08:02:00Z',
      endedAt: null,
      seconds: null,
      note: null,
      marks: ['Open too long'],
    },
  ]);
  const TIME = 'northstar.time:source.entries';
  const rows = knownRows(html, TIME);
  assert.deepEqual(rows[0]!.slice(3, 6), ['02:00 +1 day', '4.00 h', 'Closed']);
  // TIME-NOTES-1: the note sits in its own entry's row, as text, never markup.
  assert.match(html, />Note<\/th>/u);
  assert.match(html, /Replaced &lt;b&gt;seal&lt;\/b&gt; &amp; hose<\/td>/u);
  assert.equal(rows[0]![7], 'Replaced <b>seal</b> & hose');
  assert.equal(rows[1]![7], '');
  assert.match(html, /Open since 08:02/u);
  assert.match(html, /Open too long/u);
  assert.match(timeHtml([]), /No time recorded yet\./u);
  assert.match(timeHtml(null), /Time could not be read\. Try again\./u);
});

test('Clock out returns to the page the person was on', () => {
  const html = renderTimeClockIndicator(
    { name: 'Ana', flagOpenAfterHours: 12, entries: [entry] },
    () => 'Repair order',
    new Date('2031-03-04T09:00:00Z'),
    '/records/custom_repair_order?recordId=7&legalEntityId=3',
  );
  assert.match(
    html,
    /name="returnTo" value="\/records\/custom_repair_order\?recordId=7&amp;legalEntityId=3"/u,
  );
});

test('a crafted ?timeClockOutcome link says nothing; only the outcome this browser posted does', async () => {
  const page = {
    statusCode: 200,
    html: '<body><header class="topbar" data-time-clock></header></body>',
  };
  const gateway = {
    myOpenEntries: () =>
      Promise.resolve({
        name: 'Ana Ruiz',
        flagOpenAfterHours: 12,
        entries: [],
      }),
    ownClockOut: () => Promise.resolve({ refused: 'x' }),
  };
  const read = (view: (v: never) => Promise<string>) =>
    view(undefined as never);
  const crafted = await withTimeClockIndicator(
    page,
    new URL('http://app.test/?timeClockOutcome=clockedOut'),
    gateway,
    read,
  );
  assert.doesNotMatch(crafted.html, /clocked out/u);
  const posted = await withTimeClockIndicator(
    page,
    new URL('http://app.test/'),
    gateway,
    read,
    'clockedOut',
  );
  assert.match(posted.html, /Ana Ruiz clocked out\./u);
});

test('My time links each record, escapes every note, and says what it leaves out', () => {
  const row = {
    entryId: 'a',
    state: 'closed' as const,
    personName: 'Ana Ruiz',
    workDay: '2031-03-04',
    zone: 'UTC',
    startedAt: '2031-03-04T08:00:00Z',
    endedAt: '2031-03-04T12:00:00Z',
    seconds: 14_400,
    note: '<script>x</script>',
    marks: [],
    entityId: 'northstar.app:entity.custom_repair_order',
    recordId: 'r1',
    companyId: 'c1',
    title: 'RO & 1',
  };
  const html = renderMyTimeEntries(
    {
      rows: [row, { ...row, entryId: 'b', title: null }],
      archived: 0,
      hidden: 2,
      more: true,
    },
    (r) => (r.entryId === 'a' ? '/?surface=s&record=r1' : null),
  );
  assert.match(html, /<a href="\/\?surface=s&amp;record=r1">RO &amp; 1<\/a>/u);
  assert.match(html, /data-time-entry="b"><td>Repair order<\/td>/u);
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/u);
  assert.doesNotMatch(html, /<script>/iu);
  assert.match(html, /2 of your entries are not listed/u);
  assert.match(html, /Only your latest entries/u);
  const none = { rows: [], archived: 0, hidden: 0, more: false };
  const link = () => null;
  assert.match(renderMyTimeEntries(none, link), /not recorded any time yet/u);
  const archived = renderMyTimeEntries({ ...none, archived: 1 }, link);
  assert.match(
    archived,
    /1 of your entries is not listed, because its record is archived\./u,
  );
  assert.doesNotMatch(archived, /may not see|not recorded any time/u);
  const hidden = renderMyTimeEntries({ ...none, hidden: 1 }, link);
  assert.match(hidden, /1 of your entries is not listed/u);
  assert.doesNotMatch(hidden, /not recorded any time/u);
  assert.match(
    renderMyTimeEntries(null, link),
    /Your time could not be read\. Try again\./u,
  );
});
