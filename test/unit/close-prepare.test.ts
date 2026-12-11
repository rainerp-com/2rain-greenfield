import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PROPOSED_CLOSE_ITEMS,
  prepareClose,
  type PrepareCheck,
  type PrepareInput,
} from '../../packages/canonical-model/src/ledger-close-prepare.js';
import {
  CLOSE_ACCOUNTANT_SETTINGS,
  RECOMMENDED_REVALUED_ROLES,
  closeSettingInForce,
} from '../../packages/canonical-model/src/ledger-close-settings.js';
import {
  ReadinessCheckSchema,
  readinessAcknowledgeable,
  readinessBlocking,
  readinessStatusWords,
} from '../../packages/canonical-model/src/readiness-checklist.js';

// CLOSE-2: Prepare close gathers what blocks closing the books and proposes
// fixes; it proposes the Close Task's inputs only when nothing blocks, and a
// person always confirms. The accountant's open questions are settings with
// their Recommended option in force.

const digest = (c: string) => c.repeat(64);
const check = (over: Partial<PrepareCheck>): PrepareCheck => ({
  key: 'receivablesTieOut',
  label: 'Customer balances equal the receivables control account',
  mode: 'acknowledgeable',
  status: 'pass',
  count: 0,
  exceptions: [],
  detail: { minorUnits: { CAD: 2 } },
  ...over,
});
const base: PrepareInput = {
  through: '2026-11-30',
  closedThrough: '2026-10-31',
  today: '2026-12-11',
  findings: {
    from: '2026-11-01',
    through: '2026-11-30',
    coverage: 'known',
    exceptionCount: 0,
    digest: null,
    projection: 'ok',
    reversalsDue: 0,
  },
  checks: [check({})],
  checksDigest: null,
  items: [],
};

test('nothing blocking: the close inputs are proposed, never confirmed', () => {
  const prepared = prepareClose(base);
  assert.deepEqual(prepared.steps, []);
  assert.deepEqual(prepared.closeInputs, {
    date: '2026-11-30',
    expectedPrior: '2026-10-31',
    acknowledged: '',
    acknowledgedChecks: '',
  });
  assert.deepEqual(prepared.proposedItems, [...PROPOSED_CLOSE_ITEMS]);
});

test('a tie-out difference is shown in the currency with its size and needs the checks digest', () => {
  const prepared = prepareClose({
    ...base,
    checks: [
      check({
        status: 'fail',
        count: 1,
        exceptions: [['CAD', '1000000', '940000']],
      }),
    ],
    checksDigest: digest('c'),
  });
  assert.deepEqual(
    prepared.steps.map((step) => [step.kind, step.what]),
    [
      [
        'acknowledge',
        'CAD: receivables control account 10000.00, customer balances 9400.00',
      ],
    ],
  );
  assert.match(prepared.steps[0]!.how, /difference of 600\.00/u);
  assert.equal(prepared.closeInputs?.acknowledgedChecks, digest('c'));
});

test('unknown coverage, a projection mismatch, a due reversal, an unread or failing required check block and no close is proposed', () => {
  for (const blocked of [
    { findings: { ...base.findings!, coverage: 'unknown' as const } },
    {
      findings: {
        ...base.findings!,
        coverage: 'tooMany' as const,
        exceptionCount: 1001,
      },
    },
    { findings: { ...base.findings!, projection: 'mismatch' as const } },
    { findings: { ...base.findings!, reversalsDue: 2 } },
    { checks: [check({ status: 'unknown', count: null })] },
    {
      checks: [
        check({
          key: 'other',
          mode: 'required',
          status: 'fail',
          count: 1,
          exceptions: ['x'],
        }),
      ],
    },
    { through: '2026-12-11' },
  ]) {
    const prepared = prepareClose({ ...base, ...blocked });
    assert.ok(
      prepared.steps.some((step) => step.kind === 'blocks'),
      JSON.stringify(blocked),
    );
    assert.equal(
      prepared.closeInputs,
      null,
      `close proposed while blocked: ${JSON.stringify(blocked)}`,
    );
  }
});

test('missing documents propose their digest; a shown check and ticked items never block; open items are noted', () => {
  const prepared = prepareClose({
    ...base,
    findings: {
      ...base.findings!,
      exceptionCount: 2,
      digest: digest('d'),
    },
    checks: [
      check({
        key: 'stock',
        mode: 'shown',
        status: 'fail',
        count: 1,
        exceptions: [1],
      }),
    ],
    items: [
      { label: PROPOSED_CLOSE_ITEMS[0], done: true, withdrawn: false },
      { label: 'Owner sign-off', done: false, withdrawn: false },
      { label: 'Old item', done: false, withdrawn: true },
    ],
  });
  assert.deepEqual(
    prepared.steps.map((step) => step.kind),
    ['acknowledge', 'note'],
  );
  assert.equal(prepared.closeInputs?.acknowledged, digest('d'));
  assert.deepEqual(prepared.proposedItems, PROPOSED_CLOSE_ITEMS.slice(1));
});

test('already closed through the day: nothing to prepare', () => {
  const prepared = prepareClose({ ...base, findings: null, checks: [] });
  assert.equal(prepared.closeInputs, null);
  assert.equal(prepared.steps[0]!.kind, 'blocks');
});

test('the readiness block words each state and separates blocking from acknowledgeable', () => {
  const parse = (over: Record<string, unknown>) =>
    ReadinessCheckSchema.parse({
      key: 'k',
      label: 'K',
      owner: 'northstar.ledger',
      order: 1,
      mode: 'acknowledgeable',
      timing: 'locked',
      refusal: 'ledger.k',
      status: 'pass',
      count: 0,
      exceptions: [],
      detail: {},
      ...over,
    });
  const checks = [
    parse({}),
    parse({ status: 'fail', count: 2, exceptions: [1, 2] }),
    parse({ mode: 'required', status: 'fail', count: 1, exceptions: [1] }),
    parse({ status: 'unknown', count: null }),
    parse({ mode: 'shown', status: 'unknown', count: null }),
  ];
  assert.deepEqual(checks.map(readinessStatusWords), [
    'Passed',
    '2 found: blocks unless acknowledged',
    '1 found: blocks',
    'Could not be read: blocks until it can',
    'Could not be read (shown only)',
  ]);
  assert.deepEqual(
    readinessBlocking(checks).map((c) => [c.mode, c.status]),
    [
      ['required', 'fail'],
      ['acknowledgeable', 'unknown'],
    ],
  );
  assert.equal(readinessAcknowledgeable(checks).length, 1);
});

test('the accountant questions are settings with the Recommended option in force', () => {
  assert.deepEqual(
    CLOSE_ACCOUNTANT_SETTINGS.map((s) => [s.decision, s.answered]),
    [
      ['D2 (tax)', false],
      ['D4', false],
    ],
  );
  assert.equal(
    closeSettingInForce('foreignInvoiceTaxRate').id,
    'bankOfCanadaOnTaxPoint',
  );
  assert.equal(closeSettingInForce('revaluedBalances').id, 'monetaryRoles');
  // D4 Recommended, stated explicitly: deposits in, sales tax and stock out.
  for (const role of ['customer_deposits', 'supplier_prepayments', 'cash'])
    assert.ok(
      RECOMMENDED_REVALUED_ROLES.includes(
        `northstar.ledger:role.${role}` as never,
      ),
      role,
    );
  for (const role of ['tax_payable', 'tax_recoverable', 'inventory_asset'])
    assert.ok(
      !RECOMMENDED_REVALUED_ROLES.includes(
        `northstar.ledger:role.${role}` as never,
      ),
      role,
    );
});
