/**
 * BILL-LINES-STAGE-1: the one choice "Billed in these stages". What it
 * writes, what a design that says nothing means, that form and assistant
 * draft the same bytes, and what author and approver read.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billStageAnswers,
  lineBillingTotal,
  timeBillingForms,
} from '../../apps/web/src/customize-screen.js';
import {
  billStagesOf,
  chosenBillStages,
  isCalledOff,
  isCancelledEnd,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  billStageChanges,
  billStagesSentence,
} from '../../packages/customization/src/bill-stage-words.js';
import { draftDocumentGenerationFromInput } from '../../packages/customization/src/document-generation-draft.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
  matchesLinkedDocument,
  draftLineBilling,
  draftTimeBilling,
  lineBillingKey,
  lineBillingTargets,
  takenBillingTargets,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  renderReleaseDiff,
  timeBillingTargets,
  type CustomizationPatch,
  type DiffDefinition,
} from '../../packages/customization/src/index.js';
import {
  draftRecordAdditions,
  recordAdditionOffers,
  savedRecordAdditions,
} from '../../packages/customization/src/record-additions.js';
import {
  BEFORE_BUTTONS,
  BILL,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const JOB = 'custom_orders';
const state = (name: string) => `${NS}:state.${JOB}_${name}`;
/** The form's own record with lines and clocked time, and no button yet. */
const { authored } = timeBillingAuthored(BEFORE_BUTTONS, [
  (now) =>
    draftLinkedDocument(
      now,
      `${NS}:entity.location`,
      'Orders',
      'exactDecimal',
      {
        linesLabel: 'Order lines',
        valueLabel: 'Quantity',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: `${NS}:entity.party` },
        reference: { label: 'Product', target: `${NS}:entity.item` },
        stock: 'demandAndTake',
        timeEntries: true,
      },
    ),
]);
const bills = lineBillingTargets(authored).filter(
  (t) =>
    t.source === `${NS}:entity.${JOB}` && t.document === `${NS}:entity.${BILL}`,
);
const times = timeBillingTargets(authored).filter((t) =>
  t.mapping.startsWith(`["${NS}:entity.${JOB}"`),
);
const applied = (from: Row, patch: unknown): Row => {
  const result = applyCustomizationPatches(
    from as never,
    [patch as CustomizationPatch],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as unknown as Row;
};
const normalized = (d: Row) =>
  structuredClone(normalizeApplicationPackage(d)) as unknown as DiffDefinition;
const said = (from: Row, to: Row) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(from),
    to: normalized(to),
    storage: [],
  }).text;
const lifecycle = (entity: string, more: Row): Row => ({
  kind: 'extendLifecycle',
  entity,
  states: [],
  transitions: [],
  ...more,
});

test('a cancelled end is told by its marks, never by its name', () => {
  const move = (from: string, to: string, cancels = false) => ({
    from,
    to,
    cancels,
  });
  const close = move('open', 'closed');
  const cancel = move('open', 'cancelled', true);
  assert.equal(isCancelledEnd('cancelled', [close, cancel], false), true);
  assert.equal(
    isCancelledEnd('closed', [close, cancel], false),
    false,
    'an end reached by an ordinary action was taken for a cancelled one',
  );
  // Named "cancelled", with neither mark: not guessed.
  assert.equal(
    isCancelledEnd('cancelled', [move('open', 'cancelled')], false),
    false,
    'a stage was taken for a cancelled one without a mark',
  );
  assert.equal(
    isCancelledEnd('cancelled', [move('open', 'cancelled')], true),
    true,
  );
  // One way in that does not cancel, or a way out: not a cancelled end.
  assert.equal(
    isCancelledEnd('closed', [close, move('late', 'closed', true)], false),
    false,
  );
  assert.equal(
    isCancelledEnd('cancelled', [cancel, move('cancelled', 'open')], true),
    false,
  );
  // An action that stays in the stage leads nowhere.
  assert.equal(
    isCancelledEnd('cancelled', [cancel, move('cancelled', 'cancelled')], true),
    true,
  );
});

test('the lines button lists every stage of its record and marks the cancelled one', () => {
  assert.equal(bills.length, 1);
  assert.deepEqual(
    bills[0]!.stages?.map((s) => [s.label, s.cancelled, s.unmarkedEnd]),
    [
      ['Draft', false, false],
      ['Open', false, false],
      ['Closed', false, false],
      ['Cancelled', true, false],
    ],
  );
  assert.deepEqual(times[0]!.stages, bills[0]!.stages);
});

test('form and assistant draft the same choice, in the order of the stages; none ticked keeps the bytes', () => {
  const key = lineBillingKey(bills[0]!);
  const ticked = billStageAnswers({
    billMapping: key,
    label: 'Bill lines',
    [`billStage_${state('closed')}`]: state('closed'),
    [`billStage_${state('open')}`]: state('open'),
  });
  const { member, stages } = draftLineBilling(
    bills,
    key,
    'Bill',
    {},
    undefined,
    ticked,
  );
  assert.deepEqual(member.gate, { states: [state('open'), state('closed')] });
  assert.equal(stages, 'Billed only while the record is “Open” or “Closed”.');
  const ai = (input: Row) =>
    draftDocumentGenerationFromInput(
      { lineBilling: bills, timeBilling: times },
      { kind: 'declareDocumentGeneration', label: 'Bill', ...input },
    );
  assert.deepEqual(
    ai({
      billMapping: key,
      whenStates: [state('closed'), state('open')],
    }),
    member,
  );
  const plain = draftLineBilling(
    bills,
    key,
    'Bill',
    {},
    undefined,
    billStageAnswers({}),
  );
  assert.ok(!('gate' in plain.member));
  assert.equal(
    plain.stages,
    'Billed in every stage except “Cancelled”. “Cancelled” counts as cancelled because it is a last stage marked Blocked, also for records already in it: what is still owed there is not billed by a button. To bill it there, choose the stages.',
  );

  const time = {
    mapping: times[0]!.mapping,
    rate: times[0]!.rates[0]!.id,
    rounding: 'exact',
    detail: 'total',
    describe: times[0]!.describe[0]!.id,
  };
  const timed = draftTimeBilling(times, 'Bill', time, ticked);
  assert.deepEqual(timed.gate, member.gate);
  assert.deepEqual(ai({ time, whenStates: ticked }), timed);
  assert.ok(!('gate' in draftTimeBilling(times, 'Bill', time)));
  assert.throws(
    () =>
      draftTimeBilling(
        times,
        'Bill',
        { ...time, approvedStates: [state('open')] },
        ticked,
      ),
    /not both\.$/u,
  );
  assert.match(
    timeBillingForms(times),
    /<legend>Billed in these stages<\/legend>/u,
  );
});

test('a stage of another record, or one that is not listed, is refused in words', () => {
  assert.throws(
    () =>
      draftLineBilling(
        bills,
        lineBillingKey(bills[0]!),
        'Bill',
        {},
        undefined,
        [`${NS}:state.custom_jobs_open`],
      ),
    /^Error: Choose listed stages in which it is billed: Draft, Open, Closed, Cancelled\.$/u,
    'a stage of another record was accepted',
  );
});

test('the button keeps its chosen stages, also for a draft at Issue', () => {
  const { member } = draftLineBilling(
    bills,
    lineBillingKey(bills[0]!),
    'Bill again',
    {},
    undefined,
    [state('open'), state('closed')],
  );
  const to = applied(authored, member);
  const button = (to.documentGenerations as Row[]).find(
    (g) => g.label === 'Bill again',
  ) as unknown as {
    gateStateIds: string[];
    target: { holdStateIds: string[] };
  };
  const states = [state('open'), state('closed')];
  assert.deepEqual(button.gateStateIds, states);
  assert.deepEqual(button.target.holdStateIds, states);
  assert.deepEqual(chosenBillStages(button), states);
  assert.match(said(authored, to), /\(when it is “Open” and “Closed”\)/u);
  assert.doesNotMatch(said(authored, to), /in every stage except/u);
});

test('the approver reads where nothing is billed, and when a later change starts or stops it', () => {
  const entity = `${NS}:entity.${JOB}`;
  const { member } = draftLineBilling(
    bills,
    lineBillingKey(bills[0]!),
    'Bill again',
  );
  const to = applied(authored, member);
  assert.match(
    said(authored, to),
    /“Bill again” bills a “Orders” in every stage except “Cancelled”\./u,
    'the approver is not told where nothing is billed',
  );
  const blocked =
    /“Cancelled” counts as cancelled because it is a last stage marked Blocked, also for records already in it: what is still owed there is not billed by a button\. To bill it there, choose the stages\./u;
  assert.match(
    said(authored, to),
    blocked,
    'the approver does not read what the mark Blocked does',
  );
  assert.match(billStagesSentence(bills[0]!.stages, undefined), blocked);
  // An action that leads on from Cancelled: it is billed there again.
  const reopened = applied(
    to,
    lifecycle(entity, {
      transitions: [{ label: 'Reopen', from: 'Cancelled', to: 'Open' }],
    }),
  );
  assert.match(
    said(to, reopened),
    /“Bill again” bills a “Orders” that is “Cancelled” again\./u,
  );
  // A new cancelled end stops it.
  const refused = applied(
    to,
    lifecycle(entity, {
      states: [{ label: 'Refused' }],
      transitions: [
        { label: 'Refuse', from: 'Open', to: 'Refused', cancels: true },
      ],
    }),
  );
  assert.match(
    said(to, refused),
    /“Bill again” does not bill a “Orders” that is “Refused”: that is a cancelled record\. A draft made before stays, but can no longer be issued/u,
  );
  // Refused is marked as cancelling, not Blocked; a Blocked end says so.
  assert.doesNotMatch(said(to, refused), /marked Blocked/u);
  assert.match(
    said(
      to,
      applied(
        to,
        lifecycle(entity, {
          states: [{ label: 'Failed', role: 'blocked' }],
          transitions: [{ label: 'Fail', from: 'Open', to: 'Failed' }],
        }),
      ),
    ),
    /that is “Failed”: that is a cancelled record\. .*“Failed” counts as cancelled because it is a last stage marked Blocked/su,
  );
  // BILLED-STANDS-1: one that only cancelling actions lead to is not billed
  // either, also where a record may be brought back from there.
  const back = applied(
    refused,
    lifecycle(entity, {
      transitions: [{ label: 'Bring back', from: 'Refused', to: 'Open' }],
    }),
  );
  assert.equal(
    billStagesOf(back, entity).find((s) => s.label === 'Refused')!.cancelled,
    true,
    'a cancelled stage counts as billed once a record may come back',
  );
  // Which marks decide whether billed work is held, only told of without them.
  const halted = applied(
    to,
    lifecycle(entity, {
      states: [{ label: 'Busy' }, { label: 'Over', role: 'success' }],
      transitions: [
        { label: 'Work', from: 'Draft', to: 'Busy' },
        { label: 'End', from: 'Busy', to: 'Over' },
        { label: 'Undo', from: 'Busy', to: 'Draft' },
      ],
    }),
  );
  assert.match(
    said(to, halted),
    /A “Orders” with an issued bill goes back from “Busy” to “Draft” after only being told of that bill, because “Busy” is not marked In progress\./u,
    'the approver is not told that a mark decides it',
  );
  assert.doesNotMatch(said(halted, halted), /not marked In progress/u);
  // An end nobody marked is billed, and the author and approver read it.
  const unmarked = applied(
    authored,
    lifecycle(entity, {
      states: [{ label: 'Void' }],
      transitions: [{ label: 'Leave', from: 'Open', to: 'Void' }],
    }),
  );
  const stages = billStagesOf(unmarked, entity);
  assert.deepEqual(
    stages.filter((s) => s.unmarkedEnd).map((s) => s.label),
    ['Void'],
  );
  assert.match(
    said(unmarked, applied(unmarked, member)),
    /No action leaves “Void”, and nothing says whether that is a finish or a cancellation, so it is billed there too\./u,
  );
  // A change that touches neither says nothing.
  assert.deepEqual(billStageChanges(normalized(to), normalized(to)), []);
});

test('BATCH-271: the first stage is never called off, though only a cancelling action leads back to it', () => {
  const moves = [
    { from: 'new', to: 'planned', cancels: false },
    { from: 'planned', to: 'new', cancels: true },
    { from: 'planned', to: 'dropped', cancels: true },
    { from: 'dropped', to: 'planned', cancels: false },
  ];
  const off = (first: string | undefined, blocked = false) =>
    ['new', 'planned', 'dropped'].filter((stage) =>
      isCalledOff(stage, moves, blocked, first),
    );
  assert.deepEqual(off('new'), ['dropped'], 'a new record is cancelled');
  assert.deepEqual(off('dropped'), ['new']);
  // Not known, as on a page: only a stage that is marked Blocked as well.
  assert.deepEqual(off(undefined), []);
  assert.deepEqual(off(undefined, true), ['new', 'dropped']);
});

test('a stage added after the owner chose is not billed, and the approver reads it', () => {
  const { member } = draftLineBilling(
    bills,
    lineBillingKey(bills[0]!),
    'Bill again',
    {},
    undefined,
    [state('open')],
  );
  const to = applied(authored, member);
  const later = applied(
    to,
    lifecycle(`${NS}:entity.${JOB}`, {
      states: [{ label: 'Checked' }],
      transitions: [
        { label: 'Check', from: 'Open', to: 'Checked' },
        { label: 'Close checked', from: 'Checked', to: 'Closed' },
      ],
    }),
  );
  assert.match(
    said(to, later),
    /“Bill again” does not bill a “Orders” that is “Checked”: the stages it bills in were chosen before\./u,
  );
});

/** The Builder's own form: an order with an invoice, billed in some stages. */
const orderWith = (stages?: readonly string[], priceLabel?: string) =>
  draftLinkedDocument(
    timeBillingAuthored(BEFORE_BUTTONS).authored,
    `${NS}:entity.location`,
    'Works',
    'exactDecimal',
    {
      linesLabel: 'Work items',
      valueLabel: 'Quantity',
      columns: [
        { label: 'Charge', format: 'money' },
        ...(priceLabel
          ? [{ label: priceLabel, format: 'money' as const }]
          : []),
      ],
      headerReference: { label: 'Customer', target: `${NS}:entity.party` },
      reference: { label: 'Product', target: `${NS}:entity.item` },
      stock: 'demandAndTake',
      invoice: {
        label: 'Works invoice',
        amountLabel: 'Charge',
        prefix: 'WI',
        ...(priceLabel && { priceLabel }),
        ...(stages && { stages }),
      },
    },
  );
/** The change as it is saved and reviewed: recorded, posting pins compiled. */
const recorded = (from: Row, change: unknown) => {
  const parsed = parseCustomizationPatch(change);
  assert.ok(parsed.status === 'parsed');
  const saved = preparePatchForRecording(parsed.patch);
  return pinCompiledPostings(
    saved,
    normalizeApplicationPackage(applied(from, saved)),
  );
};

test('the signed-in Builder: the ticked stages are drafted, and only what a form can draft is rebuilt', () => {
  const base = timeBillingAuthored(BEFORE_BUTTONS).authored;
  const chosen = recorded(base, orderWith(['Open', 'Closed']));
  const button = (
    chosen as unknown as { patches: { kind: string; gate?: unknown }[] }
  ).patches.find((p) => p.kind === 'declareDocumentGeneration');
  assert.deepEqual(button?.gate, {
    states: [
      `${NS}:state.custom_works_open`,
      `${NS}:state.custom_works_closed`,
    ],
  });
  assert.equal(
    matchesLinkedDocument(base, chosen),
    true,
    'a saved design with chosen stages cannot be sent for review',
  );
  const plain = recorded(base, orderWith());
  assert.equal(matchesLinkedDocument(base, plain), true);
  assert.ok(!JSON.stringify(plain).includes('"gate"'));
  assert.equal(orderWith(['Finished']), null);
  assert.equal(orderWith(['Open', 'Open']), null);
  assert.equal(orderWith([]), null);
});

test('a button that bills what was taken keeps the ticked stages and its line total', () => {
  const base = timeBillingAuthored(BEFORE_BUTTONS).authored;
  const gate = {
    states: [
      `${NS}:state.custom_works_open`,
      `${NS}:state.custom_works_closed`,
    ],
  };
  const total = `${NS}:field.custom_works_lines_charge`;
  const said = (member: unknown) => {
    const { gate: at, target } = member as {
      gate?: unknown;
      target: { lines: { kind: string; total?: string } };
    };
    return [at, target.lines.kind, target.lines.total];
  };
  // The Builder's form.
  const chosen = recorded(base, orderWith(['Open', 'Closed'], 'Unit price'));
  assert.deepEqual(
    said(
      (chosen as unknown as { patches: { kind: string }[] }).patches.find(
        (p) => p.kind === 'declareDocumentGeneration',
      ),
    ),
    [gate, 'taken', total],
    'the ticked stages did not reach the button that bills what was taken',
  );
  assert.equal(matchesLinkedDocument(base, chosen), true);
  // Customize and the assistant, on an order without a button yet.
  const { patches } = chosen as unknown as { patches: { kind: string }[] };
  const [target] = takenBillingTargets(
    applied(base, {
      ...chosen,
      patches: patches.filter((p) => p.kind !== 'declareDocumentGeneration'),
    }),
  ).filter((t) => t.amount.endsWith('_unit_price'));
  assert.deepEqual(
    target!.stages?.map((s) => s.label),
    ['Draft', 'Open', 'Closed', 'Cancelled'],
  );
  const { member, stages } = draftLineBilling(
    [target!],
    lineBillingKey(target!),
    'Bill taken',
    {},
    total,
    gate.states,
  );
  assert.deepEqual(said(member), [gate, 'taken', total]);
  assert.equal(stages, 'Billed only while the record is “Open” or “Closed”.');
  // Asked which amount is the total, the ticked stages are not forgotten.
  const asked = lineBillingTotal(target!, 'Bill taken', gate.states);
  assert.deepEqual(
    [...asked.matchAll(/name="billStage_[^"]*" value="([^"]*)"/gu)].map(
      ([, value]) => value,
    ),
    gate.states,
    'the question for the line total lost the ticked stages',
  );
});

test('the signed-in Builder: an existing record type offers its own stages, and the change is rebuilt', () => {
  const entity = `${NS}:entity.${JOB}`;
  const offers = recordAdditionOffers(authored, entity)!;
  assert.deepEqual(
    offers.invoice.stages?.map((s) => s.label),
    ['Draft', 'Open', 'Closed', 'Cancelled'],
  );
  const [pair] = offers.invoice.choices;
  const boxes = {
    invoice: {
      label: 'Order invoice',
      prefix: 'OI',
      amount: pair!.amount,
      customer: pair!.customer,
      stages: ['Closed'],
    },
  };
  const change = recorded(
    authored,
    draftRecordAdditions(authored, entity, boxes),
  );
  assert.ok(
    JSON.stringify(change).includes(
      JSON.stringify({ gate: { states: [state('closed')] } }).slice(1, -1),
    ),
  );
  assert.deepEqual(
    savedRecordAdditions(authored, change),
    { target: entity, boxes },
    'a saved change with chosen stages cannot be sent for review',
  );
});
