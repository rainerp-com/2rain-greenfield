/**
 * TIME-RULES-1: what a clock asks, as the form, the assistant, the approver and
 * the compiler see it, and the two sums a page shares with the writer; on
 * PostgreSQL in time-rules and time-rules-approved.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  breakSecondsOf,
  CLOCK_ASKS_OPERATION_READER,
  clockAsksOf,
  clockAsksProblem,
  endedPeriods,
  hoursToSeconds,
  timePeriodOf,
  withClockAsks,
} from '../../packages/canonical-model/src/clock-asks.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { buttonOffers } from '../../packages/canonical-model/src/step-catalog.js';
import { clockAsksKind } from '../../packages/customization/src/change-kinds/index.js';
import { clockAsksChangeSentences } from '../../packages/customization/src/clock-ask-words.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  beforeRules,
  DONE,
  FIRING,
  FIRING_ASKS,
  RESULT,
} from '../helpers/time-rules-fixture.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const NS = 'northstar.app';
const ENTITY = `${NS}:entity.${FIRING}`;
const before = beforeRules().authored as Json;
const run = (design: Json, patch: unknown) =>
  customization.applyCustomizationPatches(design, [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
const applied = (design: Json, patch: unknown) => {
  const outcome = run(design, patch);
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 500),
  );
  return (outcome as { authored: Json }).authored;
};
const refused = (design: Json, more: Json) => {
  const outcome = run(design, {
    kind: 'declareClockAsks',
    entity: ENTITY,
    ...more,
  });
  assert.equal(outcome.status, 'refused');
  return (outcome as { message: string }).message;
};
const after = applied(before, FIRING_ASKS);
const normal = (design: Json) =>
  normalizeApplicationPackage(structuredClone(design) as never);
const targets = customization.customizationTargets(normal(before) as never);
const pageOf = (design: Json) =>
  (design.surfaces as Json[]).find(
    (one) => one.surfaceId === `${NS}:surface.${FIRING}_detail`,
  )!.composition as { actions: Json[] };

test('a break is the longer of the two, never their sum, and never longer than the time', () => {
  const asks = { afterSeconds: 18_000, offSeconds: 1_800 };
  const pressed = (from: number, to: number | null) => [{ from, to }];
  assert.equal(breakSecondsOf(asks, [], 0, 18_000), 0, 'five hours sharp');
  assert.equal(breakSecondsOf(asks, [], 0, 18_001), 1_800);
  assert.equal(breakSecondsOf(asks, pressed(100, 700), 0, 21_600), 1_800);
  assert.equal(breakSecondsOf(asks, pressed(100, 2_800), 0, 21_600), 2_700);
  assert.equal(breakSecondsOf(asks, pressed(-50, null), 0, 600), 600);
  assert.equal(breakSecondsOf(null, [], 0, 90_000), 0);
  assert.deepEqual(
    ['5.00', '0.5', '0.33', '12', '1.234', '-1', ''].map(hoursToSeconds),
    [18_000, 1_800, 1_188, 43_200, null, null, null],
  );
});

test('a day lies in one week, two weeks or month, before and after the day the company names', () => {
  const at = (
    every: 'week' | 'twoWeeks' | 'month',
    from: string,
    day: string,
  ) => Object.values(timePeriodOf({ every, from }, day)).join(' ');
  assert.equal(at('week', '2025-01-06', '2025-05-11'), '2025-05-05 2025-05-11');
  assert.equal(at('week', '2025-01-06', '2024-12-31'), '2024-12-30 2025-01-05');
  assert.equal(
    at('twoWeeks', '2025-01-06', '2025-01-20'),
    '2025-01-20 2025-02-02',
  );
  assert.equal(
    at('month', '2025-01-26', '2025-03-01'),
    '2025-02-26 2025-03-25',
  );
  assert.equal(
    at('month', '2025-01-01', '2024-02-29'),
    '2024-02-01 2024-02-29',
  );
  assert.deepEqual(
    endedPeriods({ every: 'week', from: '2025-01-06' }, '2025-05-12', 2),
    [
      { from: '2025-05-05', to: '2025-05-11' },
      { from: '2025-04-28', to: '2025-05-04' },
    ],
  );
});

test('the choice stands in the clock’s own binding, asks for the new reader, and comes off without a trace', () => {
  const asks = clockAsksOf(after, ENTITY)!;
  assert.deepEqual(
    asks.atEnd!.map(({ kind }) => kind),
    ['text', 'choice', 'photo'],
  );
  assert.deepEqual(asks.breaks, {
    name: 'Tea',
    pressed: true,
    rule: { afterSeconds: 18_000, offSeconds: 1_800 },
  });
  const floors = (design: Json) => postingOperationReaderFloors(normal(design));
  assert.ok(floors(after).includes(CLOCK_ASKS_OPERATION_READER));
  assert.ok(!floors(before).includes(CLOCK_ASKS_OPERATION_READER));
  const { approveEvery: _every, approveFrom: _from, ...plain } = FIRING_ASKS;
  void _every;
  void _from;
  const once = applied(before, plain);
  const off = applied(once, { kind: 'declareClockAsks', entity: ENTITY });
  assert.deepEqual(off.operations, before.operations);
  assert.deepEqual(pageOf(off).actions, pageOf(before).actions);
  // Approved hours can still be opened again after the rule is gone.
  const none = applied(after, { kind: 'declareClockAsks', entity: ENTITY });
  const acts = (design: Json) =>
    (buttonOffers(design).get(ENTITY) ?? []).map(({ entry }) => entry.kind);
  assert.ok(acts(none).includes('takeHoursBack'));
  assert.ok(!acts(none).includes('approveHours'));
  assert.ok(!acts(before).includes('takeHoursBack'));
});

test('Clock out asks in the words and with the choices the fields have now', () => {
  const asked = (design: Json) =>
    (
      withClockAsks(design, pageOf(design)).actions.find(
        ({ actionId }) => actionId === `${NS}:action.${FIRING}_clock_out`,
      )!.inputs as Json[]
    ).map(({ label, required }) => [label, required]);
  assert.deepEqual(asked(after), [
    ['Note', false],
    ['What came out', true],
    ['Glaze', true],
    ['What kept you? (if your day began after 07:00)', false],
    ['Why more hours than planned? (if the hours pass the plan)', false],
  ]);
  assert.match(
    String(
      withClockAsks(after, pageOf(after)).actions.find(
        ({ actionId }) => actionId === `${NS}:action.${FIRING}_clock_out`,
      )!.description,
    ),
    /picture to this record under “Kiln picture”; where you cannot, the time says so\. When it ran longer than 5\.00 hours, 0\.50 hours are taken off as “Tea”\.$/u,
  );
  // Names of fields may be long; the page takes 240 characters of it.
  const long = structuredClone(after);
  (long.documentFields as Json[]).find(
    (one) => one.entityId === ENTITY,
  )!.label = 'Kiln '.repeat(40).trim();
  const told = String(
    withClockAsks(long, pageOf(long)).actions.find(
      ({ actionId }) => actionId === `${NS}:action.${FIRING}_clock_out`,
    )!.description,
  );
  assert.ok(told.length <= 240, told);
  assert.match(told, /the pictures this record asks for.*taken off as “Tea”/u);
  const renamed = structuredClone(after);
  const field = (renamed.fields as Json[]).find((f) => f.fieldId === RESULT)!;
  field.label = 'How the glaze came out';
  assert.equal(asked(renamed)[2]![0], 'How the glaze came out');
  // Nothing of it is stored in the design, and nothing is asked elsewhere.
  assert.deepEqual(withClockAsks(before, pageOf(before)), pageOf(before));
  assert.equal(
    pageOf(after).actions.filter(({ label }) => /Tea/u.test(String(label)))
      .length,
    2,
  );
});

test('refused in words: what the type does not have, half a rule, a day that is none, and approval without a corrector', () => {
  assert.match(refused(before, {}), /asks nothing yet/u);
  const { kind: _kind, entity: _entity, ...same } = FIRING_ASKS;
  void _kind;
  void _entity;
  assert.match(refused(after, same), /asks this already/u);
  assert.match(
    refused(before, { atEnd: [`${NS}:field.${FIRING}_planned_hours`] }),
    /texts, choices and files/u,
  );
  assert.match(refused(before, { breakAfter: '5' }), /Say both/u);
  assert.match(
    refused(before, { breakAfter: '5', breakOff: '5' }),
    /shorter than/u,
  );
  assert.match(
    refused(before, { breakAfter: 'five', breakOff: '1' }),
    /for example 5\.00/u,
  );
  assert.match(refused(before, { lateAfter: '7:00' }), /07:00/u);
  assert.match(refused(before, { overField: DONE }), /hours planned/u);
  assert.match(
    refused(before, { approveEvery: 'week', approveFrom: '2025-02-30' }),
    /YYYY-MM-DD/u,
  );
  assert.match(
    refused(before, { approveEvery: 'month', approveFrom: '2025-01-31' }),
    /first 28 days/u,
  );
  const alone = structuredClone(after);
  alone.operations = (alone.operations as Json[]).filter(
    (one) => (one.timeClock as Json | undefined)?.operation !== 'correct',
  );
  assert.match(clockAsksProblem(alone)!.rule, /Add “Correct time” first/u);
  // What the compiler writes is never an author's.
  const worded = structuredClone(after);
  const clockIn = (worded.operations as Json[]).find(
    (one) =>
      (one.timeClock as Json | undefined)?.operation === 'clockIn' &&
      (one.timeClock as Json).entityId === ENTITY,
  )!;
  (clockIn.timeClock as { asks: { atEnd: Json[] } }).asks.atEnd[0]!.label =
    'Something else';
  assert.ok(clockAsksProblem(worded));
});

test('the approver reads what is asked, that the longer break counts, and that nobody gets a new right', () => {
  const said = clockAsksChangeSentences(before, after).join('\n');
  for (const words of [
    /Before a clock on Glaze firings ends, its person answers: What came out, Glaze, Kiln picture/u,
    /longer than 5\.00 hours, 0\.50 hours are taken off as “Tea”/u,
    /The longer of the two breaks counts, never both\./u,
    /starts later than 07:00, they are asked: “What kept you\?”/u,
    /pass its Planned hours/u,
    /can approve the hours of a week once it is over/u,
    /It gives nobody a new right\./u,
  ])
    assert.match(said, words);
  assert.deepEqual(clockAsksChangeSentences(after, after), []);
  assert.match(
    clockAsksChangeSentences(after, before).join('\n'),
    /What was approved stays closed until the approval is taken back\./u,
  );
});

test('declareClockAsks: the form and the assistant propose the same member', async () => {
  const offers = customization.changeKindOffers(clockAsksKind, targets);
  const offer = offers.find(
    (one) => (one as { entityId: string }).entityId === ENTITY,
  );
  const { kind: _kind, entity: _entity, ...typed } = FIRING_ASKS;
  void _kind;
  void _entity;
  const input = customization.changeKindFormInput(clockAsksKind, offer, {
    ...Object.fromEntries(
      Object.entries(typed).filter(([name]) => name !== 'atEnd'),
    ),
    ...Object.fromEntries(typed.atEnd.map((id) => [`atEnd:${id}`, 'yes'])),
  } as never);
  assert.deepEqual(input, FIRING_ASKS);
  const [built] = customization.changeKindMembers(
    clockAsksKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareClockAsks'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-clock-asks',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Nobody clocks out without saying what came out of the kiln',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
