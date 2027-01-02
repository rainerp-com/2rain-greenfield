// postgres-suite: postgres-916 (estimate 200 s)
/**
 * STOP-1 on PostgreSQL: a change that brings a proven fault is refused at the yes and
 * at the switch, with nothing prepared or moved; what was faulty before keeps nobody
 * from another change, and a step back is never asked. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  checkedSetUp,
  toldDesign,
} from '../../packages/canonical-model/src/config-told.js';
import { PostgresModuleStorageMaterializer } from '../../packages/postgres-provider/src/module-storage-materializer.js';
import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import {
  setUpChecker,
  type SetUpChecker,
} from '../../packages/postgres-provider/src/setup-check.js';
import {
  askingSetUp,
  setUpStop,
  SetUpFaultRefusal,
} from '../../packages/postgres-provider/src/setup-stop.js';
import {
  designOf,
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

/** Trimming a wick lights its lamp; a wick without a lamp cannot be trimmed then,
 * and nothing says so beforehand. */
const LIVE = designOf([
  type('Lamp', [{ label: 'Oil', type: 'number' }]),
  stages('lamp', ['Dark', 'Lit', 'Light']),
  type('Wick', [{ label: 'Length', type: 'number' }]),
  link('wick', 'Lamp', 'lamp'),
  stages('wick', ['Whole', 'Trimmed', 'Trim'], ['Whole', 'Spent', 'Snuff']),
  type('Boat'),
  stages('boat', ['Moored', 'At sea', 'Cast off']),
  type('Trip'),
  link('trip', 'Boat', 'boat', true),
  stages('trip', ['Planned', 'Out', 'Leave']),
]);
/** Each of them is right. Together Cast off needs a yes that Leave has no place to
 * ask for. */
const LEAVE_CASTS_OFF = {
  kind: 'addLinkedStep',
  entity: entity('trip'),
  action: 'Leave',
  link: relation('trip_boat'),
  operation: operation('boat_action_cast_off'),
};
const CAST_OFF_NEEDS_A_YES = {
  kind: 'requireApproval',
  entity: entity('boat'),
  action: 'Cast off',
};
const lights = (action: string) => ({
  kind: 'addLinkedStep',
  entity: entity('wick'),
  action,
  link: relation('wick_lamp'),
  operation: operation('lamp_action_light'),
});
const SAYS = /“Trim”: “Lamp” has to be filled in/u;
const FAULT = { code: 'CUSTOMIZE_SETUP_FAULT' };

/** The columns of the company's own tables, and where each storage change stands. */
async function storageOf(pool: pg.Pool): Promise<unknown> {
  const { rows } = await pool.query(
    `SELECT format('%I.%I', table_schema, table_name) AS name,
            string_agg(column_name, ',' ORDER BY column_name) AS holds
       FROM information_schema.columns
      WHERE table_name ~ '^nsm_' GROUP BY 1
      UNION ALL
     SELECT generation_id::text, state
       FROM north_star_internal.module_storage_generations
      ORDER BY 1`,
  );
  return rows;
}

/** How many rows each table of the platform holds. */
async function rowsOf(pool: pg.Pool): Promise<Record<string, number>> {
  const { rows } = await pool.query<{ name: string; n: number }>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS name,
            (xpath('/row/n/text()', query_to_xml(
              format('SELECT count(*) AS n FROM %I.%I', n.nspname, c.relname),
              false, true, '')))[1]::text::int AS n
       FROM pg_class AS c JOIN pg_namespace AS n ON n.oid = c.relnamespace
      WHERE n.nspname = 'platform' AND c.relkind IN ('r', 'p')`,
  );
  return Object.fromEntries(rows.map(({ name, n }) => [name, n]));
}

test(
  'a proven fault does not go live, by any road, and everything else does',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'setup-stop',
      async ({ connection, pool }) => {
        const options = {
          compiledApplication: hireRelease(LIVE) as never,
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'setup-stop',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        // The same company: with the switch as it is today, and with it on. Nobody
        // knows an answer while `known` is false.
        const checker = setUpChecker({
          broke: (error) => assert.fail(String(error)),
        });
        let known = true;
        const asked: SetUpChecker = (...of) =>
          known ? checker(...of) : Promise.resolve({ is: 'tooLong' });
        const today = await openCustomizeService(options);
        const on = await openCustomizeService({
          ...options,
          setUpStop: setUpStop(asked),
        });
        const service = on.service;
        const draft = async (change: unknown, of = service) => {
          const made = await of.draft(change, 'visualBuilder');
          assert.ok(made.status === 'drafted', JSON.stringify(made));
          return made.patchId;
        };
        const live = async () =>
          (
            await pool.query<{
              release: string;
              fence: string;
              design: Buffer;
            }>(
              `SELECT p.release_id AS release, p.fence, v.desired_state AS design
                 FROM platform.active_release_pointers AS p
                 JOIN platform.tenant_releases AS r USING (tenant_id, environment_id, release_id)
                 JOIN platform.app_package_revisions AS v
                   ON (v.tenant_id, v.revision_id) = (r.tenant_id, r.app_package_revision_id)`,
            )
          ).rows[0]!;
        const faultsLive = async () => {
          const said = toldDesign(
            checkedSetUp(
              JSON.parse((await live()).design.toString('utf8')) as unknown,
            ),
          );
          return said.state === 'checked' ? said.stood.length : -1;
        };
        const goes = async (change: unknown, of = service) => {
          const id = await draft(change, of);
          await of.approve(id);
          await of.activate(id);
          return id;
        };
        try {
          await t.test(
            'a yes is refused, and nothing is prepared',
            async () => {
              const patchId = await draft(lights('Trim'));
              const [before, was] = [await rowsOf(pool), await live()];
              await assert.rejects(
                service.approve(patchId),
                (error) => {
                  assert.equal((error as typeof FAULT).code, FAULT.code);
                  assert.match((error as Error).message, SAYS);
                  assert.match(
                    (error as Error).message,
                    /Nothing was changed/u,
                  );
                  return true;
                },
                'a fault was approved',
              );
              assert.deepEqual(await rowsOf(pool), before);
              assert.deepEqual(await live(), was);
              const page = async (action: string) =>
                (
                  await renderCustomizeScreen(
                    service as never,
                    '/?customize',
                    { action, patchId },
                    '',
                  )
                ).html;
              let review = await page('reviewChange');
              // The page waits for the check a short while only.
              for (let tries = 0; review.includes('="notInTime"'); tries += 1) {
                assert.ok(tries < 30, 'the check takes too long');
                review = await page('reviewChange');
              }
              assert.match(review, /data-setup-stops="1"/u);
              assert.doesNotMatch(review, /data-customize-action="approve"/u);
              // Pressed on a page that was open before: what it is, and the way out.
              const refused = await page('approve');
              assert.match(
                refused,
                /data-customize-refusal="CUSTOMIZE_SETUP_FAULT"/u,
              );
              assert.match(refused, SAYS);
              assert.match(refused, /href="\/\?customize#/u);
            },
          );

          await t.test(
            'what nobody knew at the yes is refused at the switch, and nothing moves',
            async () => {
              // It brings a link of its own, so its storage is changed as well.
              const spare = link('wick', 'Spare', 'lamp');
              const patchId = await draft({
                kind: 'changeSet',
                patches: [
                  spare,
                  { ...lights('Snuff'), link: relation('wick_spare') },
                ],
              });
              known = false;
              await service.approve(patchId);
              known = true;
              const was = await live();
              const swaps = async () =>
                (await rowsOf(pool))[
                  'platform.release_activation_swap_receipts'
                ];
              const before = await swaps();
              const stored = await storageOf(pool);
              await assert.rejects(
                service.activate(patchId),
                (error) => {
                  assert.equal((error as typeof FAULT).code, FAULT.code);
                  assert.match(
                    (error as Error).message,
                    /Nothing was switched on/u,
                  );
                  assert.doesNotMatch((error as Error).message, /“Snuff”/u);
                  return true;
                },
                'a fault went live',
              );
              assert.deepEqual(await live(), was);
              assert.equal(await swaps(), before);
              assert.deepEqual(
                await storageOf(pool),
                stored,
                'its storage was changed before it was refused',
              );
              // The switch asks by itself too, whatever was asked before it.
              const alone = await openCustomizeService({
                ...options,
                setUpStop: null,
                activationKernel: (runtime) =>
                  new PostgresReleaseActivationService(runtime, {
                    setUpStop: setUpStop(asked),
                  }),
              });
              try {
                const late = await draft(lights('Snuff'), alone.service);
                await alone.service.approve(late);
                await assert.rejects(
                  alone.service.activate(late),
                  FAULT,
                  'the switch itself let a fault through',
                );
              } finally {
                await alone.close();
              }
              assert.deepEqual(await live(), was);
              assert.equal(await swaps(), before);
              // Put right, it goes: nobody is locked out by what was refused.
              await goes(spare);
              assert.equal(await faultsLive(), 0);
            },
          );

          await t.test(
            'two people at once: each change is right, and only one of them goes',
            async () => {
              const stood = await faultsLive();
              const [one, other] = [
                await draft(LEAVE_CASTS_OFF),
                await draft(CAST_OFF_NEEDS_A_YES),
              ];
              const both = await Promise.allSettled(
                [one, other].map(async (id) => {
                  await service.approve(id);
                  await service.activate(id);
                }),
              );
              assert.equal(
                both.filter(({ status }) => status === 'fulfilled').length,
                1,
                JSON.stringify(both),
              );
              assert.equal(await faultsLive(), stood);
              // Made again on what is live now, the other one is the fault.
              const left =
                both[0]!.status === 'fulfilled'
                  ? CAST_OFF_NEEDS_A_YES
                  : LEAVE_CASTS_OFF;
              await assert.rejects(
                service.approve(await draft(left)),
                (error) => {
                  assert.equal((error as typeof FAULT).code, FAULT.code);
                  assert.match(
                    (error as Error).message,
                    /“Leave”.*“Cast off”/u,
                  );
                  return true;
                },
                'the other half of a fault was approved',
              );
            },
          );

          await t.test(
            'with the switch off a fault goes live as ever; it locks nobody out, and a step back is not asked',
            async () => {
              const stood = await faultsLive();
              await goes(lights('Trim'), today.service);
              assert.equal(await faultsLive(), stood + 1);
              const { release } = await live();
              await goes(type('Kite'));
              assert.equal(await faultsLive(), stood + 1);
              await service.rollback();
              assert.equal((await live()).release, release);
              await goes({ ...lights('Trim'), remove: true });
              assert.equal(await faultsLive(), stood);
              await service.rollback();
              assert.equal((await live()).release, release);
              assert.equal(await faultsLive(), stood + 1);
            },
          );
        } finally {
          await on.close();
          await today.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// A real approval and its own materializer are the evidence of changed storage.
// A preflight that knows nothing, by itself, does not provide that evidence.
test(
  'an unknown preflight is an exception only after its storage finished',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'setup-stop-exception',
      async ({ connection, pool }) => {
        const options = {
          compiledApplication: hireRelease(LIVE) as never,
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'setup-stop-exception',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        // As the original test's own check, but synchronous with the captured
        // design bytes so the distinction is not decided by a worker's timing.
        const checking = setUpStop(async (_digest, design) => ({
          is: 'checked',
          design: checkedSetUp(
            JSON.parse(Buffer.from(await design()).toString('utf8')) as unknown,
          ),
        }));
        const today = await openCustomizeService({
          ...options,
          setUpStop: null,
        });
        const unknown = await openCustomizeService({
          ...options,
          setUpStop: { brought: async () => null },
          activationKernel: (runtime) =>
            new PostgresReleaseActivationService(runtime, {
              setUpStop: checking,
            }),
        });
        const pointer = async () =>
          (
            await pool.query<{ release_id: string; fence: string }>(
              'SELECT release_id, fence FROM platform.active_release_pointers',
            )
          ).rows[0]!;
        const approve = async (change: unknown) => {
          const made = await today.service.draft(change, 'visualBuilder');
          assert.ok(made.status === 'drafted', JSON.stringify(made));
          const approved = await today.service.approve(made.patchId);
          const facts = (
            await pool.query<{
              tenant_id: string;
              environment_id: string;
              expected_release_id: string;
              target_release_id: string;
              transition_plan_digest: Buffer | null;
            }>(
              `SELECT tenant_id, environment_id, expected_release_id,
                       target_release_id, transition_plan_digest
                  FROM platform.release_approvals
                 WHERE activation_attempt_id = $1`,
              [approved.activationAttemptId],
            )
          ).rows[0]!;
          assert.ok(facts);
          return { patchId: made.patchId, ...approved, facts };
        };
        try {
          await t.test(
            'an unanswered change with no storage still asks at the switch',
            async () => {
              const attempt = await approve(lights('Trim'));
              assert.equal(attempt.facts.transition_plan_digest, null);
              const before = await pointer();
              await assert.rejects(
                unknown.service.activate(attempt.patchId),
                FAULT,
                'a fault without a storage transition went live',
              );
              assert.deepEqual(await pointer(), before);
            },
          );
          await t.test(
            'a storage attempt that did not finish still asks; its finished retry may go',
            async (one) => {
              const attempt = await approve({
                kind: 'changeSet',
                patches: [
                  link('wick', 'Spare switch lamp', 'lamp'),
                  {
                    ...lights('Snuff'),
                    link: relation('wick_spare_switch_lamp'),
                  },
                ],
              });
              assert.notEqual(attempt.facts.transition_plan_digest, null);
              const before = await pointer();
              const stored = await storageOf(pool);
              // The failure is injected where the real materializer returns
              // its disposition; no receipt or storage is fabricated.
              const interrupted = one.mock.method(
                PostgresModuleStorageMaterializer.prototype,
                'executeApprovedAttempt',
                async (
                  command: Parameters<
                    PostgresModuleStorageMaterializer['executeApprovedAttempt']
                  >[0],
                ) => {
                  assert.equal(
                    command.activationAttemptId,
                    attempt.activationAttemptId,
                  );
                  return {
                    deferredOnlineFamilyElementsProcessed: null,
                    disposition: 'RECONCILING' as const,
                    receipt: null,
                  };
                },
              );
              try {
                await assert.rejects(
                  unknown.service.activate(attempt.patchId),
                  {
                    code: 'CUSTOMIZE_ACTIVATION_DATABASE_BUSY',
                  },
                );
                assert.equal(interrupted.mock.calls.length, 1);
              } finally {
                interrupted.mock.restore();
              }
              assert.deepEqual(await pointer(), before);
              assert.deepEqual(await storageOf(pool), stored);
              // A real swap would refuse before asking while storage is not
              // ready. Press the actual setup-check seam against these stored
              // revision IDs to see whether a bypass leaked from the attempt.
              const client = await pool.connect();
              try {
                await assert.rejects(
                  askingSetUp(
                    checking,
                    async (ask) =>
                      ask?.(
                        client,
                        {
                          tenantId: attempt.facts.tenant_id,
                          environmentId: attempt.facts.environment_id,
                        },
                        attempt.facts.expected_release_id,
                        attempt.facts.target_release_id,
                      ),
                    attempt.activationAttemptId,
                  ),
                  SetUpFaultRefusal,
                  'the failed storage attempt left an exception',
                );
              } finally {
                client.release();
              }
              // The actual materializer now completes this same approval's
              // storage. Its unknown-at-preflight exception allows that
              // already-completed change to switch, rather than finding a
              // reason to refuse after storage changed.
              const activated = await unknown.service.activate(attempt.patchId);
              assert.equal(
                activated.releaseId,
                attempt.facts.target_release_id,
              );
              assert.equal((await pointer()).release_id, activated.releaseId);
              const claim = (
                await pool.query<{ claim_state: string }>(
                  `SELECT claim_state
                     FROM north_star_internal.module_storage_attempt_claims
                    WHERE tenant_id=$1 AND environment_id=$2
                      AND activation_attempt_id=$3`,
                  [
                    attempt.facts.tenant_id,
                    attempt.facts.environment_id,
                    attempt.activationAttemptId,
                  ],
                )
              ).rows[0];
              assert.equal(claim?.claim_state, 'COMPLETED');
            },
          );
        } finally {
          await unknown.close();
          await today.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
