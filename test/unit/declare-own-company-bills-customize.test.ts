/**
 * INTERCO-BILL-1: the part "Bills between your own companies" as Customize, the
 * assistant and the approver see it; a company that did not ask for it keeps
 * every byte.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindOwnCompanyBills,
  OWN_COMPANY_BILLS_OPERATION_READER,
  ownCompanyBillHosts,
  ownCompanyBillsProblem,
} from '../../packages/canonical-model/src/own-company-bills.js';
import {
  ownCompanyBillsKind,
  ownCompanyBillsSentences,
  type OwnCompanyBillsOffer,
} from '../../packages/customization/src/change-kinds/declare-own-company-bills.js';
import * as customization from '../../packages/customization/src/index.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  BEFORE_OWN_BILLS,
  becomesBill,
  BILL,
  INVOICE,
  ownBillsDesign,
} from '../helpers/own-company-bills-design.js';
import { buttonOffers } from '../../packages/canonical-model/src/step-catalog.js';
import { placedButton } from '../helpers/engine-press.js';
import { entity, field } from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never) as never;
const before = () => ownBillsDesign(BEFORE_OWN_BILLS);
const chain = (...more: readonly unknown[]) =>
  customization.applyCustomizationPatches(before().base, [
    ...before().changes.map((c) => c.patch),
    ...more.map((input) => {
      const parsed = customization.parseCustomizationPatch(input);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  ]);
const authored = (...more: readonly unknown[]): Json => {
  const applied = chain(...more);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return { ...(applied.authored as Json), package: before().base.package };
};
const refused = (...more: readonly unknown[]) => {
  const outcome = chain(...more);
  assert.equal(outcome.status, 'refused');
  return outcome as { code: string; message: string };
};
const offersOf = (source: Json) =>
  customization.changeKindOffers(
    ownCompanyBillsKind,
    customization.customizationTargets(normal(source)),
  ) as readonly OwnCompanyBillsOffer[];

/** Without the buttons a design keeps when the part is taken off. */
const noButtons = (source: Json): Json => ({
  ...source,
  surfaces: (source.surfaces as Json[]).map(({ popupActions, ...rest }) => {
    void popupActions;
    return rest;
  }),
});
const buttonsOf = (source: Json) =>
  (source.surfaces as Json[]).flatMap((surface) =>
    ((surface.popupActions ?? []) as { actionId: string }[]).map(
      ({ actionId }) => actionId,
    ),
  );

test('the part is added and taken off again; only its two buttons stay, idle', () => {
  const off = authored();
  const on = authored(becomesBill());
  assert.deepEqual(on.ownCompanyBills, [
    {
      invoiceEntityId: entity(INVOICE),
      billEntityId: entity(BILL),
      copies: [
        {
          from: field(`${INVOICE}_lines_item`),
          to: field(`${BILL}_lines_item`),
        },
      ],
    },
  ]);
  const gone = authored(becomesBill(), becomesBill(false));
  assert.deepEqual(noButtons(gone), noButtons(off));
  assert.deepEqual(buttonsOf(off), []);
  const placed = [
    placedButton('makeBillThere', INVOICE, 'detail'),
    placedButton('nameOwnCompany', 'party', 'detail'),
  ];
  assert.deepEqual(buttonsOf(on).sort(), placed);
  assert.deepEqual(buttonsOf(gone).sort(), placed);
  assert.equal(
    [...buttonOffers(gone).values()]
      .flat()
      .filter(({ entry }) =>
        ['makeBillThere', 'nameOwnCompany'].includes(entry.kind),
      ).length,
    0,
  );
  // Added again it writes no second one.
  assert.deepEqual(
    authored(becomesBill(), becomesBill(false), becomesBill()),
    on,
  );
  const rest = noButtons(on);
  delete rest.ownCompanyBills;
  assert.deepEqual(rest, noButtons(off));
  assert.ok(
    !postingOperationReaderFloors(normal(off)).includes(
      OWN_COMPANY_BILLS_OPERATION_READER,
    ),
  );
  assert.equal(
    Math.max(...postingOperationReaderFloors(normal(on))),
    OWN_COMPANY_BILLS_OPERATION_READER,
  );
  const [bound] = bindOwnCompanyBills(on).ownCompanyBills;
  assert.deepEqual(
    bound!.billCells.line.map((c) => c.label),
    ['Item'],
  );
  assert.equal(
    bound!.billDates.documentDateFieldId,
    field(`${BILL}_document_date`),
  );
});

test('only a bill an invoice can fill in whole is offered; the others are refused by the field', () => {
  // The starter's supplier bill asks for an order line and a delivery line.
  assert.deepEqual(
    offersOf(authored()).map((o) => [o.invoiceEntityId, o.billEntityId]),
    [[entity(INVOICE), entity(BILL)]],
  );
  const goods = refused({
    ...becomesBill(),
    bill: entity('custom_supplier_bills'),
    cells: [],
  });
  assert.equal(goods.code, 'CUSTOMIZE_OWN_COMPANY_BILLS_INVALID');
  assert.match(goods.message, /asks for “Billed”, “Price”/u);
  const asks = {
    kind: 'addField',
    entity: entity(BILL),
    field: { label: 'Project code', type: 'text', required: true },
  };
  assert.match(
    refused(asks, becomesBill()).message,
    /“Office bill” asks for “Project code”, and an invoice does not say it/u,
  );
  assert.deepEqual(offersOf(authored(asks)), []);
});

test('what changes nothing, a cell that does not fit and two into one are refused in words', () => {
  assert.match(
    refused(becomesBill(), becomesBill()).message,
    /becomes a bill in your other companies already/u,
  );
  assert.match(refused(becomesBill(false)).message, /nothing to take off/u);
  assert.match(
    refused(
      becomesBill(true, [
        `${field(`${INVOICE}_lines_amount`)} ${field(`${BILL}_lines_item`)}`,
      ]),
    ).message,
    /cannot be copied as it is/u,
  );
  const note = {
    kind: 'addField',
    entity: `${entity(INVOICE)}_lines`,
    field: { label: 'Note', type: 'text' },
  };
  assert.match(
    refused(
      note,
      becomesBill(true, [
        `${field(`${INVOICE}_lines_item`)} ${field(`${BILL}_lines_item`)}`,
        `${field(`${INVOICE}_lines_note`)} ${field(`${BILL}_lines_item`)}`,
      ]),
    ).message,
    /Two cells of a line go into the same one/u,
  );
  // The compiler asks the same question of a design written by hand.
  const on = authored(becomesBill());
  assert.equal(ownCompanyBillsProblem(on), null);
  const [one] = on.ownCompanyBills as [Json];
  const forged = {
    ...on,
    ownCompanyBills: [
      { ...one, billEntityId: entity('custom_supplier_bills'), copies: [] },
    ],
  };
  assert.equal(ownCompanyBillsProblem(forged)?.entityId, entity(INVOICE));
});

test('how a line is taxed and which account it is booked on is never offered', () => {
  const on = authored();
  const cells = (def: Json) =>
    ownCompanyBillHosts(def)
      .find((h) => h.billEntityId === entity(BILL))!
      .copies.map((c) => `${c.from} ${c.to}`);
  const item = `${field(`${INVOICE}_lines_item`)} ${field(`${BILL}_lines_item`)}`;
  assert.deepEqual(cells(on), [item]);
  // The same text cell, once it says something of tax, on either paper.
  for (const [type, line] of [
    [INVOICE, `${INVOICE}_lines_item`],
    [BILL, `${BILL}_lines_item`],
  ] as const) {
    for (const key of [
      'lineTaxCodeFieldId',
      'lineExemptionReasonFieldId',
      'lineExemptComponentsFieldId',
    ])
      assert.deepEqual(
        cells({
          ...on,
          documentTaxes: [{ entityId: entity(type), [key]: field(line) }],
        }),
        [],
        `${key} of ${type} is offered`,
      );
    assert.deepEqual(
      cells({
        ...on,
        openItemPostings: [
          {
            openItemEntityId: entity(type),
            counterRole: { lineRoleFieldId: field(line) },
          },
        ],
      }),
      [],
      `the account of ${type} is offered`,
    );
  }
});

test('the approver reads what comes, what never happens by itself, and what stays', () => {
  const [from, to] = [authored(), authored(becomesBill())];
  const [sentence, ...more] = ownCompanyBillsSentences(from, to);
  assert.equal(more.length, 0);
  for (const words of [
    /“Customer invoices” to one of your own companies can become a draft “Office bill” there/u,
    /nothing is guessed from a name/u,
    /never issued, posted or paid by itself, and no stock moves/u,
    /it copies “Item” into “Item”/u,
    /no permission is added/u,
    /With it come two buttons that you can name, move and take off/u,
    /They give nobody a right/u,
  ])
    assert.match(sentence!, words);
  assert.match(
    ownCompanyBillsSentences(to, from)[0]!,
    /Bills that were made stay/u,
  );
  assert.deepEqual(ownCompanyBillsSentences(to, to), []);
});

test('it is closed where people sign in; the engine is wired to no page', () => {
  assert.ok(
    STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareOwnCompanyBills'),
    'the kind is open in the real sign-in',
  );
  for (const file of [
    'apps/api/src/pilot-composition-root.ts',
    'apps/api/src/composition-root.ts',
    'apps/web/src/surface-runtime.ts',
    'apps/web/src/component-registry.ts',
  ])
    assert.ok(
      !/ownCompany(?:Bills|ies)|own-company-bills/u.test(
        readFileSync(file, 'utf8'),
      ),
      `${file} has a private wire to the engine`,
    );
});

test('the form and the assistant propose the same change', async () => {
  const targets = customization.customizationTargets(normal(authored()));
  const [offer] = customization.changeKindOffers(ownCompanyBillsKind, targets);
  const cell = becomesBill().cells[0]!;
  const input = customization.changeKindFormInput(ownCompanyBillsKind, offer, {
    [`cells:${cell}`]: 'yes',
  });
  assert.deepEqual(input, becomesBill());
  const [shown] = offersOf(authored(becomesBill()));
  assert.deepEqual(
    customization.changeKindFormInput(ownCompanyBillsKind, shown, {}),
    becomesBill(false),
  );
  const [built] = customization.changeKindMembers(
    ownCompanyBillsKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOwnCompanyBills'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-own-company-bills',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Our two companies invoice each other',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
