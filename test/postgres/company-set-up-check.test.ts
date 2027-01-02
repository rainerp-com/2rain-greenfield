// postgres-suite: postgres-904 (estimate 200 s)
/**
 * COMPANY-2, part 1: our own check of a version makes companies that are
 * nobody's. They get no row of the stock engine: not when the check runs, not
 * when it is cut in the middle, and not at the start after that. The person the
 * check runs as is also the buyer of the demo, whose own companies are real.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { ids, onHand, openingStock } from '../agent/arrange.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { killChild } from '../helpers/verification-retry.js';

const N = 'northstar.app:';

test(
  'a company that a check of a version left gets nothing, also after the check was cut',
  { timeout: 900_000 },
  async () => {
    const slug = 'company-set-up-check';
    await withEphemeralPostgres(
      slug,
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const start = () =>
          startComposedApplication({
            databaseUrl,
            tenantSlug: slug,
            port: 0,
            seedProfile: 'distributor',
          });
        let app = await start();
        const customize = await openCustomizeService({
          databaseUrl,
          tenantSlug: slug,
        });
        try {
          const rows = async () =>
            (
              await pool.query<{ id: string }>(
                'SELECT legal_entity_id::text AS id FROM platform.inventory_posting_configurations ORDER BY 1',
              )
            ).rows.map(({ id }) => id);
          const { rows: tables } = await pool.query<{ name: string }>(
            `SELECT DISTINCT format('north_star_module.%I', v->>'physicalTableName') AS name
               FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(
                 north_star_internal.workflow_release_projection(p.tenant_id,p.environment_id,p.release_id,'storage-target')->'entities') v
              WHERE v ? 'legalEntityMaster'`,
          );
          const live = async () =>
            (
              await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${tables[0]!.name} WHERE archived_at IS NULL ORDER BY 1`,
              )
            ).rows.map(({ id }) => id);
          const make = async (code: string) => {
            const recordId = randomUUID();
            const made = await worldOver(app.runtime, slug).invoke(
              'legal_entity_create',
              {
                recordId,
                relations: {},
                values: {
                  [`${N}field.legal_entity_name`]: code,
                  [`${N}field.legal_entity_code`]: code,
                  [`${N}field.legal_entity_is_default`]: false,
                  [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
                },
              },
              { actor: 'buyer' },
            );
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
          };
          const sorted = (...companies: string[]) => companies.sort();
          assert.deepEqual(await rows(), [COMPANY], 'after an installation');

          // A real one of before, made by the person that checks run as.
          const older: string = await make('OLDER');
          const drafted = await customize.service.draft(
            {
              kind: 'arrangeLayout',
              surface: `${N}surface.item_list`,
              relabel: [{ field: `${N}field.item_name`, label: 'Called' }],
            },
            'declarativeEditor',
          );
          assert.ok(drafted.status === 'drafted');
          const killed = await killChild({
            run: 'approve',
            databaseUrl,
            slug,
            patchId: drafted.patchId,
            killAt: 'beforeCleanup',
            // PUBLISH-CLEAN-1: a check makes its companies in the trial place now.
            // Those of an older program stand in the company's environment.
            beforeTrialPlaces: true,
          });
          assert.equal(killed.signal, 'SIGKILL', killed.output.slice(-800));
          const left = (await live()).filter(
            (id) => id !== COMPANY && id !== older,
          );
          assert.ok(left.length > 0, 'the cut check left no company');
          assert.deepEqual(
            await rows(),
            sorted(COMPANY, older),
            'a company of a running check got a row',
          );
          await pool.query(
            'DELETE FROM platform.inventory_posting_configurations WHERE legal_entity_id=$1',
            [older],
          );

          await app.close();
          app = await start();
          assert.deepEqual(
            await rows(),
            sorted(COMPANY, older),
            'the start took a company of a cut check for a real one',
          );
          // PUBLISH-CLEAN-1: they were live when the start judged them; only then
          // are they archived.
          assert.deepEqual(
            (await live()).filter((id) => left.includes(id)),
            [],
            'a company that a cut check left is live after the start',
          );

          const mine = await make('MINE');
          const { notebook, calgary } = ids();
          for (const company of [older, mine]) {
            const there = worldOver(app.runtime, slug, '', slug, company);
            await openingStock(there, notebook, calgary, '10');
            assert.equal(await onHand(there, notebook, calgary), 10);
          }

          // The check done whole, and the new version live.
          await customize.service.approve(drafted.patchId);
          const activated = await customize.service.activate(drafted.patchId);
          assert.equal(activated.status, 'activated');
          assert.deepEqual(await live(), sorted(COMPANY, older, mine));
          assert.deepEqual(await rows(), sorted(COMPANY, older, mine));
        } finally {
          await customize.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
