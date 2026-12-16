/**
 * BUILDER-BOOKS-FACTS-1: one coherent, read-only read of a company's stock
 * books mapping for the setup planner. The caller owns the transaction,
 * scope, authorization and verified release; a privilege refusal is an
 * answer, never a bypass. test/evidence/BUILDER-BOOKS-FACTS-1.expected-red.json
 * names the control that turns each claim red.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  readPublishedStockBooksFacts,
  STOCK_BOOKS_FACTS_SQL,
} from '../../packages/postgres-provider/src/published-stock-books-facts.js';
import { planPostingSetup } from '../../packages/customization/src/published-posting-requirements.js';

const COMPANY = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const RELEASE = '00000000-0000-4000-8000-0000000000a1';
const ASSET = '00000000-0000-4000-8000-000000000001';
const CLEARING = '00000000-0000-4000-8000-000000000002';
const COST = '00000000-0000-4000-8000-000000000003';
const role = (name: string) => 'northstar.ledger:role.' + name;
const RECEIPT = 'northstar.app:operation.custom_arrivals_action_receive_stock';
const ASK = { companyId: COMPANY, releaseId: RELEASE };

const stored = (over: Record<string, unknown> = {}) => ({
  scoped: true,
  enrolment: { assetAccountId: ASSET, clearingAccountId: CLEARING },
  cost_account: COST,
  routes: [RECEIPT],
  accounts: [
    {
      companyId: COMPANY,
      accountId: ASSET,
      kindRoleId: role('inventory_asset'),
      active: true,
    },
    {
      companyId: COMPANY,
      accountId: CLEARING,
      kindRoleId: role('accrued_liability'),
      active: true,
    },
    {
      companyId: COMPANY,
      accountId: COST,
      kindRoleId: role('cost_of_sales'),
      active: true,
    },
  ],
  currencies: ['CAD', 'USD'],
  ...over,
});
const client = (answer: unknown) => {
  const asked: { sql: string; values: unknown[] }[] = [];
  return {
    asked,
    client: {
      query: (sql: string, values: unknown[]) => {
        asked.push({ sql, values });
        if (answer instanceof Error) return Promise.reject(answer);
        return Promise.resolve({ rows: answer });
      },
    } as unknown as PoolClient,
  };
};

test('a stored mapping is read as the planner facts for the verified release', async () => {
  const fake = client([stored()]);
  const read = await readPublishedStockBooksFacts(fake.client, ASK);
  assert.deepEqual(
    read,
    {
      kind: 'facts',
      facts: {
        companyId: COMPANY,
        releaseId: RELEASE,
        enrolment: { assetAccountId: ASSET, clearingAccountId: CLEARING },
        costOfSalesAccountId: COST,
        enabledOperationIds: [RECEIPT],
        accounts: stored().accounts,
        currencies: ['CAD', 'USD'],
      },
    },
    'the stored mapping was not read as stored',
  );
  assert.deepEqual(
    fake.asked.map((a) => a.values),
    [[COMPANY, RELEASE]],
    'the read did not bind exactly the company and the verified release',
  );
  // The facts feed the planner unchanged.
  const roles = {
    effectiveAt: 'northstar.app:field.custom_arrivals_received_at',
    quantity: 'northstar.app:field.custom_arrivals_lines_arrived',
    unit: 'northstar.app:field.custom_arrivals_lines_unit',
    item: 'northstar.app:relation.custom_arrivals_lines_product',
    location: 'northstar.app:relation.custom_arrivals_location',
    costObject: 'northstar.app:relation.custom_arrivals_source',
    unitCost: 'northstar.app:field.custom_arrivals_lines_unit_cost',
    currency: 'northstar.app:field.custom_arrivals_currency',
  };
  assert.ok(read.kind === 'facts');
  const plan = planPostingSetup(
    {
      releaseId: RELEASE,
      operations: [
        {
          operationId: RECEIPT,
          lifecycle: 'active',
          documentPosting: {
            bindingVersion: 'documentStock/v5',
            engine: 'northstar.inventory:capability.posting',
            header: { entity: 'northstar.app:entity.custom_arrivals' },
            lines: {
              relation: 'northstar.app:relation.custom_arrivals_lines_parent',
            },
            state: {
              field: 'northstar.app:field.custom_arrivals_state',
              from: 'northstar.app:state.custom_arrivals_ready',
              to: 'northstar.app:state.custom_arrivals_received',
            },
            roles,
            options: {},
            effect: 'receive',
            costing: 'actual',
          },
        },
      ],
    },
    read.facts,
    { companyId: COMPANY, operationId: RECEIPT, currency: 'CAD' },
  );
  assert.equal(
    plan.kind === 'setup' && plan.ready,
    true,
    'read facts did not plan a ready receipt',
  );
});

test('the read is one scoped, read-only statement', () => {
  const sql = STOCK_BOOKS_FACTS_SQL;
  assert.match(sql, /north_star_internal\.trusted_tenant_id\(\)/u);
  assert.match(sql, /north_star_internal\.trusted_environment_id\(\)/u);
  assert.doesNotMatch(
    sql,
    /\$3|\b(INSERT|UPDATE|DELETE|TRUNCATE|FOR UPDATE|FOR SHARE|set_config)\b/iu,
    'the read takes tenant from a parameter or can write or lock',
  );
  // Each table is read once, and its own WHERE, on its own alias, directly
  // after its FROM, binds the trusted scope and the asked company. Only
  // whitespace may separate them, so a later statement cannot stand in.
  for (const [table, alias, cross] of [
    ['stock_accounting_companies', 's', ', scope'],
    ['stock_cost_of_sales_accounts', 'c', ', scope'],
    ['ledger_accounts', 'a', ''],
  ] as const) {
    assert.equal(
      sql.split('platform.' + table + ' ').length - 1,
      1,
      table + ' was read more than once',
    );
    assert.match(
      sql,
      new RegExp(
        String.raw`FROM platform\.${table} ${alias}${cross}\s+WHERE \(${alias}\.tenant_id,${alias}\.environment_id,${alias}\.company_id\)=\(scope\.t,scope\.e,\$1::uuid\)`,
        'u',
      ),
      table + ' was read outside the trusted scope and company',
    );
  }
  assert.match(
    sql,
    /\(r\.tenant_id,r\.environment_id,r\.company_id,r\.release_id\)=\(scope\.t,scope\.e,\$1::uuid,\$2::uuid\)/u,
    'routes were read for another release',
  );
});

test('no trusted scope is unavailable, never an empty mapping', async () => {
  const read = await readPublishedStockBooksFacts(
    client([
      stored({
        scoped: false,
        enrolment: null,
        cost_account: null,
        routes: [],
        accounts: [],
      }),
    ]).client,
    ASK,
  );
  assert.equal(
    read.kind === 'unavailable' && read.reason,
    'noTrustedScope',
    'an unscoped read answered an empty mapping',
  );
});

test('a privilege refusal is reported, never bypassed; other errors are the caller’s', async () => {
  const refusal = Object.assign(
    new Error('permission denied for table stock_accounting_companies'),
    { code: '42501' },
  );
  const fake = client(refusal);
  const read = await readPublishedStockBooksFacts(fake.client, ASK);
  assert.deepEqual(
    [read.kind, read.kind === 'unavailable' && read.reason, fake.asked.length],
    ['unavailable', 'restricted', 1],
    'a refused read was not reported as restricted',
  );
  assert.match(
    (read.kind === 'unavailable' && read.restriction) || '',
    /stock_accounting_companies/u,
  );
  await assert.rejects(
    readPublishedStockBooksFacts(
      client(Object.assign(new Error('boom'), { code: '40001' })).client,
      ASK,
    ),
    /boom/u,
    'a non-privilege error was swallowed',
  );
});

test('a malformed or incoherent answer is unavailable, never facts', async () => {
  const cases: [string, unknown][] = [
    ['two rows', [stored(), stored()]],
    ['bad currency', [stored({ currencies: ['cad'] })]],
    [
      'another company’s account',
      [
        stored({
          accounts: [
            { ...stored().accounts[0]!, companyId: OTHER },
            ...stored().accounts.slice(1),
          ],
        }),
      ],
    ],
    [
      'an account the mapping does not name',
      [
        stored({
          cost_account: null,
        }),
      ],
    ],
  ];
  for (const [label, answer] of cases)
    assert.equal(
      (await readPublishedStockBooksFacts(client(answer).client, ASK)).kind,
      'unavailable',
      'malformed answer read as facts: ' + label,
    );
  const fake = client([stored()]);
  assert.equal(
    (
      await readPublishedStockBooksFacts(fake.client, {
        ...ASK,
        releaseId: 'not-a-release',
      })
    ).kind,
    'unavailable',
  );
  assert.equal(fake.asked.length, 0, 'a malformed ask reached the database');
});

test('an unenrolled company reads as missing setup, not as invented accounts', async () => {
  const read = await readPublishedStockBooksFacts(
    client([
      stored({ enrolment: null, cost_account: null, routes: [], accounts: [] }),
    ]).client,
    { companyId: COMPANY.toUpperCase(), releaseId: RELEASE },
  );
  assert.ok(read.kind === 'facts');
  assert.deepEqual(
    [
      read.facts.companyId,
      read.facts.enrolment,
      read.facts.costOfSalesAccountId,
      read.facts.accounts,
    ],
    [COMPANY, null, null, []],
    'an unenrolled company acquired accounts',
  );
});
