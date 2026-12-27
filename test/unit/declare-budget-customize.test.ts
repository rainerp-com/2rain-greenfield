/**
 * declareBudget: the member applies to a type the owner built, writes only
 * the name of the budget, is refused where a figure could be wrong, and the
 * form and the scripted assistant propose the same member. The descriptor
 * parity rows (change-kind-descriptors.test.ts) cover its registries.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindCompanyBudget,
  COMPANY_BUDGET_OPERATION_READER,
} from '../../packages/canonical-model/src/company-budget.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import * as customization from '../../packages/customization/src/index.js';
import { budgetKind } from '../../packages/customization/src/change-kinds/index.js';
import { budgetSentences } from '../../packages/customization/src/change-kinds/declare-budget.js';
import { applyChain, authoredWith } from '../helpers/change-history-fixture.js';
import {
  BUDGET,
  budgetField,
  budgetType,
  isBudget,
  noBudget,
} from '../helpers/company-budget-fixture.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const refusedWith = (chain: Json[], words: RegExp) => {
  const result = applyChain(chain);
  assert.equal(result.status, 'refused', JSON.stringify(chain.at(-1)));
  const refused = result as { code: string; message?: string };
  assert.equal(refused.code, 'CUSTOMIZE_BUDGET_INVALID');
  assert.match(JSON.stringify(refused), words);
};

test('declareBudget names the budget and changes nothing else', () => {
  const before = authoredWith([budgetType()]);
  const { companyBudget, ...rest } = authoredWith([budgetType(), isBudget]);
  assert.deepEqual(rest, before);
  assert.deepEqual(companyBudget, {
    entityId: BUDGET,
    accountFieldId: budgetField('account'),
    monthFieldId: budgetField('month'),
    amountFieldId: budgetField('amount'),
  });
  assert.deepEqual(authoredWith([budgetType(), isBudget, noBudget]), before);
});

test('a new budget writes the page of its rows as saved design', () => {
  const { fileImports } = authoredWith([
    budgetType(),
    { ...isBudget, page: 'yes' },
  ]);
  assert.deepEqual(fileImports, [
    {
      entityId: BUDGET,
      title: 'Paste rows',
      columns: [
        { column: budgetField('account') },
        { column: budgetField('month'), month: true },
        { column: budgetField('amount') },
      ],
      across: budgetField('month'),
      same: {
        columns: [budgetField('account'), budgetField('month')],
        then: 'replace',
      },
    },
  ]);
  // The company changes it like a page of its own; without what makes two rows
  // the same, a month pasted twice would show no budget at all.
  const page = {
    kind: 'declareFileImport',
    entity: BUDGET,
    take: true,
    page: BUDGET,
  };
  assert.deepEqual(
    authoredWith([
      budgetType(),
      { ...isBudget, page: 'yes' },
      {
        ...page,
        title: 'Our plan',
        same: [budgetField('account'), budgetField('month')],
      },
    ]).fileImports,
    [
      {
        entityId: BUDGET,
        title: 'Our plan',
        same: {
          columns: [budgetField('account'), budgetField('month')],
          then: 'refuse',
        },
      },
    ],
  );
  const without = applyChain([
    budgetType(),
    { ...isBudget, page: 'yes' },
    { ...page, title: 'Our plan' },
  ]);
  assert.equal(without.status, 'refused');
  assert.match(JSON.stringify(without), /read as figures/u);
});

test('declareBudget refuses a record type the owner did not build', () => {
  refusedWith(
    [{ ...isBudget, entity: 'northstar.app:entity.party' }],
    /you built/u,
  );
});

test('declareBudget refuses what would leave a figure open', () => {
  refusedWith(
    [{ ...budgetType(), companyOwnership: 'tenantShared' }, isBudget],
    /belongs to one company/u,
  );
  refusedWith(
    [budgetType([{ label: 'Note', type: 'text', required: true }]), isBudget],
    /Nothing else may be required/u,
  );
  refusedWith(
    [budgetType(), { ...isBudget, amountField: budgetField('month') }],
    /money field with one fixed currency/u,
  );
  refusedWith(
    [budgetType(), { ...isBudget, month: undefined }],
    /Choose the fields/u,
  );
  refusedWith([budgetType(), isBudget, isBudget], /is your budget already/u);
  refusedWith([budgetType(), noBudget], /is not your budget/u);
  const second = { ...budgetType(), label: 'Second row' };
  const other = (name: string) =>
    `northstar.app:field.custom_second_row_${name}`;
  refusedWith(
    [
      budgetType(),
      second,
      isBudget,
      {
        kind: 'declareBudget',
        entity: 'northstar.app:entity.custom_second_row',
        account: other('account'),
        month: other('month'),
        amountField: other('amount'),
      },
    ],
    /Another record type is your budget already/u,
  );
});

test('an optional note may stand beside the three fields', () => {
  assert.equal(
    applyChain([budgetType([{ label: 'Note', type: 'text' }]), isBudget])
      .status,
    'applied',
  );
});

test('the approver reads what is compared, who sees it, and that nothing posts', () => {
  const without = authoredWith([budgetType()]);
  const withIt = authoredWith([budgetType(), isBudget]);
  const [said, ...more] = budgetSentences(without, withIt);
  assert.equal(more.length, 0);
  for (const part of [
    '“Budget row” is the budget of each company',
    '“Account” is the account code',
    'may read both the statement and “Budget row”',
    'posts nothing and gives nobody a new right',
  ])
    assert.ok(said!.includes(part), part);
  assert.match(
    budgetSentences(withIt, without).join(),
    /no longer the budget/u,
  );
  assert.deepEqual(budgetSentences(without, without), []);
});

test('the release carries the budget only where it is named, under its own reader', () => {
  const plain = normalizeApplicationPackage(authoredWith([budgetType()]));
  const named = normalizeApplicationPackage(
    authoredWith([budgetType(), isBudget]),
  );
  const bound = bindCompanyBudget(named);
  assert.equal(bound?.currencyCode, 'CAD');
  assert.equal(bound?.rowsWhole, true);
  assert.equal(
    bound?.listQueryId,
    'northstar.app:query.custom_budget_row_list',
  );
  assert.equal(bindCompanyBudget(plain), null);
  assert.ok(!('companyBudget' in plain));
  assert.equal(
    Math.max(...postingOperationReaderFloors(named)),
    COMPANY_BUDGET_OPERATION_READER,
  );
  assert.ok(
    !postingOperationReaderFloors(plain).includes(
      COMPANY_BUDGET_OPERATION_READER,
    ),
  );
});

test('declareBudget: the builder form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(authoredWith([budgetType()]));
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(budgetKind, targets);
  const index = offers.findIndex(
    (o) => (o as { entityId: string }).entityId === BUDGET,
  );
  assert.ok(index >= 0, 'the builder offers the record type');
  const input = customization.changeKindFormInput(budgetKind, offers[index], {
    account: budgetField('account'),
    month: budgetField('month'),
    amountField: budgetField('amount'),
  });
  assert.deepEqual(input, isBudget);
  const [built] = customization.changeKindMembers(budgetKind, input, targets);

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareBudget'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-budget',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Compare the income statement with our budget rows',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
