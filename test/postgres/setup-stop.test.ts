// postgres-suite: postgres-916 (estimate 260 s)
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
import { withSmallFixes } from '../../apps/web/src/setup-fixes.js';
import {
  checkedSetUp,
  toldDesign,
} from '../../packages/canonical-model/src/config-told.js';
import {
  setUpChecker,
  type SetUpChecker,
} from '../../packages/postgres-provider/src/setup-check.js';
import { setUpStop } from '../../packages/postgres-provider/src/setup-stop.js';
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
/** A new type with a fault of its own; the star on its box cures it. */
const brings = (label: string, owner: string) => ({
  kind: 'changeSet',
  patches: [
    type(label),
    link(owner, 'Lamp', 'lamp'),
    stages(owner, ['Down', 'Up', 'Raise']),
    {
      kind: 'addLinkedStep',
      entity: entity(owner),
      action: 'Raise',
      link: relation(`${owner}_lamp`),
      operation: operation('lamp_action_light'),
    },
  ],
});
const lights = (action: string) => ({
  kind: 'addLinkedStep',
  entity: entity('wick'),
  action,
  link: relation('wick_lamp'),
  operation: operation('lamp_action_light'),
});
const box = (of: string, label: string) => ({
  kind: 'addField',
  entity: entity(of),
  field: { label, type: 'text' },
});
const SAYS = /“Trim”: “Lamp” has to be filled in/u;
const FAULT = { code: 'CUSTOMIZE_SETUP_FAULT' };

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
              const patchId = await draft(lights('Snuff'));
              known = false;
              await service.approve(patchId);
              known = true;
              const was = await live();
              const swaps = async () =>
                (await rowsOf(pool))[
                  'platform.release_activation_swap_receipts'
                ];
              const before = await swaps();
              await assert.rejects(
                service.activate(patchId),
                (error) => {
                  assert.equal((error as typeof FAULT).code, FAULT.code);
                  assert.match((error as Error).message, /“Snuff”/u);
                  return true;
                },
                'a fault went live',
              );
              assert.deepEqual(await live(), was);
              assert.equal(await swaps(), before);
              // Nobody is locked out by it.
              await goes(box('wick', 'Maker'));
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

          await t.test(
            'with its own switch a small fix goes into a change, where nobody works with it yet',
            async () => {
              const fixes = await openCustomizeService({
                ...options,
                setUpStop: setUpStop(asked),
                smallFixes: true,
              });
              try {
                const save = async (change: unknown, of = fixes.service) => {
                  const patchId = await draft(change, of);
                  // A page waits for a fix a short while only; here it is there.
                  let said = await of.setupFindings(patchId);
                  while (said?.state === 'notInTime')
                    said = await of.setupFindings(patchId);
                  assert.ok(said?.state === 'checked', JSON.stringify(said));
                  for (const { key } of said.brings)
                    while (
                      (await of.setupCures(patchId, key))?.state === 'looking'
                    );
                  const { outcome, went } = await withSmallFixes<{
                    readonly status: string;
                    readonly patchId?: string;
                  }>(of, { status: 'drafted', patchId }, (next) =>
                    of.draft(next, 'visualBuilder'),
                  );
                  return { patchId, now: String(outcome.patchId), went };
                };
                const made = await save(brings('Swing', 'swing'));
                assert.deepEqual(
                  made.went.map(({ says }) => says),
                  ['“Lamp” has to be filled in when somebody makes a Swing.'],
                );
                assert.notEqual(made.now, made.patchId);
                // The one it was written into can be approved, the other one not.
                await assert.rejects(
                  service.approve(made.patchId),
                  FAULT,
                  'the change without its fix was approved',
                );
                await service.approve(made.now);
                const [asked_, off] = [
                  // A type that was live once has its records yet.
                  await save(brings('Kite', 'kite')),
                  await save(brings('Ladder', 'ladder'), service),
                ];
                for (const one of [asked_, off, await save(lights('Snuff'))]) {
                  assert.deepEqual(one.went, [], 'a fix went in unasked');
                  assert.equal(one.now, one.patchId);
                }
              } finally {
                await fixes.close();
              }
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
