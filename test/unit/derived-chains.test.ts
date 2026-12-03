/**
 * X12-DERIVED-CHAINS: a derived value reads other derived values and totals,
 * evaluated in dependency order, with a cycle refused at compile by name.
 * Each discriminating test names the check whose removal reds it
 * (test/evidence/X12-DERIVED-CHAINS.expected-red.json).
 *
 * The fixture's field IDs sort differently from the dependency order
 * (allowance < amount, but the allowance reads the amount), so an order by
 * field ID is a wrong evaluation order these tests see.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  DERIVED_CHAIN_OPERATION_READER,
  DERIVED_TOTAL_QUERY_READER,
  evaluateDerivedChain,
  LINE_TOTALS_OPERATION_READER,
  parseCompiledDerivedFields,
  parseCompiledDerivedTotals,
  ROLLUP_QUERY_READER,
  type CompiledDerivedField,
} from '../../packages/canonical-model/src/line-totals.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { withoutBooks } from '../helpers/application-before-stock-count-workflow.js';
import {
  amountDerivation,
  chainAuthored,
  discountDerivation,
  FREIGHT,
  GRAND_TOTAL,
  grandTotal,
  LINE_AMOUNT,
  LINE_DISCOUNT,
  LINE_NET,
  netDerivation,
  SUBTOTAL,
} from '../helpers/derived-chains-fixture.js';
import {
  CONTRACT,
  compileRental,
  h,
  l,
  NS,
  type Authored,
} from '../helpers/line-totals-fixture.js';

const bind = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
const bound = (authored: Authored) => {
  const result = bind(authored);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  return result.binding;
};
function refuses(authored: Authored, message: string, reason: string) {
  const result = bind(authored);
  assert.equal(result.status, 'refused', reason);
  assert.equal(result.status === 'refused' && result.message, message, reason);
}
const f = (fieldId: string) => ({ kind: 'field', fieldId });
const linesOf = (authored: Authored) =>
  bound(authored).derived.get(`${NS}:entity.custom_rental_contract_lines`)!;

test('X12 binder: line derivations are ordered by dependency, not by field ID or declaration order', () => {
  // Declared net, allowance, amount; field-ID order is allowance, amount, net.
  assert.deepEqual(
    linesOf(chainAuthored()).map(({ fieldId }) => fieldId),
    [LINE_AMOUNT, LINE_DISCOUNT, LINE_NET],
    'the derived values are not in evaluation order',
  );
  assert.equal(bound(chainAuthored()).chained, true);
});

test('X12 evaluator: each value reads the rounded value before it, exactly once (1.5 x 0.33 = 0.50; 12.5% of it 0.06; net 0.44)', () => {
  const values = {
    [l('days')]: '1.5',
    [l('daily_rate')]: '0.33',
    [l('discount')]: '12.5',
  };
  const { values: derived } = evaluateDerivedChain(
    linesOf(chainAuthored()),
    values,
  );
  // Exact through the chain (no rounding at the amount) would give 0.43.
  assert.deepEqual(
    derived,
    { [LINE_AMOUNT]: '0.5', [LINE_DISCOUNT]: '0.06', [LINE_NET]: '0.44' },
    'a dependent did not read its operand as rounded and stored',
  );
  // The same values in field-ID order: the allowance reads no amount yet.
  const byId = [...linesOf(chainAuthored())].sort((a, b) =>
    a.fieldId < b.fieldId ? -1 : 1,
  );
  assert.notDeepEqual(evaluateDerivedChain(byId, values).values, derived);
});

test('X12 evaluator: a changed input recomputes every dependent from the new value, not the prior one', () => {
  const prior = {
    [l('days')]: '2',
    [l('daily_rate')]: '10',
    [l('discount')]: '10',
    [LINE_AMOUNT]: '20',
    [LINE_DISCOUNT]: '2',
    [LINE_NET]: '18',
  };
  const { values, outcomes } = evaluateDerivedChain(linesOf(chainAuthored()), {
    ...prior,
    [l('days')]: '3',
  });
  assert.deepEqual(values, {
    [LINE_AMOUNT]: '30',
    [LINE_DISCOUNT]: '3',
    [LINE_NET]: '27',
  });
  assert.equal(outcomes.size, 3, 'a dependent was evaluated more than once');
});

test('X12 binder: a cycle is refused at compile, by name', () => {
  const authored = chainAuthored();
  authored.derivedDecimals = [
    { ...amountDerivation, expression: { ...f(LINE_NET) } },
    discountDerivation,
    netDerivation,
  ];
  refuses(
    authored,
    `Derived values cannot read each other in a circle: ${LINE_DISCOUNT} -> ${LINE_AMOUNT} -> ${LINE_NET} -> ${LINE_DISCOUNT}.`,
    'a cycle of derived values was admitted',
  );
  const self = chainAuthored();
  self.derivedDecimals = [
    {
      ...amountDerivation,
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: f(LINE_AMOUNT),
        right: f(l('days')),
      },
    },
  ];
  refuses(
    self,
    `A derivation cannot read itself: ${LINE_AMOUNT} -> ${LINE_AMOUNT}.`,
    'a derived value reading itself was admitted',
  );
});

test('X12 reader: a pinned derived list out of evaluation order is refused, so no reader evaluates a dependent first', () => {
  const ordered = linesOf(chainAuthored()) as readonly CompiledDerivedField[];
  assert.ok(parseCompiledDerivedFields(structuredClone(ordered)));
  assert.equal(
    parseCompiledDerivedFields(structuredClone([...ordered].reverse())),
    null,
    'an out-of-order pinned derived list was read',
  );
});

test('X12 binder: the derived total reads the subtotal and freight; a total of stored fields alone and a cycle refuse', () => {
  const totals = bound(chainAuthored()).derivedTotals.get(CONTRACT)!;
  assert.deepEqual(
    totals.map(({ fieldId }) => fieldId),
    [GRAND_TOTAL],
  );
  const storedOnly = chainAuthored();
  storedOnly.derivedTotals = [
    { ...grandTotal, expression: { ...f(FREIGHT) }, absentAs: undefined },
  ];
  delete storedOnly.derivedTotals[0].absentAs;
  refuses(
    storedOnly,
    'A derived total reads a total or another derived total; a value of stored fields alone is a derived value.',
    'a derived total over stored fields alone was admitted',
  );
  const circle = chainAuthored();
  const other = h('total_with_tax');
  circle.derivedTotals = [
    {
      ...grandTotal,
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: f(SUBTOTAL),
        right: f(other),
      },
      absentAs: undefined,
    },
    {
      ...grandTotal,
      fieldId: other,
      label: 'With tax',
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: f(GRAND_TOTAL),
        right: f(SUBTOTAL),
      },
      absentAs: undefined,
    },
  ];
  for (const entry of circle.derivedTotals) delete entry.absentAs;
  refuses(
    circle,
    `Derived totals cannot read each other in a circle: ${GRAND_TOTAL} -> ${other} -> ${GRAND_TOTAL}.`,
    'a cycle of derived totals was admitted',
  );
  const stored = chainAuthored();
  stored.derivedDecimals = [
    ...stored.derivedDecimals,
    {
      schemaVersion: 'v6',
      fieldId: FREIGHT,
      entityId: CONTRACT,
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: f(GRAND_TOTAL),
        right: { kind: 'decimalLiteral', value: '1' },
      },
      rounding: 'halfAwayFromZero',
    },
  ];
  refuses(
    stored,
    'A stored derived value cannot read a total; compute it as a derived total of the record instead.',
    'a stored derived value reading a derived total was admitted',
  );
});

test('X12 binder: a derived total chained through another is ordered after it', () => {
  const authored = chainAuthored();
  const deposit = h('balance');
  authored.derivedTotals = [
    {
      ...grandTotal,
      fieldId: deposit,
      label: 'Balance',
      expression: {
        kind: 'arithmetic',
        operator: 'subtract',
        left: f(GRAND_TOTAL),
        right: f(FREIGHT),
      },
      absentAs: [{ fieldId: FREIGHT, value: '0' }],
    },
    grandTotal,
  ];
  // balance < grand_total by ID, but it reads the grand total.
  assert.deepEqual(
    bound(authored)
      .derivedTotals.get(CONTRACT)!
      .map(({ fieldId }) => fieldId),
    [GRAND_TOTAL, deposit],
    'a derived total is not after the derived total it reads',
  );
  const pinned = bound(authored).derivedTotals.get(CONTRACT)!;
  const rollups = new Set([SUBTOTAL]);
  assert.ok(parseCompiledDerivedTotals(structuredClone(pinned), rollups));
  assert.equal(
    parseCompiledDerivedTotals(structuredClone([...pinned].reverse()), rollups),
    null,
    'an out-of-order pinned derived-total list was read',
  );
});

type Compiled = Extract<
  ReturnType<typeof compileRental>,
  { status: 'compiled' }
>;
function compiled(authored: Authored): Compiled {
  const result = compileRental(authored);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
  );
  return result;
}
const floor = (release: Compiled, familyId: string) =>
  release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  )!.requiredRuntimeCapability.minimumVersion;
function queryCatalog(release: Compiled) {
  const reference = release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === PROJECTION_FAMILY_IDS.queryCatalog,
  )!;
  const decode = (hash: string) =>
    JSON.parse(
      new TextDecoder().decode(
        release.bundle.artifacts.find((a) => a.contentHash === hash)!
          .canonicalBytes,
      ),
    ) as Record<string, unknown>;
  const manifest = decode(reference.artifactRoot);
  const chunks =
    (manifest.chunks as { contentHash: string }[] | undefined) ?? [];
  const parts = chunks.length
    ? chunks.map(({ contentHash }) => decode(contentHash))
    : [manifest];
  return parts.flatMap(
    (part) => (part.queries as Record<string, unknown>[] | undefined) ?? [],
  );
}

test('X12 compiler: a chain raises the operation floor and a derived total the query floor; the get carries the total in order', () => {
  const release = compiled(withoutBooks(chainAuthored()));
  assert.equal(
    floor(release, PROJECTION_FAMILY_IDS.operationCatalog),
    DERIVED_CHAIN_OPERATION_READER,
    'a derived chain did not raise the operation floor',
  );
  assert.equal(
    floor(release, PROJECTION_FAMILY_IDS.queryCatalog),
    DERIVED_TOTAL_QUERY_READER,
    'a derived total did not raise the query floor',
  );
  const get = queryCatalog(release).find(
    ({ queryId }) => queryId === `${NS}:query.custom_rental_contract_get`,
  )!;
  assert.deepEqual(
    (get.derivedTotals as { fieldId: string }[]).map((d) => d.fieldId),
    [GRAND_TOTAL],
  );
  const without = compiled(
    withoutBooks(chainAuthored({ derivedTotal: false })),
  );
  assert.equal(
    floor(without, PROJECTION_FAMILY_IDS.queryCatalog),
    ROLLUP_QUERY_READER,
  );
  assert.ok(
    queryCatalog(without).every((query) => !('derivedTotals' in query)),
  );
  // One derivation reading no other keeps slice 1's floor.
  const unchained = chainAuthored({ derivedTotal: false });
  unchained.derivedDecimals = [amountDerivation];
  unchained.rollups = [
    { ...unchained.rollups[0], aggregandFieldId: LINE_AMOUNT },
  ];
  assert.equal(
    floor(
      compiled(withoutBooks(unchained)),
      PROJECTION_FAMILY_IDS.operationCatalog,
    ),
    LINE_TOTALS_OPERATION_READER,
  );
});

test('X12 fix round: an absence default on a total in a derived total is refused, so an absent subtotal never reads as a number', () => {
  // Lines 100.00, (no amount), 50.00 and freight 25.00: the subtotal is
  // absent; a default of 0 would read the total as 25.00.
  const defaulted = chainAuthored();
  defaulted.derivedTotals = [
    {
      ...grandTotal,
      absentAs: [
        { fieldId: SUBTOTAL, value: '0' },
        { fieldId: FREIGHT, value: '0' },
      ],
    },
  ];
  refuses(
    defaulted,
    'An absence default cannot name a total or a derived total: an absent total stays absent, it never counts as a number.',
    'an absence default on a total was admitted',
  );
  // A default on a stored operand (freight) stays admitted.
  assert.equal(bind(chainAuthored()).status, 'bound');
});

test('X12 fix round: a stored derived value cannot read a figure the core writes on an open item or a taxed document', () => {
  // The roles are attached to the normalized package: the binder reads them
  // by field (open-item binding itself is not under test here).
  const normalized = () =>
    structuredClone(normalizeApplicationPackage(chainAuthored())) as Record<
      string,
      unknown
    >;
  const opensItem = (role: string) => {
    const authored = normalized();
    // The discount derivation reads l('discount'); name it as the core's.
    const roles: Record<string, string> = {
      numberFieldId: h('number'),
      subtotalFieldId: h('oi_subtotal'),
      totalFieldId: h('oi_total'),
      appliedFieldId: h('oi_applied'),
      balanceFieldId: h('oi_balance'),
    };
    roles[role] = l('discount');
    authored.openItems = [
      {
        schemaVersion: 'v6',
        entityId: CONTRACT,
        side: 'debit',
        currencyFieldId: h('currency'),
        ...roles,
      },
    ];
    return authored;
  };
  for (const [role, name] of [
    ['balanceFieldId', 'balance'],
    ['totalFieldId', 'total'],
    ['appliedFieldId', 'applied amount'],
    ['subtotalFieldId', 'subtotal'],
  ] as const) {
    const result = bindLineTotals(opensItem(role) as never);
    assert.equal(result.status, 'refused', `the ${name} was read`);
    assert.equal(
      result.status === 'refused' && result.message,
      `A stored derived value cannot read the document's ${name}, which the server writes; compute it as a derived total of the record instead.`,
    );
  }
  const taxed = normalized();
  taxed.documentTaxes = [
    {
      schemaVersion: 'v6',
      entityId: CONTRACT,
      lineTaxCodeFieldId: l('tax_code'),
      taxTotalFieldId: l('discount'),
    },
  ];
  const result = bindLineTotals(taxed as never);
  assert.equal(result.status, 'refused', 'the tax total was read');
  assert.equal(
    result.status === 'refused' && result.message,
    "A stored derived value cannot read the document's tax total, which the server writes; compute it as a derived total of the record instead.",
  );
});
