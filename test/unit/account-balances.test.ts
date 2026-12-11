/**
 * ACCT-AP-AGING-1: one balances block for customers and suppliers, turned on
 * from Customize. The payable population holds every supplier bill, credit
 * and payment and nothing receivable; a supplier credit or payment reduces
 * what the business owes; the page and the aging report speak supplier.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openItemAccountsHtml } from '../../apps/web/src/component-registry.js';
import {
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  accountAgingReport,
  bindOpenItemDetail,
  declaredOpenItemDetails,
  summarizeOpenItems,
  type OpenItemDetailRow,
} from '../../packages/canonical-model/src/open-item-detail.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  balancesMember,
  customized,
  payableAccountFixture,
  payableItems,
  payableSurface,
  receivableSurface,
} from '../helpers/payable-account-fixture.js';
import {
  ACCOUNT,
  CREDIT,
  NOTE,
  RECEIPT,
  installableOpenItems,
  openItemAuthored,
  query,
  type Authored,
} from '../helpers/open-item-fixture.js';

const released = (authored: Authored) => {
  const def = normalizeApplicationPackage(
    authored as V6AuthoredApplicationPackage,
  );
  assert.ok(def.languageVersion === 'v6');
  return def;
};
const refusal = (authored: Authored, patch: unknown) => {
  const result = customization.applyCustomizationPatches(authored, [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
  assert.equal(
    result.status,
    'refused',
    'a page was declared over documents of the other direction',
  );
  return result.status === 'refused' ? result.message : '';
};

test('Customize turns on the supplier balances page over every payable source', () => {
  const { authored, bindings } = payableAccountFixture();
  const page = authored.surfaces.find(
    (s: Authored) => s.surfaceId === payableSurface,
  );
  assert.equal(page.label, 'Supplier balances');
  assert.equal(page.workspace.membership, 'contextual');
  assert.deepEqual(page.openItemAccount, {
    version: 'open-item-account/v1',
    direction: 'payable',
    counterpartyEntityId: ACCOUNT,
    titleFieldId: 'northstar.app:field.custom_account_name',
    partyQueryId: query('account_list'),
    sourceQueryIds: ['fee_note_list', 'receipt_list', 'credit_note_list'].map(
      query,
    ),
  });
  // The plain supplier List stays.
  assert.ok(
    authored.surfaces.some(
      (s: Authored) =>
        s.surfaceId === 'northstar.app:surface.custom_account_list' &&
        !s.openItemAccount,
    ),
  );
  const [detail] = declaredOpenItemDetails(released(authored));
  assert.equal(detail?.population.direction, 'payable');
  assert.deepEqual(detail?.sources.map((s) => s.item.entityId).sort(), [
    CREDIT,
    NOTE,
    RECEIPT,
  ]);
  // The release compiles with the page; its aggregate read is a permission.
  assert.ok(installableOpenItems(authored, bindings).application);
  const targets = customization.customizationTargets(
    authored as Parameters<typeof customization.customizationTargets>[0],
  );
  assert.equal(
    targets.accountBalanceTargets,
    undefined,
    'a counterparty with its page is no longer offered',
  );
});

test('a receivable item never enters the payable population (and back)', () => {
  // The receipt is payable; the fee note and credit note are receivable.
  const mixed = openItemAuthored({ payableReceipt: true });
  const both = customized(mixed, [
    balancesMember('payable'),
    balancesMember('receivable'),
  ]).authored;
  const account = (id: string) =>
    both.surfaces.find((s: Authored) => s.surfaceId === id).openItemAccount;
  assert.deepEqual(
    account(payableSurface).sourceQueryIds,
    [query('receipt_list')],
    'a receivable source entered the payable page',
  );
  assert.deepEqual(account(receivableSurface).sourceQueryIds, [
    query('fee_note_list'),
    query('credit_note_list'),
  ]);
  const def = released(both);
  for (const detail of declaredOpenItemDetails(def))
    assert.ok(
      detail.sources.every(
        (s) => s.item.direction === detail.population.direction,
      ),
    );
  // A hand-written population naming a receivable source is refused.
  assert.throws(
    () =>
      bindOpenItemDetail(def, {
        ...account(payableSurface),
        sourceQueryIds: [query('receipt_list'), query('fee_note_list')],
      }),
    /does not belong to this population/u,
  );
});

test('the member refuses a page it cannot fill completely, and a second page', () => {
  const items = payableItems();
  assert.match(
    refusal(items.authored, balancesMember('receivable')),
    /No customer charge, credit or payment links/u,
  );
  assert.match(
    refusal(items.authored, balancesMember('payable', NOTE)),
    /No supplier bill/u,
  );
  const once = customized(items, [balancesMember('payable')]).authored;
  assert.match(
    refusal(once, balancesMember('payable')),
    /already has its balances page/u,
  );
  const targets = customization.customizationTargets(
    items.authored as Parameters<typeof customization.customizationTargets>[0],
  );
  assert.deepEqual(targets.accountBalanceTargets, [
    { counterparty: ACCOUNT, label: 'Account', direction: 'payable' },
  ]);
});

const row = (
  overrides: Partial<OpenItemDetailRow> = {},
): OpenItemDetailRow => ({
  partyId: 'maple',
  partyTitle: 'Maple Supply',
  entityId: NOTE,
  recordId: 'bill',
  revision: '2',
  label: 'Bill',
  number: 'FN000001',
  scale: 2,
  side: 'debit',
  currency: 'CAD',
  total: '112.00',
  applied: '0.00',
  residual: '112.00',
  dueDate: '2026-10-01',
  documentDate: '2026-09-01',
  ...overrides,
});
const horizon = {
  readInstant: '2026-12-11T13:00:00Z',
  businessDate: '2026-12-11',
  calendarId: 'calendar',
  calendarVersion: 1,
  zone: 'UTC',
  boundary: '00:00:00',
};

test('a supplier credit and payment reduce what the business owes, in the right band', () => {
  const [account] = summarizeOpenItems(
    [
      row(),
      row({
        recordId: 'later',
        dueDate: '2026-12-20',
        residual: '50.00',
        total: '50.00',
      }),
      row({
        entityId: RECEIPT,
        recordId: 'payment',
        side: 'credit',
        total: '30.00',
        residual: '30.00',
        dueDate: null,
      }),
      row({
        entityId: CREDIT,
        recordId: 'credit',
        side: 'credit',
        total: '12.00',
        residual: '12.00',
        dueDate: null,
      }),
    ],
    horizon.businessDate,
  );
  assert.deepEqual(
    [account!.debit, account!.credit, account!.net, account!.overdue],
    ['162.00', '42.00', '120.00', '112.00'],
    'a supplier credit or payment must reduce what is owed',
  );
  assert.deepEqual(
    account!.bands.map((b) => [b.bandId, b.value]),
    [
      ['not_due', '50.00'],
      ['d0_30', '0.00'],
      ['d31_60', '0.00'],
      ['d61_90', '112.00'],
      ['d91', '0.00'],
      [null, '0.00'],
    ],
  );
  const report = accountAgingReport(
    { accounts: [account!], horizon },
    'payable',
  );
  assert.deepEqual(report.measureLabels.slice(0, 4), [
    'Open bills',
    'Unapplied payments and credits',
    'Net we owe',
    'Overdue bills',
  ]);
  const cell = (id: string) =>
    report.totals[0]!.cells.find((c) => c.measureId === id)?.value;
  assert.equal(Number(cell('net')), 120);
  const html = openItemAccountsHtml(
    {
      kind: 'accounts',
      horizon,
      aging: report,
      accounts: [account!],
      coverage: {
        kind: 'releasedPopulation',
        company: 'north',
        counterpartyEntityId: ACCOUNT,
        sourceEntityIds: [NOTE, RECEIPT, CREDIT],
      },
    },
    new URL('http://localhost/?surface=x'),
    () => null,
    'North',
    undefined,
    'payable',
  );
  for (const words of ['<th>Supplier</th>', 'Net we owe', 'Open bills'])
    assert.ok(html.includes(words), words);
  assert.ok(!html.includes('Customer'), 'no customer words on a supplier page');
});
