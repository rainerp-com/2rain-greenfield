// postgres-suite: postgres-321 (estimate 170 s)
/**
 * EVERY-LINKED-1 on PostgreSQL: a job is closed only when every task that
 * links to it is done, and it stays so. Also with checks as its own lines, by
 * every way an open one could come onto a closed job, and at the same moment
 * in both orders. What was open before the rule is not trapped.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { edgesOver } from '../helpers/booking-edges-world.js';
import {
  CHECK,
  entity,
  field,
  JOB,
  lineRule,
  NS,
  step,
  TASK,
  total,
  types,
} from '../helpers/record-stays-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const FINISHED =
  /^The Job record this Task record belongs to is finished, and it was finished only because every one on it was Done\. So one that is not cannot be added or reopened there now\. Nothing was changed\./u;

test(
  'a closed job keeps no open task and no open check, by any way',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'record-stays',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = { databaseUrl, tenantSlug: 'record-stays' };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(
              activated.status,
              'activated',
              JSON.stringify(activated),
            );
          };
          await ship(types);
          await ship(step);
          await ship(total);
          const world = worldOver(app.runtime, String(connection.database));
          const revision = async (type: string, id: string) =>
            (await world.read(type, id)).revision;
          const job = async (name: string) =>
            (await world.create(JOB, { name })).recordId;
          const task = async (name: string, of?: string) =>
            (await world.create(TASK, { name }, of ? { job: of } : {}))
              .recordId;
          const once = async (type: string, id: string, action: string) =>
            world.invoke(`${type}_action_${action}`, {
              recordId: id,
              expectedRevision: await revision(type, id),
            });
          /** As a person does who reads "Try again": something of the system
           * may hold a row for a moment. The races press once. */
          const move = async (type: string, id: string, action: string) => {
            for (let left = 5; ; left -= 1)
              try {
                return await once(type, id, action);
              } catch (error) {
                if (!left || !/Try again\.$/u.test((error as Error).message))
                  throw error;
                await new Promise((again) => setTimeout(again, 200));
              }
          };
          const done = async (name: string, of?: string) => {
            const id = await task(name, of);
            await move(TASK, id, 'start');
            await move(TASK, id, 'finish');
            return id;
          };
          const said = (run: Promise<unknown>) =>
            run.then(
              () => 'done',
              (error: unknown) => (error as Error).message,
            );
          /** An action with a step of its own is reviewed, then confirmed. */
          const pages = edgesOver(world as never);
          const both = async (id: string) =>
            pages.confirm(
              TASK,
              'reopen_both',
              await pages.review(TASK, id, 'reopen_both'),
            );
          const stage = async (type: string, id: string) =>
            String(
              (await world.read(type, id)).values[
                `${NS}:derived_state_field.machine.${type}`
              ],
            ).split(`state.${type}_`)[1];

          /** Where a record that stands in this stage is stored. */
          const rowOf = async (on: pg.Client, id: string, at: string) => {
            const { rows } = await on.query<{ name: string }>(
              `SELECT table_name AS name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
            );
            for (const { name } of rows) {
              const table = `north_star_module."${name}"`;
              const found = await on.query<{ name: string }>(
                `SELECT key AS name FROM ${table} j, jsonb_each_text(to_jsonb(j)) WHERE j.record_id=$1 AND value LIKE '%_' || $2`,
                [id, at],
              );
              if (found.rows[0]) return { table, column: found.rows[0].name };
            }
            throw new Error(`${id} is stored nowhere`);
          };

          // Before the rule: this job was closed with an open task on it.
          const old = await job('Old job');
          const oldTask = await task('Old task', old);
          await move(JOB, old, 'close');
          await ship(lineRule);
          // The owner makes this rule by clicking, on Customize's own form.
          const { o, page, close } = await clicksOn(app.baseUrl);
          try {
            await o.visit(`${app.baseUrl}/?customize`);
            const form = page.locator('form').filter({
              has: page.locator('legend').filter({
                hasText: 'Job waits for every Task record',
              }),
            });
            assert.equal(await form.count(), 1);
            await form.evaluate((element) => {
              for (let at: Element | null = element; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement) at.open = true;
            });
            await form.locator('select[name="operationId"]').selectOption({
              label: 'Close (to Closed)',
            });
            for (const label of [
              /^\s*Done\s*$/u,
              /A Job without any Task record may still go ahead/u,
              /^\s*Keep it so: once a Job is finished by this action/u,
            ])
              await form
                .locator('label')
                .filter({ hasText: label })
                .locator('input')
                .check();
            await Promise.all([
              page.waitForEvent('load', { timeout: 120_000 }),
              form
                .getByRole('button', { name: 'Add rule on an action' })
                .click({ timeout: 120_000 }),
            ]);
            const preview = await o.text();
            assert.match(
              preview,
              /Close on Job is refused while a Task record that links to it is not Done\./u,
            );
            assert.match(
              preview,
              /A Job that no Task record links to is not affected\./u,
            );
            assert.match(
              preview,
              /And it stays so: while a Job is in the stage/u,
            );
            await o.press('Approve', 120_000);
            await o.press('Activate now', 300_000);
          } finally {
            await close();
          }

          await t.test(
            'an open task is named, with how many more; none at all does not block',
            async () => {
              const one = await job('Job 1');
              const names = ['A', 'B', 'C', 'D', 'E'];
              for (const name of names) await task(`Task ${name}`, one);
              const answer = await said(move(JOB, one, 'close'));
              assert.match(
                answer,
                /^Close is not possible now\. (?:Task Task [A-E] is Planned, ){2}Task Task [A-E] is Planned, and 2 more\. Every Task record that links to Job 1 must be Done\. Nothing was changed\.$/u,
              );
              assert.equal(await stage(JOB, one), 'open');
              const empty = await job('Job 2');
              assert.equal(await said(move(JOB, empty, 'close')), 'done');
            },
          );

          await t.test(
            'after it closed: made, reopened, brought back and stepped are refused; a finished one may come',
            async () => {
              const one = await job('Job 3');
              const finished = await done('Task done', one);
              const away = await task('Task away', one);
              const at = await revision(TASK, away);
              await world.invoke(`${TASK}_archive`, {
                recordId: away,
                expectedRevision: at,
              });
              await move(JOB, one, 'close');
              assert.match(
                await said(task('Task late', one)),
                FINISHED,
                'an open task was made on a closed job',
              );
              assert.match(
                await said(move(TASK, finished, 'redo')),
                FINISHED,
                'a task of a closed job was reopened',
              );
              assert.match(
                await said(
                  world.invoke(`${TASK}_restore`, {
                    recordId: away,
                    expectedRevision: at + 1,
                  }),
                ),
                FINISHED,
              );
              assert.equal(await stage(TASK, finished), 'done');
              // One stage on it is the same: the job came there by closing.
              await move(JOB, one, 'invoice');
              assert.match(await said(task('Task later', one)), FINISHED);
              // A dropped job was never closed, and nobody asked it for more.
              const dropped = await job('Job 4');
              await move(JOB, dropped, 'drop');
              assert.equal(await said(task('Task there', dropped)), 'done');
            },
          );

          await t.test(
            'merging two jobs never brings an open task onto a closed one',
            async () => {
              const [closed, open] = [
                await job('Job kept'),
                await job('Job open'),
              ];
              const waiting = await task('Task waiting', open);
              await move(JOB, closed, 'close');
              const blockers = async (duplicateId: string) => {
                const answer = await app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) =>
                    app.runtime.recordMerges.preview(view, {
                      entityId: entity(JOB),
                      duplicateId,
                      keepId: closed,
                    }),
                );
                assert.ok(answer.kind === 'preview', JSON.stringify(answer));
                assert.equal(answer.confirmation, null);
                return answer.blockers.flatMap((group) =>
                  group.shown.map((one) => one.recordId),
                );
              };
              assert.ok(
                (await blockers(open)).includes(waiting),
                'a job with an open task was merged into a closed one',
              );
              // Closed itself, with a task open on it from before the rule.
              assert.ok(
                (await blockers(old)).includes(oldTask),
                'an open task went along with its job into a closed one',
              );
            },
          );

          await t.test(
            '"Reopen both" takes the job back in the same press; a task open before the rule is not trapped',
            async () => {
              const one = await job('Job 5');
              const finished = await done('Task done', one);
              await move(JOB, one, 'close');
              await both(finished);
              assert.equal(await stage(JOB, one), 'open');
              assert.equal(await stage(TASK, finished), 'doing');

              const noted = await world.invoke(`${TASK}_update`, {
                recordId: oldTask,
                expectedRevision: await revision(TASK, oldTask),
                patch: { [field(`${TASK}_notes`)]: 'Still to do' },
              });
              assert.equal(noted.outcome, 'succeeded');
              assert.equal(
                await said(move(TASK, oldTask, 'start')),
                'done',
                'a task that was open before the rule is trapped',
              );
              await move(TASK, oldTask, 'finish');
              assert.match(await said(move(TASK, oldTask, 'redo')), FINISHED);
            },
          );

          await t.test(
            'a check that is a line of the job: named when open, and not reopened once it is closed',
            async () => {
              const one = await job('Job 6');
              const line = await world.create(
                CHECK,
                { line_number: '1', check: 'Brakes', minutes: '5' },
                { parent: one },
              );
              assert.match(
                await said(move(JOB, one, 'close')),
                /^Close is not possible now\. line 1 \(Brakes\) is To do\. Stage must be Passed\. Nothing was changed\.$/u,
              );
              await move(CHECK, line.recordId, 'pass');
              await move(JOB, one, 'close');
              assert.match(
                await said(move(CHECK, line.recordId, 'fail')),
                /^The Job record this Checks record belongs to is finished, and it was finished only because every one on it was Passed\./u,
                'a check of a closed job was opened again',
              );
              await move(JOB, one, 'take_back');
              assert.equal(
                await said(move(CHECK, line.recordId, 'fail')),
                'done',
              );
            },
          );

          await t.test(
            'by clicking: Close says which task is open',
            async () => {
              const one = await job('Clicked job');
              await task('Clicked task', one);
              const { o, close } = await clicksOn(app.baseUrl);
              try {
                await o.home();
                await o.sidebar('Job');
                await o.open('Clicked job');
                await o.press('Close');
                await o.press('Confirm Close');
                const shown = await o.text();
                assert.match(
                  shown,
                  /Task Clicked task is Planned\. Every Task record that links to Clicked job must be Done\./u,
                );
                assert.equal(await stage(JOB, one), 'open');
              } finally {
                await close();
              }
            },
          );

          await t.test(
            'at the same moment, whichever comes first: never a closed job with an open task',
            async () => {
              for (let n = 0; n < 24; n += 1) {
                const one = await job(`Race ${String(n)}`);
                const finished = await done(`Race task ${String(n)}`, one);
                // Each time one of them starts a little later than the other.
                const after = (ms: number) =>
                  new Promise((done) => setTimeout(done, ms));
                const [closed, other] = await Promise.all([
                  after(n % 4 < 2 ? 0 : 25 * (n % 3)).then(() =>
                    said(once(JOB, one, 'close')),
                  ),
                  after(n % 4 < 2 ? 25 * (n % 3) : 0).then(() =>
                    n % 2
                      ? said(task(`New ${String(n)}`, one))
                      : said(once(TASK, finished, 'redo')),
                  ),
                ]);
                for (const answer of [closed, other])
                  assert.doesNotMatch(
                    String(answer),
                    /deadlock|could not serialize|current transaction/iu,
                  );
                const isClosed = (await stage(JOB, one)) === 'closed';
                const open = [closed, other].filter((x) => x === 'done').length;
                assert.ok(
                  !(isClosed && open === 2),
                  `both went through: ${String(closed)} | ${String(other)}`,
                );
              }
              // And plainly one after the other, on a machine of any speed.
              for (const how of ['made', 'reopened']) {
                const one = await job(`Race after, ${how}`);
                const finished = await done(`Race task after, ${how}`, one);
                await move(JOB, one, 'close');
                const other = await said(
                  how === 'made'
                    ? task('New after', one)
                    : once(TASK, finished, 'redo'),
                );
                assert.notEqual(other, 'done', `both went through: ${how}`);
              }
            },
          );

          await t.test(
            'a task made or reopened while the job closes waits for it, and is then refused',
            async () => {
              const one = await job('Job 7');
              const finished = await done('Task finished', one);
              const holder = new pg.Client({ connectionString: databaseUrl });
              await holder.connect();
              try {
                const { table, column } = await rowOf(holder, one, 'open');
                // FIXTURE: Close, stopped between its write and its commit.
                await holder.query('BEGIN');
                await holder.query(
                  `UPDATE ${table} SET "${column}" = '${NS}:state.${JOB}_closed', revision = revision + 1 WHERE record_id=$1`,
                  [one],
                );
                const late = said(task('Task in between', one));
                const redone = said(move(TASK, finished, 'redo'));
                const waits = () =>
                  new Promise((done) => setTimeout(() => done('waits'), 1500));
                assert.equal(await Promise.race([late, waits()]), 'waits');
                assert.equal(
                  await Promise.race([redone, waits()]),
                  'waits',
                  'a task was reopened without waiting for the job that closes',
                );
                await holder.query('COMMIT');
                assert.match(await late, FINISHED);
                assert.match(await redone, FINISHED);
              } finally {
                await holder.end();
              }
            },
          );

          await t.test(
            'a job is not closed over a task that is being reopened: Close waits, or says to try again',
            async () => {
              const one = await job('Job 7b');
              const finished = await done('Task finished 7b', one);
              const holder = new pg.Client({ connectionString: databaseUrl });
              await holder.connect();
              try {
                const { table, column } = await rowOf(holder, finished, 'done');
                // FIXTURE: Redo, stopped between its write and its commit.
                await holder.query('BEGIN');
                await holder.query(
                  `UPDATE ${table} SET "${column}" = '${NS}:state.${TASK}_planned', revision = revision + 1 WHERE record_id=$1`,
                  [finished],
                );
                const closing = said(once(JOB, one, 'close'));
                await Promise.race([
                  closing,
                  new Promise((done) => setTimeout(done, 1500)),
                ]);
                await holder.query('COMMIT');
                assert.notEqual(
                  await closing,
                  'done',
                  'a job was closed over a task that was being reopened',
                );
                assert.equal(await stage(JOB, one), 'open');
                assert.match(
                  await said(move(JOB, one, 'close')),
                  /Task Task finished 7b is Planned\./u,
                );
              } finally {
                await holder.end();
              }
            },
          );

          await t.test(
            'two people save two tasks of one open job at once',
            async () => {
              const one = await job('Job 8');
              assert.deepEqual(
                await Promise.all(
                  ['x', 'y', 'z'].map((n) => said(task(`Task ${n}`, one))),
                ),
                ['done', 'done', 'done'],
              );
              const pair = await job('Job 9');
              const two = await Promise.all([
                done('Pair 1', pair),
                done('Pair 2', pair),
              ]);
              await move(JOB, pair, 'close');
              const answers = await Promise.all(
                two.map((id) => said(both(id))),
              );
              for (const answer of answers)
                assert.doesNotMatch(answer, /deadlock/iu, answers.join(' | '));
              assert.equal(await stage(JOB, pair), 'open');
              // Checks also write the job: its total. Two at once wait, no more.
              const summed = await job('Job 10');
              const add = (n: string) =>
                world.create(
                  CHECK,
                  { line_number: n, check: `Check ${n}`, minutes: '15' },
                  { parent: summed },
                );
              const [first, second] = await Promise.all([add('1'), add('2')]);
              const passed = await Promise.all(
                [first, second].map(({ recordId }) =>
                  said(move(CHECK, recordId, 'pass')),
                ),
              );
              for (const answer of passed)
                assert.doesNotMatch(answer, /deadlock/iu, passed.join(' | '));
              assert.equal(
                (await world.read(JOB, summed)).values[
                  field(`${JOB}_minutes_in_all`)
                ],
                '30',
              );
            },
          );

          await t.test(
            'without the rule, after a rollback, a task may come again',
            async () => {
              const one = await job(`Job ${randomUUID().slice(0, 4)}`);
              await move(JOB, one, 'close');
              assert.match(await said(task('Refused', one)), FINISHED);
              await opened.service.rollback();
              assert.equal(await said(task('Allowed', one)), 'done');
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
