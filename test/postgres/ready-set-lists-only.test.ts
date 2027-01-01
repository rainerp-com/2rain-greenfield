// postgres-suite: postgres-907 (estimate 150 s)
/**
 * BOOKS-START-1, slice 3: a set of a company's own that has lists and nothing
 * else, over books that somebody began by hand. A list that is still coming in
 * is not put away with its run; an invoice of the company's own holds what the
 * lists brought in; and what somebody else brought in by hand does not.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ReadySet } from '../../packages/canonical-model/src/ready-set.js';
import { COMPANY } from '../agent/agent-world.js';
import { dayByHand, ownInvoice } from '../helpers/ready-set-lists-own.js';
import {
  LISTS_ID,
  pausedJobs,
  saved,
  withLists,
} from '../helpers/ready-set-lists-world.js';

const ONLY_LISTS = {
  setId: LISTS_ID.replace('open_with_lists', 'only_lists'),
  label: 'Lists of the old books',
  about: 'What the old books of a yard hold.',
  status: 'active',
  questions: [],
  steps: [
    {
      stepId: 'balances',
      label: 'Balances',
      act: 'openBooks',
      lists: true,
      answers: [],
    },
  ],
} satisfies ReadySet;
const BALANCES = [
  ['Account', 'Debit', 'Credit'],
  ['1010', '5,000.00', ''],
  ['3000', '', '5,000.00'],
];
const OPENED = { '1010': 500000, '3000': -500000 };

test(
  'a set of lists alone goes back whole or not at all',
  { timeout: 600_000 },
  async (t) =>
    withLists(
      'ready-set-lists-only',
      async (w) => {
        const aspen = await w.party('C-01', 'Aspen');
        const at = w.set(undefined, COMPANY, ONLY_LISTS.setId);
        await dayByHand(w, '2026-01-15');
        for (const [code, kind, label] of [
          ['1010', 'cash', 'Bank'],
          ['1100', 'receivable', 'Customers'],
          ['3000', 'owner_equity', 'Owner'],
          ['3900', 'opening_balance', 'Opening balance equity'],
          ['4000', 'revenue', 'Sales'],
        ] as const)
          await w.put(code, kind, label);
        const begin = async () => {
          await w.give(at, await at.open(), 'balances', BALANCES);
          const review = await at.save(await at.open(), {}, 'review');
          assert.equal(review.status, 200, review.text.slice(0, 2500));
          return review;
        };

        await t.test('a list under way is not put away', async () => {
          const review = await begin();
          const heal = await pausedJobs(w.pool);
          const going = await at.yes(review);
          await heal();
          assert.match(
            going.text,
            /This list waits/u,
            going.text.slice(0, 900),
          );
          const away = await at.press((await at.open()).form('putAway'));
          assert.match(
            away.text,
            /A list of this is still coming in, or going back/u,
            away.text.slice(0, 1500),
          );
          assert.match(away.text, /or an owner of the business does/u);
          // Roll back even a successful insert. A missing database refusal
          // must leave this same run available to the later checks.
          const client = await w.pool.connect();
          let refusal: unknown;
          try {
            await client.query('BEGIN');
            try {
              await client.query(`INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,needs,principal_id)
                SELECT tenant_id,environment_id,run_id,revision+1,'away',answers,needs,principal_id
                  FROM platform.ready_set_versions ORDER BY kept_at DESC LIMIT 1`);
            } catch (error) {
              refusal = error;
            }
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
          const done = await w.toEnd(
            at,
            await at.press((await at.open()).form('goOn')),
          );
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 900),
          );
          assert.deepEqual(await w.net(), OPENED);
          assert.ok(
            refusal instanceof Error,
            'the database accepted putting away a list under way',
          );
          assert.match(refusal.message, /readySet\.listUnderWay/u);
        });

        await t.test('without an entry of its own it goes back', async () => {
          const asked = await at.press((await at.open()).form('reviewBack'));
          assert.equal(asked.status, 200, asked.text.slice(0, 2500));
          const gone = await w.toEnd(at, await at.yesBack(asked));
          assert.match(gone.text, /taken back/iu, gone.text.slice(0, 1500));
          assert.deepEqual(await w.net(), {});
          await w.toEnd(at, await at.yes(await begin()));
          assert.deepEqual(await w.net(), OPENED);
        });

        await t.test('an own invoice holds all of it', async () => {
          await ownInvoice(w, aspen);
          const now = { ...OPENED, '1100': 9999, '4000': -9999 };
          assert.deepEqual(await w.net(), now);
          const asked = await at.press((await at.open()).form('reviewBack'));
          assert.equal(asked.status, 422, asked.text.slice(0, 2500));
          assert.match(
            asked.text,
            /“[^”]*Balances[^”]*”: In the books stands what does not go with this: journal entry \d+ of 2026-01-20\./u,
            asked.text.slice(0, 2500),
          );
          assert.doesNotMatch(asked.text, /Yes, take it back/u);
          assert.deepEqual(await w.net(), now);
        });

        await t.test(
          'told in full only to who may read the books',
          async () => {
            // The run whose list stands, and who brought it in.
            const [{ owner, run }] = (await w.asOwner<{
              owner: string;
              run: string;
            }>(
              "SELECT principal_id AS owner, run_id AS run FROM platform.ready_set_versions WHERE state='agreed' ORDER BY kept_at DESC LIMIT 1",
            )) as [{ owner: string; run: string }];
            const asks = async (person: string, of: string | null) => {
              const client = await w.pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [...w.scope, person],
                );
                await client.query('SET LOCAL ROLE north_star_runtime');
                return (
                  await client.query<{ out: { count: number } | null }>(
                    "SELECT platform.ledger_start_rests($1,'{}',$2) AS out",
                    [COMPANY, of],
                  )
                ).rows[0]!.out;
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            assert.equal((await asks(owner, run))?.count, 1);
            // Somebody with a finished job of their own that is of no set.
            const other = '10000000-0000-4000-8000-00000000dead';
            await w.asOwner(
              `INSERT INTO platform.bulk_jobs(tenant_id,environment_id,job_id,company_id,owner_principal_id,description,contract,together,state,start_key,total,done,began_at,ended_at)
                SELECT tenant_id,environment_id,gen_random_uuid(),company_id,$1,description,contract,together,'done',gen_random_uuid(),1,1,clock_timestamp(),clock_timestamp()
                  FROM platform.bulk_jobs WHERE start_key IS NOT NULL AND undo_of IS NULL LIMIT 1`,
              [other],
            );
            await assert.rejects(asks(other, run), /ledger\.unavailable/u);
            await assert.rejects(asks(other, null), /ledger\.unavailable/u);
            // Who brought a list in and has lost the right to set up the books
            // and to read them is still told why, and no entry.
            await w.without(
              'northstar.ledger:permission.books_configure',
              async () => {
                await assert.rejects(asks(owner, null), /ledger\.unavailable/u);
                assert.equal((await asks(owner, run))?.count, 1);
                await w.without(
                  'northstar.ledger:permission.journal_read',
                  async () =>
                    assert.deepEqual(await asks(owner, run), {
                      why: 'ledger.ownEntry',
                      count: 0,
                      entries: [],
                    }),
                );
              },
            );
          },
        );
      },
      undefined,
      [saved(ONLY_LISTS)],
    ),
);
