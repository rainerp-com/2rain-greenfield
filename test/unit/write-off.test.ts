/**
 * BOOKS-GAPS-1: a credit note that writes off is a cost, that alone, and never
 * carries sales tax: by every door that sets one up, and where one is issued or
 * used, also in a design no door of today would let through.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isWriteOff,
  writesOffIn,
} from '../../packages/canonical-model/src/write-off.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { salesTaxTargets } from '../../packages/customization/src/document-tax-draft.js';
import { booksRefused } from '../../packages/postgres-provider/src/books-refused.js';
import {
  refuseWriteOff,
  WRITE_OFF_REFUSALS,
} from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { leftOf } from '../../packages/postgres-provider/src/write-off-step.js';
import { pinnedViewOf } from '../helpers/read-right-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LOST,
  MOORING,
  mooringInvoice,
  neverPaid,
} from '../helpers/write-off-designs.js';
import {
  booksAuthored,
  NS,
  type Json,
} from '../helpers/monthly-books-designs.js';

const type = (local: string) => `${NS}:entity.${local}`;
const role = (name: string) => `northstar.ledger:role.${name}`;
const plain = [mooringInvoice()];
const chain = [...plain, neverPaid(plain)];
const own = booksAuthored(chain);
const apply = (authored: Json, patch: Json) => {
  const parsed = parseCustomizationPatch(patch);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return applyCustomizationPatches(authored, [parsed.patch]);
};
const tax = (local: string, more: Json = {}): Json => ({
  kind: 'declareDocumentTax',
  schemaVersion: 'v6',
  entity: type(local),
  ...more,
});
/** A customer credit with lines that says of no account yet where it goes. */
const unposted = (from: Json) => ({
  ...from,
  openItemPostings: (from.openItemPostings as Json[]).filter(
    (rule) => rule.openItemEntityId !== type(LOST),
  ),
});
const posting = (allowed: readonly string[], more: Json = {}): Json => ({
  kind: 'declareOpenItemPosting',
  entity: type(LOST),
  defaultRoleId: role(allowed[0]!),
  allowedRoleIds: allowed.map(role),
  ...more,
});

test('it goes to a cost alone: beside an income account it is refused', () => {
  assert.ok(writesOffIn(own, type(LOST)));
  const alone = apply(unposted(own), posting(['other_expense']));
  assert.equal(alone.status, 'applied', JSON.stringify(alone).slice(0, 400));
  for (const mixed of [
    posting(['revenue', 'other_expense'], { lineChoosesAccount: true }),
    posting(['other_expense', 'revenue'], { lineChoosesAccount: true }),
    posting(['expense', 'revenue'], { lineChoosesAccount: true }),
    posting(['prepaid_expense']),
    posting(['fixed_asset']),
  ]) {
    const outcome = apply(unposted(own), mixed);
    assert.equal(outcome.status, 'refused', JSON.stringify(mixed));
    assert.match(JSON.stringify(outcome), /A counter role is unavailable/u);
  }
  // Had one come through all the same, the stricter rules would hold for it.
  assert.ok(
    isWriteOff({
      direction: 'receivable',
      side: 'credit',
      posting: {
        counterRole: {
          allowedRoleIds: [role('revenue'), role('other_expense')],
        },
      },
    } as never),
  );
});

test('MADE-COST-1: it may go to any cost account the company names, and stays a write-off', () => {
  const either = neverPaid(
    plain,
    'northstar.openitem:credit.written_off_any_cost',
  );
  const both = booksAuthored([...plain, either]);
  assert.ok(writesOffIn(both, type(LOST)));
  const rule = (both.openItemPostings as Json[]).find(
    (one) => one.openItemEntityId === type(LOST),
  )!.counterRole as { allowedRoleIds: string[]; lineAccountFieldId?: string };
  assert.deepEqual(rule.allowedRoleIds, [
    role('expense'),
    role('other_expense'),
  ]);
  assert.ok(rule.lineAccountFieldId, 'each credit names its account');
  for (const wide of [
    posting(['other_expense', 'expense'], { lineChoosesAccount: true }),
    posting(['expense']),
  ]) {
    const outcome = apply(unposted(own), wide);
    assert.ok(
      outcome.status === 'applied',
      JSON.stringify(outcome).slice(0, 400),
    );
    assert.ok(
      writesOffIn(outcome.authored, type(LOST)),
      'a credit on Expense is no write-off',
    );
    // So no door puts sales tax on it either.
    assert.equal(
      apply(outcome.authored as Json, tax(LOST, { taxPoint: true })).status,
      'refused',
    );
  }
});

test('sales tax and writing off are never set on one type, whichever comes first', () => {
  const words = /carries no sales tax/u;
  const after = apply(own, tax(LOST, { taxPoint: true }));
  assert.equal(after.status, 'refused');
  assert.match(JSON.stringify(after), words);
  const taxed = apply(unposted(own), tax(LOST, { taxPoint: true }));
  assert.ok(taxed.status === 'applied', JSON.stringify(taxed).slice(0, 400));
  const before = apply(taxed.authored as Json, posting(['other_expense']));
  assert.equal(before.status, 'refused');
  assert.match(JSON.stringify(before), words);
});

test('the form “Sales tax on …” and the assistant do not offer it', () => {
  const offered = (from: Json) => ({
    ticks: salesTaxTargets(from)
      .find(({ invoice }) => invoice === type(MOORING))!
      .otherCredits.map(({ entity }) => entity),
    listed: customizationTargets(
      normalizeApplicationPackage(structuredClone(from) as never) as never,
    ).documentTaxTargets?.map(({ entityId }) => entityId),
  });
  const now = offered(own);
  assert.deepEqual(now.ticks, []);
  assert.ok(now.listed?.includes(type(MOORING)));
  assert.ok(!now.listed?.includes(type(LOST)));
  assert.deepEqual(
    offered(unposted(own)).ticks,
    [type(LOST)],
    'another credit is offered as before',
  );
});

test('issued or used, one whose type has sales tax is refused, whatever the invoice', async () => {
  const taxed = apply(unposted(own), tax(LOST, { taxPoint: true }));
  assert.ok(taxed.status === 'applied');
  const authored = structuredClone(taxed.authored) as Json;
  // As no door lets it be made: the rule put back beside the tax.
  (authored.openItemPostings as Json[]).push(
    (own.openItemPostings as Json[]).find(
      (rule) => rule.openItemEntityId === type(LOST),
    )!,
  );
  const asked: unknown[][] = [];
  const answers = (why: string | null) =>
    ({
      query: (_sql: string, values: unknown[]) => {
        asked.push(values);
        return Promise.resolve({ rows: [{ why }] });
      },
    }) as never;
  const view = (from: Json) =>
    pinnedViewOf({
      applications: [
        rentalApplication(from as never, customPermissionBindings(from))
          .application,
      ],
    });
  const used = { entityId: type(MOORING), recordIds: ['one'] };
  for (const at of [undefined, used])
    await assert.rejects(
      refuseWriteOff(answers(null), view(authored), 'company', type(LOST), at),
      { message: WRITE_OFF_REFUSALS.carries },
    );
  await refuseWriteOff(answers(null), view(own), 'company', type(LOST), used);
  await assert.rejects(
    refuseWriteOff(answers('right'), view(own), 'company', type(LOST)),
    { message: WRITE_OFF_REFUSALS.right },
  );
  // The database is told what the design says of the invoice's type.
  const invoiced = apply(own, tax(MOORING));
  assert.ok(invoiced.status === 'applied');
  await refuseWriteOff(
    answers(null),
    view(invoiced.authored as Json),
    'company',
    type(LOST),
    used,
  );
  assert.deepEqual(
    asked.map((values) => values[3]),
    [null, false, false, null, true],
  );
});

test('what is left is told with the decimals of its currency', () => {
  assert.equal(leftOf({ balance: '60', currency: 'CAD' }, 2), '60.00');
  assert.equal(leftOf({ balance: '60.5', currency: 'CAD' }, 2), '60.50');
  assert.equal(leftOf({ balance: '5000', currency: 'JPY' }, 2), '5000');
});

test('a refusal of the books nobody listed is told with its reason; an error is not', () => {
  assert.equal(
    booksRefused(new Error('ledger.assetInService: 1500')),
    'The books refused it, and gave this reason: asset in service. Nothing was posted.',
  );
  assert.equal(
    booksRefused(
      new Error('the operation failed', {
        cause: new Error('openItemPost.costObjectMissing'),
      }),
    ),
    'The books refused it, and gave this reason: cost object missing. Nothing was posted.',
  );
  // What a person can do about is said so.
  assert.match(
    booksRefused(new Error('bank.entryMatched'))!,
    /^It is matched with the bank\. Undo the match first\./u,
  );
  assert.equal(booksRefused(new Error('socket hang up')), null);
});
