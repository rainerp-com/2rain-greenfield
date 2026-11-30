import { openItemAccountsHtml } from '../../apps/web/src/open-item-accounts.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  accountAgingReport,
  bindOpenItemDetail,
  declaredOpenItemDetails,
  openItemCatalogMatches,
  agingReportSource,
  summarizeOpenItems,
  type OpenItemDetailRow,
} from '../../packages/canonical-model/src/open-item-detail.js';
import { businessDateOf } from '../../packages/canonical-model/src/grouped-aggregate-v2.js';
import {
  accountFixture,
  balanceSurface,
} from '../helpers/open-item-account-fixture.js';
import {
  installableOpenItems,
  type Authored,
} from '../helpers/open-item-fixture.js';

const row = (
  overrides: Partial<OpenItemDetailRow> = {},
): OpenItemDetailRow => ({
  partyId: 'aspen',
  partyTitle: 'Aspen',
  entityId: 'charge',
  recordId: 'repair',
  revision: '1',
  label: 'Repair',
  number: '01',
  scale: 2,
  side: 'debit',
  currency: 'CAD',
  total: '240.00',
  applied: '0.00',
  residual: '240.00',
  dueDate: '2026-11-30',
  documentDate: null,
  ...overrides,
});
const day = '2026-11-30';
test('declared accounts conserve Aspen residuals at issue and application', () => {
  const rental = row({
    recordId: 'lift',
    total: '1200.00',
    applied: '750.00',
    residual: '450.00',
    dueDate: '2026-10-30',
  });
  const receipt = row({
    side: 'credit',
    total: '700.0000',
    applied: '600.0000',
    residual: '100.0000',
    scale: 4,
    dueDate: null,
  });
  const run = (...extra: OpenItemDetailRow[]) =>
    summarizeOpenItems([row(), ...extra], day)[0]!;
  const account = run(rental, receipt);
  assert.equal(account.net, '590.0000', 'a credit must reduce net owed');
  assert.equal(account.credit, '100.0000');
  assert.equal(
    account.overdue,
    '450.0000',
    'due today is outside overdue charges',
  );
  assert.equal(account.details.length, 3);
  const allocated = { ...rental, applied: '850.00', residual: '350.00' };
  assert.equal(run(allocated).net, '590.00');
  const payment = {
    ...receipt,
    total: '350.00',
    applied: '0.00',
    residual: '350.00',
    scale: 2,
  };
  assert.deepEqual(
    [run(allocated, payment).net, run(allocated, payment).overdue],
    ['240.00', '350.00'],
  );
  assert.deepEqual([run().net, run().overdue], ['240.00', '0.00']);
});

test('currency and debit age partitions cover every boundary and preserve exact units', () => {
  const ages = [-1, 0, 1, 30, 31, 60, 61, 90, 91, null];
  const items = ages.map((age, i) =>
    row({
      recordId: String(i),
      total: '0.001',
      applied: '0',
      residual: '0.001',
      scale: 3,
      dueDate:
        age === null
          ? null
          : new Date(Date.parse(day) - age * 86400000)
              .toISOString()
              .slice(0, 10),
    }),
  );
  const byCurrency = summarizeOpenItems(
    [
      ...items,
      row({ currency: 'USD', side: 'credit' }),
      row({ currency: '?' }),
    ],
    day,
  );
  assert.equal(
    byCurrency.length,
    3,
    'each currency and missing currency require separate partitions',
  );
  const cad = byCurrency.find((a) => a.currency === 'CAD')!;
  assert.deepEqual(
    cad.bands.map((b) => b.value),
    ['0.001', '0.003', '0.002', '0.002', '0.001', '0.001'],
    'every civil band edge must appear once',
  );
  assert.equal(cad.net, '0.010');
  assert.equal(
    summarizeOpenItems(
      [
        row({ total: '12.34', residual: '12.34' }),
        row({
          scale: 3,
          side: 'credit',
          total: '0.005',
          applied: '0',
          residual: '0.005',
        }),
      ],
      day,
    )[0]!.net,
    '12.335',
    'mixed scales retain every source digit',
  );
  assert.equal(cad.overdue, '0.007');
  assert.equal(
    byCurrency.find((a) => a.currency === 'USD')?.net,
    '-240.00',
    'currencies must stay separate',
  );
  assert.equal(byCurrency.find((a) => a.currency === null)?.net, '240.00');
  const big = '9'.repeat(38);
  assert.throws(
    () =>
      summarizeOpenItems(
        [row({ total: big, residual: big, applied: '0', scale: 0 }), row()],
        day,
      ),
    /precision overflow/,
    'an overflowing total must be withheld',
  );
  const dst = (instant: string) =>
    businessDateOf(instant, 'instant', 'instant', {
      businessDate: day,
      zone: 'America/Edmonton',
      boundary: '04:00:00',
    });
  assert.equal(dst('2026-03-08T09:30:00Z'), '2026-03-07');
  assert.equal(dst('2026-03-08T10:30:00Z'), '2026-03-08');
});

test('the released population includes every receivable for its typed counterparty', () => {
  const { authored, bindings } = accountFixture();
  const compiled = installableOpenItems(authored, bindings);
  assert.ok(compiled.application);
  const def = normalizeApplicationPackage(
    authored as V6AuthoredApplicationPackage,
  );
  assert.ok(def.languageVersion === 'v6');
  const s = def.surfaces.find(
    (s) => s.surfaceId === balanceSurface,
  )!.openItemAccount!;
  assert.throws(
    () =>
      bindOpenItemDetail(def, {
        ...s,
        sourceQueryIds: s.sourceQueryIds.slice(0, 2),
      }),
    /coverage unavailable/,
    'omitting the credit source must refuse coverage',
  );
  const declarations = declaredOpenItemDetails(def);
  const reportReadModels = declarations.map(agingReportSource);
  assert.ok(
    openItemCatalogMatches(def, {
      openItemDetails: declarations,
      reportReadModels,
    }),
  );
  assert.equal(
    openItemCatalogMatches(def, {
      openItemDetails: declarations,
      reportReadModels: reportReadModels.map((r) => ({
        ...r,
        sourceQueryIds: r.sourceQueryIds.slice(0, -1),
      })),
    }),
    false,
    'a report must retain complete released source lineage',
  );
  const filtered = structuredClone(def);
  filtered.queries.find((q) => q.queryId === s.sourceQueryIds[1])!.filter = {
    kind: 'booleanPredicate',
    value: false,
    schemaVersion: 'v6',
  };
  assert.throws(
    () => bindOpenItemDetail(filtered, s),
    /unfiltered governed collection/,
  );
  const detail = bindOpenItemDetail(def, s);
  assert.equal(
    detail.sources.filter((source) => source.item.dueDateFieldId).length,
    1,
  );
  for (const [invoice, remittance] of [
    ['rental_invoice', 'rental_remittance'],
    ['wholesale_charge', 'wholesale_payment'],
    ['milestone_invoice', 'fabrication_remittance'],
    ['freight_bill', 'freight_payment'],
    ['service_call', 'service_remittance'],
  ]) {
    const renamed = JSON.parse(
      JSON.stringify(authored)
        .replaceAll('custom_fee_note', 'custom_' + invoice)
        .replaceAll('custom_receipt', 'custom_' + remittance),
    ) as Authored;
    const release = normalizeApplicationPackage(
      renamed as V6AuthoredApplicationPackage,
    );
    assert.ok(release.languageVersion === 'v6');
    const binding = bindOpenItemDetail(
      release,
      release.surfaces.find((s) => s.surfaceId === balanceSurface)!
        .openItemAccount!,
    );
    assert.ok(
      binding.sources.some((source) =>
        source.item.entityId.endsWith('_' + invoice),
      ),
    );
    assert.ok(
      binding.sources.some((source) =>
        source.item.entityId.endsWith('_' + remittance),
      ),
    );
  }
});

test('a balance list continuation refreshes when the underlying account changes', () => {
  const horizon = {
    readInstant: '2026-11-30T13:00:00Z',
    businessDate: day,
    calendarId: 'calendar',
    calendarVersion: 1,
    zone: 'UTC',
    boundary: '00:00:00',
  };
  const coverage = {
    kind: 'releasedPopulation' as const,
    company: 'north',
    counterpartyEntityId: 'party',
    sourceEntityIds: ['charge'],
  };
  const accounts = summarizeOpenItems(
    Array.from({ length: 51 }, (_, i) =>
      row({
        partyId: String(i),
        partyTitle: 'Client ' + String(i).padStart(2, '0'),
      }),
    ),
    day,
  );
  const result = {
    kind: 'accounts' as const,
    accounts,
    horizon,
    coverage,
    aging: accountAgingReport({ accounts, horizon }),
  };
  const first = openItemAccountsHtml(
    result,
    new URL('https://example.invalid'),
    () => null,
  );
  assert.match(first, /Client 49/u);
  assert.doesNotMatch(first, /Client 50/u);
  const next = /<a href="([^"]+)">Next<\/a>/u.exec(first)![1]!;
  const page = new URL(
    next.replaceAll('&amp;', '&'),
    'https://example.invalid',
  );
  assert.match(
    openItemAccountsHtml(result, page, () => null),
    /Client 50/u,
  );
  const revised = { ...result, accounts: accounts.slice(1) };
  assert.match(
    openItemAccountsHtml(revised, page, () => null),
    /Refresh balances/u,
  );
});
