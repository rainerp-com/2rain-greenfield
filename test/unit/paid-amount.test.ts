/**
 * OUTSIDE-1-A7 in Customize: "so much is paid" before an action, from the form,
 * from the assistant and as the approver reads it; what cannot be asked is
 * refused in words; it stays closed in the real sign-in; and a rule without an
 * amount keeps every byte. A made-up company; no code names its types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { billsPaidForms } from '../../apps/web/src/customize-screen.js';
import {
  compileBillsPaid,
  letThroughStages,
  type BillsPaidDeclaration,
} from '../../packages/canonical-model/src/bills-paid.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { PAID_AMOUNT_OPERATION_READER } from '../../packages/canonical-model/src/paid-amount-schema.js';
import {
  guardMoveTargets,
  moveConditionLines,
} from '../../packages/customization/src/guard-move.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
  pricePlan,
} from '../../packages/customization/src/index.js';
import {
  holdsClosedPart,
  readyFormMember,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { UNPAID } from '../helpers/going-out-design.js';
import { BILL, HELD, JOB } from '../helpers/money-asks-design.js';
import {
  AMOUNT_BASE,
  amountRule,
  ASKED,
  FEES,
  PLONK,
  VISIT,
} from '../helpers/paid-amount-design.js';
import { entity, field, N, relation, ZONE } from '../helpers/proof-names.js';
import {
  hide,
  TECHNICIAN,
  technicianRole,
} from '../helpers/role-reads-fixture.js';
import {
  composeSteps,
  link,
  recordType,
  set,
  type Step,
} from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const base = composeSteps(AMOUNT_BASE).authored as unknown as Row;
const normal = (authored: unknown) =>
  normalizeApplicationPackage(authored as never) as never;
const withSteps = (...steps: readonly Step[]) =>
  composeSteps([...AMOUNT_BASE, ...steps]).authored as unknown as Row;
const FIXED = {
  paidAmount: '500',
  paidCurrency: 'cad',
  atOut: true,
  through: 'Let go unpaid',
  held: [HELD],
} as const;
const fixed = withSteps(amountRule(JOB, 'Make ready', FIXED));
const movesOf = (design: Row, type: string) =>
  (design.stateMachines as Row[]).find(
    (one) => (one.entity as Row).targetId === entity(type),
  )!.transitions as Row[];
const rulesOn = (design: Row, type: string, action: string) =>
  (movesOf(design, type).find((one) => one.label === action)!.conditions ??
    []) as BillsPaidDeclaration[];
const said = (design: Row) =>
  moveConditionLines(normal(base), normal(design)).join('\n');
const compiled = (design: Row, type: string, action: string) =>
  compileBillsPaid(design, entity(type), rulesOn(design, type, action)[0]!)!;

test('a fixed amount: what the form says, the design keeps and the approver reads', () => {
  const [rule] = rulesOn(fixed, JOB, 'Make ready');
  assert.deepEqual(rule, {
    kind: 'billsPaid',
    amount: { value: '500.00', currency: 'CAD' },
    held: [entity(HELD)],
    atOut: true,
    otherwise: 'refuse',
  });
  // Who lets one go says yes to the same amount, so its stage is free.
  assert.deepEqual(rulesOn(fixed, JOB, 'Let go unpaid')[0]!.amount, {
    value: '500.00',
    currency: 'CAD',
  });
  const free = (over: Partial<BillsPaidDeclaration>) =>
    letThroughStages(fixed, entity(JOB), { ...rule!, ...over });
  assert.equal(free({}).length, 1);
  // Not for one that asks for more, in another currency, or for all of it.
  for (const amount of [
    { value: '500.01', currency: 'CAD' },
    { value: '500.00', currency: 'USD' },
    { fieldId: ASKED },
    undefined,
  ])
    assert.deepEqual(free({ amount }), [], JSON.stringify(amount));
  const words = said(fixed);
  assert.match(
    words,
    /Make ready on Jobs is refused until CAD 500\.00 is paid/u,
  );
  assert.match(words, /whether or not there is a bill yet/u);
  assert.match(words, /taken back or given back.*do not count/u);
  assert.match(words, /Money held for the record as Deposits held counts/u);
  assert.match(
    words,
    /lets one Jobs record go although CAD 500\.00 is not paid/u,
  );
  assert.match(words, /a credit note and a write-off do not count/u);
  assert.match(words, /held for the record from a credit note and not from/u);
  assert.match(words, /Only money of who stands in “Customer” counts/u);
  assert.deepEqual(compiled(fixed, JOB, 'Make ready').amount, {
    value: '500.00',
    currency: 'CAD',
    customerRelationIds: [relation(`${JOB}_customer`)],
  });
});

test('whose money counts, where a price rule bills', () => {
  const WUMP = 'custom_wumps';
  const at = (name: 'starts_at' | 'ends_at') => field(`${WUMP}_${name}`);
  const rate = pricePlan({
    name: 'Wump rate',
    unit: 'day',
    schedule: 'end',
    currency: 'CAD',
  });
  const introduced = withSteps(
    {
      name: 'Wumps, who pays for one, who introduced it, and its days',
      draft: () =>
        set([
          recordType('Wumps', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
          ]),
          link(entity(WUMP), 'Introduced by', entity('party'), false),
          link(entity(WUMP), 'Payer', entity('party')),
          {
            kind: 'declareLifecycle',
            entity: entity(WUMP),
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Sure' }],
            transitions: [{ label: 'Make sure', from: 'Draft', to: 'Sure' }],
          },
          ...(['starts_at', 'ends_at'] as const).map((name) => ({
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: entity(WUMP) },
            fieldId: at(name),
            label: name === 'starts_at' ? 'Starts at' : 'Ends at',
            required: true,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
          })),
        ]),
    },
    {
      name: 'What a wump costs, by the day',
      draft: () =>
        set([
          {
            kind: 'addRatePlanVersion',
            schemaVersion: 'v6',
            ratePlan: rate,
          },
          {
            kind: 'bindRatePlan',
            schemaVersion: 'v6',
            plan: { id: rate.id, version: '1' },
            billedType: entity(WUMP),
            roles: {
              customer: relation(`${WUMP}_payer`),
              currency: field(`${WUMP}_currency`),
              start: at('starts_at'),
              end: at('ends_at'),
              zone: ZONE,
            },
            source: { kind: 'agreedInterval' },
            drafts: {
              documentType: entity(BILL),
              wordsField: field(`${BILL}_lines_item`),
            },
          },
        ]),
    },
    amountRule(WUMP, 'Make sure', {
      paidAmount: '100',
      paidCurrency: 'CAD',
    }),
  );
  assert.deepEqual(
    compiled(introduced, WUMP, 'Make sure').amount!.customerRelationIds,
    [relation(`${WUMP}_payer`)],
    'money of who introduced it counted',
  );
  assert.match(
    said(introduced),
    /Only money of who stands in “Payer” counts; while that is empty/u,
  );
});

test('an amount of the record, with the field its currency stands in', () => {
  const design = withSteps(
    amountRule(JOB, 'Settle', { paidField: ASKED, held: [HELD] }),
  );
  assert.match(said(design), /until the amount in “Asked” is paid/u);
  assert.match(said(design), /empty, below nothing or without a currency/u);
  assert.deepEqual(compiled(design, JOB, 'Settle').amount, {
    fieldId: ASKED,
    label: 'Asked',
    currency: { fieldId: `${N}field.${JOB}_currency` },
    customerRelationIds: [relation(`${JOB}_customer`)],
    readQueryId: `${N}query.${JOB}_get`,
  });
});

test('where nothing is billed only an amount is offered; what is billed together is offered all', () => {
  const offers = guardMoveTargets(base as never);
  const of = (type: string) =>
    offers.find((one) => one.entityId === entity(type))!;
  assert.equal(of(PLONK).billsPaid!.unbilled, true);
  const [form] = billsPaidForms(of(PLONK));
  assert.doesNotMatch(form!, /name="share"/u);
  assert.match(form!, /name="paidAmount"/u);
  assert.throws(
    () =>
      withSteps({
        name: 'All of it',
        draft: () => ({
          kind: 'guardMove',
          entity: entity(PLONK),
          action: 'Make sure',
          requires: { kind: 'billsPaid', held: [entity(FEES)] },
        }),
      }),
    /No button and no price rule bills a customer/u,
  );
  assert.equal(of(VISIT).billsPaid!.unbilled, undefined);
  assert.match(billsPaidForms(of(VISIT))[0]!, /name="share"/u);
  assert.match(billsPaidForms(of(JOB))[0]!, /name="paidField"/u);
});

test('what cannot be asked is refused in words', () => {
  const refusal = (chosen: Parameters<typeof amountRule>[2]) => {
    try {
      withSteps(amountRule(JOB, 'Settle', chosen));
    } catch (error) {
      return (error as Error).message;
    }
    return 'accepted';
  };
  const CAD = { paidCurrency: 'CAD' };
  for (const paidAmount of ['0', '0.00', '-5', '1,500', '5.001', 'much'])
    assert.match(
      refusal({ paidAmount, ...CAD }),
      /cannot be asked\. Say one amount above 0\.00/u,
      paidAmount,
    );
  assert.match(refusal({ ...CAD }), /“nothing” cannot be asked/u);
  assert.match(
    refusal({ paidAmount: '5', ...CAD, paidField: ASKED }),
    /“two amounts” cannot be asked/u,
  );
  // The field has a currency of its own: another one beside it is not dropped.
  assert.match(
    refusal({ ...CAD, paidField: ASKED }),
    /“two amounts” cannot be asked/u,
  );
  for (const paidCurrency of ['', 'ZZZ', 'C'])
    assert.match(
      refusal({ paidAmount: '5', paidCurrency }),
      /in which currency/u,
    );
  assert.match(
    refusal({ paidField: UNPAID }),
    /Choose an amount of Jobs that has a currency: “Asked”/u,
  );
  assert.throws(
    () =>
      withSteps({
        name: 'A share and an amount',
        draft: () => ({
          kind: 'guardMove',
          entity: entity(JOB),
          action: 'Settle',
          requires: {
            kind: 'billsPaid',
            share: '50',
            amount: { field: ASKED },
          },
        }),
      }),
    /either a share of its bills or an amount, not both/u,
  );
});

test('the amount a rule names cannot be hidden from a role, whichever comes first', () => {
  const role: Step = {
    name: 'A role',
    draft: (authored) => technicianRole(authored as never),
  };
  const hidden: Step = { name: 'Hidden', draft: () => hide(JOB, ASKED) };
  const rule = amountRule(JOB, 'Settle', { paidField: ASKED });
  assert.ok(TECHNICIAN && withSteps(role, hidden));
  for (const steps of [
    [role, hidden, rule],
    [role, rule, hidden],
  ])
    assert.throws(
      () => withSteps(...steps),
      /“Asked” cannot be hidden from “Technician”/u,
    );
});

test('the assistant drafts what the form does', async () => {
  const targets = customizationTargets(normal(base));
  const settle = targets.guardMoves!.find(
    (one) => one.entityId === entity(JOB),
  )!;
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: entity(JOB),
        action: settle.moves.find((one) => one.label === 'Settle')!.operationId,
        billsPaid: { amount: { field: ASKED }, held: [entity(HELD)] },
      },
    },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'paid-amount-scripted',
      next: () => {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Settle a job only when what it asks is paid',
    targets,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  const byForm = amountRule(JOB, 'Settle', {
    paidField: ASKED,
    held: [HELD],
  }).draft(base as never);
  const parsed = parseCustomizationPatch(byForm);
  assert.ok(parsed.status === 'parsed');
  assert.deepEqual(drafted.patch, parsed.patch);
});

test('it stays closed in the real sign-in, alone and in a set', () => {
  const change = amountRule(JOB, 'Settle', { paidField: ASKED }).draft(
    base as never,
  );
  assert.equal(holdsClosedPart(change as never), true);
  assert.equal(readyFormMember(change as never), false);
});

test('a rule without an amount keeps every byte and its reader', () => {
  const plain = withSteps(amountRuleless);
  const one = rulesOn(plain, JOB, 'Settle')[0]!;
  assert.equal('amount' in one, false);
  assert.equal('amount' in compiled(plain, JOB, 'Settle'), false);
  const floors = (design: Row) =>
    postingOperationReaderFloors(design as never) as readonly number[];
  assert.ok(!floors(plain).includes(PAID_AMOUNT_OPERATION_READER));
  assert.ok(floors(fixed).includes(PAID_AMOUNT_OPERATION_READER));
});
const amountRuleless: Step = {
  name: 'All of it',
  draft: () => ({
    kind: 'guardMove',
    entity: entity(JOB),
    action: 'Settle',
    requires: { kind: 'billsPaid', held: [entity(HELD)] },
  }),
};
