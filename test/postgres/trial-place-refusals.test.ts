// postgres-suite: postgres-911 (estimate 200 s)
/**
 * PUBLISH-CLEAN-1 slice 2 on PostgreSQL, what stays as it was. A version that the
 * check refused when it was tried in the company's own environment is refused in
 * the trial place, in the same words: a fault of the storage, a guard of the
 * database, an archive that is refused, a right that the check's identity lacks.
 * A later version that changes the tables goes live with the rows of earlier
 * trials in them. What a program from before the trial places left in the company
 * is archived by the next start.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { beforeTrialPlaces } from '../helpers/before-trial-places.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { measuredApplication } from '../helpers/verification-kill-child.js';
import {
  killChild,
  liveSince,
  now,
  totalledOrderChange,
} from '../helpers/verification-retry.js';

type Service = Awaited<ReturnType<typeof openCustomizeService>>['service'];

const ITEM = 'northstar.app:entity.item';
const urlOf = (connection: pg.PoolConfig) =>
  `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;

async function drafted(service: Service, change: unknown): Promise<string> {
  const made = await service.draft(change as never, 'declarativeEditor');
  assert.equal(made.status, 'drafted', JSON.stringify(made));
  return (made as { patchId: string }).patchId;
}

/** Why a version was refused, without what differs from one try to the next. */
async function refusal(run: () => Promise<unknown>): Promise<string> {
  try {
    return `not refused: ${JSON.stringify(await run())}`;
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    return `${String(code)}: ${message}`
      .replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu, '<id>')
      .replace(/[0-9a-f]{64}/gu, '<digest>');
  }
}

const environments = async (pool: pg.Pool) =>
  (
    await pool.query<{ company: string; trial: string }>(
      `SELECT c.id AS company, t.id AS trial FROM platform.environments c
         JOIN platform.environments t ON (t.tenant_id, t.trial_of) = (c.tenant_id, c.id)`,
    )
  ).rows[0]!;

test(
  'a version is refused in the trial place for what it was refused for before, and a change of the tables goes live over older trials',
  { timeout: 1_200_000 },
  async () => {
    const label = 'trial-refusals';
    await withEphemeralPostgres(
      label,
      async ({ connection, pool }) => {
        const databaseUrl = urlOf(connection);
        const start = () =>
          startComposedApplication({
            databaseUrl,
            tenantSlug: label,
            port: 0,
            seedProfile: 'distributor',
          });
        let app = await start();
        const opened = await openCustomizeService({
          databaseUrl,
          tenantSlug: label,
        });
        const { service } = opened;
        try {
          // 1. A type with lines and a stored computation; its trials stay, archived.
          const { order, change } = totalledOrderChange();
          const first = await drafted(service, change);
          await service.approve(first);
          await service.activate(first);
          const { company, trial } = await environments(pool);
          const trialsOf = async (type: string) =>
            (
              await pool.query<{ n: number }>(
                `SELECT count(DISTINCT record_id)::int AS n FROM platform.trust_business_change_documents
                  WHERE environment_id = $1 AND record_type = $2`,
                [trial, type],
              )
            ).rows[0]!.n;
          assert.ok((await trialsOf(order)) > 0 && (await trialsOf(ITEM)) > 0);

          // 2. The next version changes the tables those rows are in: new columns,
          // and a link from a type kept by company to one that all share.
          const from = await now(pool);
          const next = await drafted(service, {
            kind: 'changeSet',
            patches: [
              {
                kind: 'addField',
                entity: ITEM,
                field: { label: 'Shelf', type: 'text' },
              },
              {
                kind: 'addField',
                entity: order,
                field: { label: 'Extra', type: 'decimal', scale: 2 },
              },
              {
                kind: 'addLink',
                entity: order,
                label: 'Made of',
                target: ITEM,
              },
            ],
          });
          assert.equal((await service.approve(next)).status, 'approved');
          assert.equal((await service.activate(next)).status, 'activated');
          assert.deepEqual(await liveSince(pool, from), []);

          // 3. Refused for the same, in the same words.
          const { item, archived } = (
            await pool.query<{ item: string; archived: string }>(
              `SELECT format('north_star_module.%I', v->>'physicalTableName') AS item,
                      quote_ident(v#>>'{archive,archivedAtColumn}') AS archived
                 FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(
                   north_star_internal.workflow_release_projection(p.tenant_id, p.environment_id, p.release_id, 'storage-target')->'entities') v
                WHERE v->>'entityId' = $1`,
              [ITEM],
            )
          ).rows[0]!;
          await pool.query(
            `CREATE FUNCTION public.refuse_trial() RETURNS trigger LANGUAGE plpgsql AS
             $$ BEGIN RAISE EXCEPTION 'a guard said no' USING ERRCODE = 'check_violation'; END $$`,
          );
          const faults: readonly (readonly [
            name: string,
            make: string,
            undo: string,
          ])[] = [
            [
              'the storage',
              `ALTER TABLE ${item} ADD CONSTRAINT trial_fault CHECK (false) NOT VALID`,
              `ALTER TABLE ${item} DROP CONSTRAINT trial_fault`,
            ],
            [
              'a guard',
              `CREATE TRIGGER trial_fault BEFORE INSERT ON ${item} FOR EACH ROW EXECUTE FUNCTION public.refuse_trial()`,
              `DROP TRIGGER trial_fault ON ${item}`,
            ],
            [
              'an archive',
              `CREATE TRIGGER trial_fault BEFORE UPDATE ON ${item} FOR EACH ROW
                 WHEN (NEW.${archived} IS NOT NULL AND OLD.${archived} IS NULL) EXECUTE FUNCTION public.refuse_trial()`,
              `DROP TRIGGER trial_fault ON ${item}`,
            ],
          ];
          for (const [name, make, undo] of faults) {
            const patch = await drafted(service, {
              kind: 'arrangeLayout',
              surface: 'northstar.app:surface.item_list',
              relabel: [
                {
                  field: 'northstar.app:field.item_name',
                  label: `Name ${name}`,
                },
              ],
            });
            await pool.query(make);
            const here = await refusal(() => service.approve(patch));
            const before = await refusal(() =>
              beforeTrialPlaces(() => service.approve(patch)),
            );
            await pool.query(undo);
            console.log(`${label} ${name}: ${here.slice(0, 300)}`);
            assert.doesNotMatch(before, /^not refused/u, name);
            assert.equal(here, before, `${name}: another answer than before`);
            await service.clearUnfinishedChecks({ waits: true });
            assert.equal(
              (await service.approve(patch)).status,
              'approved',
              `${name}: the version is refused without the fault`,
            );
          }

          // 4. What an older program left in the company goes at the next start.
          const cut = await now(pool);
          const left = await drafted(service, {
            kind: 'arrangeLayout',
            surface: 'northstar.app:surface.item_list',
            relabel: [
              { field: 'northstar.app:field.item_name', label: 'Name left' },
            ],
          });
          const killed = await killChild({
            run: 'approve',
            databaseUrl,
            slug: label,
            patchId: left,
            killAt: 'beforeCleanup',
            beforeTrialPlaces: true,
          });
          assert.equal(killed.signal, 'SIGKILL', killed.output.slice(-800));
          const wrote = await pool.query(
            `SELECT FROM platform.trust_business_change_documents
              WHERE environment_id = $1 AND revision = 1 AND recorded_at >= $2::timestamptz`,
            [company, cut],
          );
          assert.ok(
            wrote.rowCount! > 0 && (await liveSince(pool, cut)).length > 0,
            'the older program left nothing in the company',
          );
          await app.close();
          app = await start();
          assert.deepEqual(
            await liveSince(pool, cut),
            [],
            'the start left what an older program had put in the company',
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

test(
  'a right that the check is refused for in the company is refused in the trial place',
  { timeout: 900_000 },
  async () => {
    const label = 'trial-right';
    await withEphemeralPostgres(
      label,
      async ({ connection, pool }) => {
        const databaseUrl = urlOf(connection);
        const compiledApplication = measuredApplication();
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const scope = await ensureScope(pool, label, 'production');
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parseCompiledApplication(compiledApplication).application
              .normalizedDefinitionBytes,
            true,
          ),
        );
        const start = async () => {
          const runtime = await startRuntime(databaseUrl, label, {
            compiledApplication,
          });
          await runtime.close();
          return 'started';
        };
        const grants = (revoked: string | null) =>
          pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = $2::timestamptz
              WHERE environment_id = $1 AND permission_id ~ '_create$'`,
            [scope.runtime.environmentId, revoked],
          );
        assert.ok((await grants(new Date().toISOString())).rowCount);
        const here = await refusal(start);
        const before = await refusal(() => beforeTrialPlaces(start));
        console.log(`${label} ${here.slice(0, 300)}`);
        assert.match(before, /POLICY/u);
        assert.equal(here, before, 'a right: another answer than before');
        await grants(null);
        assert.equal(await start(), 'started');
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
