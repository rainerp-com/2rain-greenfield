/**
 * CLOCKS-1: how a clock starts, as the form, the assistant, the approver and
 * the compiler see it; on PostgreSQL in clocks-repair and clocks-fabrication.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CLOCK_START_OPERATION_READER,
  clockStartProblem,
} from '../../packages/canonical-model/src/clock-starts.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import * as customization from '../../packages/customization/src/index.js';
import { clockStartKind } from '../../packages/customization/src/change-kinds/index.js';
import { clockStartChangeSentences } from '../../packages/customization/src/clock-start-words.js';
import { renderTimeClockIndicator } from '../../apps/web/src/surface-composition.js';
import {
  DAY,
  fabricationAuthored,
  REPAIR_CHOICES,
  repairBefore,
  start,
  STEP,
  STEP_PRICE,
  TASK_AMOUNT,
  TASK_AMOUNT_OPEN,
  TASK_PRICES,
  WORK_STEP_PRICE,
} from '../helpers/clocks-fixture.js';
import { applied, JOB_ID, TASK } from '../helpers/line-host-fixture.js';
import { readApp } from '../helpers/time-totals-fixture.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const NS = 'northstar.app';
const base = readApp();
const before = applied(base, repairBefore(base));
const after = applied(before, REPAIR_CHOICES);
const normal = (design: Json) =>
  normalizeApplicationPackage(structuredClone(design) as never);
const refusal = (design: Json, patch: unknown) => {
  const outcome = customization.applyCustomizationPatches(design, [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
  assert.equal(outcome.status, 'refused');
  return (outcome as { message: string }).message;
};
const targets = customization.customizationTargets(normal(before) as never);

test('both choices stand in the clock’s own binding, ask for the new reader, and come off without a trace', () => {
  const clocks = JSON.stringify(after.operations);
  assert.match(clocks, /"startsWithJob":\{/u);
  assert.match(clocks, /"jobAtEnd":"asks"/u);
  assert.match(clocks, /"named":\{/u);
  const floors = (design: Json) => postingOperationReaderFloors(normal(design));
  assert.ok(floors(after).includes(CLOCK_START_OPERATION_READER));
  assert.ok(!floors(before).includes(CLOCK_START_OPERATION_READER));
  const off = applied(after, [start(DAY, null), start(TASK, null)]);
  assert.deepEqual(off.operations, before.operations);
});

test('it is offered for the day and for work that belongs to a record, with the fields that can take the words', () => {
  assert.deepEqual(
    targets.clockStartOffers!.map(({ label, sort, of, fields }) => [
      label,
      sort,
      of,
      fields.map((field) => field.label),
    ]),
    [
      ['Tasks', 'work', 'Job', ['Description']],
      ['Work day', 'day', undefined, ['Name']],
    ],
  );
});

test('refused in words: nothing to change, no field, no answer for the end, a price that fills itself in', () => {
  assert.match(refusal(after, start(DAY, 'name', 'asks')), /already/u);
  assert.match(refusal(before, start(DAY, null)), /no such choice/u);
  assert.match(refusal(before, start(DAY, 'name')), /Say what End the day/u);
  assert.match(
    refusal(before, start(TASK, 'line_number')),
    /Choose one text field of Tasks: Description/u,
  );
  assert.match(
    refusal(before, {
      kind: 'declareClockStart',
      entity: JOB_ID,
      wordsField: `${NS}:field.custom_job_name`,
    }),
    /only where its records belong to one other record/u,
  );
  assert.equal(clockStartProblem(after), null);
  const design = structuredClone(after);
  const [out] = (design.operations as Json[]).filter(
    (one) => (one.timeClock as Json | undefined)?.jobAtEnd,
  );
  delete (out!.timeClock as Json).jobAtEnd;
  assert.match(clockStartProblem(design)!.rule, /The day can start with/u);
  // A name that numbers itself takes no words any more.
  const numbered = structuredClone(after);
  (numbered.fields as Json[]).find(
    (one) => one.fieldId === `${NS}:field.${DAY}_name`,
  )!.numbering = { kind: 'documentSequence' };
  assert.match(clockStartProblem(numbered)!.rule, /The day can start with/u);
  // A price that starts from the record it belongs to would charge it.
  const priced = structuredClone(after);
  const price = `${NS}:field.${TASK}_price`;
  (priced.fields as Json[]).push({
    fieldId: price,
    label: 'Price',
    entity: { targetId: `${NS}:entity.${TASK}` },
    fieldType: { kind: 'exactDecimalFieldType' },
  });
  priced.resolvedValues = [
    {
      kind: 'start',
      entityId: `${NS}:entity.${TASK}`,
      fieldId: price,
      relationId: `${NS}:relation.${TASK}_parent`,
    },
  ];
  assert.match(
    clockStartProblem(priced)!.rule,
    /“Price” of Tasks fills itself in/u,
  );
});

test('a price that is worked out charges named work too: refused with the choice, before it or after it; one without a value stays allowed', () => {
  const refused = (design: Json, step: unknown) => {
    const outcome = customization.applyCustomizationPatches(design, [
      customization.CustomizationPatchSchema.parse(step),
    ]);
    // A change that is not refused where it is made is refused by the compiler.
    return outcome.status === 'refused'
      ? outcome.message
      : (clockStartProblem((outcome as { authored: Json }).authored)?.rule ??
          'nothing said');
  };
  const filled =
    /“Amount” of Tasks fills itself in, so a Tasks somebody only named would be charged with nobody pricing it/u;
  const priced = applied(before, [...TASK_PRICES, TASK_AMOUNT]);
  assert.match(refused(priced, REPAIR_CHOICES[1]), filled);
  assert.ok(
    !customization
      .customizationTargets(normal(priced) as never)
      .clockStartOffers!.some((one) => one.sort === 'work'),
    'a type that prices itself is offered',
  );
  // The formula comes after the choice.
  assert.match(
    refused(applied(after, TASK_PRICES), TASK_AMOUNT),
    filled,
    'a formula added later charges named work',
  );
  // Price times quantity with both empty has no value: nobody is charged.
  const open = applied(before, [...TASK_PRICES, TASK_AMOUNT_OPEN]);
  assert.equal(clockStartProblem(applied(open, REPAIR_CHOICES)), null);
  // The other shop: the step takes its price from its work.
  const works = applied(fabricationAuthored(false), [WORK_STEP_PRICE]);
  const choice = start(STEP, 'name');
  assert.equal(clockStartProblem(applied(works, [choice])), null);
  assert.match(
    refused(applied(works, [STEP_PRICE]), choice),
    /“Price” of Step fills itself in/u,
  );
  assert.match(
    refused(applied(works, [choice]), STEP_PRICE),
    /“Price” of Step fills itself in/u,
  );
});

test('the approver reads what starts, what ends, who cannot, and that nothing charges named work', () => {
  const said = clockStartChangeSentences(before, after).join('\n');
  for (const part of [
    /The first clock a person starts on a job that day also starts their day, at the same minute: a Work day is made/u,
    /End the day asks first/u,
    /Who may not add a Work day or start the day cannot clock in on a job either/u,
    /On a Job a person may type what they do and clock in: a Tasks with that text in Description is made/u,
    /nothing charges it until somebody gives it one/u,
  ])
    assert.match(said, part);
  // Where a button bills hours at a rate kept elsewhere, that is said instead.
  const bills = (rate: Json) => ({
    ...after,
    documentGenerations: [
      {
        sourceEntityId: `${NS}:entity.${TASK}`,
        target: { lines: { kind: 'time', rate } },
      },
    ],
  });
  const words = (design: Json) =>
    clockStartChangeSentences(before, design).join('\n');
  assert.match(
    words(bills({ kind: 'linked' })),
    /It has no price: only its hours are billed, by the button that bills the time/u,
  );
  assert.match(words(bills({ kind: 'field' })), /nothing charges it until/u);
  assert.deepEqual(clockStartChangeSentences(after, after), []);
  assert.match(
    clockStartChangeSentences(after, before).join('\n'),
    /no longer starts the day/u,
  );
});

test('the bar asks before a day takes a job’s clock with it', () => {
  const entry = {
    entryId: 'a',
    revision: 1,
    entityId: `${NS}:entity.${DAY}`,
    recordId: 'r',
    blockId: 'b',
    startedAt: '2031-05-06T14:00:00Z',
    zone: null,
    stale: false,
    title: 'Ana Ruiz 2031-05-06',
  };
  const mine = {
    name: 'Ana Ruiz',
    flagOpenAfterHours: 12,
    entries: [
      { ...entry, day: true },
      { ...entry, entryId: 'j', title: 'Strip <it>' },
    ],
  };
  const bar = (ask: boolean) =>
    renderTimeClockIndicator(
      mine,
      () => 'Task',
      new Date('2031-05-06T15:00:00Z'),
      '/',
      ask,
    );
  assert.doesNotMatch(bar(false), /jobToo/u);
  assert.match(
    bar(true),
    /name="jobToo" value="yes"><button type="submit">End the day and the clock on Strip &lt;it&gt;</u,
  );
});

test('declareClockStart: the form and the assistant propose the same member', async () => {
  const offers = customization.changeKindOffers(clockStartKind, targets);
  const offer = offers.find((one) => (one as { sort: string }).sort === 'day');
  const input = customization.changeKindFormInput(clockStartKind, offer, {
    wordsField: `${NS}:field.${DAY}_name`,
    jobAtEnd: 'asks',
  });
  assert.deepEqual(input, REPAIR_CHOICES[0]);
  const [built] = customization.changeKindMembers(
    clockStartKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareClockStart'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-clock-start',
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
    'Clocking in on a job starts the day',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
