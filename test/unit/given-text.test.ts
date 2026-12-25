/**
 * FORM-GAPS-1, without a database: a reason belongs to the action that asks
 * for it. It is stored on that one move, the form and the assistant draft the
 * same rule, the approver reads the same words, and a design without it keeps
 * its bytes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '@north-star/canonical-model';
import {
  ownWorkForms,
  ownWorkSubmission,
} from '../../apps/web/src/customize-screen.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  givenTextProblem,
  showsText,
} from '../../packages/canonical-model/src/given-text.js';
import {
  declaresGivenText,
  GIVEN_TEXT_OPERATION_READER,
  moveConditionProblem,
} from '../../packages/canonical-model/src/move-condition.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  DRAFTER_KINDS,
  draftPatchFromRequest,
  parseCustomizationPatch,
  TEXT_GIVEN_WORDS,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import {
  CANCEL,
  REASON,
  reasonRule,
  TICKETS,
  ticketTypes,
} from '../helpers/given-text-setup.js';

type Row = Record<string, unknown>;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const member = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.ok(result.status === 'parsed', JSON.stringify(result));
  return result.patch;
};
const after = (...changes: readonly unknown[]) =>
  applyCustomizationPatches(base, [ticketTypes, ...changes].map(member));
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
    (m) => (m.entity as Row).targetId === TICKETS,
  )!.transitions as Row[];
const plain = applied();
const asked = applied(reasonRule);
const before = normalizeApplicationPackage(plain);
const withRule = normalizeApplicationPackage(asked);
const targets = customizationTargets(before as never) as CustomizationTargets;
const target = targets.guardMoves!.find((t) => t.entityId === TICKETS)!;

test('the reason is kept on Cancel alone, though Expire ends in the same stage', () => {
  assert.deepEqual(
    movesOf(asked).map((move) => [move.label, move.conditions]),
    [
      ['Cancel', [{ kind: 'textGiven', fieldId: REASON, otherwise: 'refuse' }]],
      ['Expire', undefined],
      ['Sign off', undefined],
      ['Withdraw', undefined],
    ],
    'an action that asks for nothing is asked for the reason',
  );
  // Nothing else of the design changes.
  const without = structuredClone(asked);
  for (const move of movesOf(without)) delete move.conditions;
  assert.deepEqual(without, plain);
});

test('a design with it asks for a newer reader, and one without it does not', () => {
  assert.ok(declaresGivenText(withRule));
  assert.ok(
    postingOperationReaderFloors(withRule as never).includes(
      GIVEN_TEXT_OPERATION_READER,
    ),
    'an older runtime would let Cancel go without its reason',
  );
  assert.ok(!declaresGivenText(before));
  assert.ok(
    !postingOperationReaderFloors(before as never).includes(
      GIVEN_TEXT_OPERATION_READER,
    ),
  );
});

test('the form, the assistant and the approver say the same', async () => {
  const html = ownWorkForms(target).find((form) => form.includes(REASON))!;
  assert.ok(html, 'no form offers the reason');
  assert.ok(html.includes('an action on Tickets needs “Reason”'));
  assert.ok(html.includes(TEXT_GIVEN_WORDS), html);
  assert.ok(
    !html.includes('Every action into the same stage is looked at too.'),
  );
  assert.ok(!html.includes('name="otherwise"'), 'a warning is offered');
  assert.deepEqual(
    ownWorkSubmission(target, { requires: 'textGiven', text: REASON } as never),
    reasonRule.requires,
  );
  // A number is no text to write a reason in; the name is always there.
  assert.deepEqual(target.texts, [{ fieldId: REASON, label: 'Reason' }]);

  assert.ok(DRAFTER_KINDS.guardMove.guidance.includes(TEXT_GIVEN_WORDS));
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: TICKETS,
        action: CANCEL,
        textGiven: REASON,
      },
    },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'given-text-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Cancelling a ticket needs a reason',
    targets,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  assert.deepEqual(drafted.patch, member(reasonRule));

  assert.deepEqual(moveConditionLines(before as never, withRule as never), [
    `Cancel on Tickets is refused while “Reason” on the record is empty. ${TEXT_GIVEN_WORDS}`,
  ]);
});

test('a reason shows something, and the form says when it can be emptied later', () => {
  for (const nothing of [
    null,
    undefined,
    '',
    ' \t\n',
    '\u00a0\u2003',
    '\u200b\u2060\ufeff',
    '\u3164\uffa0\u115f\u2800',
    '\u00ad\u200e\u202e\ufe0f',
    '\u0301',
  ])
    assert.ok(!showsText(nothing), `a reason: ${JSON.stringify(nothing)}`);
  for (const something of ['x', '7', '-', '\u200bno', '\u6b20', '👍', ' é '])
    assert.ok(showsText(something), `no reason: ${something}`);
  assert.match(
    TEXT_GIVEN_WORDS,
    /can still be edited in the stage the action leads to, the text can be changed or emptied afterwards\./u,
  );
});

test('what cannot be asked is refused in words', () => {
  assert.equal(
    refusedAs({ ...reasonRule, otherwise: 'warn' }),
    '“Cancel” on Tickets either needs “Reason” or it does not. A warning cannot ask for it.',
  );
  assert.match(
    refusedAs({ ...reasonRule, action: 'Withdraw' }),
    /^“Withdraw” leaves “Signed off”, where a Tickets cannot be edited, so nobody could write “Reason” there\./u,
  );
  assert.match(
    refusedAs({
      ...reasonRule,
      requires: {
        kind: 'textGiven',
        field: 'northstar.app:field.custom_tickets_hours',
      },
    }),
    /^Tickets has no text /u,
  );
  assert.match(
    refusedAs(reasonRule, reasonRule),
    /"Cancel" on Tickets already looks at this/u,
  );
});

test('the compiler refuses what Customize would not have written', () => {
  const every = new Set(
    (withRule as unknown as { stateMachines: Row[] }).stateMachines.map((m) =>
      String(m.machineId),
    ),
  );
  assert.equal(moveConditionProblem(withRule, every), null);
  assert.equal(givenTextProblem(withRule), null);
  const bent = structuredClone(withRule) as unknown as Row;
  const [cancel, , , withdraw] = movesOf(bent);
  withdraw!.conditions = cancel!.conditions;
  assert.equal(
    givenTextProblem(bent)?.subject,
    'northstar.app:transition.custom_tickets_withdraw',
    'an action nobody could ever make was admitted',
  );
});
