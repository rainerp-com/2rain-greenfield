// postgres-suite: postgres-908 (estimate 120 s)
/**
 * ROLE-OUTLIVES-1: what becomes of the role an owner gave to a workflow once
 * the workflow is taken off the design, in the real sign-in, on types that no
 * code names. The list still shows it and an owner takes it away; nothing that
 * has the ID later works with it, also not the same program after a step back.
 * One that only rests, or is changed in place, keeps its role. It is the only
 * workflow there is: the list stays when it goes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import pg from 'pg';

import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { CLOCK_SOURCE } from '../../packages/canonical-model/src/clock-source.js';
import { companyCodeRunsIn } from '../../packages/postgres-provider/src/company-code-place.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { engineForm } from '../helpers/engine-press.js';
import {
  asOpened,
  openAll,
  openedForOwner,
  programsWalk,
} from '../helpers/programs-walk.js';
import { roomThatComesAndGoes } from '../helpers/room-that-comes-and-goes.js';
import { readyList } from '../helpers/source-lists.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { CUSTOMIZE } from '../helpers/staff-engine-part.js';
import { field as hidden } from '../helpers/staff-preview-client.js';
import { stepBackRequest } from '../helpers/step-back-world.js';
import { visibleText } from '../helpers/visible-text.js';
import { DAY, J, levyOver250, RAISE } from '../helpers/workflow-flow-text.js';
import {
  entity,
  flowRelease,
  type FlowMade,
} from '../helpers/workflow-flow-world.js';

const LIST = 'northstar.app:surface.custom_clocks_list';
const TAKE_AWAY = 'No role: take it away';
const role = (label: string, ...types: string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: label.toLowerCase().replaceAll(' ', '-'),
    label,
    applicationPermissions: types.map(
      (type) => `northstar.app:permission.custom_${type}_read`,
    ),
    choices: ['app'],
  },
});
const ROLES = [
  role('Yard robot', 'outing', 'zibbet'),
  role('Narrow robot', 'outing'),
];

/** Another program under the same ID: it reads nothing, and only asks. */
function onlyAsks(): FlowMade {
  const { workflowId, trigger, fixtures } = levyOver250();
  const { event } = fixtures[0]!;
  const says = 'It is back.';
  return {
    workflowId,
    trigger,
    grants: { operations: [], queries: [], proposes: [RAISE] },
    body: `
  const ticket = sdk.propose(${J(RAISE)}, { recordId: event.recordId }, ${J(says)});
  if (sdk.waitFor([{ milliseconds: ${String(DAY)} }, { ticket }]).branch === 0) sdk.withdraw(ticket);
`,
    fixtures: [
      {
        event: { ...event, eventId: randomUUID() },
        effects: [
          {
            call: {
              kind: 'propose',
              act: RAISE,
              input: { recordId: event.recordId },
              says,
            },
            result: 0,
          },
          {
            call: {
              kind: 'waitFor',
              branches: [{ milliseconds: DAY }, { ticket: 0 }],
            },
            result: {
              branch: 1,
              tickets: [{ ticket: 0, answer: 'declined', recordId: null }],
            },
          },
        ],
      },
    ],
  };
}

/** The same ID, changed in place into one that a clock starts: it takes no role. */
function byTheClock(): FlowMade {
  const event = {
    type: 'clock',
    eventId: randomUUID(),
    clockId: randomUUID(),
    day: '2027-01-04',
    dueAt: '2027-01-04T12:00:00.000Z',
    late: 'false',
    recordTypeId: '',
    recordId: '',
    legalEntityId: randomUUID(),
  };
  return {
    workflowId: levyOver250().workflowId,
    trigger: { kind: 'clock', triggerVersion: 'v1' },
    grants: { operations: [], queries: [] },
    body: `
  sdk.now();
`,
    fixtures: [
      {
        event,
        effects: [
          { call: { kind: 'now' }, result: '2027-01-04T12:00:02.000Z' },
        ],
      },
    ],
  };
}

test(
  'the role of a workflow that was taken off is seen, used by nobody, and taken away',
  { timeout: 900_000 },
  async (t) => {
    const { authored: drawn, compiled } = flowRelease(ROLES);
    const authored = { ...drawn, package: hireBase().package };
    companyCodeRunsIn(roomThatComesAndGoes().room);
    const listed = asOpened();
    try {
      await withStaffBrowser(
        async (f) => {
          const walk = await programsWalk(f);
          const { who, scope } = walk;
          const [tenant, environment] = scope as [string, string];
          const made = levyOver250();
          const { workflowId } = made;
          const robot = workflowAutomationPrincipal(
            tenant,
            environment,
            workflowId,
          );
          const programs = await walk.programs();
          const verifier = new pg.Pool({
            connectionString: f.review!.databaseUrl(
              'north_star_activation_verifier',
            ),
            max: 2,
          });
          const one = async <T>(sql: string, ...values: unknown[]) =>
            (await f.pool.query<{ v: T }>(sql, values)).rows[0]?.v;
          try {
            await openAll(f.pool, scope);
            await f.pool.query(
              `INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,ruling)
                 VALUES($1,$2,'requireApproval',true,'test ruling')`,
              [...scope],
            );
            const saved = await walk.written(made);
            await walk.live(saved);
            const second = await walk.secondOwner();
            const { patches } = readyList(CLOCK_SOURCE)(
              flowRelease([...ROLES, saved]).authored,
            ) as { patches: Record<string, unknown>[] };
            const button = patches.find(
              ({ target }) =>
                (target as { action?: string } | undefined)?.action ===
                'giveWorkflowRole',
            )!;
            await walk.live(
              { kind: 'changeSet', patches: [patches[0], button] },
              second,
            );
            const actionId = String(button.actionId);
            const path = (await who.visit(`/?surface=${LIST}`)).location!;
            const list = async () => visibleText((await who.visit(path)).html);
            const press = async (label: string) => {
              const on = { stepButton: actionId, stepRow: workflowId };
              const at = await who.visit(path, on);
              const offers = [
                ...at.html.matchAll(
                  /<option value="([^"]+)"[^>]*>([^<]*)<\/option>/gu,
                ),
              ].map(([, id, words]) => [words!, id!] as const);
              const names = offers.map(([words]) => words);
              const chosen = offers.find(([words]) => words === label)?.[1];
              if (!chosen) return { names, review: '', said: '' };
              const review = await who.visit(path, {
                ...on,
                stepStage: 'review',
                'ask:role': chosen,
              });
              const done = await who.visit(
                path,
                engineForm(review.html, 'review'),
              );
              return {
                names,
                review: visibleText(review.html),
                said: visibleText(done.html),
              };
            };
            const choice = () =>
              one<string>(
                'SELECT choice_id::text AS v FROM platform.workflow_roles WHERE proof_id IS NULL AND dropped_at IS NULL',
              );
            const holds = () =>
              one<string>(
                `SELECT count(*)::text AS v FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL`,
                robot,
              );
            const elsewhere = randomUUID();
            /** Whether what was signed last there is still for what runs now. */
            const counts = (company: string) =>
              one<boolean>(
                `SELECT left_at IS NULL AS v FROM platform.workflow_roles
                  WHERE company_id=$1 AND proof_id IS NOT NULL ORDER BY signed_at DESC LIMIT 1`,
                company,
              );
            /** What the last passkey for this choice said counts from now on. */
            const applied = async (target: string) => {
              await applyStaffDecision(verifier, f.realm, {
                proof_id: (await one<string>(
                  'SELECT proof_id::text AS v FROM platform.staff_decision_proofs WHERE $1=ANY(target_ids) ORDER BY authenticated_at DESC LIMIT 1',
                  target,
                )) as never,
                decision_kind: 'connectionActivate',
                company_id: f.company,
              });
              await who.signInAgain();
            };
            const sign = async () => {
              const target = (await choice())!;
              const { terms } = await walk.signs(who.owner, {
                kind: 'connectionActivate',
                company: f.company,
                targets: [target],
                outcome: 'activate',
              });
              await applied(target);
              return JSON.stringify(terms.targets[0]);
            };
            const trip = async (name: string) => {
              const zibbet = await walk.create('zibbet', { name });
              const outing = await walk.create(
                'outing',
                {
                  name,
                  hours_used: '260',
                  levy_quantity: '10',
                  levy_price: '2',
                },
                { zibbet },
              );
              await walk.move('outing', 'came_back', outing);
              for (let n = 0; n < 6; n += 1) await programs.worker.poll();
              return (await walk.run(workflowId))[0];
            };
            const runs = async () => (await walk.run(workflowId)).length;
            const refused = {
              status: 'SUSPENDED',
              reason: 'current-policy-refused',
            };
            const works = { status: 'WAITING', reason: null };
            const stepBack = async () => {
              const page = await who.visit(CUSTOMIZE);
              const panel = page.html.slice(
                page.html.indexOf('data-step-back-of'),
              );
              await who.visit(CUSTOMIZE, {
                action: 'askStepBack',
                releaseId: hidden(panel, 'releaseId'),
                fence: hidden(panel, 'fence'),
              });
              await f.review!.prepareRequested();
              const { preparation, detail } = await stepBackRequest(f.pool);
              assert.ok(preparation, String(detail));
              await walk.signs(second, {
                kind: 'customize',
                company: null,
                targets: [preparation],
              });
              await walk.goesLive();
            };
            const takeOff = () =>
              walk.live(
                {
                  kind: 'saveWorkflow',
                  workflow: { workflowId, takenOff: true },
                },
                second,
              );

            await press('Yard robot');
            await sign();
            assert.deepEqual(await trip('First'), works);

            await t.test(
              'one that rests keeps its role, and one changed in place',
              async () => {
                await walk.live(
                  {
                    kind: 'requireApproval',
                    entity: entity('zibbet'),
                    action: 'Needs service',
                  },
                  second,
                );
                const before = await runs();
                await trip('While it rests');
                assert.equal(await runs(), before);
                assert.match(
                  await list(),
                  /This workflow rests, and keeps its role “Yard robot”/u,
                );
                assert.equal(await holds(), '1');
                await stepBack();
                assert.match(await list(), /It has the role “Yard robot”\./u);
                assert.deepEqual(await trip('Rested'), works);
                // The same ID in one change: a later version of it, as ever.
                await walk.live(
                  await walk.written({ ...made, body: `${made.body}\n` }),
                  second,
                );
                assert.deepEqual(await trip('Changed'), works);
              },
            );

            await t.test('taken off, the list shows its role', async () => {
              // A choice that waits for its passkey goes with the workflow.
              await press('Narrow robot');
              assert.ok(await choice());
              // Another company gave it a role too.
              await f.pool.query(
                `INSERT INTO platform.workflow_roles(tenant_id,environment_id,company_id,workflow_id,role_version,role_key,label,grants,chosen_by,proof_id,signed_at)
                   SELECT tenant_id,environment_id,$1,workflow_id,role_version,role_key,label,grants,chosen_by,proof_id,signed_at
                     FROM platform.workflow_roles WHERE proof_id IS NOT NULL`,
                [elsewhere],
              );
              assert.equal(await counts(elsewhere), true);
              await takeOff();
              assert.equal(await counts(elsewhere), false);
              assert.equal(await choice(), undefined);
              assert.equal(await holds(), '1');
              assert.match(
                await list(),
                /This workflow is not there any more, its role is: “Yard robot”\./u,
              );
              assert.deepEqual((await press('')).names, [TAKE_AWAY]);
            });

            await t.test(
              'the same program is back by a step back, and needs a new yes',
              async () => {
                await stepBack();
                assert.match(
                  await list(),
                  /The role “Yard robot” was given to another workflow with this ID, which was taken off/u,
                );
                assert.deepEqual(await trip('Back'), refused);
                await press('Yard robot');
                assert.doesNotMatch(await sign(), /untilNow/u);
                // A yes counts in its own company alone.
                assert.equal(await counts(f.company), true);
                assert.equal(await counts(elsewhere), false);
                assert.match(await list(), /It has the role “Yard robot”\./u);
                assert.deepEqual(await trip('Signed again'), works);
              },
            );

            await t.test(
              'another program under the same ID works with nothing of it',
              async () => {
                await takeOff();
                await walk.live(await walk.written(onlyAsks()), second);
                assert.equal(await holds(), '1');
                assert.deepEqual(await trip('Another'), refused);
                const { review, said } = await press(TAKE_AWAY);
                assert.match(said, /Taking the role from/u);
                assert.match(
                  review,
                  /Nothing works with the role “Yard robot” here.* The workflow that is here now stands still until then/u,
                );
                assert.match(
                  await sign(),
                  /was taken off the design.*that one does the steps that need no role/u,
                );
                assert.equal(await holds(), '0');
                assert.doesNotMatch(await list(), /Yard robot/u);
                // It needs no role, and what another one had holds it up no more.
                assert.deepEqual(await trip('Without'), works);
              },
            );

            await t.test(
              'taken away while another owner’s yes is just going in, it stops what that yes gave',
              async () => {
                await press('Yard robot');
                const given = (await choice())!;
                await walk.signs(who.owner, {
                  kind: 'connectionActivate',
                  company: f.company,
                  targets: [given],
                  outcome: 'activate',
                });
                const waits = async (words: string) => {
                  for (let n = 0; n < 600; n += 1) {
                    const now = await one<boolean>(
                      `SELECT EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database()
                         AND pid<>pg_backend_pid() AND wait_event_type='Lock' AND strpos(query,$1)>0) AS v`,
                      words,
                    );
                    if (now) return;
                    await sleep(50);
                  }
                  assert.fail(`${words} never waited`);
                };
                // Past the page, which looks again by itself: as its login.
                const takes = async () => {
                  const other = await f.pool.connect();
                  try {
                    await other.query('BEGIN');
                    await other.query(
                      `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)`,
                      [...scope, who.owner],
                    );
                    await other.query('SET LOCAL ROLE north_star_runtime');
                    const { rows } = await other.query<{ v: string }>(
                      'SELECT platform.workflow_role_put($1,$2,NULL) AS v',
                      [f.company, workflowId],
                    );
                    await other.query('COMMIT');
                    return rows[0]!.v;
                  } catch (error) {
                    await other.query('ROLLBACK');
                    throw error;
                  } finally {
                    other.release();
                  }
                };
                // The yes stops half way: the choice is signed, the robot has nothing yet.
                const held = await f.pool.connect();
                try {
                  await held.query('BEGIN');
                  await held.query(
                    'LOCK TABLE platform.current_policy_memberships IN SHARE MODE',
                  );
                  const yes = applied(given);
                  await waits('staff_');
                  const taken = takes();
                  await waits('workflow_role_put');
                  await held.query('COMMIT');
                  await yes;
                  assert.equal(await taken, 'needsPasskey');
                } finally {
                  held.release();
                }
                assert.equal(await holds(), '1');
                assert.match(await sign(), /It stops at its next step/u);
                assert.equal(await holds(), '0');
                assert.deepEqual(await trip('Taken away'), refused);
              },
            );

            await t.test(
              'what starts it takes no role now: the yes says that it runs on',
              async () => {
                await walk.live(saved, second);
                await press('Narrow robot');
                await sign();
                await walk.live(await walk.written(byTheClock()), second);
                assert.match(
                  await list(),
                  /What starts this workflow now takes no role, and it still has one: “Narrow robot”\./u,
                );
                const { names, review } = await press(TAKE_AWAY);
                assert.deepEqual(names, [TAKE_AWAY]);
                assert.match(review, /Nothing works with the role “Narrow/u);
                const signed = await sign();
                assert.match(signed, /The workflow itself runs on\./u);
                assert.doesNotMatch(signed, /stops at its next step/u);
                assert.equal(await holds(), '0');
              },
            );

            await t.test(
              'taken off, and its role taken away by clicking',
              async () => {
                await walk.live(saved, second);
                await press('Narrow robot');
                await sign();
                await takeOff();
                assert.match(await list(), /its role is: “Narrow robot”/u);
                const browser = await launchStaffBrowser(f);
                try {
                  const { page } = await ownerPageFor(browser, f);
                  await page.goto(f.realm.erpOrigin + path);
                  await page
                    .locator('tr, li, article')
                    .filter({ hasText: 'This workflow is not there any more' })
                    .last()
                    .getByRole('button', { name: 'Give it a role' })
                    .click();
                  await page
                    .getByLabel('Role for the workflow')
                    .selectOption({ label: TAKE_AWAY });
                  await page.getByRole('button', { name: 'Review' }).click();
                  await page
                    .getByText('Nothing works with the role “Narrow robot”')
                    .waitFor();
                  await page.locator('form[data-step-review] button').click();
                  await page.getByText('Taking the role from').waitFor();
                  await page.goto(f.realm.identityOrigin + '/decisions');
                  await page
                    .locator('select[name=kind]')
                    .selectOption({ label: 'Connect a provider account' });
                  const target = (await choice())!;
                  await page.getByLabel('Target IDs').fill(target);
                  await page
                    .getByLabel('Company ID for a company-scoped decision')
                    .fill(f.company);
                  await page
                    .getByRole('button', { name: 'Review terms' })
                    .click();
                  await page
                    .locator('#terms')
                    .getByText('was taken off the design')
                    .waitFor();
                  await page
                    .getByRole('button', {
                      name: 'Confirm with passkey',
                      exact: true,
                    })
                    .click();
                  await page
                    .getByText(/Confirmed\. Decision reference /u)
                    .waitFor();
                  await applied(target);
                } finally {
                  await browser.close();
                }
                assert.equal(await holds(), '0');
                const now = await list();
                assert.match(now, /Clocks/u);
                assert.doesNotMatch(now, /levy-over-250/u);
              },
            );
          } finally {
            await programs.close();
            await verifier.end();
          }
        },
        {
          drafts: true,
          customize: {
            openKinds: async () => {
              const opened = await openedForOwner();
              const more = ['requireApproval', ...opened.byPerson];
              return { byPerson: more, byAssistant: more, inSet: more };
            },
          },
          initial: { authored, compiled },
        },
      );
    } finally {
      listed();
    }
  },
);
