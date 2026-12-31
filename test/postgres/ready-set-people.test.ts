// postgres-suite: postgres-612 (estimate 60 s)
/**
 * BOOKS-START-1 on PostgreSQL: who sees, fills in, agrees to and goes on with a
 * ready-made set, and the walls of the database behind the page.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { berthType, YARD, YARD_ID } from '../helpers/ready-set-design.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

const PUT = 'northstar.app:permission.bookkeeping_account_put';
const START = 'northstar.app:permission.bookkeeping_books_start_set';
const TYPED = {
  day: '2026-01-01',
  'accounts.0.code': '1010',
  'accounts.0.name': 'Bank',
  'accounts.1.code': '1020',
  'accounts.1.name': 'Savings',
};

test(
  'only who holds every right reads and agrees, each by an own yes',
  { timeout: 300_000 },
  async (t) => {
    await withMonthlyBooks(
      'ready-set-people',
      [berthType, { kind: 'declareReadySet', show: true, set: YARD }],
      async (w) => {
        const s = await readySetWorld(w);
        const mine = s.at(YARD_ID);
        const theirs = s.at(YARD_ID, NEW_YARD, 'buyer');
        const review = await mine.save(await mine.open(), TYPED, 'review');
        assert.equal(review.status, 200, review.text.slice(0, 700));

        async function right(permission: string) {
          const { rows } = await w.pool.query<{ r: string }>(
            'SELECT DISTINCT resource_id AS r FROM platform.current_policy_permission_grants WHERE permission_id=$1',
            [permission],
          );
          assert.equal(rows.length, 1);
          return rows[0]!.r;
        }
        const principal = await w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          (view) =>
            Promise.resolve(
              trustedContextForRequestRuntimeView(view).principalId,
            ),
        );
        const needs = JSON.stringify([
          { p: PUT, r: (await right(PUT))! },
          { p: START, r: (await right(START))! },
        ]);
        const as = async (person: string, sql: string, values: unknown[]) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                        set_config('north_star.principal_id',$3,true)`,
              [w.tenantId, w.environmentId, person],
            );
            await client.query('SET LOCAL ROLE north_star_runtime');
            return (await client.query<{ out: unknown }>(sql, values)).rows[0]
              ?.out;
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        const readBy = (person: string) =>
          as(person, 'SELECT platform.ready_set_read($1,$2,$3::jsonb) AS out', [
            NEW_YARD,
            YARD_ID,
            needs,
          ]);

        await t.test(
          'who lacks a right learns which, and no answer',
          async () => {
            await s.holds('buyer', null, [PUT]);
            for (const page of [
              await theirs.open(),
              await theirs.press({ ...review.form('yes'), setThen: 'yes' }),
              await theirs.press({ setStage: 'goOn', setRevision: '1' }),
            ]) {
              assert.equal(page.status, 403, page.text.slice(0, 400));
              assert.match(
                page.text,
                /also need the right to “Add or change an account \(put account\)”/u,
              );
              assert.match(page.text, /Somebody began it/u);
              assert.doesNotMatch(page.html, /1010|Savings|2026-01-01/u);
            }
            assert.match(
              (await s.today(NEW_YARD, 'buyer')).text,
              /also need the right to “Add or change an account \(put account\)”/u,
            );
            // The database says no more than that by itself, whoever calls it.
            assert.deepEqual(await readBy(principal), {
              missing: [PUT],
              begun: true,
              passed: false,
            });
            await assert.rejects(
              as(
                principal,
                'SELECT platform.ready_set_keep($1,$2,$3::jsonb,1,$4::jsonb) AS out',
                [NEW_YARD, YARD_ID, needs, '{}'],
              ),
              /readySet\.notAllowed/u,
            );
            // They can send it away all the same, for themselves alone.
            const sent = await theirs.press({
              setStage: 'notForMe',
              setRevision: '0',
            });
            assert.doesNotMatch(sent.text, /berth yard/u);
            assert.doesNotMatch(
              (await s.today(NEW_YARD, 'buyer')).text,
              /berth yard/u,
            );
            assert.match((await s.today()).text, /begun and is not done yet/u);
          },
        );

        await t.test('who holds none learns nothing', async () => {
          await s.holds('buyer', null, [PUT, START]);
          await assert.rejects(
            as(
              principal,
              'SELECT platform.ready_set_keep($1,$2,$3::jsonb,0,NULL) AS out',
              [COMPANY, YARD_ID, needs],
            ),
            /readySet\.notAllowed/u,
          );
          assert.equal((await theirs.open()).status, 404);
          assert.equal(await readBy(principal), null);
          assert.doesNotMatch(
            (await s.today(NEW_YARD, 'buyer')).text,
            /berth yard|Ready-made sets/u,
          );
          // Nor who holds them in another company alone.
          await s.holds('buyer', COMPANY);
          const page = await theirs.open();
          assert.doesNotMatch(page.html, /1010|Savings/u);
          assert.notEqual(page.status, 200);
          assert.deepEqual(await s.accounts(), []);
        });

        await t.test(
          'a second person gives an own yes to what is left',
          async () => {
            await s.holds('buyer', null);
            const back = await s.cutAt('1020');
            assert.match((await mine.yes(review)).text, /not known yet/u);
            const seen = await theirs.open();
            assert.match(seen.text, /gave the yes to this/u);
            assert.throws(() => seen.form('goOn'), /no form for goOn/u);
            const pressed = await theirs.press(
              (await mine.open()).form('goOn'),
            );
            assert.match(pressed.text, /Somebody else gave the yes/u);
            assert.deepEqual(await s.accounts(), ['1010 Bank']);
            await back();
            const read = await theirs.press({
              ...(await theirs.press(seen.form('edit'))).form('review'),
              'ask:accounts.1.name': 'Reserve',
            });
            assert.equal(read.status, 200, read.text.slice(0, 700));
            const done = await theirs.yes(read);
            assert.match(
              done.text,
              /All of it is done/u,
              done.text.slice(0, 700),
            );
            assert.deepEqual(await s.accounts(), ['1010 Bank', '1020 Reserve']);
            const by = await w.asOwner<{ n: number }>(
              "SELECT count(DISTINCT principal_id)::int AS n FROM platform.semantic_operation_receipts WHERE action_id LIKE '%bookkeeping_account_put'",
            );
            assert.equal(by[0]!.n, 2);
            // The first one's page is of a yes that is over.
            assert.match(
              (await mine.press({ setStage: 'goOn', setRevision: '2' })).text,
              /Somebody went on with this/u,
            );
          },
        );

        await t.test('the database lets nothing else through', async () => {
          const go = (
            person: string,
            seen: number,
            verb: string,
            body: unknown,
          ) =>
            as(
              person,
              'SELECT platform.ready_set_go($1,$2,$3::jsonb,$4,$5,$6::jsonb) AS out',
              [NEW_YARD, YARD_ID, needs, seen, verb, JSON.stringify(body)],
            );
          const read = (await readBy(principal)) as {
            run: { revision: number; plan: Record<string, unknown>[] };
          };
          const { revision, plan } = read.run;
          const bare = plan.map(({ done: _done, ...one }) => {
            void _done;
            return one;
          });
          assert.equal(plan.filter(({ done }) => done).length, 3);
          // A yes that leaves out or rewrites what is done.
          for (const next of [
            bare.slice(1),
            bare.map((one, at) => (at ? one : { ...one, label: 'Else' })),
            // Nor one with a step that does not say which right it asks.
            [...bare, { ...bare[0], key: 'more', request: NEW_YARD, p: '' }],
            [...bare.slice(1), { ...bare[0], request: principal }],
          ])
            await assert.rejects(
              go(principal, revision, 'yes', {
                answers: {},
                plan: next,
                digest: 'a'.repeat(64),
              }),
              /readySet\.changed/u,
            );
          // A step that is done, a step nobody read, a taking back that leaves
          // out what stands, and two verbs there are not.
          for (const [verb, body] of [
            ['step', { key: 'start:setBooksStart' }],
            ['step', { key: 'nobody' }],
            ['end', {}],
            ['back', { plan: [], digest: 'a'.repeat(64) }],
            // Nor is a run put away of which something is done.
            ['away', {}],
            ['anything', {}],
          ] as const)
            await assert.rejects(
              go(principal, revision, verb, body),
              /readySet\.changed/u,
              verb,
            );
          await assert.rejects(
            go(principal, revision, 'yes', { answers: 'a'.repeat(4_000_001) }),
            /readySet\.tooLong/u,
          );
          // A robot and an AI employee hold the same rights.
          for (const [what, args] of [
            ['is_standing_robot', 't uuid,p uuid'],
            ['is_ai_employee', 't uuid,e uuid,p uuid'],
          ] as const) {
            const says = (answer: boolean) =>
              w.pool.query(
                `CREATE OR REPLACE FUNCTION platform.${what}(${args}) RETURNS boolean
                   LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ SELECT ${String(answer)} $$`,
              );
            await says(true);
            await assert.rejects(
              go(principal, revision, 'step', { key: 'start:setBooksStart' }),
              /readySet\.onlyAPerson/u,
              what,
            );
            await says(false);
          }
          // No login reads or writes a table, and no row is ever changed.
          for (const table of ['runs', 'versions', 'stops', 'passed']) {
            await assert.rejects(
              as(
                principal,
                `SELECT 1 AS out FROM platform.ready_set_${table}`,
                [],
              ),
              /permission denied/u,
            );
            await assert.rejects(
              w.pool.query(`DELETE FROM platform.ready_set_${table}`),
              /readySet\.kept/u,
            );
          }
        });

        await t.test('"Not for me" is of one person', async () => {
          const other = s.at(YARD_ID, COMPANY);
          // Nobody began it there, and it has no berths either.
          assert.match((await s.today(COMPANY)).text, /no berths yet/u);
          await other.press({ setStage: 'notForMe', setRevision: '0' });
          assert.doesNotMatch((await s.today(COMPANY)).text, /no berths yet/u);
          assert.match(
            (await s.today(COMPANY, 'buyer')).text,
            /no berths yet/u,
          );
          // Looked for, it is still there.
          assert.equal((await other.open()).status, 200);
        });
      },
    );
  },
);
