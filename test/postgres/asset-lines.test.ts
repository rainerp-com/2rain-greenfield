// postgres-suite: postgres-807 (estimate 100 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

// ASSET-LINES-1: each line of a supplier's bill on a fixed asset account is a
// journal line of its own, so two machines bought on one bill are two in the
// register. Bills and Tasks go through the gateway as a person confirms them.
const ASSETS = 'northstar.ledger:capability.fixed_assets';
const LOADER = { amount: '14400', role: 'fixed_asset' } as const;
const DAY = '2025-01-10';
const ONE = 'two machines on one bill became one journal line';
const ASSET_ROLE = 'northstar.ledger:role.fixed_asset';

/** 0326's plan as it stood under its own name, before this packet. */
const EARLIER = (() => {
  const sql = readFileSync('db/migrations/0326_result_marks.sql', 'utf8');
  const at = sql.indexOf(
    'CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_counter_plan(',
  );
  return sql.slice(at, sql.indexOf('END $$;', at) + 7);
})();

test(
  'each bill line on a fixed asset account is a journal line of its own',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'asset-lines',
      'bill',
      async (w) => {
        const [tenant, environment] = w.scope as [string, string];
        const role = randomUUID();
        await w.pool.query(
          "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'test-fixed-assets')",
          [tenant, environment, role],
        );
        for (const name of ['configure', 'depreciate', 'dispose'])
          for (const [permission, resource] of [
            [
              `northstar.app:permission.bookkeeping_fixed_asset_${name}`,
              'northstar.app:entity.legal_entity',
            ],
            [`northstar.ledger:permission.assets_${name}`, ASSETS],
          ])
            await w.pool.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [tenant, environment, role, permission, resource],
            );
        await w.pool.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES ($1,$2,gen_random_uuid(),$3,$4)',
          [tenant, environment, w.principal, role],
        );
        const task = async (
          owner: string,
          step: 'accounts' | 'register' | 'run' | 'dispose',
          args: Record<string, string>,
        ) => {
          const done = await w.world.invoke(`bookkeeping_fixed_asset_${step}`, {
            recordId: owner,
            expectedRevision: 1,
            arguments: args,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const company = async () => {
          const owner = await w.company();
          for (const [code, kind] of [
            ['1000', 'cash'],
            ['1590', 'accumulated_depreciation'],
          ])
            await w.pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$5)',
              [
                tenant,
                environment,
                owner,
                code,
                `northstar.ledger:role.${kind}`,
              ],
            );
          await task(owner, 'accounts', {
            accumulatedAccountCode: '1590',
            expenseAccountCode: '6000',
            disposalAccountCode: '6900',
          });
          return owner;
        };
        /** The lines of a paper's entry on fixed asset accounts, in its order. */
        const machines = async (record: string, reason = 'openItem.issue') =>
          (
            await w.pool.query<{
              entry: string;
              line: string;
              side: string;
              amount: string;
              from: string | null;
            }>(
              `SELECT x.entry_number::text AS entry,l.line_number::text AS line,l.side,l.amount::text AS amount,l.qualifier AS "from"
                 FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
                WHERE x.record_id=$1 AND x.reason_code=$2 AND l.role_id=$3 ORDER BY l.line_number`,
              [record, reason, ASSET_ROLE],
            )
          ).rows;
        const bill = async (
          owner: string,
          lines: Parameters<typeof w.document>[3],
          total: string,
        ) => {
          const made = await w.document('fee_note', owner, DAY, lines);
          await made.issue(total);
          return made;
        };
        const putInService = (
          owner: string,
          { entry, line }: { entry: string; line: string },
          inService = DAY,
          lifeMonths = '12',
        ) =>
          task(owner, 'register', {
            description: 'Loader',
            entryNumber: entry,
            lineNumber: line,
            inService,
            lifeMonths,
          });
        /** The earlier plan stands in for the one of today while `work` runs. */
        const asBefore = async <T>(work: () => Promise<T>): Promise<T> => {
          const now = (
            await w.pool.query<{ text: string }>(
              `SELECT pg_get_functiondef('north_star_internal.open_item_post_counter_plan(jsonb,uuid,uuid,jsonb,jsonb)'::regprocedure) AS text`,
            )
          ).rows[0]!.text;
          await w.pool.query(EARLIER);
          try {
            return await work();
          } finally {
            await w.pool.query(now);
          }
        };

        await t.test(
          'two loaders of 14,400.00: two journal lines, each with its bill line',
          async () => {
            const owner = await company();
            const draft = await w.document('fee_note', owner, DAY, [
              LOADER,
              LOADER,
            ]);
            const { rows } = await draft.review();
            await draft.issue('28800');
            assert.deepEqual(
              (await machines(draft.recordId)).map((m) => [
                m.side,
                m.amount,
                m.from,
              ]),
              [...draft.lineIds].sort().map((id) => ['D', '1440000', id]),
              ONE,
            );
            assert.deepEqual(
              rows
                .filter(([, account]) => account === 'fixed asset')
                .map(([, , from, debit]) => [from!.slice(0, 6), debit])
                .sort(),
              [
                ['Line 1', '14400.00'],
                ['Line 2', '14400.00'],
              ],
              'the review does not say which line of the bill',
            );
            assert.deepEqual(await w.books(owner), {
              '1500 -': 2_880_000,
              '2000 -': -2_880_000,
            });
          },
        );

        await t.test(
          'two machines, each with its own start, depreciation and disposal',
          async () => {
            const owner = await company();
            const bought = await bill(owner, [LOADER, LOADER], '28800');
            const [first, second] = await machines(bought.recordId);
            assert.ok(second, ONE);
            await putInService(owner, first!, '2025-01-10', '12');
            await putInService(owner, second, '2025-02-01', '24');
            for (const [month, lines] of [
              ['2025-01', 120_000],
              ['2025-02', 300_000],
            ] as const) {
              const [plan] = await w.trusted<{ plan: { digest: string } }>([
                [
                  "SELECT set_config('north_star.principal_id',$1,true)",
                  [w.principal],
                ],
                [
                  `SELECT platform.fixed_asset_review($1,p.release_id,p.fence,'run',jsonb_build_object('month',$2::text)) AS plan
                     FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($3,$4)`,
                  [owner, month, ...w.scope],
                ],
              ]);
              await task(owner, 'run', { month, digest: plan!.plan.digest });
              assert.equal(
                (await w.books(owner))['6000 -'],
                lines,
                `${month}: not each machine by its own life`,
              );
            }
            await task(owner, 'dispose', {
              assetNumber: '1',
              date: '2025-03-05',
              expectedGain: '-12000',
            });
            // The other one stays, whole, with its one month.
            assert.deepEqual(await w.books(owner), {
              '1500 -': 1_440_000,
              '1590 -': -60_000,
              '2000 -': -2_880_000,
              '6000 -': 300_000,
              '6900 -': 1_200_000,
            });
            const books = await w.books(owner);
            assert.match(
              await w.said(bought.void()),
              /since sold or scrapped/u,
            );
            assert.deepEqual(await w.books(owner), books);
          },
        );

        await t.test(
          'machines beside costs: the costs are added up as before',
          async () => {
            const owner = await company();
            const lines = [
              { amount: '80' },
              LOADER,
              { amount: '20.05' },
              { amount: '300.1', role: 'fixed_asset' },
              { amount: '0', role: 'fixed_asset' },
            ];
            const made = await w.document('fee_note', owner, DAY, lines);
            type Plan = {
              legs: { roleId: string; amount: string }[];
            };
            const now = (await made.preview()) as unknown as Plan;
            const before = (await asBefore(made.preview)) as unknown as Plan;
            const rest = (plan: Plan) =>
              plan.legs.filter((leg) => leg.roleId !== ASSET_ROLE);
            assert.deepEqual(rest(now), rest(before));
            assert.deepEqual(
              before.legs
                .filter((leg) => leg.roleId === ASSET_ROLE)
                .map((leg) => leg.amount),
              ['1470010'],
            );
            await made.issue('14800.15');
            assert.deepEqual(
              (await machines(made.recordId)).map((m) => m.amount).sort(),
              ['1440000', '30010'],
              'not one journal line for each machine that cost something',
            );
            assert.deepEqual(await w.books(owner), {
              '1500 -': 1_470_010,
              '2000 -': -1_480_015,
              '6000 -': 10_005,
            });
          },
        );

        await t.test(
          'a bill without a machine and a credit keep every byte',
          async () => {
            const owner = await company();
            const costs = await w.document('fee_note', owner, DAY, [
              { amount: '80' },
              { amount: '20.05' },
            ]);
            const credit = await w.document('credit_note', owner, DAY, [
              { amount: '5', role: 'expense' },
              { amount: '6', role: 'expense' },
            ]);
            for (const paper of [costs, credit])
              assert.deepEqual(
                await paper.preview(),
                await asBefore(paper.preview),
                'another entry changed',
              );
          },
        );

        await t.test(
          'void: each line has its mirror, and nothing is left',
          async () => {
            const owner = await company();
            const bought = await bill(owner, [LOADER, LOADER], '28800');
            const issued = await machines(bought.recordId);
            assert.equal(issued.length, 2, ONE);
            await putInService(owner, issued[1]!);
            const told = await w.said(bought.void());
            assert.match(
              told,
              /in service \(#1\)\. Withdraw that asset first/u,
            );
            await task(owner, 'register', { withdrawAssetNumber: '1' });
            await bought.void();
            assert.deepEqual(await w.books(owner), {});
            assert.deepEqual(
              (await machines(bought.recordId, 'openItem.void')).map((m) => [
                m.side,
                m.amount,
                m.from,
              ]),
              issued.map((m) => ['C', m.amount, m.from]),
            );
          },
        );

        await t.test(
          'a bill posted before keeps its one line, in service and in its void',
          async () => {
            const owner = await company();
            const bought = await asBefore(() =>
              bill(owner, [LOADER, LOADER], '28800'),
            );
            const [line, more] = await machines(bought.recordId);
            assert.deepEqual(
              [line?.amount, line?.from, more],
              ['2880000', null, undefined],
            );
            await putInService(owner, line!);
            assert.match(await w.said(bought.void()), /\(#1\)/u);
            await task(owner, 'register', { withdrawAssetNumber: '1' });
            await bought.void();
            assert.deepEqual(
              (await machines(bought.recordId, 'openItem.void')).map(
                (m) => m.amount,
              ),
              ['2880000'],
            );
            assert.deepEqual(await w.books(owner), {});
          },
        );

        await t.test(
          'approved before and posted after: nothing posts, it is reviewed again',
          async () => {
            const owner = await company();
            const made = await w.document('fee_note', owner, DAY, [
              LOADER,
              LOADER,
            ]);
            const { postingDigest } = await asBefore(made.preview);
            const told = await w.said(
              w.world.invoke('custom_fee_note_action_issue', {
                recordId: made.recordId,
                expectedRevision: 1,
                arguments: {
                  total: '28800',
                  postingDigest,
                  lineSetDigest: openItemLineSetDigest(
                    made.lineIds.map((recordId) => ({ recordId, revision: 1 })),
                  ),
                },
              }),
            );
            assert.notEqual(
              told,
              'admitted',
              'another entry was posted than the one that was approved',
            );
            assert.match(told, /previewChanged|changed/u);
            assert.deepEqual(await w.books(owner), {});
          },
        );

        await t.test(
          'in another currency each machine is exact in its own cents',
          async () => {
            const owner = await company();
            const made = await w.document('fee_note', owner, DAY, [
              { amount: '10.01', role: 'fixed_asset' },
              { amount: '20.02', role: 'fixed_asset' },
            ]);
            // The draft is in US dollars: the helper writes one currency only.
            const [at] = await w.trusted<{ tbl: string; col: string }>([
              [
                `SELECT s->>'physicalTableName' AS tbl,c->>'physicalName' AS col FROM platform.active_release_pointers p,
                   jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
                     'northstar.compiler:projection-family.storage-target')->'entities') s, jsonb_array_elements(s->'columns') c
                  WHERE (p.tenant_id,p.environment_id)=($1,$2) AND c->>'canonicalFieldId'='northstar.app:field.custom_fee_note_currency'`,
                [...w.scope],
              ],
            ]);
            await w.pool.query(
              `UPDATE north_star_module."${at!.tbl}" SET "${at!.col}"='USD' WHERE record_id=$1`,
              [made.recordId],
            );
            await made.issue('30.03');
            const { rows } = await w.pool.query<{ leg: string }>(
              `SELECT l.currency_code||' '||l.side||' '||l.amount AS leg FROM platform.ledger_entries x
                 JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id) WHERE x.record_id=$1 ORDER BY 1`,
              [made.recordId],
            );
            assert.deepEqual(
              rows.map(({ leg }) => leg),
              ['USD C 3003', 'USD D 1001', 'USD D 2002'],
              'not each machine in its own cents',
            );
            await made.void();
            assert.deepEqual(await w.books(owner), {});
          },
        );

        await t.test(
          'one line for two machines stays one journal line of 28,800.00',
          async () => {
            const owner = await company();
            const bought = await bill(
              owner,
              [{ amount: '28800', role: 'fixed_asset' }],
              '28800',
            );
            assert.deepEqual(
              (await machines(bought.recordId)).map((m) => m.amount),
              ['2880000'],
            );
          },
        );
      },
      true,
    );
  },
);
