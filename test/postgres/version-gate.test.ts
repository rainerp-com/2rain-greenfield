// postgres-suite: postgres-691 (estimate 115 s)
/**
 * PARTS-2-JOIN-1, the gate before the row of the live version (0519). Many people press at both isolations while a
 * part begins and ends, and nothing is saved after the ending; people who press without a pause do not keep it out;
 * and somebody who holds goods and stands at the gate closes no circle. By a reader of PRESS, widened.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import {
  atIsolation,
  withIdempotentTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import { holdBusinessWriteFence } from '../../packages/postgres-provider/src/write-fence.js';
import { duringAct } from '../../packages/runtime/src/part-press.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY as A } from '../agent/agent-world.js';
import { lendingPart } from '../helpers/part-press-world.js';
import { followsRelease, id, type } from '../helpers/record-follows-fixture.js';
import { followsWorld } from '../helpers/record-follows-world.js';

const CREATE = id('operation', 'kite_loan_create');
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

test(
  'nothing after the ending, and nobody waits for ever',
  { timeout: 600_000 },
  () =>
    followsWorld(
      async (w) => {
        const { admin } = w;
        const scope = w.app.runtime.identity;
        const logins = new pg.Pool({
          ...admin.options,
          user: 'north_star_runtime',
          max: 20,
        });
        try {
          await admin.query(
            'CREATE TABLE public.lent(n bigserial, key uuid PRIMARY KEY); GRANT ALL ON public.lent TO PUBLIC; GRANT ALL ON SEQUENCE public.lent_n_seq TO PUBLIC',
          );
          await admin.query(
            `CREATE VIEW public.pointer_now AS SELECT pointer_id,release_id,fence FROM platform.active_release_pointers;
           GRANT SELECT ON public.pointer_now TO PUBLIC;
           -- As a function does that shares the row by itself, past the gate.
           CREATE FUNCTION public.shares() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS
             $$ SELECT release_id FROM platform.active_release_pointers FOR SHARE $$;
           GRANT EXECUTE ON FUNCTION public.shares() TO PUBLIC`,
          );
          const parts = await lendingPart(admin, scope, {
            acts: [CREATE],
            finishes: [],
          });
          const press = (
            isolation: 'READ COMMITTED' | 'REPEATABLE READ',
            fenced: boolean,
            key = randomUUID(),
            hold = 0,
          ) =>
            w.app.runtime.entry
              .run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  duringAct({ acts: [CREATE], view, companies: [A] }, () =>
                    withIdempotentTransaction(
                      logins,
                      trustedContextForRequestRuntimeView(view),
                      atIsolation(isolation, async (client) => {
                        await client.query('SELECT count(*) FROM public.lent');
                        if (Math.random() < 0.5)
                          await sleep(Math.random() * 15);
                        if (fenced)
                          await holdBusinessWriteFence(client, {
                            pointerId: view.pointer.pointerId,
                            releaseId: view.release.releaseId,
                            fence: view.pointer.fence,
                          });
                        await client.query(
                          'INSERT INTO public.lent(key) VALUES($1)',
                          [key],
                        );
                        await sleep(hold || Math.random() * 15);
                      }),
                    ),
                  ),
              )
              .then(
                () => 'saved',
                (error: Error) => error.message,
              );
          const many = async () =>
            Number(
              (
                await admin.query<{ n: string }>(
                  'SELECT count(*) n FROM public.lent',
                )
              ).rows[0]!.n,
            );

          for (const isolation of [
            'READ COMMITTED',
            'REPEATABLE READ',
          ] as const)
            for (const fenced of [true, false]) {
              const told = new Map<string, number>();
              let slowest = 0;
              let late = 0;
              for (let round = 0; round < 6; round += 1) {
                await parts.row(A, 'begun');
                let then = 0;
                let ended = false;
                const people = Array.from({ length: 12 }, async () => {
                  for (let after = 0; after < 2;) {
                    if (ended) after += 1;
                    const from = performance.now();
                    const answer = await press(isolation, fenced);
                    slowest = Math.max(slowest, performance.now() - from);
                    told.set(answer, (told.get(answer) ?? 0) + 1);
                    await sleep(ended ? 0 : 60 + Math.random() * 200);
                  }
                });
                await sleep(80 + Math.random() * 100);
                for (let tries = 0; ; tries += 1)
                  try {
                    await parts.alone(async (client) => {
                      await parts.add(client, {
                        company: A,
                        becomes: 'ending',
                      });
                      await sleep(20);
                      then = await many();
                    });
                    break;
                  } catch (error) {
                    assert.match(
                      String(error),
                      /part\.busy|statement timeout/u,
                    );
                    assert.ok(tries < 10);
                  }
                ended = true;
                await Promise.all(people);
                late += (await many()) - then;
              }
              console.log(
                `# ${isolation}, ${fenced ? 'behind the fence' : 'shares nothing'}: saved after the ending ${String(late)}; slowest ${slowest.toFixed(0)} ms; ${JSON.stringify([...told])}`,
              );
              assert.equal(late, 0);
            }
          const { rows } = await admin.query<{ deadlocks: string }>(
            'SELECT deadlocks::text FROM pg_stat_database WHERE datname=current_database()',
          );
          console.log(`# deadlocks ${rows[0]!.deadlocks}`);

          // 3. A steady stream. Each press holds the row 40 ms; a hundred or more a second.
          const stream = async (
            called: string,
            pause: number,
            press1: () => Promise<string>,
          ) => {
            let on = true;
            const took: number[] = [];
            const people = Array.from({ length: 16 }, async () => {
              while (on) {
                const from = performance.now();
                await press1();
                took.push(performance.now() - from);
                await sleep(pause * (0.5 + Math.random()));
              }
            });
            await sleep(400);
            const waits: string[] = [];
            for (let n = 0; n < 4; n += 1) {
              const from = performance.now();
              const answer = await parts
                .alone(async () => 'had it')
                .catch((error: Error) => error.message.slice(0, 30));
              waits.push(
                `${answer} ${(performance.now() - from).toFixed(0)} ms`,
              );
              await sleep(100);
            }
            on = false;
            await Promise.all(people);
            took.sort((a, b) => a - b);
            console.log(
              `# ${called}, pause ${String(pause)}: ${waits.join(' | ')}; press half ${took[took.length >> 1]!.toFixed(0)}, slowest ${took.at(-1)!.toFixed(0)} ms, ${String(took.length)} presses`,
            );
            return waits;
          };
          await parts.row(A, 'begun');
          const one = () => press('READ COMMITTED', true, randomUUID(), 40);
          for (const pause of [300, 20]) {
            const waits = await stream('with the gate', pause, one);
            assert.ok(
              waits.every((answer) => answer.startsWith('had it')),
              waits.join(),
            );
          }

          // Three who would stand in a circle: one has goods and wants to press, one shares
          // the row past the gate and wants the goods, and the ending stands between them.
          const first = await logins.connect();
          const second = await logins.connect();
          const goods = 'SELECT pg_advisory_xact_lock(77,77)';
          try {
            for (const client of [first, second]) {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',gen_random_uuid()::text,true)",
                [scope.tenantId, scope.environmentId],
              );
            }
            await first.query(goods);
            await second.query('SELECT public.shares()');
            const ending = parts
              .alone(async () => 'had it')
              .catch((error: Error) => error.message);
            await sleep(150);
            const wants = second.query(goods);
            const from = performance.now();
            const { rows } = await first.query<{ held: boolean }>(
              'SELECT platform.hold_business_write_fence(pointer_id,release_id,fence) AS held FROM public.pointer_now',
            );
            const stood = performance.now() - from;
            assert.equal(rows[0]!.held, true);
            assert.ok(
              stood > 200 && stood < 900,
              `it stood ${String(stood)} ms`,
            );
            await first.query('COMMIT');
            await wants;
            await second.query('COMMIT');
            assert.match(await ending, /had it|part\.busy|statement timeout/u);
          } finally {
            for (const client of [first, second]) {
              await client.query('ROLLBACK');
              client.release();
            }
          }
          const circles = await admin.query<{ n: string }>(
            'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
          );
          assert.equal(circles.rows[0]!.n, '0', 'somebody stood in a circle');
        } finally {
          await logins.end();
        }
      },
      'version-gate',
      followsRelease([type('Kite loan', [])] as never),
    ),
);
