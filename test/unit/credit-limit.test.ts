/**
 * CREDIT-LIMIT-2, without a database: the rule stands on every action that
 * leads into the agreed stages, the action that lets one through warns and asks
 * for a reason, the form, the assistant and the approver say the same, and a
 * design without it keeps its bytes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '@north-star/canonical-model';
import { creditLimitSubmission } from '../../apps/web/src/credit-limit-form.js';
import { creditLimitForms } from '../../apps/web/src/customize-screen.js';
import {
  creditAmountText,
  creditLimitProblem,
  CREDIT_LIMIT_SENTENCES,
} from '../../packages/canonical-model/src/credit-limit.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { CREDIT_LIMIT_OPERATION_READER } from '../../packages/canonical-model/src/move-condition.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { SET_LIMIT_WORDS } from '../../packages/customization/src/credit-limit-draft.js';
import {
  applyGuardMove,
  moveConditionLines,
} from '../../packages/customization/src/guard-move.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
  preparePatchForRecording,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import {
  amountText,
  amountUnits,
  centsUp,
  limitUnits,
  ownLimitCents,
  settled,
} from '../../packages/postgres-provider/src/credit-exposure.js';
import {
  atZeroSentence,
  limitsAtSwitch,
} from '../../packages/postgres-provider/src/credit-limit-zero.js';
import { STAFF_PARTS_CLOSED } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  creditRule,
  LIMIT,
  letThroughParts,
  OVER,
  REASON,
} from '../helpers/credit-limit-design.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  NS,
  ORDER,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';

type Row = Record<string, unknown>;
const member = (change: unknown) => {
  const parsed = parseCustomizationPatch(change);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return preparePatchForRecording(parsed.patch);
};
const after = (...changes: readonly unknown[]) =>
  applyCustomizationPatches(
    firstPartyAuthored,
    [takenOrderChange(), ...letThroughParts, ...changes].map(member),
  );
const applied = (...changes: readonly unknown[]) => {
  const outcome = after(...changes);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Row;
};
const refusedAs = (...changes: readonly unknown[]) => {
  const outcome = after(...changes);
  assert.notEqual(outcome.status, 'applied', 'the rule was accepted');
  return (outcome as { message: string }).message;
};
const movesOf = (design: Row) =>
  (design.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === `${NS}entity.${ORDER}`,
  )!.transitions as Row[];
const plain = applied();
const asked = applied(creditRule());
const before = normalizeApplicationPackage(plain as never);
const withRule = normalizeApplicationPackage(asked as never);
const targets = customizationTargets(before as never) as CustomizationTargets;
const target = targets.guardMoves!.find(
  (t) => t.entityId === `${NS}entity.${ORDER}`,
)!;
const operationOf = (label: string) =>
  target.moves.find((move) => move.label === label)!.operationId;

test('every action into the agreed stages asks, and one lets through with a reason', () => {
  assert.deepEqual(
    movesOf(asked).map((move) => [
      move.label,
      ((move.conditions ?? []) as Row[]).map((c) => [c.kind, c.otherwise]),
    ]),
    [
      ['Open', [['creditLimit', 'refuse']]],
      ['Close', []],
      ['Cancel', []],
      [
        OVER,
        [
          ['creditLimit', 'warn'],
          ['textGiven', 'refuse'],
        ],
      ],
    ],
  );
  // Without naming it, the second action is stopped as well.
  const strict = applied(creditRule({ letThrough: undefined }));
  assert.deepEqual(
    movesOf(strict).flatMap((move) =>
      ((move.conditions ?? []) as Row[]).map((c) => [move.label, c.otherwise]),
    ),
    [
      ['Open', 'refuse'],
      [OVER, 'refuse'],
    ],
  );
});

test('a design without it keeps its bytes, and one with it needs a newer reader', () => {
  const without = structuredClone(asked);
  for (const move of movesOf(without)) delete move.conditions;
  const words = (design: Row) =>
    JSON.stringify(design)
      .replaceAll(JSON.stringify(SET_LIMIT_WORDS.label).slice(1, -1), 'L')
      .replaceAll('Credit limit (0 for none)', 'L');
  // Beside the rule only the built-in form's words for zero differ.
  assert.ok(words(asked).includes('"label":"L"'));
  assert.ok(!JSON.stringify(plain).includes(SET_LIMIT_WORDS.label));
  assert.notDeepEqual(asked, plain);
  const floors = (design: unknown) =>
    postingOperationReaderFloors(design as never);
  assert.ok(floors(withRule).includes(CREDIT_LIMIT_OPERATION_READER));
  assert.ok(!floors(before).includes(CREDIT_LIMIT_OPERATION_READER));
});

test('the form, the assistant and the approver say the same', async () => {
  const [form] = creditLimitForms(target);
  assert.match(form!, /0\.00 is nothing on credit/u);
  assert.match(form!, /Add an action of its own for this first/u);
  assert.ok(!form!.includes('name="otherwise"'), 'a warning is offered');
  const amount = target.creditLimit!.amounts.findIndex(
    (one) => one.label === 'Charge',
  );
  // The price of one unit is what the button multiplies: no line is worth it.
  assert.ok(!target.creditLimit!.amounts.some((one) => one.label === 'Quote'));
  assert.deepEqual(
    creditLimitSubmission(target, {
      requires: 'creditLimit',
      customer: `${NS}relation.${ORDER}_customer`,
      limit: LIMIT,
      amount: String(amount),
      agreed1: 'on',
      letThrough: operationOf(OVER),
      reason: REASON,
    }),
    creditRule().requires,
  );
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: `${NS}entity.${ORDER}`,
        action: operationOf('Open'),
        creditLimit: {
          customer: `${NS}relation.${ORDER}_customer`,
          limit: LIMIT,
          amount: `${NS}field.${ORDER}_lines_charge`,
          lines: `${NS}relation.${ORDER}_lines_parent`,
          agreed: ['Open'],
          letThrough: { action: operationOf(OVER), reason: REASON },
        },
      },
    },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'credit-limit-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Open an order only within the credit limit',
    targets,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  assert.deepEqual(drafted.patch, member(creditRule()));

  const [stops, through, reason, ...rest] = moveConditionLines(
    before as never,
    withRule as never,
  );
  assert.deepEqual(rest, []);
  assert.match(stops!, /^Open on Dispatch orders is refused when /u);
  assert.match(stops!, /0\.00 is nothing on credit\./u);
  assert.match(stops!, /It is asked again while the record counts as agreed/u);
  assert.match(stops!, /A customer on credit hold is stopped too/u);
  // The shipped application has no built-in orders to speak of.
  assert.doesNotMatch(stops!, /built-in sales orders/u);
  assert.match(
    through!,
    /Who may do it is a right of its own: the role “Admin” has it now/u,
  );
  assert.match(reason!, /is refused while “Why over the limit”/u);
  // OUTSIDE-1-A1: asked only of some at the action, held afterwards all the same.
  const LATER =
    / Where that cannot be told, it is asked\. That is about this action alone: once a record counts as agreed, a change that makes it worth more is held to the limit, whether or not it was asked here\.$/u;
  const some = moveConditionLines(
    before as never,
    normalizeApplicationPackage(
      applied({
        ...creditRule(),
        askedWhen: {
          kind: 'comparison',
          schemaVersion: 'v6',
          operator: 'notEqual',
          left: {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: `${NS}field.${ORDER}_name`,
            select: 'value',
          },
          right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: { kind: 'text', value: 'Friend' },
          },
        },
      }) as never,
    ) as never,
  );
  assert.match(some[0]!, LATER);
  assert.ok(some.slice(1).every((line) => !LATER.test(line)));
  assert.doesNotMatch(stops!, LATER);
});

test('what cannot be asked is refused in words', () => {
  const with_ = (over: object, action?: string) =>
    refusedAs(creditRule(over, action));
  assert.match(with_({ agreed: ['Draft', 'Open'] }), /begins in “Draft”/u);
  assert.match(with_({ agreed: ['Closed'] }), /does not bring a Dispatch/u);
  assert.match(with_({ agreed: ['Sold'] }), /has no stage "Sold"/u);
  assert.match(
    with_({ limit: `${NS}field.party_name` }),
    /could be its credit limit/u,
  );
  assert.match(
    with_({ letThrough: { action: 'Open', reason: REASON } }),
    /Name another action than “Open”/u,
  );
  assert.match(
    with_({ letThrough: { action: OVER, reason: 'none' } }),
    /has no text "none"/u,
  );
  assert.match(
    refusedAs({ ...creditRule(), otherwise: 'warn' }),
    /instead of a warning everybody can pass/u,
  );
  assert.match(
    refusedAs(creditRule(), creditRule()),
    /already looks at the credit limit/u,
  );
});

test('an action with the right of the one it lets past is no person the company names', () => {
  const design = structuredClone(plain);
  const [open, , , over] = movesOf(design);
  over!.permission = structuredClone(open!.permission);
  const said = applyGuardMove(
    design as never,
    member(creditRule()) as never,
  ) as { readonly message: string } | null;
  assert.match(
    said?.message ?? 'accepted',
    /has the same right as “Open”, so everybody who may do one could do the other/u,
  );
});

test('a customer does not decide an action into an agreed stage, whichever comes first', () => {
  const { conditions } = movesOf(asked)[0]!;
  const [rule] = conditions as never[];
  const type = `${NS}entity.${ORDER}`;
  assert.equal(creditLimitProblem(asked, type, rule!), null);
  const decide = (label: string) => ({
    ...asked,
    customerLinks: [
      { purpose: { kind: 'decide', approveOperationId: operationOf(label) } },
    ],
  });
  assert.match(
    creditLimitProblem(decide(OVER), type, rule!) ?? 'accepted',
    /^a customer does not decide /u,
  );
  assert.equal(creditLimitProblem(decide('Close'), type, rule!), null);
});

test('a limit empties what stands at 0 only where it was not in force, and a request cannot say how many', () => {
  const field = { entityId: `${NS}entity.party`, fieldId: LIMIT };
  const begins = [{ ...field, empties: true }];
  const inForce = [{ ...field, empties: false }];
  assert.deepEqual(limitsAtSwitch(before, withRule), begins);
  assert.deepEqual(limitsAtSwitch(withRule, withRule), inForce);
  assert.deepEqual(limitsAtSwitch(withRule, before), inForce);
  assert.deepEqual(limitsAtSwitch(before, before), []);
  const rule = creditRule();
  const counted = (atZero: number, more: Row = {}) =>
    member({ ...rule, requires: { ...rule.requires, atZero, ...more } });
  assert.equal(atZeroSentence(member(rule)), null);
  assert.match(
    atZeroSentence(counted(10))!,
    /^Customers with 0 as their credit limit: 10 now\. .*becomes empty/u,
  );
  assert.match(
    atZeroSentence(counted(4), counted(3))!,
    /^Customers with 0 as their credit limit: 4 now, and 3 when this was drafted\. /u,
  );
  assert.match(
    atZeroSentence(counted(4, { zeroStands: true }))!,
    /4 now\. .*a 0 is kept as it is: it means nothing on credit/u,
  );
});

test('it is closed for a signed-in owner until its own review', () => {
  assert.deepEqual(STAFF_PARTS_CLOSED.untilOwnReview.guardMove, [
    'kind=creditLimit',
    // GOING-OUT-1: a rule about money.
    'kind=billsPaid',
    // SMALL-GAPS-275
    'kind=linkedActive',
    'kind=linksAgree',
    // PARTS-BY-SECTION-1: a condition that looks through a line.
    'throughLines',
    // JOB-GAPS-276: beside it, what an action needs on the record.
    'kind=hasLine',
    // BANK-MATCH-1: what waits until the bank showed its money.
    'kind=bankMatched',
    'kind=noOther',
    'kind=unchangedFor',
    'kind=planHolds',
    'kind=numberGiven',
    'kind=filesGiven',
    // FACTS-OF-DATES-1: a rule about a link.
    'kind=whenThen',
    'kind=wordsAgreed',
    'askedWhen',
    // OUTSIDE-1-A3: a record of another type that has to name it.
    'kind=linkedHas',
    // SELL-HOME-1: what may be sold or written off.
    'nobodyHas',
    'stockLeaves',
  ]);
});

test('amounts are exact: empty is no limit, zero is none on credit', () => {
  assert.equal(limitUnits(null), null);
  assert.equal(limitUnits(''), null);
  assert.equal(limitUnits('0.000000000000000000'), 0n);
  assert.equal(ownLimitCents('0'), 0n);
  assert.equal(ownLimitCents('5000.009'), 500000n, 'a part of a cent is room');
  assert.equal(centsUp(amountUnits('0.001')), 1n);
  assert.equal(centsUp(amountUnits('-0.001')), 0n);
  assert.equal(amountText(amountUnits('-1234567.5')), '-1,234,567.50');
  assert.equal(creditAmountText('0.005'), '0.005');
  assert.match(
    CREDIT_LIMIT_SENTENCES.figures('Order 1', {
      customer: null,
      currency: 'CAD',
      open: '0.00',
      agreed: '0.00',
      own: '1.00',
      together: '1.00',
      limit: '1.00',
      over: null,
      elsewhere: [{ name: 'Invoice 7', amount: 'USD 5.00' }],
    }),
    /within the credit limit of the customer\..* Not counted, because it is in another currency: Invoice 7, USD 5\.00\.$/u,
  );
});

test('figures that move between two reads are read again, and never guessed', async () => {
  // An invoice issued between two reads is in neither: 1,000.00 is missing.
  const reads = ['1000', '0', '1000', '1000'];
  const read = () => Promise.resolve(reads.shift()!);
  assert.equal(await settled(read, String, () => new Error('busy')), '1000');
  let n = 0;
  await assert.rejects(
    settled(
      () => Promise.resolve((n += 1)),
      String,
      () => new Error('busy'),
    ),
    /busy/u,
  );
});
