// postgres-suite: postgres-485 (estimate 200 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: a type with many records is numbered too. The
 * table holds 12,000 jobs of this company and as many of another customer
 * before anybody asks for numbers; the change is drafted, approved and goes
 * live, a new field and a typed one alike, and the next record gets the next
 * number. No index is built and no limit of the storage step is raised.
 *
 * Jobs and agreements are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { manyRows, tableOf } from '../helpers/many-rows.js';
import {
  AGREEMENTS,
  JOBS,
  NUMBERED,
  NUMBER_SETUP,
} from '../helpers/own-numbering-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { field } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const ANOTHER = `'00000000-0000-4000-8000-00000000beef'::uuid`;

test(
  'a type with many records is numbered',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'own-numbering-large',
      async ({ connection: c, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'own-numbering-large',
          compiledApplication: installableRelease(
            composeSteps(NUMBER_SETUP).changes.map(({ patch }) => patch),
          ),
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const { service, close } = await openCustomizeService(options);
        try {
          const world = worldOver(app.runtime, String(c.database));
          const publish = async (member: Record<string, unknown>) => {
            const change = await service.draft(
              member as unknown as CustomizationPatch,
              'visualBuilder',
            );
            assert.ok(change.status === 'drafted', JSON.stringify(change));
            await service.approve(change.patchId);
            assert.equal(
              (await service.activate(change.patchId)).status,
              'activated',
            );
          };
          const { recordId } = await world.create(JOBS, { title: 'Old' });
          const jobs = await tableOf(pool, recordId);
          await manyRows(pool, jobs, 12_000);
          await manyRows(pool, jobs, 10_001, { tenant_id: ANOTHER });

          await t.test('in a new field, called by it', async () => {
            await publish(NUMBERED.jobs.draft());
            const made = await world.create(JOBS, { title: 'New' });
            assert.equal(
              (await world.read(JOBS, made.recordId)).values[
                field(`${JOBS}_job_number`)
              ],
              'J-0101',
            );
            const offer = await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                app.runtime.recordNumbers.offer(
                  view,
                  `northstar.app:entity.${JOBS}`,
                  COMPANY,
                ),
            );
            assert.ok(offer && offer !== 'notAllowed');
            assert.equal(offer.count, 12_001);
            assert.equal(offer.last, 'J-12102');
          });

          await t.test('in the field people typed in', async () => {
            const typed = await world.create(AGREEMENTS, {
              agreement_number: 'A-0009',
            });
            const agreements = await tableOf(pool, typed.recordId);
            const number = agreements.columns.find(
              (name) => agreements.row[name] === 'A-0009',
            )!;
            await manyRows(pool, agreements, 12_000, {
              [number]: `'A-' || (1000 + n)`,
            });
            // Another customer's higher number is not this one's.
            await manyRows(pool, agreements, 10_001, {
              tenant_id: ANOTHER,
              [number]: `'A-' || (900000 + n)`,
            });
            await publish({
              ...NUMBERED.agreements.draft(),
              start: '13001',
              name: 'yes',
            });
            const made = await world.create(AGREEMENTS, { place: 'Yard' });
            assert.equal(
              (await world.read(AGREEMENTS, made.recordId)).values[
                field(`${AGREEMENTS}_agreement_number`)
              ],
              'A-13001',
            );
          });

          await t.test(
            'taken off again, and found by its number before and after',
            async () => {
              const finds = async () => {
                const page = await fetch(
                  `${app.baseUrl}/?surface=northstar.app:surface.${JOBS}_list&q=j-0101`,
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                );
                const html = await page.text();
                assert.equal(page.status, 200);
                assert.match(html, /J-0101/u, 'the number finds nothing');
                assert.doesNotMatch(html, />Old</u, 'the search finds all');
              };
              await finds();
              await publish(NUMBERED.jobsStop.draft());
              await finds();
            },
          );
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
