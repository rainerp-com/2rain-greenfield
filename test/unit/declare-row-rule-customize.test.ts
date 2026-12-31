/**
 * BANK-RULES-1: a rule for rows as a company says it: made, changed and taken off again;
 * the form and the scripted AI drafter give the same member; the approver reads all of it;
 * and what a rule may never say is refused in words. The descriptor parity rows
 * (change-kind-descriptors.test.ts) cover its registries.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  CONDITION_WORDS_OPERATION_READER,
  declaresConditionWords,
} from '../../packages/canonical-model/src/condition.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  neverAlone,
  ROW_RULE_OPERATION_READER,
  rowActs,
  type RowField,
  rowRulesIn,
  type RowTake,
} from '../../packages/canonical-model/src/row-rule.js';
import { rowRuleProblem } from '../../packages/canonical-model/src/row-rule-problem.js';
import {
  BANK_LEFT_SOURCE,
  BANK_LINE_THING,
  BANK_LINES_SOURCE,
  BANK_PAPERS,
  BANK_PAPERS_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  engineCatalogue,
  engineSourceIndex,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  fitRowId,
  ofFitRow,
} from '../../packages/canonical-model/src/row-make-ids.js';
import {
  ROW_FITS_SOURCE,
  ROW_MAKES_SOURCE,
  type RowFitsDetail,
} from '../../packages/canonical-model/src/row-make-source.js';
import { learntRule } from '../../packages/customization/src/row-rule-learnt.js';
import { statePrecondition } from '../../packages/customization/src/apply/editor.js';
import * as customization from '../../packages/customization/src/index.js';
import { rowRuleOffers } from '../../packages/customization/src/change-kinds/declare-row-rule.js';
import { writtenParts } from '../../packages/customization/src/row-rule-parts.js';
import { readyList } from '../helpers/source-lists.js';
import {
  BY_HAND,
  CHECK,
  CHECKS,
  FEE,
  FUEL,
  harbour,
  LOAN,
  LOG,
  RENT,
  typeOf,
} from '../helpers/row-rule-designs.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (...chain: readonly unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));
const authored = (...chain: readonly unknown[]) => {
  const applied = apply(...chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};
const RENT_ID = 'northstar.app:rowrule.custom_rent';

test('a rule is made, changed and taken off again, and is released as it was said', () => {
  const said = authored(RENT, FUEL);
  assert.deepEqual(
    rowRulesIn(said).map(({ label, direction, amount, once }) => ({
      label,
      direction,
      amount,
      once,
    })),
    [
      {
        label: 'Rent',
        direction: 'out',
        amount: { is: 'equal', value: '850', currency: 'CAD' },
        once: 'month',
      },
      {
        label: 'Fuel',
        direction: 'out',
        amount: { is: 'atMost', value: '200', currency: 'CAD' },
        once: undefined,
      },
    ],
  );
  assert.deepEqual(
    (normalizeApplicationPackage(said) as unknown as Json).rowRules,
    [...rowRulesIn(said)].reverse(),
  );
  assert.ok(
    postingOperationReaderFloors(said, 0).every(
      (floor) => floor >= ROW_RULE_OPERATION_READER,
    ),
  );
  const changed = authored(RENT, { ...RENT, rule: RENT_ID, exactly: '900' });
  assert.equal(rowRulesIn(changed).length, 1);
  assert.equal(rowRulesIn(changed)[0]!.amount!.value, '900');
  assert.equal(
    'rowRules' in authored(RENT, { kind: 'declareRowRule', rule: RENT_ID }),
    false,
  );
});

test('what the form shows of a rule says the same rule again', () => {
  const said = authored(...harbour, RENT, FUEL, LOAN, FEE, CHECKS);
  for (const { now, said: shown } of rowRuleOffers(said)) {
    if (!now) continue;
    const again = apply(...harbour, RENT, FUEL, LOAN, FEE, CHECKS, {
      kind: 'declareRowRule',
      rule: now.ruleId,
      ...Object.fromEntries(
        Object.entries(shown).filter(([, value]) => value !== undefined),
      ),
    });
    // Nothing new was said, so nothing was lost on the way.
    assert.equal(again.status, 'refused', now.label);
    assert.match(JSON.stringify(again), /says so already/u, now.label);
  }
});

test('a link takes a column that names such a record, and an amount knows the one currency of its field', () => {
  const wanted: Json[] = [
    {
      kind: 'addRecordType',
      label: 'Notes to send',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'About', type: 'text', required: true },
        {
          label: 'Sum',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Money', type: 'currency' },
        {
          label: 'Any sum',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Money' },
        },
      ],
    },
    {
      kind: 'addLink',
      entity: typeOf('custom_notes_to_send'),
      label: 'Sent to',
      target: typeOf('party'),
      required: false,
    },
  ];
  const rule = (fields: string): Json => ({
    kind: 'declareRowRule',
    label: 'Ask for it',
    source: BANK_PAPERS_SOURCE,
    make: typeOf('custom_notes_to_send'),
    fields,
  });
  const [made] = rowRulesIn(
    authored(
      ...wanted,
      rule(
        'About = Words\nSum = Amount\nMoney = Currency\nAny sum = Amount\nSent to = Who holds it',
      ),
    ),
  );
  assert.deepEqual(
    made!.make.fields.map(({ value }) => value),
    [
      { from: 'column', columnId: BANK_PAPERS.words },
      // Another currency is refused at the row, and never written as this one.
      { from: 'size', currency: 'CAD' },
      { from: 'column', columnId: BANK_PAPERS.currency },
      { from: 'size' },
      { from: 'column', columnId: BANK_PAPERS.person },
    ],
  );
  for (const [fields, why] of [
    ['About = Who holds it', /names a record, so it goes into a link/u],
    ['Sent to = Words', /is a link, and “Words” names no record/u],
    ['Sent to = Its record', /names no record it can lead to/u],
  ] as const) {
    const refused = apply(...wanted, rule(fields));
    assert.equal(refused.status, 'refused', fields);
    assert.match(JSON.stringify(refused), why);
  }
});

test('the approver reads the rule whole, and what it was before', () => {
  const said = authored(RENT);
  const [made] = customization.rowRuleSentences(base, said);
  assert.match(made!, /the money goes out and the amount is 850 CAD/u);
  assert.match(made!, /It goes to: 6000/u);
  assert.match(
    made!,
    /one line in a month: when another one fits, a person is asked/u,
  );
  assert.match(made!, /A person is always asked/u);
  assert.match(made!, /It knows no tax/u);
  const changed = authored(RENT, { ...RENT, rule: RENT_ID, exactly: '900' });
  assert.match(
    customization.rowRuleSentences(said, changed).join(),
    /A rule changes.*900 CAD.*Before:.*850 CAD/u,
  );
  assert.match(
    customization.rowRuleSentences(said, base).join(),
    /“Rent” is taken off\. What it made stays/u,
  );
  assert.deepEqual(customization.rowRuleSentences(said, said), []);
  // The last rule goes: its list is offered no more, unless it stands.
  const list = readyList(ROW_MAKES_SOURCE)(said as never);
  assert.match(
    customization.rowRuleSentences(said, base).join(),
    /Put the list “What was made from rows” on a page first/u,
  );
  for (const [from, to] of [
    [authored(RENT, list), { kind: 'declareRowRule', rule: RENT_ID }],
    [authored(RENT, FUEL), { kind: 'declareRowRule', rule: RENT_ID }],
  ] as const) {
    const next = customization.applyCustomizationPatches(from, [parse(to)]);
    assert.equal(next.status, 'applied', JSON.stringify(next));
    assert.doesNotMatch(
      customization
        .rowRuleSentences(from, (next as { authored: Json }).authored)
        .join(),
      /Put the list/u,
    );
  }
});

test('a later change that takes the undo of a rule away is refused, by the name of the rule', () => {
  const entity = typeOf(CHECK);
  const chain = [
    ...harbour,
    {
      kind: 'declareLifecycle',
      entity,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Done' }],
      transitions: [{ label: 'Finish', from: 'Draft', to: 'Done' }],
    },
  ];
  const approval = { kind: 'requireApproval', entity, action: 'Finish' };
  // Without a rule, and with one that does not take the step, it goes.
  assert.equal(apply(...chain, approval).status, 'applied');
  assert.equal(apply(...chain, CHECKS, approval).status, 'applied');
  const refused = apply(...chain, { ...CHECKS, then: 'Finish' }, approval);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { code: string }).code,
    'CUSTOMIZE_ROW_RULE_INVALID',
  );
  assert.match(
    JSON.stringify(refused),
    /Your rule “Loose moorings” for rows would lose its undo by this/u,
  );
});

test('what was booked the same way twice is said as a rule a person could have typed', () => {
  const said = authored(...harbour, RENT, BY_HAND);
  const by = rowRulesIn(said).find(({ label }) => label === 'Something else')!;
  const { carries } = engineSourceIndex(said).of(BANK_LINES_SOURCE)!;
  const account = by.make.lines!.asks!.fieldId;
  const usual = by.make.lines!.parts.at(-1)!.fields;
  const part = (to: string, take: RowTake, more: readonly RowField[] = []) => ({
    take,
    fields: [
      ...usual.filter(({ fieldId }) => fieldId !== account),
      { fieldId: account, value: { from: 'fixed' as const, value: to } },
      ...more,
    ],
  });
  const learnt = {
    words: { columnId: carries!.words!.columnId, words: 'RENT' },
    direction: 'out',
    currency: 'CAD',
    cents: 85_000n,
    days: { first: 1, last: 7 },
    once: 'month',
  } as const;
  const parts = [
    part('6100', { kind: 'amount', amount: '12.5', currency: 'CAD' }),
    part('6000', { kind: 'share', percent: '80' }),
    part('6100', { kind: 'rest' }),
  ];
  const rule = learntRule(by, carries!, learnt, parts, 2, ['Rent'])!;
  assert.match(
    rule.says,
    /“RENT”, money out, exactly 850\.00 CAD, day 1 to 7/u,
  );
  const made = rowRulesIn(authored(...harbour, RENT, BY_HAND, rule.patch)).find(
    ({ label }) => label === 'Rent 2',
  )!;
  assert.deepEqual(
    made.make.lines!.parts.map(({ take }) => take),
    parts.map(({ take }) => take),
  );
  assert.deepEqual(made.when, rule.fits.when);
  // It is asked as any other, and never goes by itself.
  assert.equal(made.alone, undefined);
  // A part that is for one job has no words in the form, so nothing is said.
  const forOne = part('6100', { kind: 'rest' }, [
    {
      fieldId: `northstar.app:relation.custom_line_job`,
      value: { from: 'fixed', value: 'x' },
    },
  ]);
  assert.equal(learntRule(by, carries!, learnt, [forOne], 2, []), null);
});

test('what a rule for an entry says of the whole of it is shown again where it is changed', () => {
  const memo = 'northstar.app:field.bookkeeping_draft_memo';
  const said = authored({ ...RENT, fields: 'Memo = "The yard"' });
  const offer = rowRuleOffers(said).find(({ now }) => now !== null)!;
  assert.equal(offer.said.fields, `${memo} = "The yard"`);
  // Sent as it was shown, it is the same rule.
  const same = apply(
    { ...RENT, fields: 'Memo = "The yard"' },
    JSON.parse(JSON.stringify({ ...RENT, rule: RENT_ID, ...offer.said })),
  );
  assert.match(JSON.stringify(same), /says so already/u);
  assert.equal(
    rowRuleOffers(authored(RENT)).find(({ now }) => now !== null)!.said.fields,
    '',
  );
});

test('all rows and their rules is a list as soon as a rule fits rows, of whichever lists', () => {
  const sourceOf = (...chain: readonly unknown[]) =>
    engineCatalogue(authored(...chain)).sources.get(ROW_FITS_SOURCE);
  assert.equal(sourceOf(BY_HAND), undefined);
  const both = sourceOf(...harbour, RENT, CHECKS)!;
  assert.deepEqual(
    Object.values((both.detail as unknown as RowFitsDetail).parts).sort(),
    [BANK_LINES_SOURCE, String(CHECKS.source)].sort(),
  );
  assert.ok(both.parts.every(({ rests }) => rests.queryIds.length > 0));
  // It books at the row, and carries no rule of its own: it shows others' rows.
  assert.equal(both.carries, undefined);
  assert.ok(
    allPopupOptions(
      authored(
        ...harbour,
        RENT,
        CHECKS,
        readyList(ROW_FITS_SOURCE)(authored(...harbour, RENT, CHECKS) as never),
      ) as never,
    ).some(
      ({ engine, surface }) =>
        engine?.kind === 'makeFromRow' && /rows_and_their_rules/u.test(surface),
    ),
  );
  for (const thing of [BANK_LINE_THING, typeOf(LOG)])
    assert.deepEqual(
      ofFitRow(fitRowId(thing, 'a.b'), [typeOf(LOG), BANK_LINE_THING]),
      { thing, key: 'a.b' },
    );
  assert.equal(ofFitRow('zz.a', [BANK_LINE_THING]), null);
});

test('what a rule may not say is refused in words', () => {
  const refusals: readonly (readonly [Json[], RegExp])[] = [
    [[{ ...RENT, exactly: '850', most: '900' }], /not both/u],
    [[{ ...RENT, direction: undefined }], /money out or money in/u],
    [[{ ...RENT, currency: undefined }], /which currency/u],
    [[{ ...RENT, exactly: '0.00' }], /above 0/u],
    [[{ ...RENT, toDay: undefined }], /from which day/u],
    [[RENT, RENT], /called “Rent” already/u],
    [[{ ...RENT, parts: '6000 80%' }], /takes what is left/u],
    [[{ ...RENT, parts: '6000\n6100' }], /Only one account/u],
    [[{ ...RENT, source: 'northstar.bank:source.nothing' }], /cannot carry/u],
    // Lines and entries under one roof: a line would have two names there.
    [[{ ...RENT, source: BANK_LEFT_SOURCE }], /cannot carry a rule/u],
    // One company would take back what all of them share.
    [
      [
        { ...harbour[1], companyOwnership: 'tenantShared' },
        harbour[0]!,
        CHECKS,
      ] as Json[],
      /shared by all your companies/u,
    ],
    // It has to be taken back in one press, or a rule does not do it.
    [
      [...harbour, { ...CHECKS, then: 'Send it away' }],
      /cannot be taken back in one press/u,
    ],
    // An amount of a part is an amount in some currency.
    [
      [
        {
          ...RENT,
          exactly: undefined,
          currency: undefined,
          parts: '6100 30.00\n6000',
        },
      ],
      /in which currency the amounts of the parts are/u,
    ],
    // By itself: an amount and a direction, and one thing more.
    [
      [
        {
          ...RENT,
          alone: 'yes',
          words: undefined,
          fromDay: undefined,
          toDay: undefined,
        },
      ],
      /one thing more than the amount/u,
    ],
    [
      [{ ...RENT, alone: 'yes', exactly: undefined, currency: undefined }],
      /the amount, or the most/u,
    ],
  ];
  for (const [chain, why] of refusals) {
    const refused = apply(
      ...chain.map((one) => JSON.parse(JSON.stringify(one))),
    );
    assert.equal(refused.status, 'refused', String(why));
    assert.equal(
      (refused as { code: string }).code,
      'CUSTOMIZE_ROW_RULE_INVALID',
    );
    assert.match(JSON.stringify(refused), why);
  }
  assert.equal(
    neverAlone(
      rowRulesIn(authored(RENT, { ...RENT, rule: RENT_ID, alone: 'yes' }))[0]!,
      true,
    ),
    null,
  );
});

test('a rule goes by itself only by a second change of a person', () => {
  const second = { ...RENT, rule: RENT_ID, alone: 'yes' };
  const why = /is a new rule, so a person is asked first/u;
  for (const chain of [
    [{ ...RENT, alone: 'yes' }],
    // In one set with the rule it is no second change.
    [{ kind: 'changeSet', patches: [RENT, second] }],
    // Nor does another rule that is there make it one.
    [
      { ...RENT, label: 'Office' },
      { ...RENT, alone: 'yes' },
    ],
  ] as const) {
    const refused = apply(...chain);
    assert.equal(refused.status, 'refused', JSON.stringify(chain));
    assert.match(JSON.stringify(refused), why);
  }
  assert.equal(apply(RENT, second).status, 'applied');
  // What a rule that goes by itself says later is a change like any other.
  assert.equal(
    apply(RENT, second, { ...second, exactly: '860.00' }).status,
    'applied',
  );
  assert.match(
    customization
      .rowRuleSentences(authored(RENT), authored(RENT, second))
      .join(' '),
    /only in a company for which somebody looked/u,
  );
});

test('an act that sends, moves stock, bills or changes other records is none of a rule', () => {
  const entity = typeOf(CHECK);
  const act = (more: Json) => ({
    operationId: 'a',
    label: 'A',
    lifecycle: 'active',
    effect: { kind: 'transitionStateEffect', entity: { targetId: entity } },
    ...more,
  });
  const archive = {
    operationId: 'gone',
    lifecycle: 'active',
    effect: { kind: 'archiveRecordEffect', entity: { targetId: entity } },
  };
  assert.deepEqual(
    rowActs([archive, act({})], entity).map(({ undo }) => undo),
    ['archive'],
  );
  // Without a way to remove it, nothing takes it back.
  assert.deepEqual(rowActs([act({})], entity), []);
  for (const more of [
    'openItem',
    'documentGeneration',
    'booking',
    'custody',
    'stockBinding',
    'changeApproval',
  ])
    assert.deepEqual(rowActs([archive, act({ [more]: {} })], entity), [], more);
  assert.deepEqual(
    rowActs(
      [
        archive,
        act({
          effect: {
            kind: 'transitionStateEffect',
            entity: { targetId: entity },
            linkedSteps: [{}],
          },
        }),
      ],
      entity,
    ),
    [],
  );
});

test('a step after which the record cannot be removed is none of a rule', () => {
  const entity = typeOf(CHECK);
  const chain = [
    ...harbour,
    {
      kind: 'declareLifecycle',
      entity,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Done' }],
      transitions: [{ label: 'Finish', from: 'Draft', to: 'Done' }],
    },
  ];
  const said = authored(...chain, { ...CHECKS, then: 'Finish' });
  const [rule] = rowRulesIn(said);
  assert.equal(rule!.make.then.length, 1);
  assert.equal(rowRuleProblem(said, rule!, false), null);
  // Remove in the first stage only, as where the lines of a type are counted.
  const [machine] = (said.stateMachines as Json[]).filter(
    (one) => (one.entity as Json).targetId === entity,
  );
  const only = (stage: string) => {
    const design = structuredClone(said);
    const remove = (design.operations as Json[]).find(
      ({ effect }) =>
        (effect as Json).kind === 'archiveRecordEffect' &&
        ((effect as Json).entity as Json).targetId === entity,
    )!;
    remove.precondition = statePrecondition(
      `northstar.app:derived_state_field.${String(machine!.machineId).split(':')[1]!}`,
      stage,
    );
    return design;
  };
  const [draft, done] = (machine!.states as Json[]).map(({ stateId }) =>
    String(stateId),
  );
  assert.match(
    rowRuleProblem(only(draft!), rule!, false)!,
    /cannot be removed any more in the stage where the last step leaves it/u,
  );
  assert.equal(rowRuleProblem(only(done!), rule!, false), null);
  // Without the step it stays in the stage where Remove is allowed.
  const still = { ...rule!, make: { ...rule!.make, then: [] } };
  assert.equal(rowRuleProblem(only(draft!), still, false), null);
});

test('its undo is offered as long as its list stands, also without a rule', () => {
  const list = readyList(ROW_MAKES_SOURCE)(authored(RENT) as never) as Json;
  const offered = (...chain: readonly unknown[]) =>
    allPopupOptions(authored(...chain) as never).some(
      ({ engine }) => engine?.kind === 'undoMake',
    );
  const off = { kind: 'declareRowRule', rule: RENT_ID };
  assert.equal(offered(RENT, list), true);
  assert.equal(offered(RENT, list, off), true);
  assert.equal(offered(RENT, off), false);
});

test('a rule names no day on which its entry is reversed', () => {
  const role = 'northstar.app:field.bookkeeping_draft_memo';
  const design = structuredClone(base);
  for (const op of design.operations as Json[]) {
    const binding = op.documentPosting as
      | { roles?: Record<string, string>; header?: { entity: string } }
      | undefined;
    if (binding?.roles && binding.header?.entity === RENT.make)
      binding.roles.reverseOn = role;
  }
  const refused = customization.applyCustomizationPatches(design, [
    parse({ ...RENT, fields: `${role} = Day` }),
  ]);
  assert.match(
    JSON.stringify(refused),
    /names no day on which its entry is reversed/u,
  );
});

test('the parts as they are written', () => {
  assert.deepEqual(writtenParts('6100\n6000 80%'), {
    parts: [
      { to: '6000', take: { kind: 'share', percent: '80' } },
      { to: '6100', take: { kind: 'rest' } },
    ],
  });
  for (const [text, why] of [
    ['', /which account/u],
    ['6000 100%\n6100', /less than 100/u],
    ['6000 12,50\n6100', /write an amount/u],
    ['6000 0%\n6100', /write the percent/u],
  ] as const)
    assert.match(
      (writtenParts(text) as { problem: string }).problem,
      why,
      text,
    );
});

test('a page that asks for words wants a runtime that knows them', () => {
  const page = (term: Json) => ({ surfaces: [{ list: { where: term } }] });
  assert.equal(declaresConditionWords(page({ kind: 'hasWords' })), true);
  assert.equal(declaresConditionWords(page({ kind: 'dayOfMonth' })), true);
  assert.equal(
    declaresConditionWords(page({ label: '"kind":"hasWords"' })),
    false,
  );
  assert.equal(declaresConditionWords(base), false);
  assert.ok(CONDITION_WORDS_OPERATION_READER > ROW_RULE_OPERATION_READER);
});

test('its list shows only what a rule can be for', () => {
  const [fresh] = rowRuleOffers(authored(...harbour));
  assert.ok(fresh!.sources.some(({ value }) => value === BANK_LINES_SOURCE));
  assert.ok(!fresh!.sources.some(({ value }) => value === BANK_LEFT_SOURCE));
  assert.ok(fresh!.makes.some(({ value }) => value === typeOf(CHECK)));
});
