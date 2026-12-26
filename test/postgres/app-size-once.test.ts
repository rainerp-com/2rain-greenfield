// postgres-suite: postgres-594 (estimate 260 s)
/**
 * APP-SIZE-1, cure 1: the offers of Customize are worked out once for the
 * design that is live, and the requests of one release share its text; a
 * go-live and a rollback made through the Customize service are seen at the
 * very next opening.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('Customize offers the live design, worked out once, across a go-live and a rollback', async () => {
  await withEphemeralPostgres(
    'app-size-once',
    async ({ connection }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'app-size-once',
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      const { service, close } = await openCustomizeService(options);
      try {
        const page = (actor: string) =>
          app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) => Promise.resolve(view),
          );
        const text = (view: Awaited<ReturnType<typeof page>>) =>
          view.projections.surface.payload;
        const offers = async () => {
          const targets = await service.targets();
          return {
            targets,
            visits: targets.recordTypes.some(({ label }) => label === 'Visits'),
          };
        };
        const blank = await offers();
        const before = await page('manager');
        const other = await page('buyer');
        assert.equal(text(other), text(before), 'a request copied the release');
        assert.notEqual(other.principalId, before.principalId);
        assert.equal(blank.visits, false);
        assert.equal(
          (await offers()).targets.recordTypes,
          blank.targets.recordTypes,
          'a second opening worked the offers out again',
        );

        const draft = await service.draft(
          {
            kind: 'addRecordType',
            label: 'Visits',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          'visualBuilder',
        );
        assert.ok(draft.status === 'drafted', JSON.stringify(draft));
        await service.approve(draft.patchId);
        assert.equal(
          (await offers()).visits,
          false,
          'offered before it is live',
        );
        await service.activate(draft.patchId);
        assert.ok((await offers()).visits, 'the go-live is not seen');
        const after = await page('manager');
        assert.notEqual(after.release.releaseId, before.release.releaseId);
        assert.notEqual(text(after), text(before));

        await service.rollback();
        assert.equal(
          (await offers()).visits,
          false,
          'the rollback is not seen',
        );
      } finally {
        await close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
