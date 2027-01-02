// postgres-suite: postgres-652 (estimate 105 s)
/**
 * ADOPT-1 on PostgreSQL: one yes for many papers. It is one person's, for one
 * company, one first day, one list and the accounts that were read; the database
 * asks the rights at the yes and again at every press; and it ends.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  ACT,
  BOOKS_RIGHT,
  firstBefore,
  INVOICE,
  issueRight,
  PAYMENT,
  saidBy,
  START,
  withOlderPapers,
  type Paper,
} from '../helpers/older-papers-world.js';

test(
  'one yes brings many papers in, for whom it was given and as long as it holds',
  { timeout: 900_000 },
  async (t) => {
    await withOlderPapers('adopt-yes', async (w) => {
      const party = await w.supplier('Party A');
      const invoice = async (at: string, amount = '10'): Promise<Paper> => [
        INVOICE,
        await w.paper(at, INVOICE, party, amount),
      ];
      const payment = async (at: string, amount = '10'): Promise<Paper> => [
        PAYMENT,
        await w.paper(at, PAYMENT, party, amount),
      ];

      await t.test(
        'who may issue one of two kinds brings in that kind alone',
        async () => {
          const at = await w.company('KINDS');
          const [one, two] = [await invoice(at), await payment(at, '4')];
          await w.begin(at);
          const by = await w.person(at, [BOOKS_RIGHT, issueRight(INVOICE)]);
          assert.match(
            await saidBy(w.agree(at, [[one], [two]], { by })),
            new RegExp(`openItemAdopt\\.paperUnavailable: ${two[1]}`, 'u'),
            'a person said yes to a kind of paper they may not issue',
          );
          await w.enter(at, await w.agree(at, [[one]], { by }), 1, { by });
          await w.stands(at, 1000, 'the kind this person may issue');
          assert.equal(
            (
              await w.one<{ who: string }>(
                `SELECT g.principal_id AS who FROM platform.open_item_carry_ins c JOIN platform.open_item_approval_grants g USING (tenant_id,environment_id,grant_id) WHERE c.record_id=$1`,
                [one[1]],
              )
            ).who,
            by,
          );
        },
      );

      await t.test(
        'without the right to set up the books, or once a right is gone, nothing enters',
        async () => {
          const at = await w.company('RIGHTS');
          const one = await invoice(at);
          await w.begin(at);
          const clerk = await w.person(at, [issueRight(INVOICE)]);
          assert.match(
            await saidBy(w.agree(at, [[one]], { by: clerk })),
            /ledger\.unavailable/u,
            'a person who may not set up the books said yes',
          );
          for (const [permission] of [BOOKS_RIGHT, issueRight(INVOICE)]) {
            const by = await w.person(at, [BOOKS_RIGHT, issueRight(INVOICE)]);
            const yes = await w.agree(at, [[one]], { by });
            await w.pool.query(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
                 FROM platform.current_policy_memberships m WHERE m.role_id=g.role_id AND m.principal_id=$1 AND g.permission_id=$2`,
              [by, permission],
            );
            assert.match(
              await saidBy(w.enter(at, yes, 1, { by })),
              /ledger\.unavailable|openItemAdopt\.paperUnavailable/u,
              'a yes outlived the right it was given by',
            );
          }
          const elsewhere = await w.person(await w.company('RIGHTS2'), [
            BOOKS_RIGHT,
            issueRight(INVOICE),
          ]);
          assert.match(
            await saidBy(w.agree(at, [[one]], { by: elsewhere })),
            /ledger\.unavailable/u,
            'a right in one company opened another',
          );
          assert.equal(await w.entriesOf(at), 0);
        },
      );

      await t.test(
        'a yes is of its person, said by that person, and of nobody else',
        async () => {
          const at = await w.company('PERSON');
          const one = await invoice(at);
          await w.begin(at);
          const by = await w.person(at, [BOOKS_RIGHT, issueRight(INVOICE)]);
          assert.match(
            await saidBy(w.agree(at, [[one]], { by, human: w.manager })),
            /openItemAdopt\.needsAPerson/u,
            'somebody else confirmed a yes that stands for a day',
          );
          const yes = await w.agree(at, [[one]]);
          assert.match(
            await saidBy(w.enter(at, yes, 1, { by })),
            /openItemAdopt\.yesUnavailable/u,
            'a person pressed under the yes of another',
          );
          assert.match(
            await saidBy(w.enter(at, randomUUID())),
            /openItemAdopt\.yesUnavailable/u,
          );
          for (const group of [0, 2, -1])
            assert.match(
              await saidBy(w.enter(at, yes, group)),
              /ledger\.invalidOperation/u,
            );
          await w.enter(at, yes);
          await w.stands(at, 1000, 'its own person');
          const [read] = await w.read([one]);
          const many = (n: number) =>
            Array.from({ length: n }, () => ({
              ...read!,
              record: randomUUID(),
            }));
          assert.match(
            await saidBy(w.agree(at, [[one]], { listed: [many(251)] })),
            /openItemAdopt\.groupSize/u,
          );
          assert.match(
            await saidBy(
              w.agree(at, [[one]], {
                listed: Array.from({ length: 41 }, () => many(250)),
              }),
            ),
            /openItemAdopt\.listSize/u,
          );
        },
      );

      await t.test('a yes cannot be made up', async () => {
        const at = await w.company('MADEUP');
        const one = await invoice(at);
        await w.begin(at);
        const { fence } = await w.one<{ fence: string }>(
          'SELECT fence FROM platform.active_release_pointers WHERE tenant_id=$1',
          [w.tenantId],
        );
        const client = await w.runtimePool.connect();
        try {
          const as = async (sql: string, values: readonly unknown[] = []) => {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [w.tenantId, w.environmentId, w.manager],
            );
            return client.query(sql, [...values]);
          };
          const denied = async (sql: string, values?: readonly unknown[]) => {
            const said = await saidBy(as(sql, values));
            await client.query('ROLLBACK');
            return said;
          };
          const input = {
            recordId: at,
            expectedRevision: 1,
            arguments: {
              booksStart: START,
              accounts: w.accountsFor(at, [[one]]),
              groups: [await w.read([one])],
            },
          };
          assert.match(
            await denied(
              `SELECT platform.open_item_adopt_agree($1,$2,$3,$4,$5,'UI','northstar.current-policy/1',$6)`,
              [
                randomUUID(),
                w.releaseId,
                fence,
                ACT,
                randomUUID(),
                JSON.stringify(input),
              ],
            ),
            /ledger\.approvalRequired/u,
            'a yes nobody confirmed was kept',
          );
          for (const sql of [
            'SELECT * FROM platform.open_item_adopt_yeses',
            'DELETE FROM platform.open_item_adopt_yeses',
            'SELECT north_star_internal.ledger_plan_adopts(gen_random_uuid(), NULL)',
          ])
            assert.match(await denied(sql), /permission denied/u, sql);
          // A real yes, pressed without the receipt every act leaves.
          const yes = await w.agree(at, [[one]]);
          await as('SELECT platform.lock_current_policy_epoch($1,$2)', [
            w.tenantId,
            w.environmentId,
          ]);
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
          assert.match(
            await saidBy(client.query('COMMIT')),
            /openItem\.receiptUnverified/u,
            'a group entered and nobody can say who pressed',
          );
        } finally {
          client.release();
        }
        assert.match(
          await saidBy(
            w.pool.query(
              "UPDATE platform.open_item_adopt_yeses SET ends_at=ends_at+interval '1 day'",
            ),
          ),
          /ledger\.appendOnly/u,
          'a kept yes was made to last longer',
        );
        assert.equal(await w.entriesOf(at), 0);
      });

      await t.test(
        'it ends: after its day, by another first day, another account, another design',
        async () => {
          const at = await w.company('ENDS');
          const one = await invoice(at);
          await w.begin(at);
          /** The kept yes as it would be read later, which nobody may write. */
          const later = async (yes: string, change: string, also?: string) => {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role = 'replica'",
              );
              await client.query(
                `UPDATE platform.open_item_adopt_yeses SET ${change} WHERE yes_id=$1`,
                [yes],
              );
              if (also) await client.query(also, [yes]);
              await client.query('COMMIT');
            } finally {
              client.release();
            }
          };
          const aged = await w.agree(at, [[one]]);
          const { hours } = await w.one<{ hours: number }>(
            'SELECT round(extract(epoch FROM ends_at-given_at)/3600)::int AS hours FROM platform.open_item_adopt_yeses WHERE yes_id=$1',
            [aged],
          );
          assert.equal(hours, 24);
          await later(
            aged,
            "given_at=given_at-interval '24 hours', ends_at=ends_at-interval '24 hours'",
          );
          assert.match(
            await saidBy(w.enter(at, aged)),
            /openItemAdopt\.yesEnded: time/u,
            'a yes of yesterday still let papers in',
          );
          const redesigned = await w.agree(at, [[one]]);
          // The yes and its approval name the same older design (0538 holds them together).
          await later(
            redesigned,
            'release_id=gen_random_uuid()',
            `UPDATE platform.ledger_approval_grants g SET release_id=y.release_id
               FROM platform.open_item_adopt_yeses y WHERE y.yes_id=$1 AND g.grant_id=y.grant_id`,
          );
          assert.match(
            await saidBy(w.enter(at, redesigned)),
            /openItemAdopt\.yesEnded: design/u,
          );
          const moved = await w.agree(at, [[one]]);
          await w.asOwner(
            'SELECT north_star_internal.ledger_set_books_start($1,$2)',
            [at, firstBefore(START)],
          );
          assert.match(
            await saidBy(w.enter(at, moved)),
            /openItemAdopt\.yesEnded: day/u,
            'papers entered on another day than was agreed',
          );
          await w.asOwner(
            'SELECT north_star_internal.ledger_set_books_start($1,$2)',
            [at, START],
          );
          const exchanged = await w.agree(at, [[one]]);
          const old = w.accounts.get(`${at} 3900`)!;
          const next = randomUUID();
          await w.asOwner(
            `SELECT north_star_internal.ledger_put_account($1,$2,'3900','northstar.ledger:role.opening_balance','Opening balances',false),
                    north_star_internal.ledger_put_account($1,$3,'3910','northstar.ledger:role.opening_balance','Other balances',true)`,
            [at, old, next],
          );
          assert.match(
            await saidBy(w.enter(at, exchanged)),
            /openItemAdopt\.yesEnded: accounts/u,
            'papers entered against another account than was read',
          );
          w.accounts.set(`${at} 3900`, next);
          assert.equal(await w.entriesOf(at), 0);
          await w.bring(at, [one]);
          await w.stands(at, 1000, 'a new yes');
        },
      );

      await t.test(
        'many presses, one bad group: the others are in, and each once',
        async () => {
          const at = await w.company('MANY');
          const groups: Paper[][] = [];
          for (const amount of ['11', '12', '13', '14'])
            groups.push([await invoice(at, amount)]);
          await w.begin(at);
          const yes = await w.agree(at, groups);
          await w.enter(at, yes, 1);
          const late = await payment(at, '5').catch(() => null);
          assert.equal(late, null, 'an old day was issued into begun books');
          await w.pool.query(
            `UPDATE ${w.table(`northstar.app:entity.${INVOICE}`).name} SET revision=revision+1 WHERE record_id=$1`,
            [groups[1]![0]![1]],
          );
          assert.match(
            await saidBy(w.enter(at, yes, 2)),
            /openItemAdopt\.paperChanged/u,
            'a paper that changed since the yes entered',
          );
          // ADOPT-4: made void since the yes, without an entry.
          await w.voidIt(groups[3]![0]!);
          assert.match(
            await saidBy(w.enter(at, yes, 4)),
            /openItemAdopt\.paperVoid/u,
            'a paper that is void entered',
          );
          await w.enter(at, yes, 3);
          await w.stands(at, 2400, 'the first and the third');
          assert.match(
            await saidBy(w.enter(at, yes, 1)),
            /openItemAdopt\.alreadyIn/u,
            'a group entered twice',
          );
          await w.stands(at, 2400, 'after the second press');
        },
      );

      await t.test(
        'one group is one transaction, and nothing is booked beside it',
        async () => {
          const at = await w.company('ALONE');
          const groups = [[await invoice(at, '3')], [await invoice(at, '4')]];
          await w.begin(at);
          const yes = await w.agree(at, groups);
          const { fence } = await w.one<{ fence: string }>(
            'SELECT fence FROM platform.active_release_pointers WHERE tenant_id=$1',
            [w.tenantId],
          );
          assert.match(
            await saidBy(
              w.enter(at, yes, 1, {
                then: async (client) => {
                  const { rows } = await client.query<{ epoch: string }>(
                    'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
                    [w.tenantId, w.environmentId],
                  );
                  await client.query(
                    `SELECT platform.open_item_adopt_group($1,2,$2,$3,$4,$5,'UI',$6)`,
                    [
                      yes,
                      w.releaseId,
                      fence,
                      ACT,
                      randomUUID(),
                      `northstar.current-policy/${rows[0]!.epoch}`,
                    ],
                  );
                },
              }),
            ),
            /ledger\.oneEntryPerTransaction/u,
            'a second group rode along',
          );
          assert.equal(await w.entriesOf(at), 0);
        },
      );
    });
  },
);
