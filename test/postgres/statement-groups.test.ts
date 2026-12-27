// postgres-suite: postgres-791 (estimate 60 s)
/**
 * BUDGET-GROUPS-1: a line for each group of accounts over the served
 * application: in the statement, beside its budget and the period before, by
 * shop and in the balance sheet, with the figures of the brief; the kinds of
 * the accounts only for who may read the books, and of one company.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  budgetRelease,
  budgetType,
  isBudget,
  NS,
} from '../helpers/company-budget-fixture.js';
import { withBudgetWorld } from '../helpers/company-budget-world.js';

const APRIL = { from: '2026-04-01', asOf: '2026-04-30' };
const SHOP = `${NS}:entity.custom_shop`;
const shops = [
  {
    kind: 'addRecordType',
    label: 'Shop',
    companyOwnership: 'entityOwned',
    fields: [{ type: 'text', label: 'Name' }],
  },
  {
    kind: 'declareResultMark',
    entity: SHOP,
    name: 'Shop',
    sources: [`${NS}:entity.bookkeeping_draft`],
  },
];

void test(
  'a line for each group of accounts',
  { timeout: 900_000 },
  async (t) => {
    await withBudgetWorld(
      async (w) => {
        const create = async (
          operation: string,
          values: Record<string, string | boolean>,
          own = true,
        ) => {
          const recordId = randomUUID();
          const made = await w.f.invoke(
            operation,
            {
              recordId,
              ...(own && { legalEntityId: w.f.scope }),
              values,
              relations: {},
            },
            randomUUID(),
            'manager',
          );
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return recordId;
        };
        const shop = async (name: string) => ({
          dimensionId: 'shop',
          entityId: SHOP,
          recordId: await create('custom_shop_create', {
            [`${NS}:field.custom_shop_name`]: name,
          }),
        });
        const North = await shop('North');
        const South = await shop('South');
        for (const [code, kind] of [
          ['5000', 'cost_of_sales'],
          ['5200', 'cost_of_sales'],
          ['5300', 'cost_of_sales'],
          ['6100', 'bank_fees'],
          ['6200', 'expense'],
          ['6300', 'other_expense'],
        ] as const)
          await w.addAccount(code, kind);
        await w.post('2026-03-20', [
          ['1000', 'D', 60_000],
          ['5000', 'D', 40_000],
          ['4000', 'C', 100_000],
        ]);
        await w.post('2026-04-10', [
          ['1000', 'D', 518_800],
          ['4000', 'C', 400_000, North],
          ['4000', 'C', 118_800, South],
        ]);
        await w.post('2026-04-20', [
          ['5000', 'D', 43_960, North],
          ['5200', 'D', 2_310],
          ['6000', 'D', 97_000, South],
          ['6100', 'D', 1_450],
          ['6200', 'D', 60_000],
          ['1000', 'C', 204_720],
        ]);
        // Moved from one shop to the other: nothing for the whole company, so
        // this account is on no statement, and in two columns by shop.
        await w.post('2026-04-21', [
          ['5300', 'D', 1_000, North],
          ['5300', 'C', 1_000, South],
        ]);
        await w.budget('4000', '2026-04-01', '5500');
        await w.budget('5000', '2026-04-01', '500');
        await w.budget('6000', '2026-04-01', '1000');
        const lines = async (at = 1, ask: Record<string, string> = APRIL) =>
          (await w.statement(ask))!.tables[at]!.rows.map((r) => r.cells);

        await t.test(
          'cost of sales 37.30 under, operating expenses 584.50 over, 3,140.80 against 4,000.00',
          async () => {
            assert.deepEqual(
              (await lines()).map((r) => r.slice(1, 6)),
              [
                [
                  'Income',
                  '5188.00',
                  '5500.00',
                  '-312.00, less income than budgeted',
                  '1000.00',
                ],
                [
                  'Cost of sales',
                  '462.70',
                  '500.00',
                  '37.30 under budget; 23.10 without a budget (5200)',
                  '400.00',
                ],
                [
                  'Gross result',
                  '4725.30',
                  '5000.00',
                  '-274.70, worse than budgeted; costs 23.10 without a budget (5200)',
                  '600.00',
                ],
                [
                  'Operating expenses',
                  '1584.50',
                  '1000.00',
                  '584.50 over budget; 614.50 without a budget (6100; 6200)',
                  '0.00',
                ],
                [
                  'Result',
                  '3140.80',
                  '4000.00',
                  '-859.20, worse than budgeted; costs 637.60 without a budget (5200; 6100; 6200)',
                  '600.00',
                ],
              ],
              'the groups are not the figures of the month',
            );
          },
        );

        await t.test(
          'an account with a budget and nothing posted stands in its own group',
          async () => {
            const row = await w.budget('6300', '2026-04-01', '20');
            assert.deepEqual(
              (await lines()).find((r) => r[1] === 'Other costs')?.slice(2, 5),
              ['0.00', '20.00', '20.00 under budget'],
              'a budgeted account is in the wrong group',
            );
            await w.archive(row);
          },
        );

        await t.test(
          'by shop the same groups, and the whole is the statement',
          async () => {
            const found = await w.statement({ ...APRIL, by: 'shop' });
            assert.ok(found, 'the report by shop was hidden');
            const [table] = found.tables;
            assert.deepEqual(table!.columns.slice(4), [
              'North',
              'South',
              'Not marked',
              'Whole company',
            ]);
            assert.deepEqual(
              table!.rows
                .filter(({ cells }) => cells[2] === '')
                .map(({ cells }) => [
                  `${cells[1]!} ${cells[3]!}`.trim(),
                  ...cells.slice(4),
                ]),
              [
                ['Income Total', '4000.00', '1188.00', '0.00', '5188.00'],
                ['Cost of sales Total', '449.60', '-10.00', '23.10', '462.70'],
                ['Gross result', '', '', '', '4725.30'],
                [
                  'Operating expenses Total',
                  '0.00',
                  '970.00',
                  '614.50',
                  '1584.50',
                ],
                ['Marked so far', '3550.40', '228.00', '', ''],
                ['Not marked', '', '', '-637.60', ''],
                ['Result', '', '', '', '3140.80'],
              ],
            );
          },
        );

        await t.test(
          'what the assistant reads has the same groups and sums',
          async () => {
            const factsOf = (ask: Record<string, string>) =>
              w.f.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => {
                  const local = 'bookkeeping_income_statement';
                  const { records } = await w.f.app.runtime.queryGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                      queryId: `${NS}:query.${local}`,
                      arguments: {
                        recordId: w.f.scope,
                        [`${NS}:parameter.${local}_legal_entity_scope`]:
                          w.f.scope,
                        inquiry: ask,
                      },
                    },
                  );
                  const { facts } = records[0]!.values[
                    `${NS}:metric.${local}`
                  ] as unknown as {
                    facts: {
                      groups: {
                        lines: { label: string; amounts: string[] }[];
                      }[];
                    };
                  };
                  return facts.groups[0]!.lines.map(({ label, amounts }) => [
                    label,
                    ...amounts,
                  ]);
                },
              );
            assert.deepEqual(await factsOf(APRIL), [
              ['Income', '518800', '100000'],
              ['Cost of sales', '46270', '40000'],
              ['Gross result', '472530', '60000'],
              ['Operating expenses', '158450', '0'],
              ['Result', '314080', '60000'],
            ]);
            assert.deepEqual(await factsOf({ ...APRIL, by: 'shop' }), [
              ['Income', '400000', '118800', '0', '518800'],
              ['Cost of sales', '44960', '-1000', '2310', '46270'],
              ['Gross result', '472530'],
              ['Operating expenses', '0', '97000', '61450', '158450'],
              ['Result', '314080'],
            ]);
          },
        );

        await t.test('the balance sheet has its own groups', async () => {
          const sheet = await w.statement(
            APRIL,
            'manager',
            'bookkeeping_balance_sheet',
          );
          assert.deepEqual(
            sheet!.tables[1]!.rows.map(({ cells }) => cells.slice(1)),
            [
              ['Current assets', '3740.80', '600.00', ''],
              ['Assets', '3740.80', '600.00', ''],
              ['Equity', '3740.80', '600.00', ''],
              ['Liabilities and equity', '3740.80', '600.00', ''],
              ['Difference', '0.00', '0.00', 'Balanced'],
            ],
          );
        });

        await t.test(
          'the kinds of the accounts are told to who reads the books, of one company',
          async () => {
            const other = await create(
              'legal_entity_create',
              {
                [`${NS}:field.legal_entity_code`]: 'TWO',
                [`${NS}:field.legal_entity_name`]: 'Second company',
                [`${NS}:field.legal_entity_is_default`]: false,
                [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              },
              false,
            );
            await w.client.query(
              'SELECT north_star_internal.ledger_provision_company($1)',
              [other],
            );
            const theirs = randomUUID();
            await w.client.query(
              "SELECT north_star_internal.ledger_put_account($1,$2,'7000','northstar.ledger:role.expense','Theirs',true)",
              [other, theirs],
            );
            const kindsOf = async () => {
              await w.client.query(
                "SELECT set_config('north_star.principal_id',$1,false)",
                [w.principals.manager],
              );
              return (
                await w.client.query<{ kinds: Record<string, string> | null }>(
                  `SELECT platform.ledger_account_kinds($1,p.release_id,p.fence,'northstar.current-policy/'||coalesce(
                     (SELECT policy_version::text FROM platform.current_policy_epochs e
                       WHERE (e.tenant_id,e.environment_id)=(p.tenant_id,p.environment_id)),'0')) AS kinds
                   FROM platform.active_release_pointers p WHERE p.release_id=$2`,
                  [w.f.scope, w.released],
                )
              ).rows[0]!.kinds;
            };
            const books = (revoked: string) =>
              w.f.pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked} WHERE permission_id='northstar.ledger:permission.journal_read'`,
              );
            const own = await kindsOf();
            assert.ok(own, 'who reads the books is not told the kinds');
            assert.equal(
              own[w.account['5200']!],
              'northstar.ledger:role.cost_of_sales',
            );
            assert.ok(!(theirs in own), "another company's account is told");
            await books('now()');
            try {
              assert.equal(
                await kindsOf(),
                null,
                'the accounts are told to who may not read the books',
              );
            } finally {
              await books('NULL');
            }
          },
        );
      },
      budgetRelease([budgetType(), isBudget, ...shops]),
    );
  },
);
