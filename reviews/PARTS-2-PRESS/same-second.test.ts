/**
 * READ-PARTS-2-PRESS, 2 and 3: many transactions at once against beginning and ending,
 * at both isolations, with the fence and without it (a writer that shares nothing);
 * and a steady stream of presses, as shipped and with a gate in front of the row.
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
import { COMPANY as A } from '../../test/agent/agent-world.js';
import { lendingPart } from '../../test/helpers/part-press-world.js';
import {
  followsRelease,
  id,
  type,
} from '../../test/helpers/record-follows-fixture.js';
import { followsWorld } from '../../test/helpers/record-follows-world.js';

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
              for (let round = 0; round < 12; round += 1) {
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
          for (const pause of [300, 100, 20])
            await stream('as shipped', pause, one);
          // The gate: who writes shares it before the row, who wants the row alone takes it
          // first. A lock of this kind has one queue, so nobody new passes the one who waits.
          const gate =
            "hashtextextended('northstar.live-version:'||%t||':'||%e,0)";
          const change = async (name: string, at: string, put: string) => {
            const {
              rows: [f],
            } = await admin.query<{ d: string }>(
              'SELECT pg_get_functiondef($1::regproc) AS d',
              [name],
            );
            assert.equal(f!.d.split(at).length, 2, name);
            await admin.query(f!.d.replace(at, put + at));
          };
          await change(
            'platform.hold_business_write_fence',
            '  PERFORM 1 FROM platform.active_release_pointers',
            `  PERFORM pg_advisory_xact_lock_shared(${gate.replace('%t', 't::text').replace('%e', 'e::text')});\n`,
          );
          await change(
            'platform.part_alone',
            '    UPDATE platform.active_release_pointers',
            `    PERFORM pg_advisory_xact_lock(${gate.replace('%t', 'north_star_internal.trusted_tenant_id()::text').replace('%e', 'north_star_internal.trusted_environment_id()::text')});\n`,
          );
          for (const pause of [300, 100, 20]) {
            const waits = await stream('with a gate', pause, one);
            assert.ok(
              waits.every((said) => said.startsWith('had it')),
              waits.join(),
            );
          }
        } finally {
          await logins.end();
        }
      },
      'same-second',
      followsRelease([type('Kite loan', [])] as never),
    ),
);
