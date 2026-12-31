// postgres-suite: postgres-990 (estimate 300 s)
/**
 * PROGRAMS-ROLE-1: an owner gives a workflow that a record starts a role made
 * for programs, by the button on the list of clocks and with their passkey, in
 * the real sign-in, on types that no code names. It works by that role alone;
 * it stops when the role is taken away; a new version that names more gets no
 * wider role. With the word off, all of it is shut, also past the application.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { CLOCK_SOURCE } from '../../packages/canonical-model/src/clock-source.js';
import { companyCodeRunsIn } from '../../packages/postgres-provider/src/company-code-place.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { engineForm } from '../helpers/engine-press.js';
import { closePrograms, openPrograms } from '../helpers/programs-word.js';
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
import { visibleText } from '../helpers/visible-text.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { DAY, J, levyOver250 } from '../helpers/workflow-flow-text.js';
import {
  companyOf,
  entity,
  flowRelease,
  query,
  type FlowMade,
} from '../helpers/workflow-flow-world.js';

const LIST = 'northstar.app:surface.custom_clocks_list';
const reads = (...types: string[]) =>
  types.map((type) => `northstar.app:permission.custom_${type}_read`);
const role = (
  label: string,
  applicationPermissions: string[],
  choices?: string[],
) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: label.toLowerCase().replaceAll(' ', '-'),
    label,
    applicationPermissions,
    ...(choices && { choices }),
  },
});
/** The same workflow, and it looks for a quillon first. */
function alsoReads(made: FlowMade): FlowMade {
  const get = query('quillon_get');
  const company = companyOf('quillon_get');
  const [example] = made.fixtures as {
    event: { recordId: string; legalEntityId: string };
    effects: { call: unknown; result: unknown }[];
  }[];
  const { recordId, legalEntityId } = example!.event;
  // What it asks for is numbered by its steps: one more stands before them.
  const later = JSON.parse(J(example!.effects)) as {
    call: { kind: string; branches?: { ticket?: number }[] };
    result: unknown;
  }[];
  for (const one of later) {
    if (one.call.kind === 'propose') one.result = Number(one.result) + 1;
    for (const branch of one.call.branches ?? [])
      if (branch.ticket !== undefined) branch.ticket += 1;
    for (const ticket of (one.result as { tickets?: { ticket: number }[] })
      .tickets ?? [])
      ticket.ticket += 1;
  }
  return {
    ...made,
    grants: { ...made.grants, queries: [...made.grants.queries, get].sort() },
    body: `
  sdk.query(${J(get)}, { recordId: event.recordId, ${J(company)}: event.legalEntityId });${made.body}`,
    fixtures: [
      {
        event: { ...example!.event, eventId: randomUUID() },
        effects: [
          {
            call: {
              kind: 'query',
              id: get,
              input: { recordId, [company]: legalEntityId },
            },
            result: { outcome: 'exact', records: [] },
          },
          ...later,
        ],
      },
    ],
  };
}
const ROLES = [
  role('Yard robot', reads('outing', 'zibbet'), ['app']),
  role('Narrow robot', reads('outing'), ['app']),
  role('Yard hand', reads('outing', 'zibbet')),
];

test(
  'an owner gives a workflow a role, and takes it away',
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
          const login = (user: string) =>
            new pg.Pool({
              connectionString: f.review!.databaseUrl(user),
              max: 2,
            });
          const [verifier, runtime] = [
            login('north_star_activation_verifier'),
            login('north_star_runtime'),
          ];
          const asRuntime = async (
            person: string,
            sql: string,
            values: readonly unknown[],
          ) => {
            const client = await runtime.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)`,
                [tenant, environment, person],
              );
              await client.query(sql, [...values]);
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          };
          const works = async (passes = 6) => {
            for (let n = 0; n < passes; n += 1) await programs.worker.poll();
          };
          const one = async <T>(sql: string, ...values: unknown[]) =>
            (await f.pool.query<{ v: T }>(sql, values)).rows[0]?.v;
          try {
            await openAll(f.pool, scope);
            const saved = await walk.written(made);
            await walk.live(saved);
            await t.test('the yes to the workflow says what for', async () => {
              assert.match(
                String(
                  await one(
                    `SELECT terms#>>'{targets,0,whatItsProgramsDo}' AS v FROM platform.staff_decision_proofs WHERE terms#>'{targets,0}' ? 'whatItsProgramsDo'`,
                  ),
                ),
                /needs a role of its own: one made for programs that lets it read Outing/u,
              );
            });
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
            // As the menu opens it: with the company that this person works in.
            const path = (await who.visit(`/?surface=${LIST}`)).location!;
            const list = async () => visibleText((await who.visit(path)).html);
            /** Presses the button; what the page offers, and what it says then. */
            const press = async (label: string) => {
              const at = await who.visit(path, {
                stepButton: actionId,
                stepRow: workflowId,
              });
              const offers = [
                ...at.html.matchAll(
                  /<option value="([^"]*)"[^>]*>([^<]*)<\/option>/gu,
                ),
              ].map(([, id, words]) => [words!, id!] as const);
              const chosen = offers.find(([words]) => words === label)?.[1];
              const names = offers.flatMap(([words, id]) =>
                id ? [words] : [],
              );
              if (!chosen)
                return { names, said: visibleText(at.html), html: at.html };
              const review = await who.visit(path, {
                stepButton: actionId,
                stepRow: workflowId,
                stepStage: 'review',
                'ask:role': chosen,
              });
              const form = engineForm(review.html, 'review');
              const done = form.stepDigest
                ? await who.visit(path, form)
                : review;
              return {
                names,
                review: visibleText(review.html),
                said: visibleText(done.html),
                html: done.html,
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
            /** The owner reads it on Decisions and gives their passkey. */
            const sign = async (
              meanwhile: () => Promise<unknown> = () => Promise.resolve(),
            ) => {
              const target = (await choice())!;
              const { terms } = await walk.signs(who.owner, {
                kind: 'connectionActivate',
                company: f.company,
                targets: [target],
                outcome: 'activate',
              });
              const proof = await one<string>(
                'SELECT proof_id::text AS v FROM platform.staff_decision_proofs WHERE $1=ANY(target_ids) ORDER BY authenticated_at DESC LIMIT 1',
                target,
              );
              await meanwhile();
              await applyStaffDecision(verifier, f.realm, {
                proof_id: proof as never,
                decision_kind: 'connectionActivate',
                company_id: f.company,
              });
              await who.signInAgain();
              return terms.targets[0]!;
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
              await works();
              return (await walk.run(workflowId))[0];
            };
            const asked = () =>
              one<string>(
                `SELECT count(*)::text AS v FROM platform.workflow_proposals WHERE status='open'`,
              );
            const refused = {
              status: 'SUSPENDED',
              reason: 'current-policy-refused',
            };
            /** Straight into the database, as the login of the application. */
            const put = (person: string, version: string | null) =>
              asRuntime(person, 'SELECT platform.workflow_role_put($1,$2,$3)', [
                f.company,
                workflowId,
                version,
              ]);
            const version = (label: string) =>
              one<string>(
                'SELECT version::text AS v FROM north_star_internal.staff_role_catalog($1,$2) WHERE label=$3',
                ...scope,
                label,
              );

            await t.test(
              'without one it says so and stands still',
              async () => {
                assert.match(
                  await list(),
                  /It waits for a role that lets it read Outing\. Without one it stands still/u,
                );
                assert.deepEqual(await trip('First'), refused);
                assert.equal(await asked(), '0');
              },
            );

            await t.test(
              'only an owner, and only a role for programs',
              async () => {
                const { names } = await press('');
                assert.deepEqual(names, ['Narrow robot', 'Yard robot']);
                const hand = (await version('Yard hand'))!;
                await assert.rejects(put(who.owner, hand), /roleNotForApps/u);
                await assert.rejects(
                  put(robot, (await version('Yard robot'))!),
                  /ownerOnly/u,
                );
                assert.equal(await choice(), undefined);
              },
            );

            await t.test(
              'it counts from the passkey on, and only what was read',
              async () => {
                const { review, said } = await press('Yard robot');
                assert.match(review!, /The role adds nothing to that/u);
                assert.doesNotMatch(review!, /posts to the books/u);
                assert.match(said, /“Yard robot” is chosen for levy-over-250/u);
                assert.equal(await holds(), '0');
                assert.match(await list(), /waits for an owner’s passkey/u);
                assert.deepEqual(await trip('Second'), refused);
                // Another role, chosen after the owner read the page: no yes.
                await assert.rejects(sign(() => press('Narrow robot')));
                assert.equal(await holds(), '0');
                await press('Yard robot');
                const terms = JSON.stringify(await sign());
                assert.match(
                  terms,
                  /Give the workflow levy-over-250 the role Yard robot/u,
                );
                assert.match(terms, /"itMayRead":"Outing, Zibbet"/u);
                assert.equal(await holds(), '1');
                assert.match(await list(), /It has the role “Yard robot”\./u);
              },
            );

            await t.test('then it works, by that role', async () => {
              assert.deepEqual(await trip('Third'), {
                status: 'WAITING',
                reason: null,
              });
              assert.equal(await asked(), '2');
            });

            await t.test(
              'no person holds it, and it holds no person’s',
              async (step) => {
                // Whatever got in here is out again before the next step.
                step.after(() =>
                  f.pool.query(
                    'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL AND NOT staff_company_assignment',
                    [robot],
                  ),
                );
                const give = (
                  person: string,
                  roleId: string,
                  of: string | null,
                ) =>
                  f.pool.query(
                    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
                     VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
                    [...scope, person, roleId, of],
                  );
                const robots = (await version('Yard robot'))!;
                await assert.rejects(
                  give(who.owner, robots, f.company),
                  /roleForApps/u,
                );
                // Not without a company, though its own robot.
                await assert.rejects(
                  give(robot, robots, null),
                  /roleNotSigned/u,
                );
                const hands = (await version('Yard hand'))!;
                await f.pool.query(
                  `WITH r AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version)
                   VALUES($1,$2,$3::uuid,'staff-business:yard-hand:'||$3::uuid::text,true) RETURNING role_id)
                 INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                   SELECT $1,$2,role_id,'northstar.app:permission.custom_levy_read','northstar.app:entity.custom_levy' FROM r`,
                  [...scope, hands],
                );
                assert.equal((await give(robot, hands, f.company)).rowCount, 0);
                // A go-live may leave it less of what was signed, and never more.
                const versionOf = async (...rights: string[]) => {
                  const id = randomUUID();
                  await f.pool.query(
                    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version) VALUES($1,$2,$3,$4,true)`,
                    [...scope, id, `staff-business:made:${id}`],
                  );
                  for (const [permission, resource] of [
                    [
                      'northstar.programs:permission.app_role',
                      'northstar.programs:scope.app_role',
                    ],
                    ...rights.map((type) => [reads(type)[0], entity(type)]),
                  ])
                    await f.pool.query(
                      'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
                      [...scope, id, permission, resource],
                    );
                  return id;
                };
                const less = await versionOf('outing');
                assert.equal((await give(robot, less, f.company)).rowCount, 1);
                await f.pool.query(
                  'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE role_id=$1',
                  [less],
                );
                const more = await versionOf('outing', 'levy');
                try {
                  await assert.rejects(
                    give(robot, more, f.company),
                    /roleNotSigned/u,
                  );
                } finally {
                  await f.pool.query(
                    'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE role_id=$1',
                    [more],
                  );
                }
                assert.equal(await holds(), '1');
              },
            );

            await t.test(
              'taken away, a run that is under way stops at its next step',
              async () => {
                const { review } = await press('No role: take it away');
                assert.match(review!, /stops at its next step/u);
                await works(2);
                assert.equal(
                  (await walk.run(workflowId))[0]!.status,
                  'WAITING',
                );
                assert.match(
                  JSON.stringify(await sign()),
                  /Take the role from the workflow/u,
                );
                assert.equal(await holds(), '0');
                // Its three days are over; to take back what it asked is no right.
                walk.later(4 * DAY);
                await works();
                assert.deepEqual((await walk.run(workflowId))[0], refused);
                // It could take nothing back; the database lets nobody answer.
                assert.equal(await asked(), '0');
                assert.equal(
                  await one(
                    `SELECT count(*)::text AS v FROM platform.workflow_proposals WHERE status='lapsed' AND reason='run-suspended'`,
                  ),
                  '2',
                );
                assert.match(await list(), /It waits for a role/u);
              },
            );

            await t.test(
              'it adds nothing to who approved the live version',
              async () => {
                await press('Yard robot');
                await sign();
                assert.equal((await trip('Fourth'))!.status, 'WAITING');
                const reviewer = await anotherApprover(f.pool, {
                  tenantId: tenant,
                  environmentId: environment,
                });
                // Any later change of the design counts as an approval of it.
                await walk.live(
                  patches.find(
                    ({ target }) =>
                      (target as { action?: string } | undefined)?.action ===
                      'holdClock',
                  )!,
                  reviewer,
                );
                assert.deepEqual(await trip('Fifth'), refused);
                assert.match(
                  await list(),
                  /It has the role “Yard robot”\. Second approver approved the version that is live, and may not read Outing, or might not/u,
                );
              },
            );

            await t.test(
              'a version that names more keeps the role, and gets no more',
              async () => {
                await walk.live(await walk.written(alsoReads(made)), second);
                assert.equal(await holds(), '1');
                assert.match(
                  await list(),
                  /It waits for more than its role “Yard robot” has: to read Quillon/u,
                );
                assert.deepEqual(await trip('Sixth'), refused);
                const { names, said } = await press(
                  'A new role, made for this workflow',
                );
                assert.ok(names.includes('Yard robot (not all it needs)'));
                assert.match(said, /Nothing was given yet/u);
              },
            );

            await t.test(
              'clicked, and signed with a real passkey',
              async () => {
                const browser = await launchStaffBrowser(f);
                try {
                  const { page } = await ownerPageFor(browser, f);
                  const shot = async (name: string) =>
                    process.env.SHOTS &&
                    page.screenshot({
                      path: `${process.env.SHOTS}/${name}.png`,
                      fullPage: true,
                    });
                  await page.goto(f.realm.erpOrigin + path);
                  await shot('list');
                  await page
                    .getByRole('button', { name: 'Give it a role' })
                    .first()
                    .click();
                  await page
                    .getByLabel('Role for the workflow')
                    .selectOption({ label: 'Narrow robot (not all it needs)' });
                  await shot('ask');
                  await page.getByRole('button', { name: 'Review' }).click();
                  await page
                    .getByText('so it will stand still there')
                    .waitFor();
                  await shot('review');
                  await page.locator('form[data-step-review] button').click();
                  await page.getByText('is chosen for').waitFor();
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
                  await page.locator('#terms dt').first().waitFor();
                  await shot('terms');
                  assert.match(
                    await page.locator('#terms').innerText(),
                    /Give the workflow levy-over-250 the role Narrow robot/u,
                  );
                  await page
                    .getByRole('button', {
                      name: 'Confirm with passkey',
                      exact: true,
                    })
                    .click();
                  await page
                    .getByText(/Confirmed\. Decision reference /u)
                    .waitFor();
                  await applyStaffDecision(verifier, f.realm, {
                    proof_id: (await one<string>(
                      'SELECT proof_id::text AS v FROM platform.staff_decision_proofs WHERE $1=ANY(target_ids)',
                      target,
                    )) as never,
                    decision_kind: 'connectionActivate',
                    company_id: f.company,
                  });
                  await who.signInAgain();
                  assert.match(
                    await list(),
                    /more than its role “Narrow robot” has: to read Quillon/u,
                  );
                } finally {
                  await browser.close();
                }
              },
            );

            await t.test('with the word off all of it is shut', async () => {
              await press('Yard robot (not all it needs)');
              const waiting = (await choice())!;
              const held = await holds();
              await assert.rejects(sign(() => closePrograms(f.pool)));
              assert.equal(await holds(), held);
              assert.equal(await choice(), waiting);
              await assert.rejects(
                put(who.owner, (await version('Yard robot'))!),
                /programs\.closed/u,
              );
              assert.equal(
                await one(
                  'SELECT count(*)::text AS v FROM north_star_internal.connection_choices($1,$2) WHERE id=$3',
                  ...scope,
                  waiting,
                ),
                '0',
              );
              assert.doesNotMatch(await list(), /Yard robot/u);
              await openPrograms(f.pool);
              await sign();
            });
          } finally {
            await programs.close();
            await verifier.end();
            await runtime.end();
          }
        },
        {
          drafts: true,
          customize: { openKinds: openedForOwner },
          initial: { authored, compiled },
        },
      );
    } finally {
      listed();
    }
  },
);
