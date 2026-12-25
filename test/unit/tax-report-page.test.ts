/**
 * SALES-TAX-T8: the tax report's address, its sentences and its spreadsheet.
 * Every amount and name is invented.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { taxReportBody } from '../../apps/web/src/component-registry.js';
import {
  brokenSentence,
  readTaxReportAsk,
  taxReportCsv,
  taxReportHref,
} from '../../apps/web/src/tax-report.js';
import type { TaxReport } from '../../packages/postgres-provider/src/tax-report.js';

const COMPANY = '10000000-0000-4000-8000-000000000001';
const ACCOUNT = '20000000-0000-4000-8000-000000000001';
const report = (over: Partial<TaxReport> = {}): TaxReport => ({
  kind: 'report',
  meta: {
    company: COMPANY,
    from: '2026-01-01',
    through: '2026-03-31',
    booksStart: '2020-01-01',
    closedThrough: null,
    zone: 'UTC',
    boundary: '00:00:00',
    readInstant: '2026-04-01T00:00:00Z',
  },
  currencies: { CAD: 2 },
  sales: [{ currency: 'CAD', net: '-99.99' }],
  taxes: [
    {
      currency: 'CAD',
      tax: 'tax-a',
      label: '=Tax "A", <b>',
      place: '+Place',
      taxed: '-99.99',
      untaxed: '0.00',
      collected: '-10.00',
      claimed: '0.00',
      difference: '-10.00',
      unclaimed: '0.00',
    },
  ],
  accounts: [
    {
      currency: 'CAD',
      account: ACCOUNT,
      code: '2100',
      label: 'tax payable',
      collects: true,
      bills: '-10.00',
      hand: '0.00',
      opening: '0.00',
      movement: '-10.00',
      difference: '0.00',
    },
  ],
  brokenCount: 0,
  broken: [],
  ties: true,
  behind: null,
  unposted: { counts: [], rows: [] },
  ...over,
});
const broken: TaxReport['broken'][number] = {
  currency: 'CAD',
  why: 'differs',
  day: '2026-01-15',
  entry: '1',
  void: false,
  tax: 'tax-a',
  label: 'Tax A',
  account: '2100',
  collects: true,
  stored: '10.00',
  booked: '9.00',
  document: null,
};
const links = { typeName: () => 'Invoice', link: () => '/?bill' };
const at = (address: string) =>
  readTaxReportAsk(new URL(address, 'http://localhost'));

test('the address holds one company, period and figure, and reads back the same', () => {
  const ask = {
    company: COMPANY,
    from: '2026-01-01',
    through: '2026-03-31',
    behind: {
      figure: 'collected',
      currency: 'CAD',
      tax: 'tax-a',
      account: null,
    },
    page: 2,
    output: 'page',
  } as const;
  assert.deepEqual(at(taxReportHref(ask)), ask);
  const account = {
    ...ask,
    behind: { figure: 'hand', currency: 'CAD', tax: null, account: ACCOUNT },
    page: 1,
    output: 'csv',
  } as const;
  assert.deepEqual(at(taxReportHref(account)), account);
  for (const address of [
    '/?taxReport=&company=a&company=b',
    '/?taxReport=&figure=toString&currency=CAD',
    '/?taxReport=&figure=collected',
    '/?taxReport=&figure=hand&currency=CAD',
    '/?taxReport=&page=0',
    '/?taxReport=&output=xml',
  ])
    assert.equal(at(address), null, address);
});

test('a figure below zero stays a number in the spreadsheet, a name never starts a formula', () => {
  const csv = taxReportCsv(report(), '@Company', () => 'Invoice', null);
  assert.match(
    csv,
    /\r\nCAD,"'=Tax ""A"", <b>",'\+Place,-99\.99,0\.00,-10\.00,0\.00,-10\.00,0\.00\r\n/u,
  );
  assert.match(csv, /^Tax report,'@Company\r\n/u);
});

test('the spreadsheet says that the books do not agree, and names what', () => {
  const csv = taxReportCsv(
    report({ ties: false, brokenCount: 1, broken: [broken] }),
    'Company',
    () => 'Invoice',
    null,
  );
  assert.match(csv, /Agrees with the books,No/u);
  assert.match(csv, /A document holds CAD 10\.00 of Tax A, collected, but/u);
});

test('the rows behind a figure are exported with their total', () => {
  const csv = taxReportCsv(
    report({
      behind: {
        count: 1,
        sum: '-10.00',
        page: 1,
        pages: 1,
        rows: [
          {
            day: '2026-01-15',
            entry: '7',
            origin: 'bills',
            void: true,
            source: true,
            amount: '-10.00',
            document: { type: 't', record: COMPANY, number: 'IN-1' },
          },
        ],
      },
    }),
    'Company',
    () => 'Invoice',
    { figure: 'collected', currency: 'CAD', tax: 'tax-a', account: null },
  );
  assert.match(csv, /2026-01-15,7,Invoice IN-1,Voided,CAD,-10\.00\r\n/u);
  assert.match(csv, /Total,,,,CAD,-10\.00\r\n/u);
});

test('each way not to tie has its own sentence', () => {
  const say = (why: (typeof broken)['why']) =>
    brokenSentence({ ...broken, why }, 'Invoice IN-1');
  assert.equal(
    say('differs'),
    'Invoice IN-1 holds CAD 10.00 of Tax A, collected, but the books hold 9.00 on account 2100.',
  );
  assert.match(say('noStoredTax'), /no such tax is stored with it/u);
  assert.match(say('noEntry'), /it is not in the books/u);
  assert.match(say('noVoidEntry'), /was voided, but the books still hold/u);
});

test('the page escapes names and never says that broken books agree', () => {
  const ask = at(`/?taxReport=&company=${COMPANY}`)!;
  const companies = [{ recordId: COMPANY, label: 'Harbour' }];
  const good = taxReportBody(ask, report(), companies, links).html;
  assert.match(good, /data-tax-tie="agrees"/u);
  assert.doesNotMatch(good, /<b>/u);
  const bad = taxReportBody(
    ask,
    report({ ties: false, brokenCount: 51, broken: [broken] }),
    companies,
    links,
  ).html;
  assert.doesNotMatch(bad, /data-tax-tie="agrees"/u);
  assert.match(bad, /A document you may not open holds CAD 10\.00 of Tax A/u);
  assert.match(bad, /And 50 more\./u);
  assert.ok(
    bad.indexOf('data-tax-tie="differs"') < bad.indexOf('data-tax-currency'),
    'the figures stand above the warning',
  );
});

test('the page is composed in the local demo and not in the real sign-in', () => {
  const source = (name: string) => readFileSync(`apps/api/src/${name}`, 'utf8');
  assert.doesNotMatch(source('pilot-composition-root.ts'), /taxReport/u);
  assert.match(
    source('composition-root.ts'),
    /identityMode === 'LOCAL_DEMO' && \{\s*taxSettings: runtime\.taxSettings,\s*taxReport: runtime\.taxReport,\s*\}/u,
  );
});
