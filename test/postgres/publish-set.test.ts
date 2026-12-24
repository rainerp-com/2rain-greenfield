// postgres-suite: postgres-139 (estimate 160 s)
/**
 * PUBLISH-SET-1 through the Customize service a person uses: a set with one
 * refused member records nothing and leaves the live release (and every
 * member) as it was, naming the member; a set too large to record is refused
 * in words; a good set drafts with its member sections and effects, then
 * publishes as one release with every member live.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const recordType = (label: string, fields = 1, width = 12) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'tenantShared',
  fields: Array.from({ length: fields }, (_, i) => ({
    label: `${label} note ${String(i)}`.padEnd(width, '.'),
    type: 'text',
  })),
});

test(
  'a reviewed set publishes whole or not at all, and names its refused member',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'publish-set',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = { databaseUrl, tenantSlug: 'publish-set' };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const live = () =>
          app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) =>
              new Set(
                parsePinnedOperationCatalog(
                  view.projections.operation.payload,
                ).map((o) => o.operationId),
              ),
          );
        try {
          const before = await opened.service.status();
          // One refused member: nothing is recorded, nothing changes.
          const refused = await opened.service.draft(
            {
              kind: 'changeSet',
              patches: [
                recordType('Tool crib'),
                recordType('Gauge'),
                {
                  kind: 'addField',
                  entity: 'northstar.app:entity.custom_nowhere',
                  field: { label: 'Nowhere', type: 'text' },
                },
              ],
            },
            'visualBuilder',
          );
          assert.equal(
            refused.status,
            'refused',
            `a set with a refused member was drafted: ${JSON.stringify(refused).slice(0, 300)}`,
          );
          const named = refused as {
            memberIndex?: number;
            memberTitle?: string;
          };
          assert.equal(
            named.memberIndex,
            2,
            'the refusal names the wrong member',
          );
          assert.equal(named.memberTitle, 'Adds the field “Nowhere”');
          const after = await opened.service.status();
          assert.equal(after.patches.length, before.patches.length);
          assert.equal(after.activeReleaseRoot, before.activeReleaseRoot);
          const operations = await live();
          for (const local of ['custom_tool_crib', 'custom_gauge'])
            assert.ok(
              !operations.has(`northstar.app:operation.${local}_create`),
              `a member of a refused set is live: ${local}`,
            );

          // A set too large for one record is refused before compiling.
          const large = await opened.service.draft(
            {
              kind: 'changeSet',
              patches: Array.from({ length: 100 }, (_, i) =>
                recordType(`Register ${String(i)}`, 9, 44),
              ),
            },
            'visualBuilder',
          );
          assert.equal(
            large.status,
            'refused',
            JSON.stringify(large).slice(0, 300),
          );
          assert.equal(
            (large as { code?: string }).code,
            'CUSTOMIZE_CHANGE_TOO_LARGE',
          );
          assert.equal(
            (await opened.service.status()).patches.length,
            before.patches.length,
          );

          // A good set: member sections, effects first, one release.
          const drafted = await opened.service.draft(
            {
              kind: 'changeSet',
              patches: [recordType('Tool crib'), recordType('Gauge')],
            },
            'visualBuilder',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          const outcome = drafted as Extract<
            typeof drafted,
            { status: 'drafted' }
          >;
          const set = outcome.changeSet!;
          assert.equal(set.memberCount, 2);
          assert.deepEqual(
            set.members.map((m) => m.title),
            [
              'Adds the record type “Tool crib”',
              'Adds the record type “Gauge”',
            ],
          );
          for (const index of [0, 1])
            assert.ok(
              set.effects.some(
                (e) => e.memberIndex === index && e.effect === 'permission',
              ),
              `permission effect missing for change ${String(index + 1)}`,
            );
          // BATCH-247: opened again from the list, the set shows the same
          // effects, member sections and bound text as the draft page did.
          const reviewed = await opened.service.reviewChange(outcome.patchId);
          assert.deepEqual(reviewed.changeSet, set);
          assert.equal(reviewed.renderedDiff, outcome.renderedDiff);
          const approved = await opened.service.approve(outcome.patchId);
          assert.equal(approved.renderedDiff, reviewed.renderedDiff);
          const activated = await opened.service.activate(outcome.patchId);
          assert.equal(activated.status, 'activated');
          const published = await live();
          for (const local of ['custom_tool_crib', 'custom_gauge'])
            assert.ok(
              published.has(`northstar.app:operation.${local}_create`),
              `${local} is not live`,
            );
          assert.equal(
            (await opened.service.status()).activeChain.length,
            before.activeChain.length + 1,
            'a set publishes as one release',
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
