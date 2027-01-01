// postgres-suite: postgres-906 (estimate 300 s)
/**
 * PROGRAMS-SIGNED-1: a company's own workflow in the real sign-in, from its making
 * to a person's yes and a no, clicked in a real browser. The word that opens
 * programs is on in this test alone; before it, and after it is off again, every
 * door is shut. The company's code runs in rooms, never in this process.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout } from 'node:timers/promises';

import pg from 'pg';

import { openReviewKinds } from '../../apps/api/src/staff-customize.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { companyCodeRunsIn } from '../../packages/postgres-provider/src/company-code-place.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { startKeeper } from '../helpers/code-room.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { engineForm } from '../helpers/engine-press.js';
import {
  asOpened,
  openAll,
  openedForOwner,
  programsWalk,
} from '../helpers/programs-walk.js';
import { closePrograms, openPrograms } from '../helpers/programs-word.js';
import { roomThatComesAndGoes } from '../helpers/room-that-comes-and-goes.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { CUSTOMIZE } from '../helpers/staff-engine-part.js';
import { pending } from '../helpers/staff-passkey-review.js';
import {
  ownerSession,
  sessionFor,
  transport,
} from '../helpers/staff-preview-client.js';
import { visibleText } from '../helpers/visible-text.js';
import { flowPage } from '../helpers/workflow-flow-pages.js';
import { levyOver250, SAYS } from '../helpers/workflow-flow-text.js';
import { entity, flowRelease } from '../helpers/workflow-flow-world.js';

const LONG = 60_000;
/** What a statement said, in a transaction that is thrown away. */
class Undone extends Error {
  constructor(readonly said: unknown) {
    super('undone');
  }
}
const NOT_OPEN = /not open here yet/u;
interface Placed {
  readonly kind: string;
  readonly surface: string;
  readonly actionId?: string;
  readonly target?: { readonly action: string };
}

test(
  'a workflow of a company in the real sign-in, from its making to a yes',
  { timeout: 1_200_000 },
  async (t) => {
    const { authored: drawn, compiled } = flowRelease();
    const authored = { ...drawn, package: hireBase().package };
    const rooms = roomThatComesAndGoes();
    // Threads stand in for the rooms: a PostgreSQL shard of GitHub has no walls.
    // With CODE_ROOM_REAL=1, as root on Linux, the real keeper serves this walk.
    const keeper = process.env.CODE_ROOM_REAL ? await startKeeper() : null;
    if (keeper) assert.match(keeper.said, /^UP /u);
    companyCodeRunsIn(keeper?.room ?? rooms.room);
    let listed = () => {};
    let opened = false;
    try {
      await withStaffBrowser(
        async (f) => {
          const walk = await programsWalk(f);
          const { who } = walk;
          const { pool } = f;
          const browser = await launchStaffBrowser(f);
          f.review!.onClose(() => browser.close(), 'the browser');
          const { context, page } = await ownerPageFor(browser, f);
          const made = levyOver250();
          const { workflowId } = made;
          const saved = await walk.written(made);
          const programs = await walk.programs();
          const rows = async <T extends object>(
            sql: string,
            ...values: unknown[]
          ) => (await pool.query<T>(sql, values)).rows;
          /** Passes until `done`: the process looks by itself as well, and what it
           * holds a pass of ours leaves alone. */
          const work = async (
            done: () => Promise<boolean> = () => Promise.resolve(true),
          ) => {
            for (let n = 0; n < 4; n += 1) await programs.worker.poll();
            for (const end = Date.now() + LONG; !(await done());) {
              assert.ok(Date.now() < end, 'the process did not come so far');
              await setTimeout(250);
              await programs.worker.poll();
            }
          };
          /** It ran as far as its questions about this record, and waits. */
          const asked = (record: string) =>
            work(
              async () =>
                (
                  await rows(
                    `SELECT 1 FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (instance_id)
                      WHERE i.trigger_record_id=$1 AND r.status='WAITING'`,
                    record,
                  )
                ).length > 0,
            );
          const asks = (record: string) =>
            rows<{ id: string; status: string }>(
              'SELECT proposal_id AS id, status FROM platform.workflow_proposals WHERE record_id=$1 ORDER BY proposed_at',
              record,
            );
          const levies = async (outing: string) =>
            (
              await rows(
                `SELECT 1 FROM platform.trust_business_change_documents c WHERE c.record_type=$1 AND c.revision=1
                   AND EXISTS (SELECT FROM jsonb_array_elements(c.changes) x WHERE x::text LIKE '%'||$2||'%')`,
                entity('levy'),
                outing,
              )
            ).length;
          /** An outing that came back after this many hours. */
          const back = async (name: string, hours: string) => {
            const zibbet = await walk.create('zibbet', { name: `Of ${name}` });
            const outing = await walk.create(
              'outing',
              {
                name,
                hours_used: hours,
                levy_quantity: '1',
                levy_price: '150',
              },
              { zibbet },
            );
            await walk.move('outing', 'came_back', outing);
            return outing;
          };
          let placed: readonly Placed[] = [];
          const button = (act: string) =>
            placed.find(({ target }) => target?.action === act)!.actionId!;
          /** One press of a signed-in person, by the forms of the page. */
          const press = async (
            visit: typeof who.visit,
            outing: string,
            act: string,
            row: string,
            typed: Record<string, string> = {},
          ) => {
            const path = walk.page('outing', outing);
            const asked = await visit(path, {
              stepButton: button(act),
              stepRow: row,
              stepStage: 'review',
              ...typed,
            });
            const form = engineForm(asked.html, 'review');
            return {
              asked: visibleText(asked.html),
              form,
              done: form.stepDigest
                ? visibleText((await visit(path, form)).html)
                : null,
            };
          };
          /** Someone else of the company, with these rights of the outing. */
          const visitAs = async (principal: string) => {
            const handle = await sessionFor(f, principal);
            return (path: string, form?: Record<string, string>) =>
              transport(f, handle)(
                path,
                form && new URLSearchParams({ _csrf: csrf(handle), ...form }),
              );
          };
          /** The browser goes on as the owner after a new version. */
          const goesOn = async () =>
            context.addCookies([
              {
                name: '__Host-erp-session',
                value: await ownerSession(f),
                url: f.realm.erpOrigin,
                secure: true,
                httpOnly: true,
                sameSite: 'Lax',
              },
            ]);
          /** The page Decisions: found, read, signed with the passkey. */
          const signOnDecisions = async (target: string) => {
            const { identityOrigin } = f.realm;
            const found = (await pending(page, identityOrigin))
              .filter(({ kind }) => kind === 'customize')
              .findIndex((row) => row.target === target);
            await page
              .getByRole('button', { name: /^customize ·/u })
              .nth(found)
              .click();
            await page.getByRole('button', { name: 'Review terms' }).click();
            const terms = page.locator('#terms');
            await terms
              .getByText('Proposed changes', { exact: true })
              .waitFor();
            const shown = await terms.innerText();
            await page.locator('button[value="decision"]').click();
            await page
              .getByRole('status')
              .filter({ hasText: /^Confirmed\. Decision reference /u })
              .waitFor();
            return shown;
          };
          const waits = () =>
            page.locator('[data-record-part]', {
              has: page.locator('h2', { hasText: 'Waits for you' }),
            });
          try {
            await t.test(
              'shut: it is drafted, and cannot be sent',
              async () => {
                const drafted = await walk.draft(saved);
                assert.ok(
                  drafted.status === 'drafted',
                  JSON.stringify(drafted),
                );
                const shown = await who.visit(CUSTOMIZE, {
                  action: 'reviewChange',
                  patchId: drafted.patchId,
                });
                assert.match(visibleText(shown.html), NOT_OPEN);
                assert.ok(!shown.html.includes('name="reviewToken"'));
                const [{ admitted }] = (await rows<{ admitted: boolean }>(
                  `SELECT north_star_internal.staff_change_admitted($1,$2,'conversationalAi',$3) AS admitted`,
                  ...walk.scope,
                  JSON.stringify(saved),
                )) as [{ admitted: boolean }];
                assert.equal(admitted, false);
                assert.deepEqual(
                  walk.lines.map((line) => line.split(' ')[0]),
                  ['STAFF_PROGRAMS_CLOSED'],
                );
              },
            );
            await openAll(pool, walk.scope);
            listed = asOpened();
            opened = true;

            await t.test(
              'the sole owner reads on Decisions what the program does, and signs with their passkey',
              async () => {
                const ran = rooms.state.asked;
                const preparation = await walk.sent(saved);
                // Without its text there is nothing to sign.
                const lost = await pool.connect();
                try {
                  await lost.query('BEGIN');
                  await lost.query(
                    "SET LOCAL session_replication_role='replica'",
                  );
                  await lost.query(
                    "UPDATE platform.workflow_verification_evidence SET review_words=''",
                  );
                  await assert.rejects(
                    lost.query(
                      `SELECT north_star_internal.workflow_words_to_sign(v.tenant_id,v.environment_id,v.verification_evidence_id,v.verified_release_id,NULL)
                         FROM platform.workflow_verification_evidence v WHERE v.workflow_id=$1`,
                      [workflowId],
                    ),
                    /the text of a program cannot be found/u,
                  );
                } finally {
                  await lost.query('ROLLBACK');
                  lost.release();
                }
                const shown = await signOnDecisions(preparation);
                await walk.goesLive();
                assert.match(shown, /Proposes Needs service/u);
                const [proof] = await rows<{
                  target: Record<string, unknown>;
                }>(
                  `SELECT terms#>'{targets,0}' AS target FROM platform.staff_decision_proofs WHERE $1=ANY(target_ids)`,
                  preparation,
                );
                const { target } = proof!;
                assert.match(
                  String(target.whatItsProgramsDo),
                  /^The workflow levy-over-250\n[\s\S]*Proposes Needs service and says "It ran more than 250 hours\."\. Nothing happens until a person[\s\S]*\nSource\n[\s\S]*sdk\.propose\(/u,
                );
                assert.deepEqual(
                  (target.ownApproval as { reason: string }).reason,
                  'sole-owner',
                );
                assert.ok(
                  keeper ?? rooms.state.asked > ran,
                  'it was tried in no room',
                );
              },
            );

            const second = await walk.secondOwner();
            await t.test(
              'a second approver says yes to the page on which it is answered',
              async () => {
                const changes = flowPage(saved, 'outing', ['open', 'runs'], {
                  sayYes: 'Say yes',
                  sayNo: 'Say no',
                  stopRun: 'Stop it',
                }) as readonly Placed[];
                placed = changes.filter(
                  ({ kind }) => kind === 'addPopupActionRevision',
                );
                for (const one of changes)
                  if (!placed.includes(one)) await walk.live(one, second);
                await walk.live({ kind: 'changeSet', patches: placed }, second);
                await assert.rejects(
                  walk.signs(who.owner, {
                    kind: 'customize',
                    company: null,
                    targets: [
                      await walk.sent(
                        await walk.written({
                          ...levyOver250(),
                          workflowId: 'another',
                        }),
                      ),
                    ],
                  }),
                  /separate approver/u,
                );
              },
            );
            await walk.robotMay(workflowId, [['outing', 'read']]);

            let first = '';
            await t.test(
              'a record starts it; the owner reads what it asks and says yes by clicking; it is done once',
              async () => {
                first = await back('First', '260');
                await asked(first);
                const [ask] = await asks(first);
                assert.equal(ask?.status, 'open');
                await goesOn();
                const url = f.realm.erpOrigin + walk.page('outing', first);
                await page.goto(url);
                const told = await waits().innerText();
                assert.match(told, /Raise levy/u);
                assert.ok(told.includes(SAYS), told);
                await waits().getByRole('button', { name: 'Say yes' }).click();
                await page.waitForLoadState('load');
                const review = await page.locator('main').innerText();
                assert.match(review, /Prepared by the workflow/u);
                assert.match(review, /It makes: Levy/u);
                const form = page.locator('form[data-step-review]');
                const sent = Object.fromEntries(
                  new URLSearchParams(
                    await form.evaluate((one) =>
                      new URLSearchParams(
                        new FormData(one as HTMLFormElement) as never,
                      ).toString(),
                    ),
                  ),
                );
                await form
                  .getByRole('button', { name: 'Say yes' })
                  .click({ timeout: LONG });
                await page.waitForLoadState('load');
                assert.match(
                  await page.locator('body').innerText(),
                  /Done: Raise levy\. The workflow goes on\./u,
                );
                assert.equal(await levies(first), 1);
                // The same form once more, as after a lost answer.
                delete sent._csrf;
                await who.signInAgain();
                await who.visit(walk.page('outing', first), sent);
                assert.equal(await levies(first), 1);
                const [done] = await rows<{ by: string; robot: string }>(
                  `SELECT answered_by::text AS by, act AS robot FROM platform.workflow_proposals WHERE proposal_id=$1 AND status='done'`,
                  ask!.id,
                );
                assert.equal(done?.by, who.owner);
              },
            );

            await t.test(
              'a no is a no, and who may not raise a levy is told of nothing and does nothing',
              async () => {
                const outing = await back('Second', '300');
                await asked(outing);
                const [ask] = await asks(outing);
                const clerk = await reader();
                const seen = await clerk(walk.page('outing', outing));
                assert.equal(seen.status, 200);
                assert.match(visibleText(seen.html), /Second/u);
                assert.ok(
                  !seen.html.includes(ask!.id),
                  'it is offered to them',
                );
                for (const act of ['sayYes', 'sayNo', 'stopRun'])
                  assert.equal(
                    (await press(clerk, outing, act, ask!.id)).done,
                    null,
                    act,
                  );
                assert.equal((await asks(outing))[0]!.status, 'open');
                const no = await press(who.visit, outing, 'sayNo', ask!.id, {
                  'ask:reason': 'Goodwill.',
                });
                assert.match(no.asked, /Your reason: Goodwill\./u);
                assert.ok(no.done, no.asked);
                assert.equal((await asks(outing))[0]!.status, 'declined');
                await work();
                assert.equal(await levies(outing), 0);
              },
            );

            await t.test(
              'the owner stops a run: what it still asked can no longer be answered',
              async () => {
                const outing = await back('Third', '270');
                await asked(outing);
                const [ask] = await asks(outing);
                const [run] = await rows<{ id: string }>(
                  'SELECT r.run_id AS id FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (instance_id) WHERE i.trigger_record_id=$1',
                  outing,
                );
                const stop = await press(
                  who.visit,
                  outing,
                  'stopRun',
                  `${run!.id}.1`,
                );
                assert.match(String(stop.done ?? stop.asked), /It is stopped/u);
                const late = await press(who.visit, outing, 'sayYes', ask!.id);
                assert.equal(await levies(outing), 0, late.asked);
                assert.equal(
                  (await walk.run(workflowId)).some(
                    ({ reason }) => reason === 'stopped-by-person',
                  ),
                  true,
                );
              },
            );

            await t.test(
              'a run that lost a right stands still, and goes on once an owner signs that it may',
              async () => {
                const outing = await back('Later', '265');
                await pool.query(
                  `UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp() FROM platform.current_policy_roles r
                    WHERE r.role_id=m.role_id AND r.role_key=$1 AND m.revoked_at IS NULL`,
                  [`flow-${workflowId}`],
                );
                const runOf = () =>
                  rows<{ id: string; reason: string }>(
                    'SELECT r.run_id AS id, r.reason FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (instance_id) WHERE i.trigger_record_id=$1',
                    outing,
                  );
                await work(async () => Boolean((await runOf())[0]?.reason));
                const [run] = await runOf();
                assert.equal(run?.reason, 'current-policy-refused');
                await walk.robotMay(workflowId, [['outing', 'read']], 'again');
                // Not by hand, and not by the press that is for a store without passkeys.
                await assert.rejects(
                  pool.query(
                    "UPDATE platform.workflow_runs SET status='RUNNABLE', reason=NULL WHERE run_id=$1",
                    [run.id],
                  ),
                  /requires its current staff Retry decision/u,
                );
                assert.equal(
                  await withTrustedRequestTransaction(
                    f.review!.runtime,
                    await walk.ownerNow(),
                    async (client) =>
                      (
                        await client.query<{ went: boolean }>(
                          'SELECT platform.workflow_try_again($1) AS went',
                          [run.id],
                        )
                      ).rows[0]!.went,
                  ),
                  false,
                );
                const read = await walk.signs(who.owner, {
                  kind: 'retry',
                  outcome: 'retry',
                  company: f.company,
                  targets: [run.id],
                });
                assert.equal(
                  read.terms.targets[0]!.stoodStillFor,
                  'The role of the workflow does not let it do this, or it has none, or who approved it may not. The list of clocks says which.',
                );
                assert.match(
                  String(read.terms.targets[0]!.whatHappens),
                  /It goes on where it stood/u,
                );
                await f.review!.activations();
                await asked(outing);
                assert.equal((await asks(outing))[0]?.status, 'open');
              },
            );

            await t.test(
              'a new version while a run is open: the old run stands still, and says so',
              async () => {
                const outing = await back('Fourth', '280');
                await asked(outing);
                const [ask] = await asks(outing);
                await walk.live(
                  await walk.written({
                    ...made,
                    body: made.body.replace('<= 250', '<= 255'),
                  }),
                  second,
                );
                await work(
                  async () =>
                    (await walk.run(workflowId))[0]?.status === 'SUSPENDED',
                );
                assert.deepEqual((await walk.run(workflowId))[0], {
                  status: 'SUSPENDED',
                  reason: 'stale-release-pin',
                });
                const late = await press(who.visit, outing, 'sayYes', ask!.id);
                assert.equal(await levies(outing), 0, late.asked);
                const under = await back('Fifth', '252');
                const over = await back('Sixth', '256');
                await asked(over);
                await work(async () => {
                  const [one] = await rows<{ status: string }>(
                    'SELECT r.status FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (instance_id) WHERE i.trigger_record_id=$1',
                    under,
                  );
                  return one?.status === 'COMPLETED';
                });
                assert.equal((await asks(under)).length, 0);
                assert.equal((await asks(over)).length, 1);
              },
            );

            await t.test(
              'shut again: nothing starts, goes on, or is answered, also past the application, and the page says so',
              async () => {
                const outing = await back('Seventh', '290');
                await asked(outing);
                const [ask] = await asks(outing);
                assert.equal(ask?.status, 'open');
                // One more waits for its turn: this hour is full.
                const limit = (hour: number) =>
                  pool.query(
                    'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour=$1',
                    [hour],
                  );
                await limit(1);
                const later = await back('Later still', '291');
                await work(
                  async () =>
                    (
                      await rows(
                        `SELECT 1 FROM platform.workflow_deferred_starts q JOIN platform.workflow_instances i USING (instance_id)
                          WHERE i.trigger_record_id=$1 AND q.disposition='deferred'`,
                        later,
                      )
                    ).length > 0,
                );
                /** How many runs begin by the worker's login, once its turn has
                 * come and nothing else is new. Undone after it was counted. */
                const begins = async () => {
                  const client = await pool.connect();
                  try {
                    await client.query('BEGIN');
                    await client.query(
                      `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
                      walk.scope,
                    );
                    await client.query(
                      'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour=600',
                    );
                    await client.query(
                      "UPDATE platform.workflow_deferred_starts SET not_before='2000-01-01' WHERE disposition='deferred'",
                    );
                    await client.query(
                      'SET LOCAL ROLE north_star_workflow_worker',
                    );
                    const { rows: begun } = await client.query<{ n: number }>(
                      'SELECT platform.workflow_resume_capacity() AS n',
                    );
                    return begun[0]!.n;
                  } finally {
                    await client.query('ROLLBACK');
                    client.release();
                  }
                };
                const [stale] = await rows<{
                  id: string;
                  fence: string;
                  steps: number;
                }>(
                  "SELECT run_id AS id, execution_fence AS fence, (SELECT count(*)::int FROM platform.workflow_journal j WHERE j.run_id=r.run_id AND j.kind IN ('REQUEST','RESULT')) AS steps FROM platform.workflow_runs r WHERE status='SUSPENDED' AND reason='stale-release-pin' LIMIT 1",
                );
                assert.ok(stale);
                const [{ run, digest }] = (await rows<{
                  run: string;
                  digest: string;
                }>(
                  'SELECT run_id AS run, plan_digest AS digest FROM platform.workflow_proposals WHERE proposal_id=$1',
                  ask.id,
                )) as [{ run: string; digest: string }];
                /** Each door as the pages' own login finds it, for the owner. */
                const doors = async () => {
                  const owner = await walk.ownerNow();
                  const says = (sql: string, ...values: unknown[]) =>
                    withTrustedRequestTransaction(
                      f.review!.runtime,
                      owner,
                      async (client) => {
                        const { rows: found } = await client.query<{
                          said: unknown;
                        }>(sql, values);
                        throw new Undone(found[0]?.said);
                      },
                    ).catch((error: unknown) => {
                      if (error instanceof Undone) return error.said;
                      throw error;
                    });
                  const count = (from: string, ...values: unknown[]) =>
                    says(
                      `SELECT count(*) > 0 AS said FROM platform.${from}`,
                      ...values,
                    );
                  return {
                    answer: await says(
                      'SELECT answer AS said FROM platform.workflow_take_proposal($1,$2)',
                      ask.id,
                      digest,
                    ),
                    asks: await count(
                      'workflow_proposal_rows(NULL,NULL,NULL,9)',
                    ),
                    runs: await count(
                      'workflow_run_rows(NULL,NULL,NULL,9,false)',
                    ),
                    // What an owner could sign for, and what its maker would like.
                    wishes: await count('standing_yes_askers($1)', f.company),
                    mayStop: await says(
                      'SELECT platform.workflow_may_stop() AS said',
                    ),
                    stops: await says(
                      'SELECT platform.workflow_stop_run($1) AS said',
                      run,
                    ),
                    // The older way to end a run that stands still.
                    ends: await says(
                      "SELECT platform.workflow_apply_remedy($1,$2,NULL,'cancel',$3) AS said",
                      stale.id,
                      stale.fence,
                      stale.steps,
                    ),
                    begins: await begins(),
                  };
                };
                assert.deepEqual(await doors(), {
                  answer: 'taken',
                  asks: true,
                  runs: true,
                  wishes: true,
                  mayStop: true,
                  stops: true,
                  ends: true,
                  begins: 1,
                });
                await closePrograms(pool);
                try {
                  assert.deepEqual(await doors(), {
                    answer: 'closed',
                    asks: false,
                    runs: false,
                    wishes: false,
                    mayStop: false,
                    stops: false,
                    ends: false,
                    begins: 0,
                  });
                  const shown = visibleText(
                    (await who.visit(walk.page('outing', outing))).html,
                  );
                  assert.match(
                    shown,
                    /Workflows and apps of your company are not open here yet/u,
                  );
                  for (const act of ['sayYes', 'sayNo', 'stopRun'])
                    assert.match(
                      (await press(who.visit, outing, act, ask.id)).asked,
                      NOT_OPEN,
                      act,
                    );
                  const before = await rows(
                    'SELECT count(*)::int AS n FROM platform.workflow_instances',
                  );
                  await back('Eighth', '400');
                  await work();
                  // Whoever has the worker's login and asks for it by hand.
                  const worker = new pg.Pool({
                    connectionString: f.review!.databaseUrl(
                      'north_star_workflow_worker',
                    ),
                    max: 1,
                  });
                  try {
                    await assert.rejects(
                      new PostgresWorkflowConsumer(worker).claim({
                        tenant_id: f.realm.tenantId,
                        environment_id: f.realm.environmentId,
                      }),
                      /programs\.closed/u,
                    );
                  } finally {
                    await worker.end();
                  }
                  assert.deepEqual(
                    await rows(
                      'SELECT count(*)::int AS n FROM platform.workflow_instances',
                    ),
                    before,
                  );
                  assert.equal((await asks(outing))[0]!.status, 'open');
                } finally {
                  await openPrograms(pool);
                  await limit(600);
                }
              },
            );

            await t.test(
              'a faulty workflow is taken off while programs are shut; open again, nothing of it goes on, and the other one does',
              async () => {
                const other = 'levy-beside';
                await walk.live(
                  await walk.written({ ...made, workflowId: other }),
                  second,
                );
                await walk.robotMay(other, [['outing', 'read']]);
                /** What each of the two did about this record. */
                const about = async (record: string) =>
                  Object.fromEntries(
                    (
                      await rows<{ workflow: string; runs: number }>(
                        `SELECT i.workflow_id AS workflow, count(r.run_id)::int AS runs FROM platform.workflow_instances i
                           LEFT JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id)
                          WHERE i.trigger_record_id=$1 GROUP BY 1`,
                        record,
                      )
                    ).map(({ workflow, runs }) => [workflow, runs]),
                  );
                /** Runs of the faulty one that are not at rest, and how many it has. */
                const faulty = async () => ({
                  all: (await walk.run(workflowId)).length,
                  moving: (await walk.run(workflowId)).filter(
                    ({ status }) =>
                      !['QUARANTINED', 'SUSPENDED', 'CANCELLED'].includes(
                        status,
                      ) && status !== 'COMPLETED',
                  ).length,
                });
                // Each asks one thing about the outing, and one about its zibbet.
                const open = await back('Ninth', '300');
                await work(async () => (await asks(open)).length === 2);
                const [ask] = await rows<{ id: string }>(
                  'SELECT proposal_id AS id FROM platform.workflow_proposals WHERE record_id=$1 AND workflow_id=$2',
                  open,
                  workflowId,
                );
                // It failed sixty-four times,
                const failing = await pool.connect();
                try {
                  await failing.query('BEGIN');
                  await failing.query(
                    "SET LOCAL session_replication_role='replica'",
                  );
                  await failing.query(
                    'CREATE TEMP TABLE failed ON COMMIT DROP AS SELECT gen_random_uuid() AS run,gen_random_uuid() AS instance FROM generate_series(1,64)',
                  );
                  for (const [table, patch] of [
                    [
                      'workflow_instances',
                      `'instance_id',failed.instance,'event_id',gen_random_uuid(),'trigger_record_id',gen_random_uuid(),
                        'creation_occurrence_id',CASE WHEN row.creation_occurrence_id IS NOT NULL THEN gen_random_uuid() END`,
                    ],
                    [
                      'workflow_runs',
                      `'instance_id',failed.instance,'run_id',failed.run,'status','QUARANTINED','reason','current-policy-refused'`,
                    ],
                  ])
                    await failing.query(
                      `INSERT INTO platform.${table!}
                       SELECT (jsonb_populate_record(row,jsonb_build_object(${patch!}))).*
                         FROM platform.${table!} row CROSS JOIN failed
                        WHERE row.instance_id=(SELECT instance_id FROM platform.workflow_instances WHERE trigger_record_id=$1 AND workflow_id=$2)`,
                      [open, workflowId],
                    );
                  await failing.query('COMMIT');
                } finally {
                  failing.release();
                }
                // one start waits for its turn,
                const hour = (starts: number) =>
                  pool.query(
                    'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour=$1',
                    [starts],
                  );
                await hour(1);
                const waiting = await back('Tenth', '301');
                await work(
                  async () => Object.keys(await about(waiting)).length === 2,
                );
                // and then somebody shuts the word.
                await closePrograms(pool);
                await hour(600);
                await pool.query(
                  "UPDATE platform.workflow_deferred_starts SET not_before='2000-01-01' WHERE disposition='deferred'",
                );
                const meanwhile = await back('Eleventh', '302');
                const before = await faulty();
                try {
                  const preparation = await walk.sent({
                    kind: 'saveWorkflow',
                    workflow: { workflowId, takenOff: true },
                  });
                  assert.ok(
                    (await walk.offered(second)).includes(preparation),
                    'the change that takes it off is not on Decisions',
                  );
                  await walk.signs(second, {
                    kind: 'customize',
                    company: null,
                    targets: [preparation],
                  });
                  await walk.goesLive();
                } finally {
                  await openPrograms(pool);
                }
                const next = await back('Twelfth', '303');
                await work(async () => (await asks(next)).length === 1);
                assert.deepEqual(await about(next), { [other]: 1 });
                // Nothing of it begins, goes on, or is asked any more.
                assert.deepEqual(await about(waiting), {
                  [workflowId]: 0,
                  [other]: 0,
                });
                assert.deepEqual(await about(meanwhile), {});
                assert.deepEqual(await faulty(), {
                  all: before.all,
                  moving: 0,
                });
                const listed = await withTrustedRequestTransaction(
                  f.review!.runtime,
                  await walk.ownerNow(),
                  async (client) =>
                    (
                      await client.query<{ workflow: string }>(
                        'SELECT DISTINCT workflow_id AS workflow FROM platform.workflow_proposal_rows(NULL,NULL,NULL,99)',
                      )
                    ).rows.map(({ workflow }) => workflow),
                );
                assert.deepEqual(listed, [other]);
                await press(who.visit, open, 'sayYes', ask!.id);
                assert.equal(await levies(open), 0);
                const [stood] = await rows<{ id: string }>(
                  "SELECT run_id AS id FROM platform.workflow_runs WHERE workflow_id=$1 AND status='QUARANTINED' LIMIT 1",
                  workflowId,
                );
                await assert.rejects(
                  pool.query(
                    "UPDATE platform.workflow_runs SET status='RUNNABLE', reason=NULL WHERE run_id=$1",
                    [stood!.id],
                  ),
                  /requires its current staff Retry decision/u,
                );
                await assert.rejects(
                  walk.signs(second, {
                    kind: 'retry',
                    outcome: 'retry',
                    company: f.company,
                    targets: [stood!.id],
                  }),
                  /decision target unavailable/u,
                );
              },
            );
          } finally {
            await programs.close();
          }
          /** Reads outings and may do nothing with them. */
          async function reader() {
            const principal = randomUUID();
            const role = randomUUID();
            await pool.query(
              `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
                 VALUES($1,$2,$3,$4,'Reader','attended handoff','active')`,
              [...walk.scope, principal, randomBytes(32)],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'reads-outings')`,
              [...walk.scope, role],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id FROM platform.current_policy_permission_grants g
                   JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
                  WHERE (g.tenant_id,g.environment_id,r.role_key)=($1,$2,'staff-owner') AND g.revoked_at IS NULL
                    AND (g.permission_id LIKE 'northstar.runtime:%' OR g.permission_id LIKE '%\\_read')`,
              [...walk.scope, role],
            );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)',
              [...walk.scope, principal, role],
            );
            return visitAs(principal);
          }
        },
        {
          drafts: true,
          customize: {
            openKinds: () =>
              opened ? openedForOwner() : Promise.resolve(openReviewKinds()),
          },
          initial: { authored, compiled },
        },
      );
    } finally {
      listed();
      await keeper?.stop();
    }
  },
);
