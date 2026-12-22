/**
 * X7-DATE-MATHS: date-time maths in the one derived-value expression language
 * (durations, shifts, derived date and date-time targets) and two date-times
 * compared in a validation. Each discriminating test names the check whose
 * removal reds it (test/evidence/X7-DATE-MATHS.expected-red.json).
 *
 * The zone is America/Toronto: clocks skip 02:00-03:00 on 2026-03-08 and
 * repeat 01:00-02:00 on 2026-11-01.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withoutBooks } from '../helpers/application-before-stock-count-workflow.js';
import {
  resolveTypedEntry,
  type SavedDateTime,
} from '../../packages/canonical-model/src/date-time-field.js';
import { wallTimeInstant } from '../../packages/canonical-model/src/date-maths.js';
import { bindLiteralValidation } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  DATE_MATHS_OPERATION_READER,
  derivedOperandsChanged,
  evaluateDerivedChain,
  lineTotalsReaderFloors,
  parseCompiledDerivedFields,
  sameStoredOperand,
  type CompiledDerivedField,
} from '../../packages/canonical-model/src/line-totals.js';
import { observeValidationRefusals } from '../../packages/runtime/src/formula-validation.js';
import {
  backAfterOut,
  BACK,
  CHARGE,
  dateMathsAuthored,
  DAYS_CHARGED,
  DUE_BACK,
  duration,
  f,
  HOURLY_RATE,
  HOURS,
  hoursDerivation,
  lit,
  LOCAL_START,
  OUT,
  shift,
  SOLD,
  WARRANTY_DAYS,
  WARRANTY_END,
} from '../helpers/date-maths-fixture.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import {
  compileRental,
  l,
  LINES,
  op as operation,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import { withoutCommerceReaders } from '../helpers/without-stated-total.js';

const ZONE = 'America/Toronto';
const bind = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
const fixture = dateMathsAuthored();
const bound = (() => {
  const result = bind(fixture);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  return result.binding;
})();
const lines = bound.derived.get(LINES)!;

function refuses(authored: Authored, message: string, reason: string) {
  const result = bind(authored);
  assert.equal(result.status, 'refused', reason);
  assert.equal(result.status === 'refused' && result.message, message, reason);
}
/** The fixture with one derivation replaced. */
function withDerivation(fieldId: string, expression: unknown): Authored {
  const authored = dateMathsAuthored({ validation: false });
  authored.derivedDecimals = [
    ...(authored.derivedDecimals as { fieldId: string }[]).filter(
      (entry) => entry.fieldId !== fieldId,
    ),
    { ...hoursDerivation, fieldId, expression },
  ];
  return authored;
}

/** A company-captured date-time, resolved as typed entry in Toronto. */
function at(civil: string, offsetSeconds?: number, zone = ZONE): SavedDateTime {
  const entry = resolveTypedEntry(civil, zone, offsetSeconds);
  assert.ok(entry.status === 'resolved', JSON.stringify(entry));
  return {
    schemaVersion: 'northstar.date-time-value/v1',
    instant: entry.instant,
    civil: entry.civil,
    offsetSeconds: entry.offsetSeconds,
    zone,
    tzdbVersion: '2025a',
    zoneSource: {
      kind: 'companyBusinessCalendar',
      companyId: '00000000-0000-4000-8000-000000000001',
      calendarId: 'calendar',
      dayBoundary: '00:00:00.000',
    },
  };
}
const derive = (values: Record<string, unknown>) =>
  evaluateDerivedChain(lines, values);

test('X7 binder: date maths binds in evaluation order and raises operation reader 19', () => {
  const order = lines.map(({ fieldId }) => fieldId);
  assert.ok(
    order.indexOf(HOURS) < order.indexOf(CHARGE),
    'a charge that reads hours is evaluated before them',
  );
  const byId = new Map(lines.map((entry) => [entry.fieldId, entry]));
  assert.equal(byId.get(WARRANTY_END)?.valueType, 'date');
  assert.equal(byId.get(DUE_BACK)?.valueType, 'dateTime');
  assert.equal(byId.get(HOURS)?.valueType, undefined);
  assert.equal(bound.dateMaths, true);
  const floors = lineTotalsReaderFloors(normalizeApplicationPackage(fixture));
  assert.equal(floors?.dateMaths, true);
  assert.equal(DATE_MATHS_OPERATION_READER, 19);
  // The pinned list reads back exactly; an older reader's shape refuses.
  const pinned = JSON.parse(JSON.stringify(lines)) as unknown[];
  assert.deepEqual(parseCompiledDerivedFields(pinned), lines);
  const forged = pinned.map((entry) =>
    (entry as CompiledDerivedField).valueType
      ? { ...(entry as object), scale: 2 }
      : entry,
  );
  assert.equal(parseCompiledDerivedFields(forged), null);
});

test('X7 evaluator: hours are rounded once from the exact elapsed time, and the charge reads the rounded hours', () => {
  const { values } = derive({
    [OUT]: at('2026-03-02T09:00'),
    [BACK]: at('2026-03-03T10:20'),
    [HOURLY_RATE]: '12.5',
  });
  // 25 h 20 min = 25.333... h stores 25.33; 25.33 x 12.5 = 316.625 -> 316.63.
  assert.equal(values[HOURS], '25.33');
  assert.equal(values[CHARGE], '316.63');
  // A part day is a whole day charged (ceiling).
  assert.equal(values[DAYS_CHARGED], '2');
  // 1 h 29 min 30 s is 1.49 h: rounded once to the hour it is 1, where
  // rounding to the minute first (90) and then to the hour would give 2.
  const once = evaluateDerivedChain(
    [
      {
        ...lines.find(({ fieldId }) => fieldId === HOURS)!,
        scale: 0,
        expression: duration('hours', f(OUT), f(BACK), 0) as never,
      },
    ],
    {
      [OUT]: at('2026-03-02T09:00'),
      [BACK]: at('2026-03-02T10:29:30'),
    },
  );
  assert.equal(once.values[HOURS], '1');
});

test('X7 evaluator: an absent date or date-time withholds every value that reads it, never zero', () => {
  const { values } = derive({
    [OUT]: at('2026-03-02T09:00'),
    [BACK]: null,
    [HOURLY_RATE]: '12.5',
    [SOLD]: null,
    [WARRANTY_DAYS]: '365',
  });
  assert.equal(values[HOURS], null, 'an absent return was counted as zero');
  assert.equal(
    values[DAYS_CHARGED],
    null,
    'an absent return was counted as zero',
  );
  assert.equal(values[CHARGE], null, 'a charge was priced from no hours');
  assert.equal(values[WARRANTY_END], null, 'an absent sale date became a date');
  // The due-back date-time still derives from the hand-out alone.
  assert.equal(
    (values[DUE_BACK] as SavedDateTime).civil,
    '2026-03-04T09:00:00.000',
  );
});

test('X7 evaluator: across the fall-back change a civil day is one day charged, not two', () => {
  // 09:00 EDT to 09:00 EST is 25 elapsed hours but one day on the clock.
  const { values } = derive({
    [OUT]: at('2026-10-31T09:00'),
    [BACK]: at('2026-11-01T09:00'),
    [HOURLY_RATE]: '1',
  });
  assert.equal(values[HOURS], '25');
  assert.equal(
    values[DAYS_CHARGED],
    '1',
    'civil days were counted from elapsed time (a 25-hour day charged as two)',
  );
  // Two date-times captured in different zones have no one clock for days.
  const crossed = derive({
    [OUT]: at('2026-03-02T09:00'),
    [BACK]: at('2026-03-03T09:00', undefined, 'America/Vancouver'),
  });
  assert.equal(crossed.outcomes.get(DAYS_CHARGED)?.kind, 'zoneMismatch');
});

test('X7 fix round F1: civil days count whole resolved-boundary days; an hour inside the repeated fall-back hour is one day charged, not zero', () => {
  // Fall back: the first 01:30 (EDT) to the second 01:30 (EST) is one hour
  // of a 25-hour civil day. Ceiling charges one day, never zero.
  const first = at('2026-11-01T01:30', -14_400);
  const second = at('2026-11-01T01:30', -18_000);
  assert.ok(Date.parse(second.instant) > Date.parse(first.instant));
  const repeated = derive({ [OUT]: first, [BACK]: second });
  assert.equal(
    repeated.values[DAYS_CHARGED],
    '1',
    'an hour inside a repeated wall time was charged as zero civil days',
  );
});

test('X7 fix round F1: across the spring gap, a return at the next resolved boundary is one civil day, not two', () => {
  // Spring forward: 02:30 to the next day's 02:30, which the clocks skip and
  // which resolves to 03:00 EDT, is exactly one civil day, not two.
  const gap = derive({
    [OUT]: at('2026-03-07T02:30'),
    [BACK]: at('2026-03-08T03:00'),
  });
  assert.equal(
    gap.values[DAYS_CHARGED],
    '1',
    'a return at the gap-resolved boundary was charged as two civil days',
  );
  // The remainder is a fraction of its own day: 12 h of the 25-hour fall-back
  // day is 0.48 day, and backwards is negative, rounded once by the mode.
  const fraction = (from: SavedDateTime, to: SavedDateTime, scale: number) =>
    evaluateDerivedChain(
      [
        {
          ...lines.find(({ fieldId }) => fieldId === DAYS_CHARGED)!,
          scale,
          expression: duration(
            'days',
            f(OUT),
            f(BACK),
            scale,
            'floor',
          ) as never,
        },
      ],
      { [OUT]: from, [BACK]: to },
    ).values[DAYS_CHARGED];
  assert.equal(
    fraction(at('2026-11-01T00:00'), at('2026-11-01T11:00'), 2),
    '0.48',
  );
  assert.equal(
    fraction(at('2026-03-04T09:00'), at('2026-03-02T09:00'), 0),
    '-2',
  );
  assert.equal(
    fraction(at('2026-03-04T09:00'), at('2026-03-02T08:00'), 0),
    '-3',
  );
});

test('X7 fix round F2: a derived value reads a changed operand or keeps its stored value; a new tz database alone is no change', () => {
  const out = at('2026-10-31T09:00');
  assert.ok(sameStoredOperand(out, { ...out, tzdbVersion: '2026f' }));
  assert.ok(!sameStoredOperand(out, at('2026-10-31T10:00')));
  assert.ok(sameStoredOperand('12.50', '12.5'));
  assert.ok(!sameStoredOperand(null, '0'));
  const due = lines.find(({ fieldId }) => fieldId === DUE_BACK)!;
  assert.equal(derivedOperandsChanged(due, new Set([l('item')])), false);
  assert.equal(derivedOperandsChanged(due, new Set([OUT])), true);
  const charge = lines.find(({ fieldId }) => fieldId === CHARGE)!;
  assert.equal(derivedOperandsChanged(charge, new Set([HOURS])), true);
});

test('X7 fix round F3: a civil date in years 0001-0099 is rebuilt in its own century', () => {
  assert.equal(
    wallTimeInstant(Date.parse('0099-12-31T12:00:00.000Z'), 'UTC'),
    Date.parse('0099-12-31T12:00:00.000Z'),
    'a year 0-99 was rebuilt as 1900-1999',
  );
  const early = resolveTypedEntry('0100-01-01T12:00', 'UTC');
  assert.ok(early.status === 'resolved', JSON.stringify(early));
  assert.equal(early.instant, '0100-01-01T12:00:00.000Z');
  const ninetyNine = resolveTypedEntry('0099-12-31T12:00', 'UTC');
  assert.ok(ninetyNine.status === 'resolved', JSON.stringify(ninetyNine));
  assert.equal(
    ninetyNine.instant,
    '0099-12-31T12:00:00.000Z',
    'a year 0-99 was rebuilt as 1900-1999',
  );
  const before = derive({ [OUT]: at('0100-01-01T12:00', undefined, 'UTC') })
    .values[DUE_BACK] as SavedDateTime;
  // The due-back shift is two civil days forward from 0100-01-01.
  assert.equal(before.instant, '0100-01-03T12:00:00.000Z');
});

test('X7 shift: a civil day into the DST gap resolves to the first valid instant after it; into a repeated hour, to the earlier one', () => {
  // 2026-03-06 02:30 + 2 days = 2026-03-08 02:30, which the clocks skip.
  const gap = derive({ [OUT]: at('2026-03-06T02:30') }).values[
    DUE_BACK
  ] as SavedDateTime;
  assert.equal(
    gap.instant,
    '2026-03-08T07:00:00.000Z',
    'a wall time in the DST gap did not resolve to the first instant after it',
  );
  assert.equal(gap.civil, '2026-03-08T03:00:00.000');
  assert.equal(gap.offsetSeconds, -14_400);
  // 2026-10-30 01:30 + 2 days = 2026-11-01 01:30, which happens twice.
  const repeat = derive({ [OUT]: at('2026-10-30T01:30') }).values[
    DUE_BACK
  ] as SavedDateTime;
  assert.equal(
    repeat.instant,
    '2026-11-01T05:30:00.000Z',
    'a repeated wall time did not resolve to the earlier instant',
  );
  assert.equal(repeat.offsetSeconds, -14_400);
  // The capture is the operand's: same zone and company calendar.
  assert.deepEqual(repeat.zoneSource, at('2026-10-30T01:30').zoneSource);
  assert.equal(
    wallTimeInstant(Date.UTC(2026, 2, 8, 2, 59, 59, 999), ZONE),
    Date.UTC(2026, 2, 8, 7),
  );
});

test('X7 shift: a date moves on the calendar, and past year 9999 is an overflow', () => {
  const leap = derive({ [SOLD]: '2028-02-28', [WARRANTY_DAYS]: '1' });
  assert.equal(leap.values[WARRANTY_END], '2028-02-29');
  const year = derive({ [SOLD]: '2026-03-01', [WARRANTY_DAYS]: '365' });
  assert.equal(year.values[WARRANTY_END], '2027-03-01');
  const back = derive({ [SOLD]: '2026-03-01', [WARRANTY_DAYS]: '-1' });
  assert.equal(back.values[WARRANTY_END], '2026-02-28');
  const far = derive({ [SOLD]: '9999-12-31', [WARRANTY_DAYS]: '1' });
  assert.equal(far.outcomes.get(WARRANTY_END)?.kind, 'overflow');
});

test('X7 binder: a date and a date-time are never converted', () => {
  refuses(
    withDerivation(HOURS, duration('days', f(SOLD), f(OUT), 0)),
    'A duration reads two dates or two date-times; a date and a date-time are never converted.',
    'a duration between a date and a date-time was admitted',
  );
  refuses(
    withDerivation(WARRANTY_END, shift('hours', f(OUT), lit('2'))),
    'A derived date fills a date field, and a derived date-time a date-time field.',
    'a date-time was stored in a date field',
  );
  // Mixed operands in a validation refuse too.
  const normalized = normalizeApplicationPackage(dateMathsAuthored());
  const mixed = bindLiteralValidation(
    {
      ...backAfterOut,
      predicate: {
        ...backAfterOut.predicate,
        right: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: SOLD,
          select: 'value',
        },
      },
    } as never,
    normalized as never,
  );
  assert.equal(mixed.status, 'refused');
});

test('X7 binder: a duration is rounded once, no finer than the field it fills', () => {
  refuses(
    withDerivation(HOURS, duration('hours', f(OUT), f(BACK), 4)),
    'A duration is rounded once: declare its scale no finer than the field it fills.',
    'a duration finer than its field was admitted (rounded twice)',
  );
});

test('X7 binder: per-record zones, number positions, fractions and absence defaults refuse by name', () => {
  refuses(
    withDerivation(HOURS, duration('days', f(LOCAL_START), f(BACK), 0)),
    'Civil days between per-record-zone date-times is a named gap; use hours.',
    'civil days on a per-record zone',
  );
  refuses(
    withDerivation(DUE_BACK, shift('days', f(LOCAL_START), lit('1'))),
    'Moving a per-record-zone date-time by civil days is a named gap; use hours.',
    'a civil-day shift on a per-record zone',
  );
  refuses(
    withDerivation(HOURS, {
      kind: 'arithmetic',
      operator: 'add',
      left: f(OUT),
      right: lit('1'),
    }),
    'A date or date-time is not a number: measure it with a duration.',
    'a date-time read as a number',
  );
  refuses(
    withDerivation(WARRANTY_END, shift('days', f(SOLD), lit('1.5'))),
    'Move a date by a whole number: a whole-number field or literal, with no currency or unit.',
    'a fractional shift',
  );
  refuses(
    withDerivation(WARRANTY_END, shift('hours', f(SOLD), lit('1'))),
    'A date moves by whole days; hours and minutes need a date-time.',
    'a date moved by hours',
  );
  refuses(
    withDerivation(HOURS, duration('hours', f(SOLD), f(WARRANTY_END), 0)),
    'A date has no time of day: measure between dates in days.',
    'hours between dates',
  );
  const defaulted = dateMathsAuthored({ validation: false });
  defaulted.derivedDecimals = (defaulted.derivedDecimals as object[]).map(
    (entry) =>
      (entry as { fieldId: string }).fieldId === HOURS
        ? { ...entry, absentAs: [{ fieldId: BACK, value: '0' }] }
        : entry,
  );
  refuses(
    defaulted,
    'An absence default is a number; an absent date or date-time stays absent.',
    'an absent date-time defaulted',
  );
});

test('X7 fix round F4: a fractional absence default on a whole-number shift amount refuses at compile', () => {
  const withDefault = (value: string): Authored => {
    const authored = dateMathsAuthored({ validation: false });
    authored.derivedDecimals = (authored.derivedDecimals as object[]).map(
      (entry) =>
        (entry as { fieldId: string }).fieldId === WARRANTY_END
          ? { ...entry, absentAs: [{ fieldId: WARRANTY_DAYS, value }] }
          : entry,
    );
    return authored;
  };
  const fractional = bind(withDefault('0.5'));
  assert.equal(
    fractional.status,
    'refused',
    'a fractional default on a whole-number shift amount compiled',
  );
  assert.match(
    fractional.status === 'refused' ? fractional.message : '',
    /^An absence default fits its operand: 0\.5 needs at most 0 decimal places/u,
  );
  // A whole default binds, and a row that omits the amount moves by it.
  const whole = bind(withDefault('30'));
  assert.ok(whole.status === 'bound', JSON.stringify(whole));
  const chain = whole.binding.derived.get(LINES)!;
  assert.equal(
    evaluateDerivedChain(chain, { [SOLD]: '2026-03-01', [WARRANTY_DAYS]: null })
      .values[WARRANTY_END],
    '2026-03-31',
  );
});

test('X7 validation: two date-times compare by instant; a literal or the business date refuses', () => {
  const normalized = normalizeApplicationPackage(dateMathsAuthored());
  const bound = bindLiteralValidation(
    backAfterOut as never,
    normalized as never,
  );
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  const refusals = (back: SavedDateTime) =>
    observeValidationRefusals([bound.binding], {
      operationId: operation('lines_create'),
      businessDate: '2026-03-02',
      values: { [OUT]: at('2026-11-01T01:30', -14_400), [BACK]: back },
    }).map(({ ruleId }) => ruleId);
  // In the repeated hour, 01:15 EST (06:15Z) is after 01:30 EDT (05:30Z)
  // although its civil text sorts first: instants are compared, not text.
  assert.deepEqual(refusals(at('2026-11-01T01:15', -18_000)), []);
  assert.deepEqual(refusals(at('2026-11-01T01:15', -14_400)), [
    backAfterOut.ruleId,
  ]);
  const businessDate = bindLiteralValidation(
    {
      ...backAfterOut,
      predicate: {
        ...backAfterOut.predicate,
        right: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: 'northstar.runtime:field.business_date',
          select: 'value',
        },
      },
    } as never,
    normalized as never,
  );
  assert.equal(businessDate.status, 'refused');
});

test('X7 compiler: date maths compiles, raises the operation floor to 19, and pins the targets out of every input', () => {
  // The composed fixture also declares the commerce readers and, since
  // ACCOUNT-MAP-1, Books' account-map reader, which sit above date maths;
  // isolate it so the floor measures date maths alone.
  const result = compileRental(
    withoutBooks(withoutCommerceReaders(dateMathsAuthored())),
  );
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
  );
  const reference = result.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!;
  assert.equal(
    reference.requiredRuntimeCapability.minimumVersion,
    DATE_MATHS_OPERATION_READER,
    'date maths did not raise the operation floor',
  );
  const decode = (hash: string) =>
    JSON.parse(
      new TextDecoder().decode(
        result.bundle.artifacts.find((a) => a.contentHash === hash)!
          .canonicalBytes,
      ),
    ) as Record<string, unknown>;
  const manifest = decode(reference.artifactRoot);
  const chunks =
    (manifest.chunks as { contentHash: string }[] | undefined) ?? [];
  const operations = (
    chunks.length
      ? chunks.map(({ contentHash }) => decode(contentHash))
      : [manifest]
  ).flatMap(
    (part) =>
      (part.operations as
        | {
            operationId: string;
            inputContract?: {
              fields: { fieldId: string }[];
              derivedFields?: CompiledDerivedField[];
            };
          }[]
        | undefined) ?? [],
  );
  const create = operations.find(
    ({ operationId }) => operationId === operation('lines_create'),
  )!;
  const derivedIds = create.inputContract!.derivedFields!.map((d) => d.fieldId);
  for (const id of [HOURS, DAYS_CHARGED, CHARGE, WARRANTY_END, DUE_BACK])
    assert.ok(derivedIds.includes(id), id);
  assert.ok(
    create.inputContract!.fields.every(
      ({ fieldId }) => !derivedIds.includes(fieldId),
    ),
    'a derived date or date-time is offered as input',
  );
});
