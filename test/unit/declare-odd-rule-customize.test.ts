/**
 * EXPLAIN-1: declareOddRule, the change that says which entries are worth a look.
 * The form and the assistant give the same member; a rule goes over a type the
 * test makes up; it is changed by its ID and taken off; every refusal is a
 * sentence; an approver reads what it does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  engineCatalogue,
  engineSourceIndex,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  ODD_SOURCE,
  oddRulesStop,
  standingOddRules,
} from '../../packages/canonical-model/src/odd-source.js';
import {
  ODD_RULE_OPERATION_READER,
  oddRulesOf,
} from '../../packages/canonical-model/src/odd-rules.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  oddRuleKind as kind,
  oddRuleOfferTold,
} from '../../packages/customization/src/change-kinds/declare-odd-rule.js';
import { oddRuleSentences } from '../../packages/customization/src/odd-rule-words.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { applied } from '../helpers/books-ask-design.js';
import type { Json } from '../helpers/monthly-books-designs.js';
import {
  cask,
  CASK_RULES,
  CASKS,
  checked,
  GROWER_NAME,
  oddList,
  withCasks,
} from '../helpers/odd-entries-design.js';
import { markedDesign } from '../helpers/result-marks-design.js';

const base = withCasks(markedDesign('bill', false).authored as Json);
const normal = (authored: Json) =>
  normalizeApplicationPackage(structuredClone(authored) as never) as never;
const change = (authored: Json, patch: object) =>
  customization.applyCustomizationPatches(authored, [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
const refused = (patch: object, on = base): string => {
  const done = change(on, patch);
  assert.ok(done.status === 'refused', JSON.stringify(patch));
  assert.equal(done.code, 'CUSTOMIZE_ODD_RULE_INVALID');
  return done.message;
};
const targets = customization.customizationTargets(normal(base));
const offer = targets.oddRuleOffers!.find(({ source }) => source === CASKS)!;

test('declareOddRule: the form and the assistant give the same change', async () => {
  const form = {
    label: 'Filled twice',
    how: 'twice',
    figure: cask('litres'),
    day: cask('filled_on'),
    [`by:${GROWER_NAME}`]: 'yes',
    [`by:${cask('cellar')}`]: 'yes',
    days: '1',
    right: checked('mark'),
    why: checked('reason'),
  };
  const [built] = customization.changeKindMembers(
    kind as never,
    customization.changeKindFormInput(kind as never, offer, form),
    targets,
  );
  const [rule] = oddRulesOf(applied(base, [built]));
  assert.deepEqual(rule, oddRulesOf(applied(base, [CASK_RULES.twice]))[0]);
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOddRule'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: built },
  ];
  let at = 0;
  const seen: unknown[] = [];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-odd-rule',
      next(request) {
        seen.push(request);
        const answer = answers[at++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(at)}`, ...answer }] : [],
        });
      },
    } as customization.DraftingModel,
    'Tell me when a cask was filled twice',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  // It is told the columns of a source only once it chose this change.
  assert.ok(!JSON.stringify(seen[0]).includes(GROWER_NAME));
  assert.ok(JSON.stringify(seen[1]).includes(GROWER_NAME));
});

test('declareOddRule: what a source offers, and one that takes no rule says why', () => {
  const told = oddRuleOfferTold(offer);
  assert.equal(told.why, undefined);
  assert.deepEqual(
    told.figures.map(({ value }) => value),
    [cask('litres')],
  );
  assert.ok(told.columns.some(({ value }) => value === GROWER_NAME));
  assert.ok(told.right.some(({ value }) => value === checked('mark')));
  const balances = targets.oddRuleOffers!.find(
    ({ source }) => source === 'northstar.ledger:source.account_balances',
  )!;
  assert.match(
    oddRuleOfferTold(balances).why!,
    /what stood at the end of a day/u,
  );
  assert.ok(
    !targets.oddRuleOffers!.some(({ source }) => source === ODD_SOURCE),
  );
});

test('declareOddRule: every refusal is a sentence', () => {
  const { twice, together } = CASK_RULES as Record<string, Json>;
  assert.match(refused({ ...twice, by: [] }), /in what the rows are alike/u);
  assert.match(refused({ ...twice, days: '63' }), /0 to 62/u);
  assert.match(
    refused({ ...twice, label: undefined }),
    /Give the rule a name/u,
  );
  assert.match(refused({ ...twice, months: '25' }), /1 to 24 months/u);
  assert.match(
    refused({ ...together, second: GROWER_NAME }),
    /never stood together/u,
  );
  assert.match(refused({ ...together, least: '0' }), /1 to 100/u);
  assert.match(
    refused({ ...twice, figure: cask('cellar') }),
    /needs an amount or a quantity/u,
  );
  assert.match(
    refused({ ...twice, day: cask('litres') }),
    /a day of the rows/u,
  );
  assert.match(
    refused({ ...twice, right: cask('name'), why: undefined }),
    /unique within each company/u,
  );
  assert.match(
    refused({ ...twice, only: [`${cask('cellar')}=nowhere`] }),
    /Filled twice/u,
  );
  assert.match(
    refused({ ...twice, source: 'northstar.ledger:source.account_balances' }),
    /takes no such rule/u,
  );
  const once = applied(base, [twice]);
  assert.match(refused(twice!, once), /already/u);
  assert.match(
    refused({ kind: 'declareOddRule', source: CASKS, remove: 'yes' }, once),
    /Choose the rule/u,
  );
});

test('declareOddRule: changed by its ID, taken off, and read by an approver', () => {
  const once = applied(base, [CASK_RULES.twice, CASK_RULES.side]);
  const [side, twice] = oddRulesOf(once).toSorted((a, b) =>
    a.id < b.id ? 1 : -1,
  );
  assert.ok(side && twice);
  const renamed = applied(once, [
    { ...CASK_RULES.twice, rule: twice.id, label: 'Seen before' },
  ]);
  assert.deepEqual(
    oddRulesOf(renamed).map(({ id }) => id),
    oddRulesOf(once).map(({ id }) => id),
    'a renamed rule lost its ID, and its marks with it',
  );
  const words = oddRuleSentences(normal(once), normal(renamed)).join('\n');
  assert.match(words, /Worth a look, “Seen before”/u);
  assert.match(words, /changes, posts and refuses nothing/u);
  assert.match(words, /also one of their own/u);
  const off = applied(
    once,
    oddRulesOf(once).map(({ id }) => ({
      kind: 'declareOddRule',
      source: CASKS,
      rule: id,
      remove: 'yes',
    })),
  );
  assert.equal('oddRules' in off, false);
  assert.match(
    oddRuleSentences(normal(once), normal(off)).join('\n'),
    /no longer finds/u,
  );
});

test('the source is there with its first rule, rests on whole lists, and never on itself', () => {
  assert.equal(
    engineCatalogue(normal(base)).sources.get(ODD_SOURCE),
    undefined,
  );
  const design = normal(applied(base, Object.values(CASK_RULES)));
  const { sources, problems } = engineCatalogue(design);
  assert.deepEqual(problems, []);
  const source = sources.get(ODD_SOURCE)!;
  assert.equal(source.parts.length, 5);
  for (const { rests } of source.parts)
    assert.deepEqual(
      rests.wholeQueryIds,
      rests.queryIds,
      'a rule judges from a part of a list',
    );
  assert.ok(source.columns.every(({ adds }) => !adds));
  assert.equal(standingOddRules(design).length, 5);
  assert.ok(engineSourceIndex(design).of(ODD_SOURCE));
  assert.ok(oddList(applied(base, [CASK_RULES.twice])));
});

test('what the company took away is refused in words, and an older runtime refuses the release', () => {
  const design = applied(base, [CASK_RULES.twice]);
  const floors = (one: Json) => postingOperationReaderFloors(normal(one));
  assert.ok(!floors(base).includes(ODD_RULE_OPERATION_READER));
  assert.ok(floors(design).includes(ODD_RULE_OPERATION_READER));
  assert.equal(oddRulesStop(normal(design)), null);
  const lost = structuredClone(design) as {
    fields: { fieldId: string; lifecycle?: string }[];
  };
  lost.fields.find(({ fieldId }) => fieldId === cask('litres'))!.lifecycle =
    'retired';
  assert.match(oddRulesStop(normal(lost as never))!.message, /Filled twice/u);
});

test('a rule stands on the list of changes that wait for a review of their own', () => {
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareOddRule'));
});
