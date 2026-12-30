// postgres-suite: postgres-365 (estimate 40 s)
/**
 * BANK-MATCH-1, slice 1: a match is a set of parts. Asked of the database: what adds up,
 * the wall for a line and for an entry with two people at once, a difference with its one
 * entry, the undo of the whole, and an entry that was undone or is matched.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';

import {
  withBankMatchWorld,
  type BankMatchWorld,
  type Books,
} from '../helpers/bank-match-world.js';

const DAY = '2026-03-10';
const FEE = {
  account: null,
  before: 5,
  after: 5,
  difference: { most: '2.50', account: '6100' },
};

/** A match written straight into the store, past every function. */
const raw = (
  w: BankMatchWorld,
  client: PoolClient,
  books: Books,
  line: string,
  entry: string,
  amount: number,
) =>
  client.query(
    `WITH made AS (INSERT INTO platform.bank_match_sets (tenant_id,environment_id,company_id,match_set,account_id,currency_code,principal_id,invocation_id)
         VALUES ($1,$2,$3,gen_random_uuid(),$4,'CAD',gen_random_uuid(),gen_random_uuid()) RETURNING match_set)
     INSERT INTO platform.bank_reconciliation_matches (tenant_id,environment_id,company_id,match_set,line_id,entry_id,entry_line,amount,invocation_id)
       SELECT $1,$2,$3,match_set,$5,$6,1,$7,gen_random_uuid() FROM made`,
    [w.tenant, w.environment, books.id, books.bank, line, entry, amount],
  );
const told = (pending: Promise<unknown>) =>
  pending.then(
    () => 'admitted',
    (error: unknown) => (error as Error).message,
  );

test(
  'a match of the bank is a set of parts',
  { timeout: 600_000 },
  async (t) => {
    await withBankMatchWorld('bank-match', async (w) => {
      const a = await w.company();
      const b = await w.company();

      await t.test(
        '1,043.00 is matched with 500.00, 300.00 and 243.00, and undone at once',
        async () => {
          const [line] = await w.lines(a, [[DAY, 104300]]);
          const sizes = [50000, 30000, 24300];
          const entries: string[] = [];
          for (const size of sizes) entries.push(await w.entry(a, DAY, size));
          await w.flow(async (client) => {
            const parts = entries.map((entryId, i) => ({
              lineId: line!,
              entryId,
              lineNumber: 1,
              amount: sizes[i]!,
            }));
            const short = await w.match(client, a, parts.slice(0, 2));
            assert.match(
              short.outcome,
              /bank\.partsDoNotAddUp: 243\.00 0\.00/u,
            );
            const done = await w.match(client, a, parts);
            assert.equal(done.outcome, 'admitted');
            for (const entryId of entries)
              assert.equal(await w.left(client, a, entryId), 0);
            assert.match(
              (await w.match(client, a, parts)).outcome,
              /bank\.lineTaken/u,
            );
            assert.equal(
              (await w.undo(client, a, done.made.matchSet)).outcome,
              'admitted',
            );
            for (const [i, entryId] of entries.entries())
              assert.equal(await w.left(client, a, entryId), sizes[i]);
            assert.match(
              (await w.undo(client, a, done.made.matchSet)).outcome,
              /bank\.matchUndone/u,
            );
            assert.equal((await w.match(client, a, parts)).outcome, 'admitted');
          });
        },
      );

      await t.test(
        'one entry comes in two lines, and never for more than it is',
        async () => {
          const [first, second, third] = await w.lines(a, [
            [DAY, 20000],
            [DAY, 30000],
            [DAY, 100],
          ]);
          const entryId = await w.entry(a, DAY, 50000);
          const part = (lineId: string, amount: string) => [
            { lineId, entryId, lineNumber: 1, amount },
          ];
          await w.flow(async (client) => {
            assert.equal(
              (await w.match(client, a, part(first!, '200.00'))).outcome,
              'admitted',
            );
            assert.equal(await w.left(client, a, entryId), 30000);
            assert.equal(
              (await w.match(client, a, part(second!, '300.00'))).outcome,
              'admitted',
            );
            assert.match(
              (await w.match(client, a, part(third!, '1.00'))).outcome,
              /bank\.entryAlreadyMatched/u,
            );
          });
          await w.flow(async (client) => {
            await w.match(client, a, part(second!, '300.00'));
            const [big] = await w.lines(a, [[DAY, 25000]]);
            assert.match(
              (await w.match(client, a, part(big!, '250.00'))).outcome,
              /bank\.entryLeft: \d+ 200\.00 250\.00/u,
            );
          });
        },
      );

      await t.test(
        'a difference is one entry with the match, on the account the company named',
        async () => {
          const [line] = await w.lines(a, [[DAY, 49750]]);
          const entryId = await w.entry(a, DAY, 50000);
          const parts = [
            { lineId: line!, entryId, lineNumber: 1, amount: '500.00' },
          ];
          await w.flow(async (client) => {
            assert.match(
              (await w.match(client, a, parts)).outcome,
              /bank\.partsDoNotAddUp: 2\.50 0\.00/u,
            );
            await w.rule(client, {
              ...FEE,
              difference: { ...FEE.difference, most: '2.49' },
            });
            assert.match(
              (await w.match(client, a, parts)).outcome,
              /bank\.partsDoNotAddUp: 2\.50 2\.49/u,
            );
            for (const account of ['1200', '1010', '9999']) {
              await w.rule(client, {
                ...FEE,
                difference: { most: '2.50', account },
              });
              assert.match(
                (await w.match(client, a, parts)).outcome,
                new RegExp(`bank\\.differenceAccount: ${account}`, 'u'),
              );
            }
            await w.rule(client, FEE);
            const done = await w.match(client, a, parts);
            assert.equal(done.outcome, 'admitted');
            assert.equal(done.made.difference, -250);
            assert.deepEqual(await w.written(client, done.made.entryId), [
              { line: '1000 C 250', day: DAY },
              { line: '6100 D 250', day: DAY },
            ]);
            assert.equal(await w.left(client, a, entryId), 0);
            const undone = await w.undo(client, a, done.made.matchSet);
            assert.equal(undone.outcome, 'admitted');
            const today = (
              await client.query<{ day: string }>(
                'SELECT north_star_internal.ledger_business_day($1, now())::text AS day',
                [a.id],
              )
            ).rows[0]!.day;
            assert.deepEqual(await w.written(client, undone.made.entryId), [
              { line: '1000 D 250', day: today },
              { line: '6100 C 250', day: today },
            ]);
            assert.equal(await w.left(client, a, entryId), 50000);
          });
          // More came than was owed: the other side.
          const [more] = await w.lines(a, [[DAY, 50100]]);
          await w.flow(async (client) => {
            await w.rule(client, FEE);
            const done = await w.match(client, a, [
              { ...parts[0]!, lineId: more! },
            ]);
            assert.deepEqual(
              (await w.written(client, done.made.entryId)).map(
                ({ line: one }) => one,
              ),
              ['1000 D 100', '6100 C 100'],
            );
          });
        },
      );

      await t.test(
        'an entry for a difference without its match does not stay',
        async () => {
          const alone = w.flow(async (client) => {
            const { release } = (
              await client.query<{ release: string }>(
                'SELECT release_id AS release FROM platform.active_release_pointers',
              )
            ).rows[0]!;
            await client.query(
              'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)',
              [
                release,
                a.id,
                'manual',
                JSON.stringify({ civil: DAY }),
                'CAD',
                JSON.stringify([
                  { accountId: a.bank, side: 'C', amount: 250 },
                  { accountId: a.fees, side: 'D', amount: 250 },
                ]),
                JSON.stringify({
                  operationReceiptId: randomUUID(),
                  entryOrdinal: 1,
                  reasonCode: 'bank.difference',
                }),
              ],
            );
          }, 'COMMIT');
          assert.match(await told(alone), /bank\.differenceWithoutMatch/u);
        },
      );

      await t.test(
        'a match that does not tell its line whole does not stay',
        async () => {
          const [line] = await w.lines(a, [[DAY, 700]]);
          const entryId = await w.entry(a, DAY, 700);
          assert.match(
            await told(
              w.flow(
                (client) => raw(w, client, a, line!, entryId, 600),
                'COMMIT',
              ),
            ),
            /bank\.matchNotWhole/u,
          );
        },
      );

      await t.test(
        'two people at once: one line and one entry are matched once',
        async () => {
          const [one, two] = await w.lines(a, [
            [DAY, 900],
            [DAY, 900],
          ]);
          const [first, second] = [
            await w.entry(a, DAY, 900),
            await w.entry(a, DAY, 900),
          ];
          const race = async (
            left: [string, string],
            right: [string, string],
          ) => {
            let go = () => {};
            const written = new Promise<void>((resolve) => (go = resolve));
            const winner = w.flow(async (client) => {
              await raw(w, client, a, ...left, 900);
              go();
              // The other one waits on the kept total before this one commits.
              for (let i = 0; i < 200; i += 1) {
                const { rows } = await w.pool.query(
                  "SELECT FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%bank_match_sets%'",
                );
                if (rows.length > 0) return;
                await new Promise((resolve) => setTimeout(resolve, 25));
              }
              assert.fail('the second one did not wait');
            }, 'COMMIT');
            await written;
            const loser = await told(
              w.flow((client) => raw(w, client, a, ...right, 900), 'COMMIT'),
            );
            await winner;
            return loser;
          };
          assert.match(
            await race([one!, first], [one!, second]),
            /bank_line_totals_wall/u,
          );
          assert.match(
            await race(
              [two!, second],
              [(await w.lines(a, [[DAY, 900]]))[0]!, second],
            ),
            /bank_entry_totals_wall/u,
          );
        },
      );

      await t.test(
        'nothing of another company, another account or a line that went is matched',
        async () => {
          const [line] = await w.lines(a, [[DAY, 1100]]);
          const [other] = await w.lines(b, [[DAY, 1100]]);
          const [mine, theirs] = [
            await w.entry(a, DAY, 1100),
            await w.entry(b, DAY, 1100),
          ];
          const part = (lineId: string, entryId: string) => [
            { lineId, entryId, lineNumber: 1, amount: '11.00' },
          ];
          await w.flow(async (client) => {
            assert.match(
              (await w.match(client, a, part(line!, theirs))).outcome,
              /bank\.entryUnavailable/u,
            );
            assert.match(
              (await w.match(client, a, part(other!, mine))).outcome,
              /bank\.lineUnavailable/u,
            );
            const made = await w.match(client, b, part(other!, theirs));
            assert.equal(made.outcome, 'admitted');
            assert.match(
              (await w.undo(client, a, made.made.matchSet)).outcome,
              /bank\.matchUnavailable/u,
            );
            assert.match(
              (await w.match(client, a, part(line!, mine), randomUUID()))
                .outcome,
              /ledger\.unavailable/u,
            );
          });
          assert.match(
            await told(
              w.flow((client) => raw(w, client, a, line!, theirs, 1100)),
            ),
            /bank\.partCrosses/u,
          );
          assert.match(
            await told(
              w.flow((client) => raw(w, client, a, other!, mine, 1100)),
            ),
            /bank\.partCrosses/u,
          );
        },
      );

      await t.test(
        'a payment that was undone is no candidate, and a matched one is not undone',
        async () => {
          const recordId = randomUUID();
          const entryId = await w.entry(a, DAY, 1300, recordId);
          const [line, back] = await w.lines(a, [
            [DAY, 1300],
            [DAY, -1300],
          ]);
          const paper = {
            recordId,
            reasonCode: 'openItem.void',
            sourceHeaderRevision: 2,
          };
          const part = (lineId: string, entry: string, amount: number) => ({
            lineId,
            entryId: entry,
            lineNumber: 1,
            amount,
          });
          await w.flow(async (client) => {
            const made = await w.match(client, a, [part(line!, entryId, 1300)]);
            await client.query('SAVEPOINT matched');
            assert.match(
              await told(w.writeEntry(client, a, DAY, 0, paper, entryId)),
              /bank\.entryMatched/u,
            );
            await client.query('ROLLBACK TO SAVEPOINT matched');
            assert.equal(
              (await w.undo(client, a, made.made.matchSet)).outcome,
              'admitted',
            );
            const undo = await w.writeEntry(client, a, DAY, 0, paper, entryId);
            assert.match(
              (await w.match(client, a, [part(line!, entryId, 1300)])).outcome,
              /bank\.entryReversed/u,
            );
            // The bank shows the money and its return: both together.
            assert.equal(
              (
                await w.match(client, a, [
                  part(line!, entryId, 1300),
                  part(back!, undo, -1300),
                ])
              ).outcome,
              'admitted',
            );
          });
        },
      );

      await t.test('what is kept is changed by the parts alone', async () => {
        await w.flow(async (client) => {
          for (const sql of [
            'UPDATE platform.bank_line_totals SET matched = 0',
            'DELETE FROM platform.bank_entry_totals',
            'UPDATE platform.bank_match_sets SET difference = 1',
            'DELETE FROM platform.bank_match_sets',
          ]) {
            await client.query('SAVEPOINT one');
            assert.match(
              await told(client.query(sql)),
              /bank\.appendOnly/u,
              sql,
            );
            await client.query('ROLLBACK TO SAVEPOINT one');
          }
        });
      });

      await t.test(
        'a month is finished with what is left of an entry still out, and the next month brings the rest',
        async () => {
          const c = await w.company();
          const entryId = await w.entry(c, DAY, 50000);
          await w.flow(async (client) => {
            const start = (
              first: string,
              last: string,
              opening: number,
              amount: number,
            ) =>
              w.step(client, c, 'statement', {
                bankAccountId: c.bank,
                currency: 'CAD',
                periodStart: first,
                periodEnd: last,
                openingBalance: opening,
                closingBalance: opening + amount,
                lines: [{ date: last, amount, description: 'PART' }],
              });
            const lineOf = async (id: unknown) =>
              (
                await client.query<{ id: string }>(
                  'SELECT line_id AS id FROM platform.bank_statement_lines WHERE reconciliation_id=$1',
                  [id],
                )
              ).rows[0]!.id;
            const finish = async (id: unknown) => {
              const { rows } = await client.query<{
                items: { amount: number }[];
                token: string;
                revision: string;
              }>(
                `SELECT i.items, north_star_internal.bank_review_token(r, i.items) AS token, r.revision::text AS revision
                 FROM platform.bank_reconciliations r CROSS JOIN LATERAL (SELECT north_star_internal.bank_outstanding(r, '[]') AS items) i
                WHERE r.reconciliation_id=$1`,
                [id],
              );
              const { items, token, revision } = rows[0]!;
              const done = await w.step(client, c, 'complete', {
                reconciliationId: id,
                reconciliationRevision: Number(revision),
                expectedOutstandingCount: items.length,
                expectedOutstandingTotal: items.reduce(
                  (all, { amount }) => all + amount,
                  0,
                ),
                expectedReview: token,
              });
              return {
                outcome: done.outcome,
                out: items.map(({ amount }) => amount),
              };
            };
            const tie = async (id: unknown, amount: number) =>
              w.match(client, c, [
                { lineId: await lineOf(id), entryId, lineNumber: 1, amount },
              ]);
            const march = (await start('2026-03-01', '2026-03-31', 0, 20000))
              .made.reconciliationId;
            assert.equal((await tie(march, 20000)).outcome, 'admitted');
            assert.deepEqual(await finish(march), {
              outcome: 'admitted',
              out: [30000],
            });
            const { rows } = await client.query<{ id: string }>(
              'SELECT match_set AS id FROM platform.bank_match_sets WHERE company_id=$1',
              [c.id],
            );
            assert.match(
              (await w.undo(client, c, rows[0]!.id)).outcome,
              /bank\.reconciliationLocked/u,
            );
            const april = (
              await start('2026-04-01', '2026-04-30', 20000, 30000)
            ).made.reconciliationId;
            assert.equal((await tie(april, 30000)).outcome, 'admitted');
            assert.deepEqual(await finish(april), {
              outcome: 'admitted',
              out: [],
            });
          });
        },
      );

      await t.test(
        'a reconciliation with a difference in the books is not discarded; without one its matches go',
        async () => {
          const c = await w.company();
          const entryId = await w.entry(c, DAY, 50000);
          await w.flow(async (client) => {
            await w.rule(client, FEE);
            const id = (
              await w.step(client, c, 'statement', {
                bankAccountId: c.bank,
                currency: 'CAD',
                periodStart: '2026-03-01',
                periodEnd: '2026-03-31',
                openingBalance: 0,
                closingBalance: 49750,
                lines: [{ date: DAY, amount: 49750, description: 'LESS' }],
              })
            ).made.reconciliationId;
            const { rows } = await client.query<{ id: string }>(
              'SELECT line_id AS id FROM platform.bank_statement_lines WHERE reconciliation_id=$1',
              [id],
            );
            const made = await w.match(client, c, [
              { lineId: rows[0]!.id, entryId, lineNumber: 1, amount: '500.00' },
            ]);
            assert.equal(made.outcome, 'admitted');
            const discard = async () => {
              const { rows: at } = await client.query<{ revision: string }>(
                'SELECT revision::text AS revision FROM platform.bank_reconciliations WHERE reconciliation_id=$1',
                [id],
              );
              return w.step(client, c, 'discard', {
                reconciliationId: id,
                reconciliationRevision: Number(at[0]!.revision),
                reason: 'Wrong one',
              });
            };
            assert.match(
              (await discard()).outcome,
              /bank\.postedLinesBound: 1/u,
            );
            assert.equal(
              (await w.undo(client, c, made.made.matchSet)).outcome,
              'admitted',
            );
            assert.equal((await discard()).outcome, 'admitted');
            assert.equal(await w.left(client, c, entryId), 50000);
          });
        },
      );

      await t.test(
        'a payment undone after its month was finished is what the next month shows as out',
        async () => {
          const c = await w.company();
          const recordId = randomUUID();
          const entryId = await w.entry(c, DAY, 1300, recordId);
          await w.flow(async (client) => {
            const id = (
              await w.step(client, c, 'statement', {
                bankAccountId: c.bank,
                currency: 'CAD',
                periodStart: '2026-03-01',
                periodEnd: '2026-03-31',
                openingBalance: 0,
                closingBalance: 1300,
                lines: [{ date: DAY, amount: 1300, description: 'CAME' }],
              })
            ).made.reconciliationId;
            const { rows } = await client.query<{ id: string }>(
              'SELECT line_id AS id FROM platform.bank_statement_lines WHERE reconciliation_id=$1',
              [id],
            );
            assert.equal(
              (
                await w.match(client, c, [
                  {
                    lineId: rows[0]!.id,
                    entryId,
                    lineNumber: 1,
                    amount: '13.00',
                  },
                ])
              ).outcome,
              'admitted',
            );
            // Finished as it stands: what finishing itself asks is tested above.
            await client.query(
              "UPDATE platform.bank_reconciliations SET state='completed', completed_at=clock_timestamp(), revision=revision+1 WHERE reconciliation_id=$1",
              [id],
            );
            await client.query('SAVEPOINT finished');
            const paper = {
              recordId,
              reasonCode: 'openItem.void',
              sourceHeaderRevision: 2,
            };
            assert.match(
              await told(
                w.writeEntry(client, c, '2026-03-31', 0, paper, entryId),
              ),
              /bank\.entryMatched/u,
            );
            await client.query('ROLLBACK TO SAVEPOINT finished');
            await w.writeEntry(client, c, '2026-04-02', 0, paper, entryId);
            const next = (
              await w.step(client, c, 'statement', {
                bankAccountId: c.bank,
                currency: 'CAD',
                periodStart: '2026-04-01',
                periodEnd: '2026-04-30',
                openingBalance: 1300,
                closingBalance: 1300,
                lines: [],
              })
            ).made.reconciliationId;
            const { rows: out } = await client.query<{ amount: string }>(
              "SELECT i->>'amount' AS amount FROM platform.bank_reconciliations r, jsonb_array_elements(north_star_internal.bank_outstanding(r, '[]')) i WHERE r.reconciliation_id=$1",
              [next],
            );
            assert.deepEqual(
              out.map(({ amount }) => amount),
              ['-1300'],
              'the opposite of a matched payment is not out',
            );
          });
        },
      );

      // Last: it changes the release for all.
      await t.test(
        'what a company says in Customize is what counts at the match, and no longer once it is taken off',
        async () => {
          const entryId = await w.entry(b, DAY, 50000);
          const [line] = await w.lines(b, [[DAY, 49750]]);
          const parts = [
            { lineId: line!, entryId, lineNumber: 1, amount: '500.00' },
          ];
          const pressed = () => w.flow((client) => w.match(client, b, parts));
          assert.match(
            (await pressed()).outcome,
            /bank\.partsDoNotAddUp: 2\.50 0\.00/u,
          );
          await w.say({
            kind: 'declareMatching',
            days: '5',
            most: '2.50',
            differenceAccount: '6100',
          });
          const done = await pressed();
          assert.equal(done.outcome, 'admitted');
          assert.equal(done.made.difference, -250);
          // Account 1000 says something of its own, and that alone counts there.
          await w.say({ kind: 'declareMatching', account: '1000', days: '0' });
          assert.match(
            (await pressed()).outcome,
            /bank\.partsDoNotAddUp: 2\.50 0\.00/u,
          );
          const late = await w.entry(b, '2026-03-11', 100);
          const [cent] = await w.lines(b, [[DAY, 100]]);
          const next = [
            { lineId: cent!, entryId: late, lineNumber: 1, amount: '1.00' },
          ];
          assert.match(
            (await w.flow((client) => w.match(client, b, next))).outcome,
            /bank\.entryAfterPeriod/u,
          );
          await w.say({ kind: 'declareMatching', account: '1000' });
          await w.say({ kind: 'declareMatching' });
          assert.match(
            (await pressed()).outcome,
            /bank\.partsDoNotAddUp: 2\.50 0\.00/u,
          );
          assert.equal(
            (await w.flow((client) => w.match(client, b, next))).outcome,
            'admitted',
          );
        },
      );
    });
  },
);
