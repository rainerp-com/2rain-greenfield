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
  // The assistant's member, but for the leg keys the form names by line.
  assert.deepEqual(
    {
      ...member,
      legs: member.legs.map((leg) => ({ ...leg, legId: '' })),
    },
    {
      ...forfeitMember,
      legs: forfeitMember.legs.map((leg) => ({ ...leg, legId: '' })),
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
