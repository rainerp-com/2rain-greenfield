/**
 * CREDIT-PART-1: a customer credit that takes back lines of one invoice, made
 * by the Customize form's builder: it reverses the invoice's own account, its
 * links are required, approval rebuilds it whole, and an invoice whose tax or
 * accounts it could not take back exactly is refused.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  bindOpenItems,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  CREDIT_LINES_OPERATION_READER,
  CREDIT_QUANTITY_OPERATION_READER,
  creditUsedFor,
  DOCUMENT_SENDING_OPERATION_READER,
} from '../../packages/canonical-model/src/open-item.js';
import { DOCUMENT_TAX_CREDIT_OPERATION_READER } from '../../packages/canonical-model/src/document-tax.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
  draftSettlement,
  matchesLinkedDocument,
  renderReleaseDiff,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { heldUseRefusal } from '../../apps/web/src/surface-runtime.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import {
  openDocument,
  staffLineReferenceTargets,
  staffSettlementTargets,
} from '../../packages/customization/src/linked-document-draft.js';
import { inShares, projects, sold } from '../helpers/line-account-design.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { withoutLineNumbers } from '../helpers/without-line-numbers.js';
import { creditLineRefusal } from '../../packages/postgres-provider/src/open-item-capability-executor.js';

type Json = Record<string, unknown>;
const ns = 'northstar.app:';
const recorded = (input: unknown) => {
  const parsed = parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 600));
  return preparePatchForRecording(
    (parsed as Extract<typeof parsed, { status: 'parsed' }>).patch,
  );
};
const apply = (authored: Json, patch: ReturnType<typeof recorded>) => {
  const result = applyCustomizationPatches(authored, [patch], undefined, true);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
};
const base = apply(
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json,
  recorded(
    draftLinkedDocument(
      JSON.parse(
        readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
      ),
      ns + 'entity.location',
      'Dispatch orders',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Goods', target: ns + 'entity.item' },
        headerReference: { label: 'Buyer', target: ns + 'entity.party' },
        columns: [{ label: 'Gross', format: 'money' }],
        invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
      },
    ),
  ),
);
type Said = {
  patches: { creditsLines?: { eachAccount?: true } }[];
};
const refusal = (authored: Json, change: unknown) => {
  const result = applyCustomizationPatches(
    authored,
    [recorded(change)],
    undefined,
    true,
  );
  assert.notEqual(result.status, 'applied', 'it was applied');
  return JSON.stringify(result);
};
const intent = {
  target: ns + 'entity.custom_customer_bill',
  applicationLabel: 'Use bill credit',
  prefix: 'CN',
  creditRole: CREDIT_INVOICE_LINES,
};
const change = () => recorded(draftSettlement(base, 'Bill credit', intent));
const bind = (authored: Json) =>
  bindOpenItems(
    normalizeApplicationPackage(structuredClone(authored) as never),
  );

test('a line credit reverses the invoice’s own account and is bound to its lines', () => {
  const credited = apply(base, change());
  const result = bind(credited);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const issue = result.binding.operations.get(
    ns + 'operation.custom_bill_credit_action_issue',
  );
  assert.ok(issue?.bindingVersion === 'openItem.issue/v2');
  assert.deepEqual(issue.item.posting?.counterRole.allowedRoleIds, [
    'northstar.ledger:role.revenue',
  ]);
  assert.equal(
    issue.item.credits?.invoice.entityId,
    intent.target,
    'the credit names no invoice',
  );
  assert.equal(issue.item.credits?.creditors.length, 1);
  const voided = result.binding.operations.get(
    ns + 'operation.custom_customer_bill_action_void',
  );
  assert.ok(voided?.bindingVersion === 'openItem.void/v1');
  assert.equal(
    voided.creditors?.[0]?.entityId,
    ns + 'entity.custom_bill_credit',
    'the invoice could be voided under a live credit',
  );
  // The shipped stock lines name lots and serials, a later reader (155).
  const floors = (authored: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(withoutLineNumbers(authored) as never),
    );
  assert.equal(floors(credited)[0], CREDIT_QUANTITY_OPERATION_READER);
  assert.equal(
    issue.item.credits?.quantityFieldId,
    ns + 'field.custom_bill_credit_lines_quantity',
  );
  // One proposed before its lines had a quantity is rebuilt as it was.
  const earlier = recorded(
    draftSettlement(base, 'Bill credit', { ...intent, creditQuantity: false }),
  );
  const rebuilt = (patch: ReturnType<typeof recorded>) =>
    matchesLinkedDocument(
      base,
      pinCompiledPostings(
        patch,
        normalizeApplicationPackage(apply(base, patch) as never),
      ),
    );
  assert.ok(rebuilt(earlier), 'an earlier credit note is not rebuilt');
  assert.ok(rebuilt(change()));
  assert.equal(floors(apply(base, earlier))[0], CREDIT_LINES_OPERATION_READER);
  assert.notEqual(floors(base)[0], CREDIT_LINES_OPERATION_READER);
});

test('BATCH-257: a line credit that also states its sending binds with both, under the later reader', () => {
  const sent = (authored: Json) => {
    const credited = structuredClone(authored);
    const credit = (
      credited.openItems as { entityId: string; sending?: string }[]
    ).find(({ entityId }) => entityId === ns + 'entity.custom_bill_credit')!;
    credit.sending = 'marked';
    const result = bind(credited);
    assert.ok(result.status === 'bound', JSON.stringify(result));
    const issue = result.binding.operations.get(
      ns + 'operation.custom_bill_credit_action_issue',
    );
    assert.ok(issue?.bindingVersion === 'openItem.issue/v2');
    assert.equal(issue.item.sending, 'marked');
    assert.equal(issue.item.credits?.invoice.entityId, intent.target);
    return postingOperationReaderFloors(
      normalizeApplicationPackage(withoutLineNumbers(credited) as never),
    )[0];
  };
  const earlier = recorded(
    draftSettlement(base, 'Bill credit', { ...intent, creditQuantity: false }),
  );
  assert.equal(sent(apply(base, earlier)), DOCUMENT_SENDING_OPERATION_READER);
  // BILL-TAKEN-1: with a quantity on its lines that reader is the later one.
  assert.equal(sent(apply(base, change())), CREDIT_QUANTITY_OPERATION_READER);
  assert.ok(
    CREDIT_QUANTITY_OPERATION_READER > DOCUMENT_SENDING_OPERATION_READER,
  );
});

test('a typed credit counts with the line credits of its invoice, money received does not', () => {
  const typed = recorded(
    draftSettlement(base, 'Goodwill credit', {
      ...intent,
      applicationLabel: 'Use goodwill',
      prefix: 'GC',
      creditRole: 'northstar.ledger:role.revenue',
    }),
  );
  const receipt = recorded(
    draftSettlement(base, 'Customer receipt', {
      target: intent.target,
      applicationLabel: 'Payment allocation',
      prefix: 'RC',
    }),
  );
  const before = apply(apply(base, typed), receipt);
  const applyOf = (authored: Json, type: string) => {
    const result = bind(authored);
    assert.ok(result.status === 'bound', JSON.stringify(result));
    const issue = result.binding.operations.get(
      ns + 'operation.custom_bill_credit_action_issue',
    );
    const binding = result.binding.operations.get(
      ns + 'operation.' + type + '_create',
    );
    assert.ok(binding?.bindingVersion === 'openItem.apply/v1');
    return {
      binding,
      credits:
        issue?.bindingVersion === 'openItem.issue/v2'
          ? issue.item.credits
          : undefined,
    };
  };
  assert.equal(
    applyOf(before, 'custom_use_goodwill').binding.creditors,
    undefined,
    'a design without a line credit changed',
  );
  const after = apply(before, change());
  const { binding, credits } = applyOf(after, 'custom_use_goodwill');
  assert.equal(binding.creditors?.length, 1);
  assert.deepEqual(
    credits?.uses.map((use) => use.credit.entityId).sort(),
    [ns + 'entity.custom_bill_credit', ns + 'entity.custom_goodwill_credit'],
    'the invoice’s other credit notes are not counted',
  );
  assert.deepEqual(binding.creditUses, credits?.uses);
  assert.equal(
    applyOf(after, 'custom_payment_allocation').binding.creditors,
    undefined,
    'a payment was counted as a credit',
  );
});

test('approval rebuilds a line credit whole', () => {
  const patch = change();
  const reviewed = pinCompiledPostings(
    patch,
    normalizeApplicationPackage(apply(base, patch) as never),
  );
  assert.equal(matchesLinkedDocument(base, reviewed), true);
  const loose = structuredClone(reviewed) as unknown as { patches: Json[] };
  delete loose.patches.find((p) => p.kind === 'declareOpenItem')!.creditsLines;
  assert.equal(
    matchesLinkedDocument(base, loose),
    false,
    'a credit without the invoice’s limit passed as reviewed',
  );
});

test('an invoice and its line credit have sales tax together or not at all', () => {
  const tax = (entity: string) =>
    recorded({ kind: 'declareDocumentTax', schemaVersion: 'v6', entity });
  const credit = ns + 'entity.custom_bill_credit';
  const both = (app: Json) => {
    const result = bind(app);
    assert.ok(result.status === 'bound', JSON.stringify(result));
    const issue = (id: string) => {
      const found = result.binding.operations.get(
        ns + 'operation.' + id + '_action_issue',
      );
      assert.ok(found?.bindingVersion === 'openItem.issue/v2');
      return found.tax;
    };
    assert.ok(issue('custom_customer_bill')?.lineTaxCodeFieldId);
    const own = issue('custom_bill_credit');
    assert.equal(own?.fromInvoice, true);
    assert.equal(own?.lineTaxCodeFieldId, undefined);
    return app;
  };
  // Taxed first: the form's builder makes the credit with the tax beside it.
  const taxed = apply(base, tax(intent.target));
  const drafted = draftSettlement(taxed, 'Bill credit', intent);
  assert.ok(drafted, 'no line credit is offered for a taxed invoice');
  both(apply(taxed, recorded(drafted)));
  // Credited first: one of the two alone is refused, both together are bound.
  const credited = apply(base, change());
  for (const one of [intent.target, credit]) {
    const result = bind(apply(credited, tax(one)));
    assert.ok(
      result.status === 'refused',
      'an invoice was taxed without the credit of its lines',
    );
    assert.match(result.message, /have sales tax together or not at all/u);
  }
  const app = both(apply(apply(credited, tax(intent.target)), tax(credit)));
  assert.ok(
    postingOperationReaderFloors(
      normalizeApplicationPackage(app as never),
    ).includes(DOCUMENT_TAX_CREDIT_OPERATION_READER),
    'a runtime that does not know a taxed line credit would serve it',
  );
  // Its tax is the invoice's: it can declare none of its own.
  assert.equal(
    applyCustomizationPatches(credited, [
      recorded({
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: credit,
        taxPoint: true,
      }),
    ]).status,
    'unsupported',
  );
});

test('what is left to credit is said in words, naming no record', () => {
  assert.equal(
    creditLineRefusal(new Error('openItemPost.creditOverLine: CAD 5.00 6.00')),
    'Only CAD 5.00 of an invoice line is left to credit, and this credit takes 6.00 of it. Lower the amount, or void an earlier credit first.',
  );
  for (const [refusal, words] of [
    ['creditOverInvoice: CAD 0 100.00', /only CAD 0 is left to credit/u],
    ['creditUseOverInvoice: CAD 40.00 40.01', /would use 40\.01/u],
    ['creditAccountRetired: 4000 Sales', /account 4000 Sales, which is no/u],
    ['creditInvoiceAccounts', /booked on more than one account/u],
    ['creditOtherPrice', /issued at another price.*Send the goods back/u],
  ] as const) {
    const said = creditLineRefusal(new Error('openItemPost.' + refusal));
    assert.match(said ?? '', words);
    assert.ok(said!.length <= 600, 'too long for a page to show');
  }
  assert.equal(creditLineRefusal(new Error('openItemPost.other')), undefined);
});

test('a credit paid back or held for a record is on no invoice', () => {
  const goodwill = ns + 'entity.custom_goodwill_credit';
  let app = apply(
    base,
    recorded(
      draftSettlement(base, 'Goodwill credit', {
        ...intent,
        applicationLabel: 'Use goodwill',
        prefix: 'GC',
        creditRole: 'northstar.ledger:role.revenue',
      }),
    ),
  );
  for (const [label, prefix, heldFor] of [
    ['Paid back', 'PB', undefined],
    ['Kept apart', 'KA', ns + 'entity.custom_dispatch_orders'],
  ] as const) {
    const drafted = draftCustomerCreditRefund(app, label, {
      credit: goodwill,
      applicationLabel: label + ' use',
      prefix,
      ...(heldFor && { heldFor }),
    });
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    app = apply(app, recorded(drafted.change));
  }
  const result = bind(app);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  const used = new Map<string, string>();
  for (const operation of result.binding.operations.values())
    if (
      operation.bindingVersion === 'openItem.apply/v1' &&
      operation.source.entityId === goodwill
    )
      used.set(operation.target.entityId, creditUsedFor(operation.target));
  assert.deepEqual([...used].sort(), [
    [intent.target, 'invoice'],
    [ns + 'entity.custom_kept_apart', 'held'],
    [ns + 'entity.custom_paid_back', 'paidBack'],
  ]);
});

test('a refused press on held money says a figure changed only when one did', () => {
  const said = (key: string) => heldUseRefusal(new Error('openItem.' + key));
  for (const key of [
    'recordChanged',
    'recordMissing',
    'exceedsBalance',
    'targetNotOpen',
  ])
    assert.match(said(key) ?? '', /^The held money or the document changed/u);
  for (const key of ['policyChanged', 'approvalRequired']) {
    assert.match(said(key) ?? '', /^What you are allowed to do was changed/u);
    assert.doesNotMatch(said(key)!, /held money or the document changed/u);
  }
  assert.doesNotMatch(said('figureMissing') ?? 'changed', /changed/u);
  for (const key of ['recordChanged', 'policyChanged', 'figureMissing'])
    assert.match(said(key)!, /Nothing was done\./u);
  assert.equal(heldUseRefusal(new Error('something else broke')), null);
});

test('CREDIT-LINE-ACCOUNT-1: lines that choose their account are credited line by line, for a customer and a supplier', () => {
  const income = 'northstar.ledger:role.other_income';
  const revenue = 'northstar.ledger:role.revenue';
  const costs = [
    'northstar.ledger:role.expense',
    'northstar.ledger:role.other_expense',
  ];
  for (const [direction, type, label, roles, own, link] of [
    [
      'receivable',
      'custom_mixed',
      'Mixed',
      [income, revenue],
      revenue,
      'invoice',
    ],
    ['payable', 'custom_costs', 'Costs', costs, costs[0]!, 'bill'],
  ] as const) {
    const patches = openDocument(
      `${ns}entity.${type}`,
      label,
      ns + 'entity.party',
      'MX',
      'debit',
      direction,
    );
    const app = apply(
      base,
      recorded({
        kind: 'changeSet',
        patches: [
          ...patches.slice(0, -1),
          {
            ...patches.at(-1),
            allowedRoleIds: roles,
            lineChoosesAccount: true,
          },
        ],
      }),
    );
    const target = staffSettlementTargets(
      app,
      staffLineReferenceTargets(app),
    ).find((one) => one.target === `${ns}entity.${type}`);
    assert.equal(target?.lineCredit?.chosen, true, 'the form does not know');
    const patch = recorded(
      draftSettlement(app, 'Less', {
        target: `${ns}entity.${type}`,
        applicationLabel: 'Less used',
        prefix: 'LS',
        creditRole: CREDIT_INVOICE_LINES,
      }),
    );
    // BATCH-276: said in the change itself, by which the real sign-in holds it back.
    const unsaid = structuredClone(patch) as unknown as Said;
    const opens = unsaid.patches.find((one) => one.creditsLines)!.creditsLines!;
    assert.equal(opens.eachAccount, true, 'the change does not say it');
    delete opens.eachAccount;
    assert.match(
      refusal(app, unsaid),
      /Say that each line lowers the account it was billed to/u,
    );
    const credited = apply(app, patch);
    assert.ok(
      matchesLinkedDocument(
        app,
        pinCompiledPostings(
          patch,
          normalizeApplicationPackage(credited as never),
        ),
      ),
      'approval does not rebuild it',
    );
    const result = bind(credited);
    assert.ok(result.status === 'bound', JSON.stringify(result));
    const issue = result.binding.operations.get(
      ns + 'operation.custom_less_action_issue',
    );
    assert.ok(issue?.bindingVersion === 'openItem.issue/v2');
    // The credit has no choice of its own: the invoice's entry is the answer.
    assert.deepEqual(issue.item.posting?.counterRole.allowedRoleIds, [own]);
    assert.equal(issue.item.posting?.counterRole.lineRoleFieldId, undefined);
    assert.equal(
      issue.item.credits?.invoiceRelationId,
      `${ns}relation.custom_less_${link}`,
    );
    assert.match(
      renderReleaseDiff({
        from: app as never,
        to: credited as never,
        storage: [],
        diff: { changes: [] } as never,
      }).text,
      /Each line of “?Less”? lowers the account that the .* line it takes back was billed to/u,
    );
  }
});

test('BATCH-276: a credit on one account may not say that each line has its own', () => {
  const said = structuredClone(change()) as unknown as Said;
  const opens = said.patches.find((one) => one.creditsLines)!.creditsLines!;
  assert.equal(opens.eachAccount, undefined);
  opens.eachAccount = true;
  assert.match(refusal(base, said), /lines that all went to one account/u);
});

test('CREDIT-LINE-ACCOUNT-1: a refusal about a supplier’s bill speaks of a bill and a supplier', () => {
  const said = (key: string) =>
    creditLineRefusal(new Error('openItemPost.' + key), 'payable')!;
  assert.equal(
    said('creditPartyDiffers'),
    'The bill belongs to another supplier. A credit goes to the supplier who billed.',
  );
  assert.match(
    said('creditOverLine: CAD 1.00 2.00'),
    /of a bill line is left/u,
  );
  assert.match(
    said('creditAssetLine: #7'),
    /takes back a bill line that was booked as a fixed asset\..* It is asset #7 in the register: withdraw that asset first\. .*void the bill and enter it again/u,
  );
  assert.doesNotMatch(said('creditAssetLine: '), /register/u);
  assert.ok(said('creditAssetLine: #7').length <= 600);
  assert.match(
    said('creditAssetLine: ask'),
    /It may be in the asset register: ask whoever keeps it\./u,
  );
  assert.match(
    said('creditAssetLine: disposed'),
    /The bill of a sold or scrapped asset is put right by the bookkeeper\. The other lines/u,
  );
  assert.doesNotMatch(said('creditAssetLine: disposed'), /withdraw|void/u);
  // A name somebody typed stays as it was typed.
  assert.match(
    said('creditAccountRetired: 6000 Late invoice fees'),
    /^The bill was booked on account 6000 Late invoice fees, which/u,
  );
});

test('CREDIT-LINE-ACCOUNT-1: shares onto a bill whose lines choose their account ask that account', () => {
  // The design's own step asks the form's offers and fails without the account.
  assert.doesNotThrow(() => composeSteps([sold, projects, inShares]));
});
