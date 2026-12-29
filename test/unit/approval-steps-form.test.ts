/**
 * APPROVAL-STEPS-1: the form in Customize, the draft it makes and what a person
 * is told of the steps, without a database; on a record type a company made.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  approvalForm,
  renderApprovalSlot,
} from '../../apps/web/src/component-registry.js';
import {
  previewApproval,
  sameApproval,
  type StaffApprovalScreen,
} from '../../apps/web/src/staff-approval-screen.js';
import {
  approvalStepsHtml,
  recordApprovalFacts,
  recordApprovalForm,
} from '../../apps/web/src/surface-composition.js';
import {
  approvalStepValues,
  belongsToCompany,
} from '../../packages/canonical-model/src/approval-steps.js';
import { operandKey } from '../../packages/canonical-model/src/condition.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  composeMoveApproval,
  matchesMoveApproval,
  moveApprovalTargets,
  parseCustomizationPatch,
  type MoveApprovalChoice,
} from '../../packages/customization/src/index.js';
import { stepsWithoutHolder } from '../../packages/postgres-provider/src/staff-approval-draft.js';
import {
  mayLoosenApproval,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { stepStanding } from '../../packages/runtime/src/approval-card.js';
import type { ApprovalStepTold } from '../../packages/runtime/src/record-approvals.js';
import {
  field,
  inOrder,
  KILN,
  KILN_DESIGN,
  NS,
  relation,
  THREE,
} from '../helpers/approval-steps-design.js';

type Json = Record<string, unknown>;
const released = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const patchOf = (patch: unknown) => {
  const parsed = parseCustomizationPatch(patch);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return parsed.patch;
};
const authoredOf = (...patches: readonly unknown[]) => {
  const made = applyCustomizationPatches(
    released,
    [
      ...KILN_DESIGN,
      { kind: 'requireApproval', entity: KILN, action: 'Agree' },
      ...['shop', 'books'].map((roleKey) => ({
        kind: 'saveStaffRole',
        role: {
          roleKey,
          label: roleKey === 'shop' ? 'Shop' : 'Books',
          applicationPermissions: [
            'custom_kiln_order_read',
            'custom_kiln_order_approve_agree',
            ...(roleKey === 'shop' ? ['custom_grower_read'] : []),
          ].map((one) => `${NS}:permission.${one}`),
        },
      })),
      ...patches,
    ].map(patchOf),
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  return made.authored as Json;
};
const normalized = (authored: Json) =>
  normalizeApplicationPackage(
    authored as Parameters<typeof normalizeApplicationPackage>[0],
  );
const LIVE = authoredOf();
const DEFINITION = normalized(LIVE);
const compose = (choice: MoveApprovalChoice, live = LIVE) =>
  composeMoveApproval(normalized(live) as never, live, choice);
const values = approvalStepValues(DEFINITION, KILN);
const COUNTRY = `${relation('custom_kiln_order_grower')} ${field('custom_grower_country')}`;
const TOTAL = field('custom_kiln_order_total');
const screen = (over: Partial<StaffApprovalScreen> = {}) =>
  ({
    types: moveApprovalTargets(DEFINITION as never).filter(
      ({ entity }) => entity === KILN,
    ),
    roles: [
      { roleKey: 'shop', label: 'Shop' },
      { roleKey: 'books', label: 'Books' },
    ],
    stepsOpen: true,
    stepValues: {
      of: KILN,
      label: 'Kiln order',
      values,
      ofCompany: belongsToCompany(DEFINITION, KILN),
    },
    ...over,
  }) as StaffApprovalScreen;
/** What a browser posts of the first form in this page. */
const posted = (html: string): Record<string, string> =>
  Object.fromEntries(
    [
      ...html.matchAll(
        /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
      ),
    ].map(([, name, value]) => [
      name!,
      value!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
    ]),
  );
const base = {
  previewApprovalMove: `${KILN}|Agree`,
  previewApprovalNeed: 'yes',
  previewApprovalRole: '',
};
const FILLED = {
  ...base,
  previewApprovalSteps: '3',
  previewApprovalStepsOf: `${KILN}|3`,
  previewApprovalStep1By: 'shop',
  previewApprovalStep1Stays: 'yes',
  previewApprovalStep1_test_1_of: COUNTRY,
  previewApprovalStep1_test_1_is: 'isNot',
  previewApprovalStep1_test_1_a: 'Here',
  previewApprovalStep2By: 'books',
  previewApprovalStep2With: 'yes',
  previewApprovalStep2_test_1_of: TOTAL,
  previewApprovalStep2_test_1_is: 'moreThan',
  previewApprovalStep2_test_1_a: '10000',
  previewApprovalStep2_test_1_currency: 'CAD',
  previewApprovalStep3By: '@owner',
};

test('the form asks how many steps, then says each in the rows every condition is said in', () => {
  assert.ok(values.some(({ operand }) => operandKey(operand) === COUNTRY));
  const { stepsOpen, ...shut } = screen();
  assert.ok(stepsOpen);
  const closed = approvalForm('b', shut);
  assert.doesNotMatch(closed, /How many steps/u);
  assert.match(approvalForm('b', screen()), /How many steps/u);
  const asked = previewApproval({ ...base, previewApprovalSteps: '2' })!;
  assert.deepEqual(asked.inOrder, { of: KILN, steps: [], open: 2 });
  const said = compose(asked as MoveApprovalChoice);
  assert.ok(said.status === 'refused');
  assert.match(said.message, /Now say for each step who says yes/u);
  const drawn = approvalForm(
    'b',
    screen({
      request: asked,
      refusal: { field: 'approver', message: said.message },
    }),
  );
  assert.match(drawn, /previewApprovalStep2_test_1_of/u);
  assert.doesNotMatch(drawn, /previewApprovalStep3_test_1_of/u);
  assert.match(drawn, /Grower: Country/u);
});

test('what is typed becomes the one change, and goes through Save and Send unchanged', () => {
  const asked = previewApproval(FILLED)!;
  const made = compose(asked as MoveApprovalChoice);
  assert.ok(made.status === 'proposed', JSON.stringify(made));
  assert.deepEqual(
    made.change,
    patchOf(
      inOrder([
        { ...THREE[0], onlyWhatItReads: true },
        { ...THREE[1], withPrevious: true },
        THREE[2],
      ]),
    ),
  );
  assert.ok(
    matchesMoveApproval(DEFINITION as never, LIVE, made.change),
    'the review finds another change than the form made',
  );
  const page = renderApprovalSlot(
    'properties',
    'b',
    screen({ request: asked, sentences: made.sentences, offer: 'token' }),
  )!;
  const saved = previewApproval(
    posted(page.split('<form method="post">').at(-1)!),
  );
  assert.ok(saved && sameApproval(saved, asked));
  assert.match(made.sentences.join(' '), /It covers only: Grower: Country/u);
  // A saved draft is shown again in its rows.
  const again = approvalForm('b', screen({ saved: made.stored as never }));
  assert.match(again, /value="10000"/u);
  assert.match(again, /value="Here"/u);
});

test('what a person can put right is said in words, before anything is saved', () => {
  const refused = (over: Record<string, string>) => {
    const made = compose(
      previewApproval({ ...FILLED, ...over })! as MoveApprovalChoice,
    );
    assert.ok(made.status === 'refused', JSON.stringify(made));
    return made.message;
  };
  assert.match(
    refused({ previewApprovalStep2By: '' }),
    /Choose who says yes in step 2/u,
  );
  assert.match(
    refused({ previewApprovalStep2_test_1_currency: '' }),
    /in which currency Total is compared/u,
  );
  assert.match(
    refused({ previewApprovalAsker: 'yes' }),
    /the person who asks does not decide/u,
  );
  assert.match(
    refused({ previewApprovalRole: 'shop' }),
    /leave “Who approves” on anyone/u,
  );
  // The books may not read a grower, so a step by its country is not theirs.
  assert.match(
    refused({ previewApprovalStep1By: 'books' }),
    /may not .*nobody could approve/u,
  );
});

test('a limit of the lines is never lost in silence when steps are put on', () => {
  const made = applyCustomizationPatches(
    (() => {
      const live = structuredClone(LIVE);
      const move = (live.stateMachines as Json[])
        .flatMap((one) => one.transitions as Json[])
        .find(
          ({ label, approval }) =>
            label === 'Agree' &&
            String(((approval as Json)?.decider as Json)?.targetId).includes(
              'kiln',
            ),
        )!;
      (move.approval as Json).lines = { checks: [], relationId: 'x' };
      return live;
    })(),
    [patchOf(inOrder(THREE))],
  );
  assert.ok(
    made.status !== 'applied',
    'APPROVAL-STEPS-1 lines: the limit of the lines was taken off in silence',
  );
  assert.match(
    JSON.stringify(made),
    /also asks when a line is above its limit/u,
  );
});

test('the steps wait for a name of their own in the real sign-in, and take the owner’s seat', () => {
  const change = patchOf(inOrder(THREE));
  assert.ok(
    partWaits(change, new Set(['approvalAmount', 'approvalLines'])),
    'APPROVAL-STEPS-1 closed: the steps were open in the real sign-in',
  );
  assert.ok(!partWaits(change, new Set(['approvalSteps'])));
  assert.ok(mayLoosenApproval(change, DEFINITION as never));
});

test('whoever may not see what a step goes by is told neither the answer nor why', () => {
  const steps: ApprovalStepTold[] = [
    { step: 1, round: 1, who: 'Shop', hidden: true },
    {
      step: 2,
      round: 2,
      who: 'Books',
      state: 'notNeeded',
      because: 'not',
      words: 'Total is more than CAD 10000',
      values: [{ key: TOTAL, label: 'Total', shown: '9,400.00 CAD' }],
    },
    {
      step: 3,
      round: 3,
      who: null,
      state: 'next',
      because: 'always',
      values: [],
    },
  ];
  const html = approvalStepsHtml(steps, 'Who has to say yes:');
  assert.match(html, /This step goes by something you may not see\./u);
  assert.match(html, /Now Total: 9,400\.00 CAD\./u);
  assert.match(html, /The owner/u);
  assert.equal(stepStanding(steps[0]!), '');
  assert.match(
    stepStanding({
      ...steps[2]!,
      state: 'yes',
      by: 'Ann',
      at: '2027-01-02T10:00:00Z',
    }),
    /Yes: Ann, 2027-01-02/u,
  );
});

test('a request of before the approval took another form says so, with neither figure nor Approve', () => {
  const request = {
    approvalId: 'a',
    kind: 'move',
    recordId: 'r',
    recordType: KILN,
    companyId: null,
    operationId: 'o',
    requestedBy: 'p',
    input: null,
    status: 'PENDING',
    decidedBy: null,
    decisionReason: null,
    viewerMayDecide: true,
    amountHidden: true,
    amountUnread: 'otherForm',
  } as const;
  for (const amountStep of [
    { step: 1, of: 2, amount: null },
    { step: 1, of: 2, inOrder: true as const },
  ]) {
    const facts = recordApprovalFacts({ ...request, amountStep }, new Map());
    assert.match(facts, /goes by something else since this was asked/u);
    assert.doesNotMatch(facts, /you may not see/u);
    const form = recordApprovalForm([], { ...request, amountStep });
    assert.match(form, /nobody can approve it any more/u);
    assert.doesNotMatch(form, /value="APPROVED"/u);
    assert.match(form, /value="DECLINED"/u);
  }
});

test('a step nobody could answer is named before the go-live', async () => {
  const choice = previewApproval(FILLED)!;
  const roles = [
    { roleKey: 'shop', label: 'Shop' },
    { roleKey: 'books', label: 'Books' },
  ];
  const said = await stepsWithoutHolder(
    choice as MoveApprovalChoice,
    roles,
    async (roleKey) => {
      if (roleKey === 'books') throw new Error('not now');
      return { people: 0 };
    },
  );
  assert.equal(said.length, 2);
  assert.match(
    said[0]!,
    /Nobody holds “Shop” now, so nobody can decide step 1/u,
  );
  assert.match(said[1]!, /could not be counted just now/u);
});
