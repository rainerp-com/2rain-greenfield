// postgres-suite: postgres-302 (estimate 20 s)
/**
 * LEDGER-ENTRIES-1: more than one journal entry in one transaction (ADR-0093
 * section 6, R4). Here the kernel alone: the deadlock itself, the plan that
 * takes every lock before the first entry, and what the tripwire still
 * refuses. The list that takes parts and issues the invoice is tested in
 * `step-posting-entries.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const role = (name: string) => `northstar.ledger:role.${name}`;
const TRIPWIRE = /^ledger\.oneEntryPerTransaction$/u;

interface Company {
  readonly id: string;
  readonly receivable: string;
  readonly revenue: string;
  readonly payable: string;
  readonly cash: string;
}

test('several entries of one transaction', async (t) => {
  await withEphemeralPostgres(
    'ledger-entry-plans',
    async ({ pool, connection }) => {
      const [tenant, environment] = [randomUUID(), randomUUID()];
      const sessions: PoolClient[] = [];
      const session = async () => {
        const client = await pool.connect();
        sessions.push(client);
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('deadlock_timeout','200ms',false)",
          [tenant, environment, randomUUID()],
        );
        return client;
      };
      try {
        const admin = await session();
        await runMigrations(admin, await loadMigrations('db/migrations'));
        await admin.query(
          "INSERT INTO platform.tenants(id,slug) VALUES ($1,'plans')",
          [tenant],
        );
        await admin.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'plans')",
          [tenant, environment],
        );
        await seedBusinessCalendar(admin, {
          tenantId: tenant,
          timeZone: 'America/Vancouver',
          boundary: '00:00',
        });
        const [w1, w2] = [await session(), await session()];

        const company = async (): Promise<Company> => {
          const c = {
            id: randomUUID(),
            receivable: randomUUID(),
            revenue: randomUUID(),
            payable: randomUUID(),
            cash: randomUUID(),
          };
          await admin.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [c.id],
          );
          await admin.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
            [c.id],
          );
          for (const [account, code, kind] of [
            [c.cash, '1000', 'cash'],
            [c.receivable, '1200', 'receivable'],
            [c.payable, '2000', 'payable'],
            [c.revenue, '4000', 'revenue'],
          ] as const)
            await admin.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [c.id, account, code, role(kind), `Account ${code}`],
            );
          return c;
        };
        /** An invoice that has its number, as Issue leaves it before it posts. */
        const numbered = async (c: Company, sequence = 'invoices') => {
          const record = randomUUID();
          const { rows } = await admin.query<{ value: string }>(
            `INSERT INTO platform.open_item_number_counters AS n (tenant_id,environment_id,legal_entity_id,sequence_id,last_value)
               VALUES ($1,$2,$3,$4,1) ON CONFLICT (tenant_id,environment_id,legal_entity_id,sequence_id)
               DO UPDATE SET last_value=n.last_value+1 RETURNING last_value AS value`,
            [tenant, environment, c.id, sequence],
          );
          await admin.query(
            `INSERT INTO platform.open_item_issued_numbers (tenant_id,environment_id,legal_entity_id,sequence_id,value,number,record_id,invocation_id)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              tenant,
              environment,
              c.id,
              sequence,
              rows[0]!.value,
              `N-${rows[0]!.value}`,
              record,
              randomUUID(),
            ],
          );
          return record;
        };
        const post = async (
          client: PoolClient,
          c: Company,
          record: string,
          day: string,
          options: { readonly credit?: number; readonly payable?: true } = {},
        ) =>
          client.query(
            "SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,'posting',$2,'CAD',$3,$4,NULL)",
            [
              c.id,
              JSON.stringify({ civil: day }),
              JSON.stringify(
                options.payable
                  ? [
                      {
                        accountId: c.receivable,
                        roleId: role('receivable'),
                        side: 'D',
                        amount: 100,
                      },
                      {
                        accountId: c.payable,
                        roleId: role('payable'),
                        side: 'C',
                        amount: 100,
                      },
                    ]
                  : [
                      {
                        accountId: c.receivable,
                        roleId: role('receivable'),
                        side: 'D',
                        amount: 100,
                      },
                      {
                        accountId: c.revenue,
                        roleId: role('revenue'),
                        side: 'C',
                        amount: options.credit ?? 100,
                      },
                    ],
              ),
              JSON.stringify({
                sourceTypeId: 'example.sales:entity.invoice',
                recordId: record,
                sourceHeaderRevision: 1,
                sourceLineSetVersion: 0,
                ruleId: 'example.sales:posting.issued',
                ruleVersion: 1,
                reasonCode: 'openItem.issue',
              }),
            ],
          );
        const plan = (
          client: PoolClient,
          companies: readonly Company[],
          sequences: readonly string[] = ['invoices'],
        ) =>
          client.query(
            'SELECT platform.ledger_plan_entries(gen_random_uuid(),$1)',
            [
              JSON.stringify(
                companies.map(({ id }) => ({
                  companyId: id,
                  items: [],
                  sequences,
                })),
              ),
            ],
          );
        /** What the old kernel would do if its tripwire did not stand there. */
        const withoutTripwire = (client: PoolClient) =>
          client.query(
            "SELECT set_config('north_star.ledger_entry_written','',true)",
          );
        const settled = (pending: Promise<unknown>) =>
          pending.then(
            () => 'admitted',
            (error: unknown) => (error as Error).message,
          );
        const waits = async (client: PoolClient) => {
          const pid = (client as unknown as { processID: number }).processID;
          for (let at = 0; at < 400; at += 1) {
            const { rows } = await admin.query<{ waiting: boolean }>(
              'SELECT cardinality(pg_blocking_pids($1))>0 AS waiting',
              [pid],
            );
            if (rows[0]!.waiting) return;
            await new Promise((next) => setTimeout(next, 10));
          }
          assert.fail('the session never waited');
        };
        const numbers = async (c: Company) =>
          (
            await admin.query<{ n: string }>(
              'SELECT entry_number::text AS n FROM platform.ledger_entries WHERE company_id=$1 ORDER BY entry_number',
              [c.id],
            )
          ).rows.map(({ n }) => Number(n));
        /** One transaction; every way out of a failed one gives all back. */
        const inOne = async (
          client: PoolClient,
          work: () => Promise<unknown>,
        ): Promise<string> => {
          await client.query('BEGIN');
          const outcome = await settled(work());
          if (outcome !== 'admitted') {
            await client.query('ROLLBACK');
            return outcome;
          }
          return settled(client.query('COMMIT'));
        };

        await t.test(
          'R4, the deadlock itself: two transactions of two entries each, over the same balances the other way round',
          async () => {
            const c = await company();
            const [a, b, x, y] = [
              await numbered(c),
              await numbered(c),
              await numbered(c),
              await numbered(c),
            ];
            const first = inOne(w1, async () => {
              await post(w1, c, a, '2026-02-10');
              await waits(w2);
              await withoutTripwire(w1);
              await post(w1, c, b, '2026-03-10');
            });
            const second = inOne(w2, async () => {
              await new Promise((next) => setTimeout(next, 50));
              await post(w2, c, x, '2026-03-10');
              await withoutTripwire(w2);
              await post(w2, c, y, '2026-02-10');
            });
            const outcomes = await Promise.all([first, second]);
            assert.equal(
              outcomes.filter((one) => one === 'deadlock detected').length,
              1,
              JSON.stringify(outcomes),
            );
          },
        );

        await t.test(
          'the same pair with its locks taken first: both are posted, and the numbers run on',
          async () => {
            const c = await company();
            const records = await Promise.all([1, 2, 3, 4].map(() => c)).then(
              async (all) => {
                const made: string[] = [];
                for (const one of all) made.push(await numbered(one));
                return made;
              },
            );
            const pair = (
              client: PoolClient,
              ids: readonly string[],
              days: readonly string[],
              between: () => Promise<unknown>,
            ) =>
              inOne(client, async () => {
                await plan(client, [c]);
                await post(client, c, ids[0]!, days[0]!);
                await between();
                await post(client, c, ids[1]!, days[1]!);
              });
            const first = pair(
              w1,
              records.slice(0, 2),
              ['2026-02-10', '2026-03-10'],
              () => waits(w2),
            );
            await new Promise((next) => setTimeout(next, 50));
            const second = pair(
              w2,
              records.slice(2),
              ['2026-03-10', '2026-02-10'],
              () => Promise.resolve(),
            );
            assert.deepEqual(await Promise.all([first, second]), [
              'admitted',
              'admitted',
            ]);
            assert.deepEqual(await numbers(c), [1, 2, 3, 4]);
          },
        );

        await t.test(
          'beside a posting of one entry, which knows nothing of plans: it waits before it holds anything the list needs',
          async () => {
            const c = await company();
            const [a, b, x] = [
              await numbered(c),
              await numbered(c),
              await numbered(c),
            ];
            const list = inOne(w1, async () => {
              await plan(w1, [c]);
              await post(w1, c, a, '2026-02-10');
              await waits(w2);
              await post(w1, c, b, '2026-03-10');
            });
            await new Promise((next) => setTimeout(next, 50));
            const single = inOne(w2, () => post(w2, c, x, '2026-03-10'));
            assert.deepEqual(await Promise.all([list, single]), [
              'admitted',
              'admitted',
            ]);
            assert.deepEqual(await numbers(c), [1, 2, 3]);
          },
        );

        await t.test(
          'two companies in one transaction, and another person has them the other way round',
          async () => {
            const [c, d] = [await company(), await company()];
            const made = async () =>
              [await numbered(c), await numbered(d)] as const;
            const [mine, theirs] = [await made(), await made()];
            const first = inOne(w1, async () => {
              await plan(w1, [c, d]);
              await post(w1, c, mine[0], '2026-02-10');
              await waits(w2);
              await post(w1, d, mine[1], '2026-02-10');
            });
            await new Promise((next) => setTimeout(next, 50));
            const second = inOne(w2, async () => {
              await plan(w2, [d, c]);
              await post(w2, d, theirs[1], '2026-02-10');
              await post(w2, c, theirs[0], '2026-02-10');
            });
            assert.deepEqual(await Promise.all([first, second]), [
              'admitted',
              'admitted',
            ]);
            assert.deepEqual(
              [await numbers(c), await numbers(d)],
              [
                [1, 2],
                [1, 2],
              ],
            );
          },
        );

        await t.test(
          'the tripwire: no plan, another company, another series, another kind, and a plan that comes late are each refused',
          async () => {
            const [c, d] = [await company(), await company()];
            const at = '2026-02-10';
            const refused = async (
              what: string,
              work: () => Promise<unknown>,
            ) => {
              assert.match(await inOne(w1, work), TRIPWIRE, what);
              assert.deepEqual(
                [await numbers(c), await numbers(d)],
                [[], []],
                what,
              );
            };
            const [a, b, other, abroad] = [
              await numbered(c),
              await numbered(c),
              await numbered(c, 'other'),
              await numbered(d),
            ];
            await refused('two entries without a plan', async () => {
              await post(w1, c, a, at);
              await post(w1, c, b, at);
            });
            await refused('an entry of a company not in the plan', async () => {
              await plan(w1, [c]);
              await post(w1, c, a, at);
              await post(w1, d, abroad, at);
            });
            await refused('a number of a series not in the plan', async () => {
              await plan(w1, [c]);
              await post(w1, c, a, at);
              await post(w1, c, other, at);
            });
            await refused('an entry nobody planned, before one', async () => {
              await plan(w1, [c]);
              await post(w1, c, other, at);
              await post(w1, c, a, at);
            });
            await refused('an invoice without a number', async () => {
              await plan(w1, [c]);
              await post(w1, c, a, at);
              await post(w1, c, randomUUID(), at);
            });
            await refused('a supplier’s bill', async () => {
              await plan(w1, [c]);
              await post(w1, c, a, at);
              await post(w1, c, b, at, { payable: true });
            });
            await refused('a journal by hand', async () => {
              await plan(w1, [c]);
              await post(w1, c, a, at);
              await w1.query(
                "SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,'manual',$2,'CAD',$3,$4,NULL)",
                [
                  c.id,
                  JSON.stringify({ civil: at }),
                  JSON.stringify([
                    { accountId: c.cash, side: 'D', amount: 1 },
                    { accountId: c.revenue, side: 'C', amount: 1 },
                  ]),
                  JSON.stringify({
                    operationReceiptId: randomUUID(),
                    entryOrdinal: 1,
                  }),
                ],
              );
            });
            await refused('a plan after the first entry', async () => {
              await post(w1, c, a, at);
              await plan(w1, [c]);
            });
            await refused('a second, wider plan', async () => {
              await plan(w1, [c]);
              await plan(w1, [c], ['invoices', 'other']);
            });
            // The plan of a transaction that is over is no plan of this one.
            assert.equal(
              await inOne(w1, async () => {
                await plan(w1, [d]);
                await plan(w1, [d]);
              }),
              'admitted',
            );
            await refused('the plan of an earlier transaction', async () => {
              await post(w1, d, abroad, at);
              await post(w1, d, await numbered(d), at);
            });
          },
        );

        await t.test(
          'the second entry is refused: the first is gone too, and no number is used',
          async () => {
            const c = await company();
            const [a, b] = [await numbered(c), await numbered(c)];
            const both = (second: () => Promise<unknown>, day = '2026-03-10') =>
              inOne(w1, async () => {
                await plan(w1, [c]);
                await post(w1, c, a, day);
                await second();
              });
            assert.match(
              await both(() => post(w1, c, b, '2026-03-10', { credit: 99 })),
              /^ledger\.unbalanced/u,
              'the second entry does not balance and was written',
            );
            await setClosedThroughAsOwner(
              admin,
              'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
              [c.id, '2026-02-28'],
            );
            assert.match(
              await both(() => post(w1, c, b, '2026-02-28')),
              /^ledger\.closedBooks: 2026-02-28$/u,
            );
            const active = (value: boolean) =>
              admin.query(
                "SELECT north_star_internal.ledger_put_account($1,$2,'4000',$3,'Account 4000',$4)",
                [c.id, c.revenue, role('revenue'), value],
              );
            await active(false);
            assert.match(
              await both(() => Promise.resolve()),
              /^ledger\.accountInactive$/u,
            );
            await active(true);
            assert.deepEqual(await numbers(c), []);
            assert.equal(
              await both(() => post(w1, c, b, '2026-03-11')),
              'admitted',
            );
            assert.deepEqual(await numbers(c), [1, 2], 'a number was used up');
            const { rows } = await admin.query<{ d: string; c: string }>(
              'SELECT sum(debit_total)::text AS d, sum(credit_total)::text AS c FROM platform.ledger_balances WHERE company_id=$1',
              [c.id],
            );
            assert.deepEqual(rows[0], { d: '200', c: '200' });
          },
        );

        await t.test(
          'closing the period at that moment: it waits until both entries stand',
          async () => {
            const c = await company();
            const [a, b] = [await numbered(c), await numbered(c)];
            const list = inOne(w1, async () => {
              await plan(w1, [c]);
              await post(w1, c, a, '2026-02-10');
              await waits(w2);
              await post(w1, c, b, '2026-02-11');
            });
            await new Promise((next) => setTimeout(next, 50));
            const closed = settled(
              setClosedThroughAsOwner(
                w2,
                "UPDATE platform.ledger_companies SET closed_through='2026-02-28' WHERE company_id=$1",
                [c.id],
              ),
            );
            assert.deepEqual(await Promise.all([list, closed]), [
              'admitted',
              'admitted',
            ]);
            assert.deepEqual(await numbers(c), [1, 2]);
          },
        );

        await t.test(
          'nobody but the function writes a plan, and it plans nothing outside the caller’s tenant',
          async () => {
            const c = await company();
            const runtime = new pg.Pool({
              ...connection,
              user: 'north_star_runtime',
              max: 1,
            });
            try {
              await assert.rejects(
                runtime.query(
                  "INSERT INTO north_star_internal.ledger_entry_plans(tenant_id,environment_id,company_id,items,sequences) VALUES ($1,$2,$3,'{}','{}')",
                  [tenant, environment, c.id],
                ),
                /permission denied/u,
              );
              await assert.rejects(
                runtime.query(
                  'SELECT platform.ledger_plan_entries(gen_random_uuid(),$1)',
                  [
                    JSON.stringify([
                      { companyId: c.id, items: [], sequences: [] },
                    ]),
                  ],
                ),
                /ledger\.invalidPlan/u,
              );
            } finally {
              await runtime.end();
            }
          },
        );
      } finally {
        for (const client of sessions) client.release();
      }
    },
  );
});
