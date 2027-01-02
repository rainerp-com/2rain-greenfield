// postgres-suite: postgres-739 (estimate 65 s)
/**
 * ADOPT-1, slice 2, on PostgreSQL: a transaction that plans several entries has
 * written none before, also not inside a savepoint and with the mark of the session
 * cleared; and at commit it is held to exactly the papers it named.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';

import {
  ACT,
  EVE,
  INVOICE,
  NS,
  PAYMENT,
  saidBy,
  USES,
  withOlderPapers,
} from '../helpers/older-papers-world.js';

const POST = `${NS}:operation.bookkeeping_draft_post`;
const ALONE = /ledger\.oneEntryPerTransaction/u;
/** It was refused by this name; what was said instead is told. */
const refusedAs = async (
  doing: Promise<string>,
  name: RegExp,
  otherwise: string,
) => {
  const said = await doing;
  assert.ok(name.test(said), `${otherwise}: ${said}`);
};

test(
  'a plan sees what its own transaction wrote, and is held to what it names',
  { timeout: 600_000 },
  async (t) => {
    await withOlderPapers('adopt-savepoint', async (w) => {
      const party = await w.supplier('Party A');
      const at = await w.company('SAVE');
      const invoice = [
        INVOICE,
        await w.paper(at, INVOICE, party, '100'),
      ] as const;
      await w.begin(at);
      const { fence } = await w.one<{ fence: string }>(
        'SELECT fence FROM platform.active_release_pointers WHERE tenant_id=$1',
        [w.tenantId],
      );
      /** One transaction of the program's own login, signed in as the manager. */
      const asProgram = async (
        work: (client: PoolClient, policy: string) => Promise<unknown>,
      ) => {
        const client = await w.runtimePool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [w.tenantId, w.environmentId, w.manager],
          );
          const { rows } = await client.query<{ epoch: string }>(
            'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
            [w.tenantId, w.environmentId],
          );
          return await work(
            client,
            `northstar.current-policy/${rows[0]!.epoch}`,
          );
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      /** A journal somebody posts inside a savepoint, and the mark of it wiped. */
      const journalInside = async (client: PoolClient, policy: string) => {
        const draft = await w.journal(
          w.today(),
          'Rent',
          [
            ['6000', 'D', '5'],
            ['1010', 'C', '5'],
          ],
          at,
        );
        const ready = await w.world.invoke('bookkeeping_draft_ready', {
          recordId: draft,
          expectedRevision: await w.revision('bookkeeping_draft', draft),
        } as never);
        assert.equal(ready.outcome, 'succeeded', JSON.stringify(ready));
        const [grant, key] = [randomUUID(), randomUUID()];
        const { digest } = (
          await client.query<{ digest: string | null }>(
            `SELECT platform.ledger_manual_review($1,$2,$3,$4)->>'postingDigest' AS digest`,
            [w.releaseId, POST, at, draft],
          )
        ).rows[0]!;
        const input = JSON.stringify({
          recordId: draft,
          expectedRevision: await w.revision('bookkeeping_draft', draft),
          ...(digest && { arguments: { postingDigest: digest } }),
        });
        await w.issuerPool.query(
          `SELECT platform.ledger_attest_approval($1,'northstar.ledger:capability.general_ledger',$2,$3,$4,$4,$5,$6,$7,$8,$9,'UI')`,
          [
            grant,
            w.tenantId,
            w.environmentId,
            w.manager,
            w.releaseId,
            fence,
            POST,
            key,
            input,
          ],
        );
        // What the trust service says of every press before it writes.
        await client.query(
          "SELECT set_config('north_star.creation_action',$1,true),set_config('north_star.request_id',$2,true)",
          [POST, randomUUID()],
        );
        await client.query('SAVEPOINT one');
        await client.query(
          `SELECT platform.ledger_apply_document_post($1,$2,$3,$4,$5,'UI',$6,$7)`,
          [grant, w.releaseId, fence, POST, key, policy, input],
        );
        await client.query('RELEASE SAVEPOINT one');
        await client.query(
          "SELECT set_config('north_star.ledger_entry_written','',true)",
        );
      };

      await t.test(
        'an entry inside a savepoint counts, for all three plans, by the login itself',
        async () => {
          const yes = await w.agree(at, [[invoice]]);
          await refusedAs(
            saidBy(
              asProgram(async (client, policy) => {
                await journalInside(client, policy);
                await client.query(
                  `SELECT platform.open_item_adopt_group($1,1,$2,$3,$4,$5,'UI',$6)`,
                  [yes, w.releaseId, fence, ACT, randomUUID(), policy],
                );
              }),
            ),
            ALONE,
            'older papers came in beside a journal of a savepoint',
          );
          await refusedAs(
            saidBy(
              asProgram(async (client, policy) => {
                await journalInside(client, policy);
                await client.query(
                  "SELECT platform.ledger_plan_entries($1,$2,0,'{}',2,'{}')",
                  [w.releaseId, at],
                );
              }),
            ),
            ALONE,
            'several entries were planned behind a journal of a savepoint',
          );
          // Two that were issued into the books, whose undo takes two entries.
          const issued = [
            await w.paper(at, INVOICE, party, '7', { day: w.today() }),
            await w.paper(at, INVOICE, party, '8', { day: w.today() }),
          ];
          await refusedAs(
            saidBy(
              asProgram(async (client, policy) => {
                await journalInside(client, policy);
                await client.query(
                  "SELECT * FROM platform.ledger_plan_mirrors($1,$2,$3::uuid[],'{}')",
                  [w.releaseId, at, issued],
                );
              }),
            ),
            ALONE,
            'an undo was planned behind a journal of a savepoint',
          );
          // Somebody else's entry that is committed is none of its own.
          await w.enter(at, yes, 1);
          await w.stands(at, 11_500, 'a plan of its own');
        },
      );

      await t.test(
        'a row of another transaction is never its own',
        async () => {
          const { rows } = await w.pool.query<{ mine: boolean }>(
            `SELECT north_star_internal.ledger_wrote_here(x) AS mine
             FROM (SELECT xmin AS x FROM platform.ledger_entry_counters UNION ALL SELECT '2'::xid UNION ALL SELECT '3'::xid) o`,
          );
          assert.deepEqual([...new Set(rows.map(({ mine }) => mine))], [false]);
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            const mine = async () =>
              (
                await client.query<{ mine: boolean }>(
                  'SELECT north_star_internal.ledger_wrote_here(xmin) AS mine FROM platform.ledger_entry_counters WHERE company_id=$1',
                  [at],
                )
              ).rows[0]!.mine;
            await client.query('SAVEPOINT a');
            await client.query('SAVEPOINT b');
            await client.query(
              'UPDATE platform.ledger_entry_counters SET last_number=last_number WHERE company_id=$1',
              [at],
            );
            assert.equal(await mine(), true, 'inside the savepoint');
            await client.query('RELEASE SAVEPOINT b');
            assert.equal(await mine(), true, 'behind the savepoint');
            await client.query('ROLLBACK TO SAVEPOINT a');
            assert.equal(await mine(), false, 'taken back with it');
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        },
      );

      await t.test(
        'a plan is held to the papers it names: none missing, none beside, the sum of them',
        async () => {
          const own = await w.company('HELD');
          const one = [
            INVOICE,
            await w.paper(own, INVOICE, party, '40'),
          ] as const;
          const two = [
            INVOICE,
            await w.paper(own, INVOICE, party, '60'),
          ] as const;
          // Older money that lies on the second paper alone.
          const outside = await w.paper(own, PAYMENT, party, '5');
          await w.use([PAYMENT, outside], [two[1], '5']);
          await w.begin(own);
          /** As the owner of the tables, who alone can write such a plan by hand. */
          const byHand = (
            work: (client: PoolClient) => Promise<unknown>,
          ): Promise<string> =>
            saidBy(
              (async () => {
                const client = await w.pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                    [w.tenantId, w.environmentId, w.manager],
                  );
                  await work(client);
                  await client.query('COMMIT');
                } catch (error) {
                  await client.query('ROLLBACK');
                  throw error;
                } finally {
                  client.release();
                }
              })(),
            );
          const plans = (client: PoolClient, papers: readonly string[]) =>
            client.query(
              'SELECT north_star_internal.ledger_plan_adopts($1,$2::uuid[])',
              [own, papers],
            );
          await refusedAs(
            byHand((client) => plans(client, [one[1]])),
            /openItemAdopt\.entryMissing/u,
            'a paper was named and never came in',
          );
          await refusedAs(
            byHand(async (client) => {
              await plans(client, [one[1]]);
              await client.query(
                `SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL)`,
                [
                  w.releaseId,
                  own,
                  JSON.stringify({ civil: EVE }),
                  JSON.stringify(
                    [
                      ['1100', 'D'],
                      ['3900', 'C'],
                    ].map(([code, side]) => ({
                      accountId: w.accounts.get(`${own} ${code!}`),
                      side,
                      amount: 6000,
                    })),
                  ),
                  JSON.stringify({
                    sourceTypeId: `${NS}:entity.${INVOICE}`,
                    recordId: two[1],
                    sourceHeaderRevision: 1,
                    sourceLineSetVersion: 0,
                    reasonCode: 'openItem.carryIn',
                    operationReceiptId: randomUUID(),
                    entryOrdinal: 1,
                  }),
                ],
              );
            }),
            ALONE,
            'a paper nobody named came in beside the others',
          );
          const yes = await w.agree(own, [[one]]);
          const press = async (client: PoolClient) => {
            const { rows } = await client.query<{ epoch: string }>(
              'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
              [w.tenantId, w.environmentId],
            );
            await client.query(
              `SELECT platform.open_item_adopt_group($1,1,$2,$3,$4,$5,'UI',$6)`,
              [
                yes,
                w.releaseId,
                fence,
                ACT,
                randomUUID(),
                `northstar.current-policy/${rows[0]!.epoch}`,
              ],
            );
          };
          await refusedAs(
            byHand(async (client) => {
              await press(client);
              const table = w.table(`${NS}:entity.${INVOICE}`);
              const column = (local: string) =>
                table.column(`${NS}:field.${INVOICE}_${local}`);
              await client.query('SET LOCAL session_replication_role=replica');
              await client.query(
                `UPDATE ${table.name} SET ${column('balance')}=39 WHERE record_id=$1`,
                [one[1]],
              );
              await client.query('SET LOCAL session_replication_role=origin');
            }),
            /openItemAdopt\.accountDiffers/u,
            'the entries come to something else than the papers',
          );
          // Nobody gets here past the check behind the locks: a use is moved onto the
          // paper by hand, between its entry and the commit.
          await refusedAs(
            byHand(async (client) => {
              await press(client);
              const uses = w.table(`${NS}:entity.${USES[PAYMENT]!}`);
              const [money, paper] = w.ends(USES[PAYMENT]!);
              await client.query('SET LOCAL session_replication_role=replica');
              await client.query(
                `UPDATE ${uses.name} SET ${paper}=$1 WHERE ${money}=$2`,
                [one[1], outside],
              );
              await client.query('SET LOCAL session_replication_role=origin');
            }),
            /openItemAdopt\.usedOutside/u,
            'half a group stood under a plan that names it',
          );
          assert.equal(await w.entriesOf(own), 0, 'something of it stands');
        },
      );
    });
  },
);
