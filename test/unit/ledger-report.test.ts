import { capabilityEngineGrants } from '../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatJournalAmount,
  trialBalanceFigures,
} from '../../packages/postgres-provider/src/ledger-report-read-model.js';
import { statementTables } from '../../packages/postgres-provider/src/ledger-statement-read-model.js';

test('stored exponents and wide integers survive display', () => {
  assert.equal(
    formatJournalAmount('9007199254740993123', 2),
    '90071992547409931.23',
  );
  assert.equal(formatJournalAmount('-1', 4), '-0.0001');
  assert.equal(formatJournalAmount('10500', 2), '105.00');
  assert.equal(formatJournalAmount('0', 0), '0');
});
test('a missing required amount withholds the balance and its footer', () => {
  const total = { currency_code: 'CAD', minor_unit: 2, dr: '0', cr: '0' };
  const account = {
    ...total,
    account_id: null,
    code: '',
    label: 'Prior years’ earnings',
    class: 'equity',
  };
  assert.ok(trialBalanceFigures([account], [total]));
  for (const missing of [undefined, null]) {
    assert.equal(
      trialBalanceFigures([{ ...account, dr: missing }], [total]),
      null,
      'withheld account amount became zero',
    );
    assert.equal(
      trialBalanceFigures([account], [{ ...total, cr: missing }]),
      null,
      'withheld total became zero',
    );
  }
});

test('a read permission reaches only its registered reader binding', () => {
  const held = [
    {
      permissionId: 'example.app:permission.read',
      resourceId: 'example.app:entity.owner',
      action: 'read',
    },
  ];
  const grant = {
    permissionId: 'example.engine:permission.facts',
    resourceId: 'example.engine:resource.facts',
    action: 'read',
  };
  const capabilityId = 'example.engine:capability.read';
  const q = {
    lifecycle: 'active',
    permission: { targetId: held[0]!.permissionId },
    readModel: {
      binding: 'example.engine:protocol.page_v1',
      capability: { targetId: capabilityId },
    },
  };
  const registrations = [
    { capabilityId, binding: q.readModel.binding, engineGrants: [grant] },
  ];
  const grants = (queries: (typeof q)[]) =>
    capabilityEngineGrants([], held, [], { queries, registrations });
  assert.deepEqual(grants([q, q]), [grant]);
  assert.deepEqual(
    grants([
      {
        ...q,
        readModel: { ...q.readModel, binding: 'example.engine:protocol.other' },
      },
    ]),
    [],
  );
  assert.deepEqual(grants([{ ...q, lifecycle: 'retired' }]), []);
  assert.deepEqual(
    grants([
      { ...q, permission: { targetId: 'example.app:permission.other' } },
    ]),
    [],
  );
});

test('statements lay out sections, subtotals and computed rows to the cent', () => {
  const row = (
    code: string,
    cls: string,
    role: string,
    net: string,
    currency = 'CAD',
  ) => ({
    currency_code: currency,
    minor_unit: currency === 'JPY' ? 0 : 2,
    account_id: code
      ? '00000000-0000-4000-8000-00000000' + code.padStart(4, '0')
      : null,
    code,
    label: code ? 'Account ' + code : role,
    class: cls,
    role: code ? 'northstar.ledger:role.' + role : role,
    net,
  });
  const pl = statementTables(
    'profitLoss',
    [
      row('4000', 'income', 'revenue', '-10500'),
      row('4100', 'income', 'discounts_given', '500'),
      row('5000', 'expense', 'cost_of_sales', '4001'),
      row('6000', 'expense', 'bank_fees', '99'),
      row('4900', 'income', 'other_income', '-700'),
      row('7000', 'expense', 'other_expense', '100'),
      row('4000', 'income', 'revenue', '-12', 'JPY'),
    ],
    null,
  )!;
  const cells = (label: string, table = 0) =>
    pl.tables[table]!.rows.find((r) => r.cells[2] === label)!;
  assert.deepEqual(
    ['Total revenue', 'Gross profit', 'Total expenses', 'Net income'].map(
      (l) => cells(l).cells[3],
    ),
    ['100.00', '59.99', '0.99', '65.00'],
  );
  assert.equal(cells('Gross profit').kind, 'computed');
  assert.equal(cells('Total revenue').kind, 'subtotal');
  assert.equal(pl.tables[1]!.label, 'Profit and loss · JPY');
  assert.equal(cells('Net income', 1).cells[3], '12');
  const bs = statementTables(
    'balanceSheet',
    [
      row('1000', 'asset', 'cash', '1000'),
      row('2000', 'liability', 'loan', '-400'),
      row('', 'equity', 'currentEarnings', '-600'),
    ],
    [row('1000', 'asset', 'cash', '0')],
  )!;
  assert.deepEqual(bs.tables.at(-1)!.rows[0]!.cells, [
    'CAD',
    '10.00',
    '10.00',
    '0.00',
    'Balanced',
  ]);
  assert.ok(
    bs.tables[0]!.rows.some(
      (r) => r.cells[2] === 'Prior years’ earnings' && r.cells[3] === '0.00',
    ),
    'the prior years row is always shown',
  );
  assert.equal(bs.tables[0]!.columns.at(-1), 'Comparative');
});

test('a statement row it cannot place withholds the statement', () => {
  const flow = {
    currency_code: 'CAD',
    minor_unit: 2,
    account_id: '00000000-0000-4000-8000-000000000001',
    code: '6000',
    label: 'Rent',
    class: 'expense',
    role: 'northstar.ledger:role.expense',
    net: '100',
  };
  assert.equal(
    statementTables('balanceSheet', [flow], null),
    null,
    'an income or expense row was dropped from the balance sheet',
  );
  assert.equal(
    statementTables('profitLoss', [{ ...flow, class: 'asset' }], null),
    null,
  );
  assert.equal(
    statementTables('profitLoss', [flow, { ...flow, minor_unit: 0 }], null),
    null,
  );
});
