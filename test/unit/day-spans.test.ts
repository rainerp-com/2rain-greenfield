/**
 * CALENDAR-SET-1: a moment is told as a day by the calendar of that moment. A
 * place that works a day out of a moment by itself would move old entries to
 * another day once a business changes its time zone.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  calendarAt,
  calendarOfDay,
  calendarOfMoment,
  type DaySpan,
} from '../../packages/postgres-provider/src/day-spans.js';

const SPANS: readonly DaySpan[] = [
  {
    zone: 'America/Vancouver',
    boundary: '00:00:00',
    until: '2026-03-12T07:00:00.000000Z',
    untilDay: '2026-03-12',
    now: false,
  },
  {
    zone: "Quote'd/Town",
    boundary: '04:00:00',
    until: null,
    untilDay: null,
    now: true,
  },
];

test('a statement of a business that never changed stays as it is written', () => {
  for (const spans of [null, undefined])
    assert.deepEqual(calendarOfMoment('at', spans, '$1::text', '$2::time'), {
      zone: '$1::text',
      boundary: '$2::time',
    });
});

test('the zone and the hour are chosen by the moment, or by the day', () => {
  assert.deepEqual(calendarOfMoment('at', SPANS, '$1', '$2'), {
    zone: "(CASE WHEN (at) < '2026-03-12T07:00:00.000000Z'::timestamptz THEN 'America/Vancouver' ELSE $1 END)",
    boundary:
      "(CASE WHEN (at) < '2026-03-12T07:00:00.000000Z'::timestamptz THEN '00:00:00' ELSE $2 END)",
  });
  assert.ok(
    calendarOfDay('day', SPANS, '$1', '$2').zone.includes(
      "(day) < '2026-03-12'::date",
    ),
  );
  const ahead = SPANS.map((one, at) => ({ ...one, now: at === 0 }));
  assert.ok(
    calendarOfMoment('at', ahead, '$1', '$2').zone.endsWith(
      "THEN $1 ELSE 'Quote''d/Town' END)",
    ),
  );
});

/** They ask what day or hour it is NOW, or show the hour of one moment. */
const OF_NOW: Readonly<Record<string, string>> = {
  'calendar-action.ts': 'whether days follow each other over a change',
  'choice-memory.ts': 'when a choice was made last, as a person is told it',
  'opened-records.ts': 'the calendar is asked for that very moment',
  'pick-sheet-read.ts': 'the hour it is now',
  'press-steps.ts': 'the end of a day a person typed just now',
  'source-beside-run.ts': 'the hour a report was made',
  'source-report-run.ts': 'the hour a report was made',
  'time-read.ts': 'each entry keeps the zone it was clocked in',
  'zone-data-guard.ts': 'it compares two sets of time zone data',
};
test('a moment that the program makes a day of has the calendar it had', () => {
  const now = { zone: 'Now/Here', boundary: '00:00:00' };
  const at = (moment: string, spans: readonly DaySpan[] | null = SPANS) =>
    calendarAt(new Date(moment), spans, now).zone;
  assert.equal(at('2026-03-12T06:59:59.999Z'), 'America/Vancouver');
  assert.equal(at('2026-03-12T07:00:00.000Z'), "Quote'd/Town");
  assert.equal(at('2026-03-12T07:00:00.000Z', null), 'Now/Here');
});

/** In JavaScript too: a file that takes an hour the day begins off a moment. */
test('no other place takes the start of the day off a moment in JavaScript', () => {
  const folder = 'packages/postgres-provider/src/';
  assert.deepEqual(
    readdirSync(folder)
      .filter((name) => name.endsWith('.ts'))
      .filter((name) => {
        const text = readFileSync(folder + name, 'utf8');
        return (
          /[bB]oundary(?:\?)?\.split\(|closedThroughWords\(/u.test(text) &&
          !text.includes("from './day-spans.js'")
        );
      }),
    [],
  );
});

test('no other place works a day out of a moment by itself', () => {
  const folder = 'packages/postgres-provider/src/';
  const alone = readdirSync(folder)
    .filter((name) => name.endsWith('.ts'))
    .filter((name) => {
      const text = readFileSync(folder + name, 'utf8');
      const zones = text
        .split('AT TIME ZONE ')
        .slice(1)
        .filter((rest) => !rest.startsWith("'UTC'"));
      return zones.length > 0 && !text.includes("from './day-spans.js'");
    });
  assert.deepEqual(alone, Object.keys(OF_NOW));
});

test('who asks the calendar of a moment uses it in each statement', () => {
  // BATCH-303: the zone of today, bound beside it, would be the old fault again.
  const folder = 'packages/postgres-provider/src/';
  const ofToday = readdirSync(folder)
    .filter((name) => name.endsWith('.ts'))
    .filter((name) => {
      const text = readFileSync(folder + name, 'utf8');
      return (
        text.includes("from './day-spans.js'") &&
        /AT TIME ZONE \$\{\w+\(/u.test(text)
      );
    });
  assert.deepEqual(ofToday, [], 'BATCH-303 the zone of today for a moment');
});

test('no function of the database goes by the frozen calendar any more', () => {
  // BATCH-303: a migration that states one of them whole from an older text, and
  // is numbered after CALENDAR-SET-1, brings that reader back without a word.
  const picture = readFileSync('db/schema.snapshot.json', 'utf8');
  const reads = [
    ...picture.matchAll(/^ *"definition": ("CREATE OR REPLACE .*"),?$/gmu),
  ]
    .map(([, text]) => JSON.parse(text!) as string)
    .filter((text) => text.includes('inventory_tenant_calendars'))
    .map((text) => /(?:FUNCTION|PROCEDURE) ([\w.]+)\(/u.exec(text)![1]);
  assert.deepEqual(reads, ['platform.provision_inventory_scope']);
});
