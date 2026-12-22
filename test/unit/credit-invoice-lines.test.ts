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
import { CREDIT_LINES_OPERATION_READER } from '../../packages/canonical-model/src/open-item.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
  draftSettlement,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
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
  const floors = (authored: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(authored) as never),
    );
  assert.equal(floors(credited)[0], CREDIT_LINES_OPERATION_READER);
  assert.notEqual(floors(base)[0], CREDIT_LINES_OPERATION_READER);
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

test('an invoice with sales tax is refused in words', () => {
  const tax = recorded({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: intent.target,
  });
  // Taxed first: the form's builder makes no such credit.
  assert.equal(
    draftSettlement(apply(base, tax), 'Bill credit', intent),
    null,
    'a line credit was drafted for a taxed invoice',
  );
  // Credited first: the application with the tax added is refused.
  const result = bind(apply(apply(base, change()), tax));
  assert.ok(
    result.status === 'refused',
    'a taxed invoice was credited line by line',
  );
  assert.match(result.message, /An invoice with sales tax cannot be credited/u);
});

test('what is left to credit is said in words, naming no record', () => {
  assert.equal(
    creditLineRefusal(new Error('openItemPost.creditOverLine: CAD 5.00 6.00')),
    'Only CAD 5.00 of an invoice line is left to credit, and this credit takes 6.00 of it. Lower the amount, or void an earlier credit first.',
  );
  assert.equal(creditLineRefusal(new Error('openItemPost.other')), undefined);
});
