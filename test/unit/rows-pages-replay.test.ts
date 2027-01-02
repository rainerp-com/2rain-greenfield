/**
 * IMPORT-BOOKS-1: every draft, publish and upgrade applies all recorded changes
 * again and compares the release. So a page for rows is written into its change
 * when it is drafted, and a word, a column or an ask of ours that is another
 * one tomorrow changes no release a company has and stops no change of theirs.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import {
  bindFileImports,
  fileImportStops,
  stepStands,
} from '../../packages/canonical-model/src/file-import.js';
import { rowStepsOf } from '../../packages/canonical-model/src/row-step.js';
import {
  STEP_CATALOG,
  type StepAsk,
} from '../../packages/canonical-model/src/step-catalog.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { fileImportDraftProblem } from '../../packages/customization/src/apply/declare-file-import.js';
import {
  fileImportKind,
  fileImportOffers,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import { asDrafted } from '../helpers/as-drafted.js';
import {
  BUDGET,
  budgetType,
  isBudget,
  newBudget,
} from '../helpers/company-budget-fixture.js';
import { authoredWith } from '../helpers/change-history-fixture.js';
import { BILL, INVOICE, MOVE_IN_STEPS } from '../helpers/move-in-design.js';
import {
  composeSteps,
  entity,
  normalized,
} from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
// Taken again with CURRENCY-1: the shipped application has six operations more, and
// with BOOKS-PARTS-1 its acts of the books stand in parts. And with RULE-ACCOUNT-1:
// one operation more. Over the application of before, the bytes were the same.
const PINS = {
  budget: 'f390ed26283b034db7adeb0bee16e80eb8753ef8df5e8dcd9ce737c38be4ff32',
  file: '296529cb75c736cadb33eb292296a3c891480af26dd3f129a6904b1b721e052d',
  oldest: 'eba494f009bffbddab605ecd0f7ae93c3f8f3dad178c1042a3ee0a08e7a34393',
  dueDate: '33d9554319a988a5afd6d3d5b6c4d04a39cc5d2c05c3e33a61eaf6d2fa6c88f0',
};
const { authored: plain } = composeSteps(MOVE_IN_STEPS.slice(0, -2));
const apply = (base: Json, ...patches: Json[]): Json => {
  const result = applyCustomizationPatches(
    base as never,
    patches.map((p) => CustomizationPatchSchema.parse(p)),
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 500));
  return result.authored as Json;
};
const bytes = (def: Json) =>
  createHash('sha256')
    .update(canonicalize(normalized(def) as never))
    .digest('hex');
/** The invoices and bills of this design were declared before their part brought
 * the buttons of Mark as sent (BUTTON-ACTS-2): recorded so, it writes none. */
const declaredBefore = (def: Json): Json => ({
  ...def,
  surfaces: (def.surfaces as Json[]).map(({ popupActions, ...surface }) => {
    const own = ((popupActions ?? []) as { target: Json }[]).filter(
      ({ target }) =>
        !['markSent', 'takeBackSent'].includes(String(target.action)),
    );
    return own.length ? { ...surface, popupActions: own } : surface;
  }),
});
const carryIn = (local: string) => ({
  kind: 'declareOpenItemCarryIn',
  entity: entity(local),
});
const drafted = asDrafted(plain, carryIn(BILL));
const withPage = apply(plain, drafted);
const page = {
  kind: 'declareFileImport',
  entity: entity(BILL),
  take: true,
  page: entity(BILL),
  step: `northstar.app:operation.${BILL}_action_carry_in`,
};
/** The catalogue as a later version of ours may have it, for one moment. */
function later<T>(change: (asks: StepAsk[]) => void, run: () => T): T {
  const entry = STEP_CATALOG.carryIn as { onRow?: unknown };
  const before = entry.onRow;
  const now = structuredClone(before) as { label: string; asks: StepAsk[] };
  now.label = 'Another word for it';
  change(now.asks);
  entry.onRow = now;
  try {
    return run();
  } finally {
    entry.onRow = before;
  }
}
const reworded = (asks: StepAsk[]) => {
  asks[0] = { ...asks[0]!, label: 'Old number' };
  asks[1] = { ...asks[1]!, label: 'Still open', type: 'amount' };
};
const oneMore = (asks: StepAsk[]) => {
  asks.push({
    id: 'reason',
    label: 'Reason',
    type: 'text',
    required: true,
    starts: 'empty',
  });
};

test('a change recorded before there were such pages writes the bytes it wrote then', () => {
  // Taken at 8ff7509bbb, where none of this was there; again on the application
  // without built-in orders, and on the one whose books are parts: each time
  // after the program had proved the same on the application before.
  assert.deepEqual(
    {
      budget: bytes(authoredWith([budgetType(), isBudget])),
      file: bytes(
        authoredWith([
          budgetType(),
          { kind: 'declareFileImport', entity: BUDGET, take: true },
        ]),
      ),
      oldest: bytes(apply(declaredBefore(plain), carryIn(BILL))),
      dueDate: bytes(
        apply(declaredBefore(plain), {
          ...carryIn(INVOICE),
          dueDateField: 'new',
        }),
      ),
    },
    PINS,
  );
});

test('a word, an ask more or an entry that is gone changes no design and stops no change', () => {
  const release = canonicalize(bindFileImports(withPage) as never);
  const own = (label: string) => ({
    kind: 'addField',
    entity: entity(BILL),
    field: { label, type: 'text' },
  });
  for (const change of [reworded, oneMore, (asks: StepAsk[]) => asks.pop()]) {
    later(change, () => {
      const again = apply(plain, drafted);
      assert.equal(bytes(again), bytes(withPage));
      assert.equal(canonicalize(bindFileImports(again) as never), release);
      assert.equal(fileImportStops(again), null, 'the release is stopped');
      apply(plain, drafted, own('Remark'));
    });
  }
  // A page whose operation is gone, as if the engine offered it no more.
  const gone = apply(plain, carryIn(BILL), {
    ...asDrafted(withPage, page),
    page: undefined,
    step: 'northstar.app:operation.gone',
  });
  assert.equal(fileImportStops(gone), null);
  apply(gone, own('Remark'));
});

test('a page that no longer says all its step needs is idle, and says so where it is changed', () => {
  const offersOf = (def: Json) =>
    fileImportOffers(def).filter(
      (one) => one.entityId === entity(BILL) && one.page !== undefined,
    );
  assert.deepEqual(
    offersOf(withPage).map(({ off, idle }) => [off ?? false, idle]),
    [
      [false, undefined],
      [true, undefined],
    ],
  );
  const [bound] = bindFileImports(withPage);
  const [step] = rowStepsOf(withPage, entity(BILL));
  assert.equal(stepStands(bound!, step!), true);
  // Without the key the same list would post twice, whoever wrote the page.
  assert.equal(stepStands({ ...bound!, same: undefined }, step!), false);
  later(oneMore, () => {
    const [asksMore] = rowStepsOf(withPage, entity(BILL));
    assert.equal(stepStands(bound!, asksMore!), false, 'it runs without it');
    const off = offersOf(withPage).find((one) => one.off)!;
    assert.match(off.idle!, /Every record needs “Reason”/u);
    assert.match(
      fileImportKind.builder.offerLabel!(off),
      /it does nothing now/u,
    );
    // A new one is judged as it is drafted.
    assert.match(
      fileImportDraftProblem(withPage, [drafted as never])!,
      /Every record needs “Reason”/u,
    );
  });
  assert.equal(fileImportDraftProblem(withPage, [drafted as never]), null);
});

test('an upgrade goes on where the company renamed the page or took it off', () => {
  const renamed = asDrafted(withPage, {
    ...page,
    title: 'What we still owed',
    columns: ['asked.number', 'asked.outstanding'].concat(
      (withPage.fileImports as { columns: { column: string }[] }[])[0]!.columns
        .map(({ column }) => column)
        .filter((column) => !column.startsWith('asked.')),
    ),
    names: 'Number = No.',
    same: (withPage.fileImports as { same: { columns: string[] } }[])[0]!.same
      .columns,
  });
  const off = {
    kind: 'declareFileImport',
    entity: entity(BILL),
    take: false,
    page: entity(BILL),
  };
  for (const [then, title] of [
    [renamed, 'What we still owed'],
    [off, undefined],
  ] as const) {
    const chain = [drafted, then].map((p) => CustomizationPatchSchema.parse(p));
    for (const change of [() => undefined, reworded, oneMore])
      later(change, () => {
        const replayed = replayCustomizationPatches(plain as never, chain);
        assert.ok(
          replayed.status === 'applied',
          JSON.stringify(replayed).slice(0, 500),
        );
        assert.equal(
          (
            (replayed.authored as Json).fileImports as
              { title: string }[] | undefined
          )?.[0]?.title,
          title,
        );
      });
  }
});

test('a company that has the engine on already is offered the page, filled in', () => {
  const engine = apply(plain, carryIn(BILL));
  const offer = fileImportOffers(engine).find(
    (one) => one.entityId === entity(BILL) && one.step,
  )!;
  const { step, ...starts } = offer.starts!;
  assert.equal(step!.operationId, offer.step!.operationId);
  assert.equal(starts.title, 'Open bills at the start day');
  const shown = (name: string) =>
    fileImportKind.builder.fields!.find((one) => one.name === name)!;
  assert.equal(shown('title').now!(offer), 'Open bills at the start day');
  assert.equal(shown('buttonText').now!(offer), 'Bring in');
  assert.match(shown('names').now!(offer), /^Document date = Date/mu);
  assert.equal(shown('columns').chosen!(offer).length, 5);
  const budget = authoredWith([budgetType(), isBudget]);
  assert.deepEqual(
    fileImportOffers(budget).find((one) => one.entityId === BUDGET)!.starts,
    (newBudget as { writes: unknown }).writes,
  );
  // One that has a page is offered another, and nothing is filled in.
  assert.ok(
    fileImportOffers(withPage)
      .filter((one) => one.entityId === entity(BILL))
      .every((one) => one.starts === undefined),
  );
});

test('an engine says for itself what its rows start from; the block names none', () => {
  // Ours: an old bill by the step that follows, a budget by the type itself.
  const bills = fileImportOffers(apply(plain, carryIn(BILL))).filter(
    (one) => one.entityId === entity(BILL) && one.starts,
  );
  assert.deepEqual(
    bills.map(({ step, starts }) => [step?.operationId, starts?.title]),
    [
      [
        `northstar.app:operation.${BILL}_action_carry_in`,
        'Open bills at the start day',
      ],
    ],
  );
  const budget = fileImportOffers(authoredWith([budgetType(), isBudget]));
  assert.deepEqual(
    budget
      .filter(({ starts }) => starts)
      .map(({ entityId, starts }) => [entityId, starts?.title]),
    [
      [BUDGET, 'Paste rows'],
      // BOOKS-IN-1: the journal engine says it for every type it posts.
      ['northstar.app:entity.bookkeeping_draft', 'Entries from a file'],
      [
        'northstar.app:entity.bookkeeping_draft',
        'Balances when the books start',
      ],
      ['northstar.app:entity.bookkeeping_draft', 'Old books by month'],
      ['northstar.app:entity.legal_entity', 'Accounts from a file'],
    ],
  );
  for (const file of [
    'customization/src/change-kinds/declare-file-import.ts',
    'customization/src/apply/declare-file-import.ts',
    'customization/src/rows-pages.ts',
    'canonical-model/src/file-import.ts',
  ])
    assert.doesNotMatch(
      readFileSync(`packages/${file}`, 'utf8'),
      /companyBudget|carryIn\b/u,
      `${file} names an engine`,
    );
});
