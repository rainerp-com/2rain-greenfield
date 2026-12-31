// postgres-suite: postgres-876 (estimate 100 s)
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
/** The months of the bank of one company, in the open transaction. */
const monthsOf = (w: BankMatchWorld, client: PoolClient, c: Books) => ({
  /** Without an amount it takes the lines that stand there already. */
  start: (
    first: string,
    last: string,
    opening: number,
    amount: number,
    typed = true,
  ) =>
    w.step(client, c, 'statement', {
      bankAccountId: c.bank,
      currency: 'CAD',
      periodStart: first,
      periodEnd: last,
      openingBalance: opening,
      closingBalance: opening + amount,
      ...(typed && {
        lines: [{ date: last, amount, description: 'PART' }],
      }),
    }),
  lineOf: async (id: unknown) =>
    (
      await client.query<{ id: string }>(
        'SELECT line_id AS id FROM platform.bank_statement_lines WHERE reconciliation_id=$1',
        [id],
      )
    ).rows[0]!.id,
  finish: async (id: unknown) => {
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
    return { outcome: done.outcome, out: items.map(({ amount }) => amount) };
  },
});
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
            const { start, lineOf, finish } = monthsOf(w, client, c);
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
              /bank\.entryFinished$/u,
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

      await t.test(
        'the bank showed the money first: its month is finished with the later entry out the other way round, and the next one has nothing left of it',
        async () => {
          const c = await w.company();
          const entryId = await w.entry(c, '2026-05-02', 10000);
          const [line] = await w.lines(c, [['2026-04-30', 10000]]);
          await w.flow(async (client) => {
            const { start, finish } = monthsOf(w, client, c);
            assert.equal(
              (
                await w.match(client, c, [
                  { lineId: line!, entryId, lineNumber: 1, amount: '100.00' },
                ])
              ).outcome,
              'admitted',
            );
            const april = await start(
              '2026-04-01',
              '2026-04-30',
              0,
              10000,
              false,
            );
            assert.equal(april.outcome, 'admitted');
            assert.deepEqual(await finish(april.made.reconciliationId), {
              outcome: 'admitted',
              out: [-10000],
            });
            const may = await start(
              '2026-05-01',
              '2026-05-31',
              10000,
              0,
              false,
            );
            assert.equal(may.outcome, 'admitted');
            assert.deepEqual(await finish(may.made.reconciliationId), {
              outcome: 'admitted',
              out: [],
            });
          });
        },
      );

      await t.test(
        'a line that is matched and on no reconciliation is neither replaced nor missing when a later file comes, and does not go another way',
        async () => {
          const c = await w.company();
          const entryId = await w.entry(c, DAY, 50000);
          await w.flow(async (client) => {
            const bring = async (
              lines: readonly Record<string, unknown>[],
              says?: Record<string, unknown>,
            ) => {
              const args = {
                bankAccountId: c.bank,
                currency: 'CAD',
                way: 'file',
                fileName: 'bank.csv',
                fileSha256: 'a'.repeat(64),
                lines,
                ...(says && { says }),
              };
              await client.query(
                "SELECT set_config('north_star.principal_id',$1,true)",
                [w.reconciler],
              );
              const { rows } = await client.query<{
                told: {
                  expectedPlan: string;
                  found: Record<string, { count: number }>;
                };
              }>(
                `SELECT platform.bank_lines_review($1, p.release_id, p.fence, $2) AS told FROM platform.active_release_pointers p`,
                [c.id, JSON.stringify(args)],
              );
              return {
                found: Object.keys(rows[0]!.told.found).sort(),
                ...(await w.step(client, c, 'statement', {
                  ...args,
                  act: 'bringIn',
                  expectedPlan: rows[0]!.told.expectedPlan,
                })),
              };
            };
            const at = (date: string, amount: number, number?: string) => ({
              date,
              amount,
              description: number ? 'PAID' : 'EDGE',
              ...(number && { number }),
            });
            const edges = [at('2026-03-01', 100), at('2026-03-31', 200)];
            const first = await bring([...edges, at(DAY, 50000, 'N1')]);
            assert.equal(first.outcome, 'admitted');
            const lineId = (
              await client.query<{ id: string }>(
                "SELECT line_id AS id FROM platform.bank_lines WHERE company_id=$1 AND bank_number='N1'",
                [c.id],
              )
            ).rows[0]!.id;
            const made = await w.match(client, c, [
              { lineId, entryId, lineNumber: 1, amount: '500.00' },
            ]);
            assert.equal(made.outcome, 'admitted');
            const moved = [...edges, at('2026-03-12', 50000, 'N1')];
            const changed = await bring(moved, { changed: 'changed' });
            assert.deepEqual(changed.found, ['bound', 'here']);
            assert.match(changed.outcome, /bank\.lineBound/u);
            const without = [...edges, at('2026-03-15', 300)];
            const gone = await bring(without, { missing: 'gone' });
            assert.deepEqual(gone.found, ['here', 'new']);
            assert.equal(gone.outcome, 'admitted');
            // Whatever would withdraw it: the table itself refuses.
            await client.query('SAVEPOINT past');
            assert.match(
              await told(
                client.query(
                  "UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(), gone_invocation_id=gen_random_uuid(), gone_at=now() WHERE line_id=$1",
                  [lineId],
                ),
              ),
              /bank\.lineMatched/u,
            );
            await client.query('ROLLBACK TO SAVEPOINT past');
            assert.equal(
              (await w.undo(client, c, made.made.matchSet)).outcome,
              'admitted',
            );
            const after = await bring(moved, {
              changed: 'changed',
              missing: 'stays',
            });
            assert.deepEqual(after.found, ['changed', 'here', 'stays']);
            assert.equal(after.outcome, 'admitted');
          });
        },
      );

      await t.test(
        'a step between own companies that was undone matches nothing on either side, and is not undone while one side is matched',
        async () => {
          const [from, to] = [await w.company(), await w.company()];
          const [line] = await w.lines(from, [[DAY, -4000]]);
          await w.flow(async (client) => {
            const { release } = (
              await client.query<{ release: string }>(
                'SELECT release_id AS release FROM platform.active_release_pointers',
              )
            ).rows[0]!;
            const receipt = randomUUID();
            /** As 0189 writes it: both entries, then the row that names them. */
            const pair = async (ordinal: 1 | 2) => {
              await client.query(
                "SELECT set_config('north_star.ledger_entry_written','',true)",
              );
              const [out, into] = ordinal === 1 ? ['C', 'D'] : ['D', 'C'];
              const side = (books: Books, bank: string, other: string) => [
                { accountId: books.bank, side: bank, amount: 4000 },
                { accountId: books.fees, side: other, amount: 4000 },
              ];
              const { rows } = await client.query<{
                made: Record<string, string>;
              }>(
                "SELECT north_star_internal.ledger_intercompany_write_pair($1,$2,$3,$4,$5,'CAD',$6) AS made",
                [
                  release,
                  receipt,
                  ordinal,
                  ordinal === 1 ? 'intercompany.post' : 'intercompany.reversal',
                  DAY,
                  JSON.stringify({
                    [from.id]: side(from, out!, into!),
                    [to.id]: side(to, into!, out!),
                  }),
                ],
              );
              const ids = [rows[0]!.made[from.id]!, rows[0]!.made[to.id]!];
              const same = [w.tenant, w.environment, receipt, from.id, to.id];
              await (ordinal === 1
                ? client.query(
                    `INSERT INTO platform.ledger_intercompany_transactions (tenant_id,environment_id,transaction_id,request_key,request_digest,principal_id,
                         from_company_id,to_company_id,currency_code,amount,from_entry_id,to_entry_id)
                       VALUES ($1,$2,$3,gen_random_uuid(),repeat('a',64),gen_random_uuid(),$4,$5,'CAD',4000,$6,$7)`,
                    [...same, ...ids],
                  )
                : client.query(
                    `INSERT INTO platform.ledger_intercompany_reversals (tenant_id,environment_id,transaction_id,principal_id,
                         from_company_id,to_company_id,currency_code,from_entry_id,to_entry_id,invocation_id)
                       VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,'CAD',$6,$7,gen_random_uuid())`,
                    [...same, ...ids],
                  ));
              return ids as [string, string];
            };
            const [paid, came] = await pair(1);
            const parts = [
              { lineId: line!, entryId: paid, lineNumber: 1, amount: '-40.00' },
            ];
            const made = await w.match(client, from, parts);
            assert.equal(made.outcome, 'admitted');
            await client.query('SAVEPOINT matched');
            assert.match(await told(pair(2)), /bank\.entryMatched/u);
            await client.query('ROLLBACK TO SAVEPOINT matched');
            assert.equal(
              (await w.undo(client, from, made.made.matchSet)).outcome,
              'admitted',
            );
            const [back, returned] = await pair(2);
            for (const [books, one, other] of [
              [from, paid, back],
              [to, came, returned],
            ] as const) {
              const { rows } = await client.query<{ id: string }>(
                "SELECT north_star_internal.bank_netted($1,'2026-03-31') AS id",
                [books.id],
              );
              assert.deepEqual(
                rows.map(({ id }) => id).sort(),
                [one, other].sort(),
              );
            }
            assert.match(
              (await w.match(client, from, parts)).outcome,
              /bank\.entryReversed/u,
            );
          });
        },
      );

      await t.test(
        'by the older button two lines of one match are taken back in one press; an amount a currency cannot have allows nothing',
        async () => {
          const c = await w.company();
          await w.lines(c, [
            [DAY, 700],
            [DAY, 800],
          ]);
          const entryId = await w.entry(c, DAY, 1500);
          await w.flow(async (client) => {
            const { start } = monthsOf(w, client, c);
            const id = (await start('2026-03-01', '2026-03-31', 0, 1500, false))
              .made.reconciliationId;
            const { rows } = await client.query<{ id: string; amount: string }>(
              'SELECT line_id AS id, amount FROM platform.bank_statement_lines WHERE reconciliation_id=$1',
              [id],
            );
            assert.equal(
              (
                await w.match(
                  client,
                  c,
                  rows.map((one) => ({
                    lineId: one.id,
                    entryId,
                    lineNumber: 1,
                    amount: Number(one.amount),
                  })),
                )
              ).outcome,
              'admitted',
            );
            const at = (
              await client.query<{ revision: string }>(
                'SELECT revision::text AS revision FROM platform.bank_reconciliations WHERE reconciliation_id=$1',
                [id],
              )
            ).rows[0]!;
            const done = await w.step(client, c, 'match', {
              reconciliationId: id,
              reconciliationRevision: Number(at.revision),
              match: [],
              unmatch: [1, 2],
            });
            assert.equal(done.outcome, 'admitted');
            assert.equal(done.made.unmatched, 2);
            assert.equal(await w.left(client, c, entryId), 1500);
            const { rows: most } = await client.query<{ most: string }>(
              `SELECT string_agg(north_star_internal.bank_match_most($1, c)::text, ',' ORDER BY n) AS most
                 FROM (VALUES (1, 'CAD'), (2, 'JPY')) v(n, c)`,
              [JSON.stringify({ difference: { most: '2.50' } })],
            );
            assert.equal(most[0]!.most, '250,-1');
          });
        },
      );

      await t.test(
        'a payment is taken as made with the match only where this very transaction wrote it',
        async () => {
          const [line] = await w.lines(a, [[DAY, 2100]]);
          const older = randomUUID();
          await w.entry(a, DAY, 2100, older);
          const made = (client: PoolClient, recordId: string) =>
            w.match(client, a, [
              { lineId: line!, made: recordId, amount: 2100 },
            ] as never);
          await w.flow(async (client) => {
            assert.match(
              (await made(client, older)).outcome,
              /bank\.entryUnavailable/u,
              'the undo of this match would make somebody else’s payment void',
            );
          });
          await w.flow(async (client) => {
            const recordId = randomUUID();
            const entryId = await w.writeEntry(client, a, DAY, 2100, {
              recordId,
              reasonCode: 'openItem.issue',
            });
            const done = await made(client, recordId);
            assert.equal(done.outcome, 'admitted');
            const { rows } = await client.query<{ kept: unknown }>(
              `SELECT jsonb_build_array(by_itself, payments) AS kept FROM platform.bank_match_proofs WHERE match_set=$1`,
              [done.made.matchSet],
            );
            assert.deepEqual(rows[0]!.kept, [false, [entryId]]);
          });
        },
      );

      await t.test(
        'a journal is taken as made with the match only under a yes that this very transaction used up',
        async () => {
          const [line] = await w.lines(a, [[DAY, 2200]]);
          await w.flow(async (client) => {
            // The shape of a journal of a person: its own record, and the yes it was posted under.
            const recordId = randomUUID();
            const receipt = randomUUID();
            await client.query(
              "SELECT set_config('north_star.ledger_entry_written','',true)",
            );
            const { release } = await w.pointer();
            await client.query(
              `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`,
              [
                release,
                a.id,
                JSON.stringify({ civil: DAY }),
                JSON.stringify([
                  { accountId: a.bank, side: 'D', amount: 2200 },
                  { accountId: a.bank2, side: 'C', amount: 2200 },
                ]),
                JSON.stringify({
                  operationReceiptId: receipt,
                  entryOrdinal: 1,
                  sourceTypeId: 'northstar.app:entity.test_journal',
                  recordId,
                  sourceHeaderRevision: 1,
                }),
              ],
            );
            const made = await w.match(client, a, [
              { lineId: line!, made: recordId, amount: 2200 },
            ] as never);
            assert.match(
              made.outcome,
              /bank\.entryUnavailable/u,
              'the undo of this match would turn back somebody else’s journal',
            );
          });
        },
      );

      await t.test(
        'by itself it books only in an open run of this person, only what the company said, up to its amount',
        async () => {
          const [line] = await w.lines(a, [[DAY, 49750]]);
          const entryId = await w.entry(a, DAY, 50000);
          const robot = await w.robot(a);
          await assert.rejects(
            w.pool.query(
              `INSERT INTO platform.ledger_approval_grants (tenant_id,environment_id,grant_id,capability_id,principal_id,human_id,release_id,fence,operation_id,request_key,input,channel)
                 VALUES ($1,$2,gen_random_uuid(),'northstar.ledger:capability.bank_match',$3,$3,gen_random_uuid(),1,'x',gen_random_uuid(),'{}','UI')`,
              [w.tenant, w.environment, robot],
            ),
            /standing\.notAPerson/u,
          );
          await w.flow(async (client) => {
            const run = await w.run(a);
            const press = (
              sure: string,
              inRun: string | null = run,
              who?: string,
              channel?: string,
            ) =>
              w.step(
                client,
                a,
                'match',
                {
                  act: 'match',
                  parts: [
                    { lineId: line!, entryId, lineNumber: 1, amount: '500.00' },
                  ],
                  proof: { sure, ...(inRun && { run: inRun }) },
                },
                who,
                channel,
              );
            const asks = async (said: object, sure: string, why: string) => {
              await w.rule(client, { ...FEE, ...said });
              assert.match(
                (await press(sure)).outcome,
                /bank\.asksAPerson/u,
                why,
              );
            };
            await asks({}, 'exact', 'the company said nothing of it');
            const itself = { difference: true };
            await asks({ itself }, 'ask', 'it was not sure');
            await asks(
              { itself: {} },
              'exactWithDifference',
              'the company let it book no gap',
            );
            await asks({ itself: {} }, 'exact', 'a difference called exact');
            await asks(
              { itself: { ...itself, upTo: '497.49' } },
              'exactWithDifference',
              'above the amount',
            );
            await w.rule(client, {
              ...FEE,
              itself: { ...itself, upTo: '497.50' },
            });
            for (const [inRun, who, why] of [
              [
                await w.run(a, 'open', randomUUID()),
                undefined,
                'a run of somebody else',
              ],
              [run, robot, 'a robot in the run of a person'],
              [await w.run(a, 'stopped'), undefined, 'a run that was stopped'],
              [await w.run(b), undefined, 'a run in another company'],
              [randomUUID(), undefined, 'a run that is not there'],
            ] as const)
              assert.match(
                (await press('exactWithDifference', inRun, who)).outcome,
                /bank\.asksAPerson/u,
                why,
              );
            assert.match(
              (await press('exactWithDifference', null, undefined, 'AGENT'))
                .outcome,
              /bank\.asksAPerson/u,
              'the assistant that names no run passed as a press',
            );
            const done = await press(
              'exactWithDifference',
              run,
              undefined,
              'AGENT',
            );
            assert.equal(done.outcome, 'admitted');
            const { rows } = await client.query<{ alone: boolean }>(
              'SELECT by_itself AS alone FROM platform.bank_match_proofs WHERE match_set=$1',
              [done.made.matchSet],
            );
            assert.equal(rows[0]!.alone, true);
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
