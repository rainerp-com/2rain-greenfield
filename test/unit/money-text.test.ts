import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import ts from 'typescript';

import { creditAmountText } from '../../packages/canonical-model/src/credit-limit.js';
import {
  groupedText,
  minorText,
  moneyText,
  readMinor,
  trimmedText,
} from '../../packages/canonical-model/src/money-text.js';

test('minor units as text keep their sign, their zeros and their places', () => {
  for (const [minor, places, text] of [
    [0n, 2, '0.00'],
    [5n, 2, '0.05'],
    [-5n, 2, '-0.05'],
    [-250n, 2, '-2.50'],
    [1234567n, 2, '12345.67'],
    [5n, 0, '5'],
    [-1234n, 0, '-1234'],
    [1n, 3, '0.001'],
  ] as const)
    assert.equal(minorText(minor, places), text);
});

test('trimmed text loses only the zeros behind the point', () => {
  for (const [units, places, text] of [
    [0n, 2, '0'],
    [100n, 2, '1'],
    [10000n, 2, '100'],
    [125n, 2, '1.25'],
    [-50n, 2, '-0.5'],
    [100n, 0, '100'],
    [10n ** 18n + 1n, 18, '1.000000000000000001'],
  ] as const)
    assert.equal(trimmedText(units, places), text);
});

test('an amount that cannot be read exactly is null, never zero', () => {
  for (const [text, places, minor] of [
    ['12.5', 2, 1250n],
    ['12', 2, 1200n],
    ['12.5000', 2, 1250n],
    ['-0.05', 2, -5n],
    ['0', 2, 0n],
    ['1234', 0, 1234n],
    ['1234.00', 0, 1234n],
    ['12.345', 2, null],
    ['1234.5', 0, null],
    ['', 2, null],
    ['x', 2, null],
    ['+3', 2, null],
    [' 12.50 ', 2, null],
    ['.5', 2, null],
  ] as const)
    assert.equal(readMinor(text, places), minor, text);
});

test('grouped text leaves the decimals as they were written', () => {
  for (const [value, text] of [
    ['1234567', '1,234,567'],
    ['1234.5', '1,234.5'],
    ['-1234.5000', '-1,234.5000'],
    ['2026-01-05', '2026-01-05'],
    ['', ''],
  ] as const)
    assert.equal(groupedText(value), text);
});

// ONE-COPY-1: old and new side by side, while the old ones still stand. This
// part goes with the copies.
const C = 'packages/canonical-model/src/';
const P = 'packages/postgres-provider/src/';
const W = 'apps/web/src/';
function old(
  file: string,
  name: string,
  known: Readonly<Record<string, unknown>> = {},
  nth = 0,
): (...args: unknown[]) => unknown {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.ESNext,
    true,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name)
      found.push(node.getText(source).replace(/^export /u, ''));
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === name &&
      node.initializer &&
      ts.isArrowFunction(node.initializer)
    )
      found.push(`const ${name} = ${node.initializer.getText(source)};`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(found[nth], `${file} ${name}`);
  const code = ts.transpile(found[nth], { target: ts.ScriptTarget.ESNext });
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  return new Function(...Object.keys(known), `${code}\nreturn ${name};`)(
    ...Object.values(known),
  ) as (...args: unknown[]) => unknown;
}

let seed = 20261230;
const random = (below: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % below;
};
const digits = (most: number) =>
  Array.from({ length: 1 + random(most) }, () => String(random(10))).join('');
const UNITS = [
  0n,
  1n,
  5n,
  9n,
  10n,
  99n,
  100n,
  101n,
  1000n,
  123456n,
  10n ** 18n,
  ...Array.from({ length: 3000 }, () => BigInt(digits(30))),
].flatMap((one) => [one, -one]);
const TEXTS = [
  '',
  'x',
  '0',
  '-0',
  '-0.00',
  '12.5',
  '12.50',
  '12.5000',
  '12.345',
  '+3',
  '.5',
  '5.',
  ' 12.50 ',
  '1e3',
  '2026-01-05',
  '-0.05',
  '007.50',
  ...Array.from(
    { length: 6000 },
    () =>
      `${random(3) ? '' : '-'}${digits(14)}${random(4) ? `.${digits(20)}` : ''}${random(3) ? '' : '000'}`,
  ),
];
const said = (run: () => unknown): unknown => {
  try {
    return run();
  } catch {
    return 'throws';
  }
};
const S18 = { SCALE: 18, FACTOR: 10n ** 18n, creditAmountText };

/** `on` narrows to the values the copy was right for; the rest is told apart. */
const TO_TEXT: readonly [
  string,
  (value: bigint) => unknown,
  (value: bigint) => unknown,
  ((value: bigint) => boolean)?,
][] = [
  [
    'centsAmount',
    old(`${C}billing-running-charge.ts`, 'centsAmount'),
    (v) => minorText(v, 2),
  ],
  [
    'centsText',
    old(`${C}taken-billing-words.ts`, 'centsText'),
    (v) => minorText(v, 2),
  ],
  [
    'formatCents',
    old(`${P}commercial-amounts.ts`, 'formatCents'),
    (v) => minorText(v, 2),
  ],
  [
    'charge-balance',
    old(`${C}charge-balance.ts`, 'amount'),
    (v) => minorText(v < 0n ? -v : v, 2),
  ],
  ...[0, 2, 3].flatMap((places) => {
    const finish = old(`${C}stock-finish.ts`, 'finishMoney');
    const moves = old(`${P}company-moves.ts`, 'money');
    const budget = old(`${P}ledger-budget.ts`, 'formatMinor');
    const rule = old(`${C}posting-rule.ts`, 'money', { minor: places });
    const now = (v: bigint) => minorText(v, places);
    return [
      [
        `finishMoney ${String(places)}`,
        (v: bigint) => finish(String(v), { currency: null, scale: places }),
        now,
      ],
      [
        `company-moves ${String(places)}`,
        (v: bigint) => moves(String(v), places),
        now,
      ],
      [
        `formatMinor ${String(places)}`,
        (v: bigint) => budget(String(v), places),
        now,
      ],
      [`posting-rule ${String(places)}`, rule, now, (v: bigint) => v >= 0n],
    ] as [
      string,
      (v: bigint) => unknown,
      (v: bigint) => unknown,
      ((v: bigint) => boolean)?,
    ][];
  }),
  [
    'return-credit',
    old(`${P}return-credit-plan.ts`, 'centsText'),
    (v) => minorText(v, 2),
    (v) => v >= 0n,
  ],
  [
    'priced-by',
    old('packages/customization/src/priced-by-words.ts', 'amountOf'),
    (v) => minorText(v, 2),
    (v) => v >= 0n,
  ],
  [
    'pause-words',
    old('packages/customization/src/pause-words.ts', 'money'),
    (v) => moneyText(minorText(v, 2)),
    (v) => v >= 0n,
  ],
  [
    'unitsDecimal',
    old(`${C}line-stock.ts`, 'unitsDecimal', { SCALE: 9, FACTOR: 10n ** 9n }),
    (v) => trimmedText(v, 9),
  ],
  [
    'exactText',
    old(`${P}exact-quantity.ts`, 'exactText', { QUANTITY_SCALE: 10n ** 18n }),
    (v) => trimmedText(v, 18),
  ],
  [
    'count-read-model',
    old(`${P}inventory-count-read-model.ts`, 'decimal'),
    (v) => trimmedText(v, 18),
  ],
  [
    'stock-count-route',
    old(`${P}stock-count-route.ts`, 'decimal'),
    (v) => trimmedText(v, 18),
  ],
  [
    'stock-number-trace',
    old(`${P}stock-number-trace.ts`, 'text'),
    (v) => trimmedText(v, 18),
  ],
  [
    'bills-paid-fact',
    old(`${P}bills-paid-fact.ts`, 'text', S18),
    (v) => trimmedText(v, 18),
    (v) => v >= 0n,
  ],
  [
    'settle-rows',
    (v) => old(`${P}settle-rows.ts`, 'decimal')(v, 2),
    (v) => trimmedText(v, 2),
    (v) => v >= 0n && v < 1000n,
  ],
  [
    'part-return',
    (v) =>
      old(`${P}document-stock-part-return.ts`, 'text')({ n: v, d: 10n ** 18n }),
    (v) => trimmedText(v, 18),
    (v) => v >= 0n && v < 1000n,
  ],
  [
    'paperAmount',
    old(`${C}own-company-bills.ts`, 'paperAmount'),
    (v) => moneyText(trimmedText(v, 18)),
  ],
  [
    'credit-exposure',
    old(`${P}credit-exposure.ts`, 'amountText', S18),
    (v) => moneyText(trimmedText(v, 18)),
  ],
  [
    'held-worth',
    old(`${P}held-worth.ts`, 'text', S18),
    (v) => moneyText(trimmedText(v, 18)),
  ],
];
const orThrow = (value: bigint | null) => value ?? 'throws';
const FROM_TEXT: readonly [
  string,
  (value: string) => unknown,
  (value: string) => unknown,
][] = [
  ...[0, 2, 3].flatMap((places) => {
    const budget = old(`${P}ledger-budget.ts`, 'minorOf');
    const settle = old(`${P}settle-rows.ts`, 'units');
    return [
      [
        `minorOf ${String(places)}`,
        (v: string) => budget(v, places),
        (v: string) => readMinor(v, places)?.toString() ?? null,
      ],
      [
        `settle units ${String(places)}`,
        (v: string) => settle(v, places),
        (v: string) => orThrow(readMinor(v, places)),
      ],
    ] as [string, (v: string) => unknown, (v: string) => unknown][];
  }),
  [
    'return-credit',
    old(`${P}return-credit-plan.ts`, 'cents'),
    (v) => orThrow(readMinor(v.trim(), 2)),
  ],
  [
    'approval-card',
    old('packages/runtime/src/approval-card.ts', 'groupedAmount'),
    moneyText,
  ],
  ['open-accounts', old(`${W}open-accounts.ts`, 'groupedAmount'), groupedText],
];

for (const [name, before, now, on = () => true] of TO_TEXT)
  test(`old beside new, to text: ${name}`, () => {
    const seen = UNITS.filter(on);
    assert.ok(seen.length >= 5);
    for (const value of seen)
      assert.equal(
        said(() => now(value)),
        said(() => before(value)),
        String(value),
      );
  });
for (const [name, before, now] of FROM_TEXT)
  test(`old beside new, from text: ${name}`, () => {
    for (const value of TEXTS)
      assert.equal(
        said(() => now(value)),
        said(() => before(value)),
        JSON.stringify(value),
      );
  });
