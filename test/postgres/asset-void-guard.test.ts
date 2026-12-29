// postgres-suite: postgres-660 (estimate 90 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { bookkeepingFixedAssetActions } from '../../packages/domain/src/bookkeeping/fixed-assets.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

// ASSET-VOID-GUARD-1: what bought an asset is not undone once the asset was sold
// or scrapped. Bills and Tasks go through the gateway as a person confirms them.
const ASSETS = 'northstar.ledger:capability.fixed_assets';
const DAY = '2025-01-10';
const VAN = { amount: '1200', role: 'fixed_asset' } as const;

test(
  'the bill of an asset that was sold or scrapped is not voided',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'asset-void-guard',
      'bill',
      async (w) => {
        const [tenant, environment] = w.scope as [string, string];
        // The owner names the three permissions on a role for this person.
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
        /** The person holds the role in every company, in one, or in none. */
        const seesAssets = async (where: 'everywhere' | 'nowhere' | string) => {
          await w.pool.query(
            'DELETE FROM platform.current_policy_memberships WHERE role_id=$1',
            [role],
          );
          if (where !== 'nowhere')
            await w.pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [
                tenant,
                environment,
                w.principal,
                role,
                where === 'everywhere' ? null : where,
              ],
            );
        };
        const task = async (
          owner: string,
          step: 'accounts' | 'register' | 'dispose',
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
          await seesAssets('everywhere');
          await task(owner, 'accounts', {
            accumulatedAccountCode: '1590',
            expenseAccountCode: '6000',
            disposalAccountCode: '6900',
          });
          return owner;
        };
        const entryOf = async (record: string) =>
          (
            await w.pool.query<{ id: string; number: string }>(
              'SELECT entry_id::text AS id, entry_number::text AS number FROM platform.ledger_entries WHERE record_id=$1 ORDER BY entry_number LIMIT 1',
              [record],
            )
          ).rows[0]!;
        const bill = async (
          owner: string,
          lines: Parameters<typeof w.document>[3],
          total: string,
        ) => {
          const made = await w.document('fee_note', owner, DAY, lines);
          await made.issue(total);
          return { ...made, entry: await entryOf(made.recordId) };
        };
        const putInService = (
          owner: string,
          entry: string,
          line = '1',
          inService = DAY,
        ) =>
          task(owner, 'register', {
            description: 'Van',
            entryNumber: entry,
            lineNumber: line,
            inService,
            lifeMonths: '12',
          });
        const withdraw = (owner: string, number: string) =>
          task(owner, 'register', { withdrawAssetNumber: number });
        const scrap = (owner: string, number: string, loss: string) =>
          task(owner, 'dispose', {
            assetNumber: number,
            date: '2025-01-20',
            expectedGain: loss,
          });
        /** The asset lines of the journal, the van of 1,200.00 first: the machines of
         * one bill stand there in the order of their line IDs (0374), any order. */
        const assetLines = async (entry: string) =>
          (
            await w.pool.query<{ line: string }>(
              `SELECT l.line_number::text AS line FROM platform.ledger_lines l
                WHERE l.entry_id=$1 AND l.role_id='northstar.ledger:role.fixed_asset' AND l.side='D' ORDER BY l.amount=120000 DESC,l.line_number`,
              [entry],
            )
          ).rows.map((row) => row.line);
        const van = async (owner: string) => {
          const bought = await bill(owner, [VAN], '1200');
          const [line] = await assetLines(bought.entry.id);
          return { ...bought, line: line! };
        };

        await t.test(
          'a van of 1,200.00, scrapped: the void is refused and the account stays at 0.00',
          async () => {
            const owner = await company();
            const bought = await van(owner);
            await putInService(owner, bought.entry.number, bought.line);
            await scrap(owner, '1', '-1200');
            const books = { '2000 -': -120_000, '6900 -': 120_000 };
            assert.deepEqual(await w.books(owner), books);
            const told = await w.said(bought.void());
            assert.deepEqual(
              await w.books(owner),
              books,
              'the cost of a scrapped van left the books a second time',
            );
            assert.match(
              told,
              /fixed asset \(#1\), which was since sold or scrapped.*lowered with a supplier credit.*bookkeeper corrects the rest with a journal entry/su,
            );
            assert.doesNotMatch(told, /[Ww]ithdraw|fixedAsset\./u);
          },
        );

        await t.test(
          'sold for 500.00: refused too, and the number only for who may see the register of this company',
          async () => {
            const [owner, other] = [await company(), await company()];
            const bought = await van(owner);
            await putInService(owner, bought.entry.number, bought.line);
            await task(owner, 'dispose', {
              assetNumber: '1',
              date: '2025-01-20',
              proceeds: '500',
              proceedsAccountCode: '1000',
              expectedGain: '-700',
            });
            const books = {
              '1000 -': 50_000,
              '2000 -': -120_000,
              '6900 -': 70_000,
            };
            for (const where of ['nowhere', other]) {
              await seesAssets(where);
              const told = await w.said(bought.void());
              assert.match(
                told,
                /which was since sold/u,
                'the bill of a sold van was voided',
              );
              assert.doesNotMatch(
                told,
                /#\d/u,
                'the number of an asset was told to a person who may not see the register',
              );
            }
            await seesAssets(owner);
            assert.match(await w.said(bought.void()), /\(#1\)/u);
            assert.deepEqual(await w.books(owner), books);
          },
        );

        await t.test(
          'in service the words say to withdraw it first; withdrawn, the void takes all back to the cent',
          async () => {
            const owner = await company();
            const bought = await van(owner);
            await putInService(owner, bought.entry.number, bought.line);
            const told = await w.said(bought.void());
            assert.match(
              told,
              /in service \(#1\)\. Withdraw that asset first/u,
            );
            assert.doesNotMatch(told, /dispose/iu);
            await withdraw(owner, '1');
            await bought.void();
            assert.deepEqual(await w.books(owner), {});
          },
        );

        await t.test(
          'two machines on one bill, one withdrawn and one scrapped: the scrapped one holds the bill',
          async () => {
            const owner = await company();
            const bought = await bill(
              owner,
              [VAN, { amount: '300', role: 'fixed_asset' }, { amount: '80' }],
              '1580',
            );
            const lines = await assetLines(bought.entry.id);
            // One line of the journal for the account, or one for each machine.
            await putInService(owner, bought.entry.number, lines[0]);
            await withdraw(owner, '1');
            await putInService(owner, bought.entry.number, lines[0]);
            const before = await w.books(owner);
            const cost = before['1500 -']!;
            await scrap(
              owner,
              '2',
              `-${String((lines.length === 1 ? cost : 120_000) / 100)}`,
            );
            const books = await w.books(owner);
            const told = await w.said(bought.void());
            assert.match(
              told,
              /\(#2\), which was since sold/u,
              'the bill of a scrapped machine was voided',
            );
            assert.deepEqual(await w.books(owner), books);
          },
        );

        await t.test(
          'a bill without an asset, and a machine never put in service, void as before',
          async () => {
            const owner = await company();
            await (await bill(owner, [{ amount: '80' }], '80')).void();
            await (await van(owner)).void();
            assert.deepEqual(await w.books(owner), {});
          },
        );

        await t.test(
          'put in service while the void waits: the void is refused',
          async () => {
            const owner = await company();
            const bought = await van(owner);
            const account = async (code: string) =>
              (
                await w.pool.query<{ id: string }>(
                  'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
                  [owner, code],
                )
              ).rows[0]!.id;
            const asset = randomUUID();
            const terms = {
              entityId: 'example.office:entity.van',
              recordId: randomUUID(),
              sourceEntryId: bought.entry.id,
              sourceLineNumber: Number(bought.line),
              residual: '0',
              inService: DAY,
              lifeMonths: 12,
              method: 'straightLine',
              accumulatedAccountId: await account('1590'),
              expenseAccountId: await account('6000'),
              disposalAccountId: await account('6900'),
            };
            const clerk: PoolClient = await w.pool.connect();
            let waited = false;
            let told: string;
            try {
              await clerk.query('BEGIN');
              await clerk.query('SET LOCAL ROLE north_star_runtime');
              await clerk.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [tenant, environment, w.principal],
              );
              await clerk.query(
                'SELECT platform.fixed_asset_register($1,$2,$3)',
                [owner, asset, JSON.stringify(terms)],
              );
              const pressed = w.said(bought.void());
              // Before the disposal takes the books, so only the source holds the void.
              for (let i = 0; i < 400 && !waited; i += 1) {
                waited = (
                  await w.pool.query<{ waits: boolean }>(
                    "SELECT EXISTS (SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted) AS waits",
                  )
                ).rows[0]!.waits;
                if (!waited) await new Promise((next) => setTimeout(next, 25));
              }
              await clerk.query('COMMIT');
              told = await pressed;
            } catch (error) {
              await clerk.query('ROLLBACK');
              throw error;
            } finally {
              clerk.release();
            }
            assert.match(
              told,
              /registered as a fixed asset/u,
              'the void went through beside a registration',
            );
            assert.ok(waited, 'the void never waited for the registration');
            assert.deepEqual(await w.books(owner), {
              '1500 -': 120_000,
              '2000 -': -120_000,
            });
          },
        );

        await t.test(
          'a journal entry that waits for its own reversal is not put in service',
          async () => {
            const owner = await company();
            const typed = await w.journal(
              owner,
              [
                ['1500', 'debit', '1200'],
                ['1000', 'credit', '1200'],
              ],
              {},
              { reverse_on: '2025-04-01' },
            );
            await typed.post();
            const { id, number } = await entryOf(typed.recordId);
            const [line] = await assetLines(id);
            const told = await w.said(
              putInService(owner, number, line, '2025-03-01'),
            );
            assert.match(
              told,
              /is to be reversed on 2025-04-01.*without a reversal date/su,
              'a cost that will be reversed was put in service',
            );
            // The review of the Task says it before anything is confirmed.
            const action = bookkeepingFixedAssetActions(
              (kind, name) => `northstar.app:${kind}.${name}`,
            ).find((x) =>
              String(x.actionId).endsWith('_fixed_asset_register'),
            )!;
            const input = (name: string) =>
              `northstar.app:input.bookkeeping_fixed_asset_register_${name}`;
            const review = await w.app.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                w.app.taskInputReview.review(view, action as never, owner, {
                  [input('description')]: 'Van',
                  [input('entry_number')]: number,
                  [input('line_number')]: line!,
                  [input('in_service')]: '2025-03-01',
                  [input('life_months')]: '12',
                }),
            );
            assert.equal(review?.kind, 'refused');
            assert.match(
              JSON.stringify(review),
              /is to be reversed on 2025-04-01.*without a reversal date/u,
            );
            const plain = await w.journal(owner, [
              ['1500', 'debit', '1200'],
              ['1000', 'credit', '1200'],
            ]);
            await plain.post();
            const kept = await entryOf(plain.recordId);
            await putInService(
              owner,
              kept.number,
              (await assetLines(kept.id))[0],
              '2025-03-01',
            );
          },
        );
      },
      true,
    );
  },
);
