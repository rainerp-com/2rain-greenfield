/**
 * POSTING-RULES-3: the Customize form "When <record> posts to the books".
 * The form lists only the catalog's choices, turns them into the
 * `addPostingRule` member the assistant drafts, refuses by field, and shows
 * the same sentence the review card shows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  endPostingRulePreview,
  postingRuleForms,
  postingRulePreview,
  postingRuleSubmission,
} from '../../apps/web/src/customize-posting-rule.js';
import {
  DEPOSIT,
  deposit,
  forfeitMember,
  postingRuleCustomized,
  role,
  step,
  type Authored,
} from '../helpers/posting-rule-fixture.js';

const SENTENCE =
  'On Forfeit: debit Other current liability, credit Other income, both the Kept amount. Restore writes the exact opposite.';

const definitionOf = (authored: Authored) =>
  normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });

function formFor(extra: readonly unknown[] = []) {
  const { authored } = postingRuleCustomized(extra);
  const targets = customization.customizationTargets(
    definitionOf(authored) as never,
  );
  const target = targets.postingRuleForms?.find((t) => t.entityId === DEPOSIT);
  assert.ok(target, 'the Deposit is offered a posting rule form');
  return { authored, target };
}

/** The owner's choices for the forfeiture rule, as the form submits them. */
const forfeitForm = {
  kind: 'addPostingRule',
  entity: DEPOSIT,
  postStep: step('deposit_forfeit'),
  reverseStep: step('deposit_restore'),
  dateField: deposit('received_on'),
  currencyField: deposit('currency'),
  side1: 'debit',
  role1: role('other_current_liability'),
  amount1: `field ${deposit('kept')}`,
  side2: 'credit',
  role2: role('other_income'),
  amount2: `field ${deposit('kept')}`,
  side3: '',
  side4: '',
};

test('the form offers only the catalog choices and drafts the member the assistant drafts', () => {
  const { authored, target } = formFor();
  const html = postingRuleForms([target]);
  assert.match(html, /<legend>When Deposit posts to the books<\/legend>/u);
  assert.match(html, /name="kind" value="addPostingRule"/u);
  for (const label of ['Forfeit', 'Restore', 'Return', 'Recheck', 'Kept'])
    assert.match(html, new RegExp(`>${label}</option>`, 'u'));
  assert.match(html, />Other current liability<\/option>/u);
  // A system-controlled role is never offered.
  assert.doesNotMatch(html, /receivable/iu);
  assert.doesNotMatch(html, /data-posting-rule-end/u, 'no rule to end yet');

  const member = postingRuleSubmission(target, forfeitForm);
  assert.ok(!('field' in member), JSON.stringify(member));
  // The assistant's member, but for the leg keys the form names by line, and
  // for `switchedOn`, which the platform writes where a change is drafted.
  const { switchedOn, ...drafted } = forfeitMember;
  assert.equal(switchedOn, true);
  assert.deepEqual(
    {
      ...member,
      legs: member.legs.map((leg) => ({ ...leg, legId: '' })),
    },
    {
      ...drafted,
      legs: drafted.legs.map((leg) => ({ ...leg, legId: '' })),
    },
  );
  assert.equal(postingRulePreview(target, member), SENTENCE);

  // The member applies through the shared patch path, and the review card
  // reads the same sentence.
  const applied = customization.applyCustomizationPatches(authored as never, [
    customization.CustomizationPatchSchema.parse(member),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const card = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: definitionOf(authored) as never,
    to: definitionOf(applied.authored as Authored) as never,
    storage: [],
  }).text;
  assert.ok(card.includes(SENTENCE), card);
});

test('a refusal names the field to correct', () => {
  const { target } = formFor();
  const refusal = (patch: Record<string, string>) => {
    const outcome = postingRuleSubmission(target, { ...forfeitForm, ...patch });
    assert.ok('field' in outcome, JSON.stringify(outcome));
    return [outcome.field, outcome.message];
  };
  assert.deepEqual(refusal({ postStep: '' }), [
    'postStep',
    'Choose the step that posts.',
  ]);
  assert.deepEqual(refusal({ reverseStep: step('deposit_forfeit') }), [
    'reverseStep',
    'The step that reverses it cannot be “Forfeit”, the step that posts.',
  ]);
  assert.deepEqual(refusal({ role2: role('receivable') }), [
    'role2',
    'Line 2: choose an account role.',
  ]);
  assert.deepEqual(refusal({ amount2: `field ${deposit('amount')}` }), [
    'amount1',
    'The debits and credits do not balance for every amount: put each amount on both sides, or let one line take what the other lines leave.',
  ]);
  assert.deepEqual(refusal({ side2: 'debit' }), [
    'side1',
    'Add at least one credit line.',
  ]);
  assert.deepEqual(refusal({ side2: '' }), [
    'side1',
    'Add at least two lines: one debit and one credit.',
  ]);
  assert.deepEqual(refusal({ amount1: 'balance', amount2: 'balance' }), [
    'amount2',
    'Only one line may take what the other lines leave.',
  ]);
  assert.deepEqual(refusal({ dateField: deposit('kept') }), [
    'dateField',
    'Choose the accounting date.',
  ]);
});

test('a type with a rule is offered a replacement and its end, from the same place', () => {
  const { target } = formFor([forfeitMember]);
  assert.equal(target.hasRule, true);
  const html = postingRuleForms([target]);
  assert.match(html, /already has a posting rule: this one replaces it/u);
  assert.match(html, /<legend>End the posting rule of Deposit<\/legend>/u);
  assert.match(html, /name="kind" value="endPostingRule"/u);
  const member = postingRuleSubmission(target, forfeitForm);
  assert.ok(!('field' in member));
  assert.equal(member.replace, true);
  assert.equal(
    endPostingRulePreview(target),
    'Deposit stops posting to the books. Its reverse step still writes the exact opposite of what it posted.',
  );
});

const END_DEPOSIT = {
  kind: 'endPostingRule',
  schemaVersion: 'v6',
  entity: DEPOSIT,
} as const;
const KEEPS_STEPS =
  'A new rule keeps the step that posts (“Forfeit”) and the step that reverses (“Restore”), as the rule before it: records that rule posted stay where its step left them until its reverse step. Accounts, amounts, dates and dimensions may change.';

test('after its end the form adds a rule again: no replace, the same steps, drafted (BATCH-249C, review R1)', () => {
  const { authored, target } = formFor([forfeitMember, END_DEPOSIT]);
  assert.equal(target.hasRule, false);
  assert.deepEqual(target.rule, {
    postStep: step('deposit_forfeit'),
    reverseStep: step('deposit_restore'),
    ended: true,
  });
  const html = postingRuleForms([target]);
  assert.doesNotMatch(html, /data-posting-rule-end=/u);
  // Review L-1: the ended rule's steps taken meanwhile are never posted.
  assert.match(
    html,
    /<p data-posting-rule-ended>Deposit&#39;s posting rule was ended: records that took “Forfeit” since then posted nothing and are not posted later\.<\/p>/u,
  );
  const member = postingRuleSubmission(target, forfeitForm);
  assert.ok(!('field' in member), JSON.stringify(member));
  assert.equal(member.replace, undefined);
  const drafted = customization.applyCustomizationPatches(authored, [
    customization.CustomizationPatchSchema.parse(member),
  ]);
  assert.ok(
    drafted.status === 'applied',
    `the form's rule after an end was refused: ${JSON.stringify(drafted)}`,
  );
});

test('over a rule in force or ended the form keeps its two steps and says so before sending (BATCH-249C, review R3)', () => {
  for (const extra of [[forfeitMember], [forfeitMember, END_DEPOSIT]]) {
    const { target } = formFor(extra);
    const html = postingRuleForms([target]);
    assert.ok(
      html.includes(
        `<p data-posting-rule-keeps-steps>${KEEPS_STEPS.replaceAll('"', '&quot;')}</p>`,
      ),
      html,
    );
    assert.match(
      html,
      new RegExp(
        `<option value="${step('deposit_forfeit')}" selected>Forfeit</option>`,
        'u',
      ),
    );
    assert.deepEqual(
      postingRuleSubmission(target, {
        ...forfeitForm,
        postStep: step('deposit_return'),
      }),
      { field: 'postStep', message: KEEPS_STEPS },
    );
    assert.deepEqual(
      postingRuleSubmission(target, { ...forfeitForm, reverseStep: '' }),
      { field: 'reverseStep', message: KEEPS_STEPS },
    );
  }
  // The End form says the steps taken after it are not posted, also not later.
  const { target } = formFor([forfeitMember]);
  assert.match(
    postingRuleForms([target]),
    /Records that take its step from then on are not posted, also not later\./u,
  );
  // A type with no rule ever is offered every step, with no such sentence.
  const fresh = formFor().target;
  assert.equal(fresh.rule, undefined);
  assert.doesNotMatch(
    postingRuleForms([fresh]),
    /data-posting-rule-keeps-steps/u,
  );
});
