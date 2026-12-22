import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  DOCUMENT_TOLERANCE_MAX_MINOR,
  DOCUMENT_TOLERANCE_STORED_DEFAULT,
  documentToleranceProblems,
  recommendedDocumentTolerance,
  type DocumentToleranceValue,
} from '../../packages/canonical-model/src/document-tolerance.js';

// P2P-0 TOLERANCE-SETTINGS: the pure half. The SQL half (storage, the governed
// put, the company wall) is test/postgres/document-tolerances.test.ts.

const SETTING = 'example.sales:setting.shipment_invoice_tolerance';

test('the stored default is the built-in behaviour: every difference holds, nothing over the order', () => {
  assert.deepEqual(
    DOCUMENT_TOLERANCE_STORED_DEFAULT,
    {
      pricePercent: '0',
      lineAbsoluteMinor: null,
      documentAbsoluteMinor: null,
      absoluteCurrency: null,
      overReceiptPercent: '0',
      holdFavourable: true,
    },
    'the stored default is not zero tolerance',
  );
  assert.ok(Object.isFrozen(DOCUMENT_TOLERANCE_STORED_DEFAULT));
});

test('the Recommended preset: 1 %, 5.00 per line in the company currency, nothing over the order, favourable held', () => {
  assert.deepEqual(recommendedDocumentTolerance('CAD'), {
    pricePercent: '1',
    lineAbsoluteMinor: 500n,
    documentAbsoluteMinor: null,
    absoluteCurrency: 'CAD',
    overReceiptPercent: '0',
    holdFavourable: true,
  });
  assert.equal(recommendedDocumentTolerance('USD').absoluteCurrency, 'USD');
  assert.deepEqual(
    documentToleranceProblems(SETTING, recommendedDocumentTolerance('CAD')),
    [],
  );
  assert.deepEqual(
    documentToleranceProblems(SETTING, DOCUMENT_TOLERANCE_STORED_DEFAULT),
    [],
  );
});

test('a value storage would refuse is named before the put', () => {
  const base: DocumentToleranceValue = DOCUMENT_TOLERANCE_STORED_DEFAULT;
  const cases: [string, string, DocumentToleranceValue, RegExp][] = [
    ['bad id', 'not a setting', base, /canonical ID/u],
    ['negative', SETTING, { ...base, pricePercent: '-1' }, /price limit/u],
    ['over 100', SETTING, { ...base, pricePercent: '100.5' }, /at most 100/u],
    [
      'five places',
      SETTING,
      { ...base, pricePercent: '1.00005' },
      /four decimal/u,
    ],
    [
      'float text',
      SETTING,
      { ...base, overReceiptPercent: '1e1' },
      /over-receipt/u,
    ],
    [
      'negative amount',
      SETTING,
      { ...base, lineAbsoluteMinor: -1n, absoluteCurrency: 'CAD' },
      /not negative/u,
    ],
    [
      'amount without currency',
      SETTING,
      { ...base, documentAbsoluteMinor: 0n },
      /names its currency/u,
    ],
    [
      'currency alone',
      SETTING,
      { ...base, absoluteCurrency: 'CAD' },
      /only with an amount/u,
    ],
    [
      'amount beyond bigint',
      SETTING,
      {
        ...base,
        documentAbsoluteMinor: 2n ** 63n,
        absoluteCurrency: 'CAD',
      },
      /document amount limit is at most 9223372036854775807/u,
    ],
    [
      'lower-case currency',
      SETTING,
      { ...base, lineAbsoluteMinor: 1n, absoluteCurrency: 'cad' },
      /three-letter/u,
    ],
  ];
  for (const [name, setting, value, problem] of cases) {
    const problems = documentToleranceProblems(setting, value);
    assert.ok(
      problems.some((text) => problem.test(text)),
      `${name}: ${JSON.stringify(problems)}`,
    );
  }
  assert.deepEqual(
    documentToleranceProblems(SETTING, {
      ...base,
      pricePercent: null,
      overReceiptPercent: '100',
    }),
    [],
    'off and 100 are admitted',
  );
  assert.equal(DOCUMENT_TOLERANCE_MAX_MINOR, 2n ** 63n - 1n);
  assert.deepEqual(
    documentToleranceProblems(SETTING, {
      ...base,
      lineAbsoluteMinor: DOCUMENT_TOLERANCE_MAX_MINOR,
      documentAbsoluteMinor: DOCUMENT_TOLERANCE_MAX_MINOR,
      absoluteCurrency: 'CAD',
    }),
    [],
    'the largest stored amount is admitted',
  );
});

test('nothing outside the settings module reads the settings or grants the permission', () => {
  const sources = globSync('{apps,packages}/*/src/**/*.{ts,tsx,mjs}');
  const readers = sources.filter((path) =>
    /platform\.document_tolerance|document_tolerance_configure/u.test(
      readFileSync(path, 'utf8'),
    ),
  );
  assert.deepEqual(
    readers,
    ['packages/postgres-provider/src/document-tolerance-settings.ts'],
    'a code path reads tolerance settings or grants their permission before any business switches them on',
  );
});
