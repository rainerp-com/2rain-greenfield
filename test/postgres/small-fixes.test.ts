// postgres-suite: postgres-916 (estimate 110 s)
/**
 * STOP-FIXES-1 on PostgreSQL: with its own switch on, the star that a record type
 * needs goes into the very change that makes the type. Where the type is live, was
 * live once, or the switch is off, nothing goes in. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { withSmallFixes } from '../../apps/web/src/setup-fixes.js';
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

/** A wick and its lamp. The wick may be without one. */
const LIVE = designOf([
  type('Lamp'),
  stages('lamp', ['Dark', 'Lit', 'Light']),
  type('Wick'),
  link('wick', 'Lamp', 'lamp'),
  stages('wick', ['Whole', 'Spent', 'Snuff']),
]);
const lights = (owner: string, action: string) => ({
  kind: 'addLinkedStep',
  entity: entity(owner),
  action,
  link: relation(`${owner}_lamp`),
  operation: operation('lamp_action_light'),
});
/** A new type with a fault of its own; the star on its box cures it. */
const brings = (label: string, owner: string) => ({
  kind: 'changeSet',
  patches: [
    type(label),
    link(owner, 'Lamp', 'lamp'),
    stages(owner, ['Down', 'Up', 'Raise']),
    lights(owner, 'Raise'),
  ],
});
type Design = Record<string, Record<string, unknown>[]>;

test(
  'a small fix goes into a change where nobody works with it yet, and nowhere else',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'small-fixes',
      async ({ connection, pool }) => {
        const options = {
          compiledApplication: hireRelease(LIVE) as never,
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'small-fixes',
          setUpStop: setUpStop(),
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const off = await openCustomizeService(options);
        const on = await openCustomizeService({ ...options, smallFixes: true });
        const draft = async (change: unknown, of = on.service) => {
          const made = await of.draft(change, 'visualBuilder');
          assert.ok(made.status === 'drafted', JSON.stringify(made));
          return made.patchId;
        };
        const count = async () =>
          Number(
            (
              await pool.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.customization_patches',
              )
            ).rows[0]!.n,
          );
        /** As the page saves it, where every answer is there already. */
        const save = async (change: unknown, of = on.service) => {
          const patchId = await draft(change, of);
          // A page waits a short while only; here it is waited for.
          let said = await of.setupFindings(patchId);
          while (said?.state === 'notInTime')
            said = await of.setupFindings(patchId);
          assert.ok(said?.state === 'checked', JSON.stringify(said));
          assert.ok(said.brings.length, 'the change brings no fault');
          for (const { key } of said.brings)
            while ((await of.setupCures(patchId, key))?.state === 'looking');
          const before = await count();
          const { outcome, went } = await withSmallFixes<{
            readonly status: string;
            readonly patchId?: string;
          }>(of, { status: 'drafted', patchId }, (next) =>
            of.draft(next, 'visualBuilder'),
          );
          return {
            patchId,
            now: String(outcome.patchId),
            went: went.map(({ says }) => says),
            saved: (await count()) - before,
          };
        };
        const designs = async (...ids: readonly string[]) => {
          const { rows } = await pool.query<{ id: string; design: Buffer }>(
            `SELECT patch.patch_id::text AS id, revision.desired_state AS design
               FROM platform.customization_patches AS patch
               JOIN platform.app_package_revisions AS revision
                 ON (revision.tenant_id, revision.revision_id)
                  = (patch.tenant_id, patch.resulting_revision_id)
              WHERE patch.patch_id = ANY($1::uuid[])`,
            [ids],
          );
          return ids.map(
            (id) =>
              JSON.parse(
                rows.find((row) => row.id === id)!.design.toString('utf8'),
              ) as Design,
          );
        };
        try {
          await t.test(
            'the star goes in, no stage is another one, and a person approves it',
            async () => {
              const made = await save(brings('Swing', 'swing'));
              assert.deepEqual(made.went, [
                '“Lamp” has to be filled in when somebody makes a Swing.',
              ]);
              assert.equal(made.saved, 1);
              assert.notEqual(made.now, made.patchId);
              const [sent, fixed] = await designs(made.patchId, made.now);
              const star = (design: Design) =>
                design.relations!.find(
                  ({ relationId }) => relationId === relation('swing_lamp'),
                )?.required;
              assert.deepEqual([star(sent!), star(fixed!)], [false, true]);
              for (const part of ['stateMachines', 'operations'])
                assert.deepEqual(fixed![part], sent![part], part);
              // The change as it was sent is there yet, and does not go.
              await assert.rejects(
                on.service.approve(made.patchId),
                { code: 'CUSTOMIZE_SETUP_FAULT' },
                'the change without its fix was approved',
              );
              // The other one waits for a yes, like any change.
              await assert.rejects(on.service.activate(made.now));
              await on.service.approve(made.now);
            },
          );
          await t.test(
            'with the switch off, on a live type and on one that was live once it is asked',
            async () => {
              const kite = await draft(type('Kite'));
              await on.service.approve(kite);
              await on.service.activate(kite);
              await on.service.rollback();
              for (const [what, one] of [
                ['off', await save(brings('Ladder', 'ladder'), off.service)],
                ['live', await save(lights('wick', 'Snuff'))],
                ['was live', await save(brings('Kite', 'kite'))],
              ] as const) {
                assert.deepEqual(
                  one.went,
                  [],
                  `a fix went in unasked: ${what}`,
                );
                assert.equal(one.now, one.patchId);
                assert.equal(one.saved, 0);
              }
            },
          );
        } finally {
          await on.close();
          await off.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
