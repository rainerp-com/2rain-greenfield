// postgres-suite: postgres-275 (estimate 240 s)
/**
 * READ-RIGHT-1, review round 2: a company that once named an approver who may
 * not read what they approve can still change its application. Seven changes go
 * through the Customize service, each with the root the compiler gave it before
 * this packet (`test/fixtures/stored-reads/recorded-approver.json`). The fifth,
 * the naming, can no longer be saved, so it is recorded here as a draft of that
 * time: the rows the service writes, with the release compiled in process.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import { parseSerializedRelease } from '../../packages/customization/src/index.js';
import {
  ensurePersistedRelease,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { approveLineChanges } from '../helpers/read-right-fixture.js';
import {
  approverRole,
  recordedApprover,
  replayed,
} from '../helpers/recorded-approver-chain.js';
import { shippedDigest } from '../helpers/stored-read-designs.js';

const { shipped, changes } = recordedApprover();
const NOBODY =
  /^The staff role “[^”]+” is named as the approver of “Visit” but may not “[^”]+” \(northstar\.app:permission\.custom_visit_read\), so nobody could approve\. Add it to the role first/u;

test(
  'a company whose recorded changes name an approver who may not read goes on changing its application, also after a platform upgrade',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'recorded-approver',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'recorded-approver',
        };
        const old = await openComposedApplicationRuntime(options);
        const { identity } = old;
        const first = await openCustomizeService(options);
        type Service = typeof first.service;
        const refused = async (
          service: Service,
          change: unknown,
          channel: 'visualBuilder' | 'conversationalAi' = 'visualBuilder',
        ) => {
          const outcome = await service.draft(change, channel);
          assert.equal(
            outcome.status,
            'refused',
            'a new change names an approver who may not read',
          );
          assert.match((outcome as { message: string }).message, NOBODY);
        };
        const goLive = async (service: Service, patchId: string) => {
          await service.approve(patchId);
          assert.equal((await service.activate(patchId)).status, 'activated');
        };
        const save = async (service: Service, change: unknown) => {
          const outcome = await service.draft(change, 'visualBuilder');
          assert.ok(
            outcome.status === 'drafted',
            'an ordinary change can no longer be saved: ' +
              JSON.stringify(outcome),
          );
          return outcome;
        };
        try {
          const { service } = first;
          for (const { change, releaseRoot } of changes.slice(0, 4)) {
            const drafted = await save(service, change);
            if (shipped === shippedDigest())
              assert.equal(drafted.releaseRoot, releaseRoot);
            else t.diagnostic('the shipped application changed: no roots');
            await goLive(service, drafted.patchId);
          }
          // Nobody can save the fifth any more: not a person, not the assistant.
          await refused(service, changes[4]!.change);
          await refused(service, changes[4]!.change, 'conversationalAi');

          // The fifth, as it was recorded before.
          const five = changes.slice(0, 5).map(({ change }) => change);
          const compiled = replayed(five);
          assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
          const release = parseSerializedRelease(compiled.steps[4]!.release);
          const live = await service.status();
          const runtimePool = rolePool(
            options.databaseUrl,
            'north_star_runtime',
            2,
          );
          const patchId = randomUUID();
          try {
            const [parent] = (
              await pool.query<{ revision_id: string }>(
                `SELECT app_package_revision_id AS revision_id
                   FROM platform.tenant_releases WHERE release_id=$1`,
                [live.activeReleaseId],
              )
            ).rows;
            const stored = await ensurePersistedRelease(
              runtimePool,
              await trustedContext(identity),
              release,
              parent!.revision_id as Parameters<
                typeof ensurePersistedRelease
              >[3],
              'tenantAuthored',
            );
            const payload = Buffer.from(canonicalize(five[4]! as never));
            const written = await pool.query(
              `INSERT INTO platform.customization_patches
               SELECT (jsonb_populate_record(p, $2::jsonb)).*
                 FROM platform.customization_patches p WHERE patch_id=$1`,
              [
                live.activeChain.at(-1)!.patchId,
                {
                  patch_id: patchId,
                  patch_kind: five[4]!.kind,
                  payload: '\\x' + payload.toString('hex'),
                  payload_digest: createHash('sha256')
                    .update(payload)
                    .digest('hex'),
                  display_label: 'Approver of line changes',
                  parent_revision_id: parent!.revision_id,
                  resulting_revision_id: stored.revisionId,
                  resulting_release_id: stored.releaseId,
                },
              ],
            );
            assert.equal(written.rowCount, 1);
          } finally {
            await runtimePool.end();
          }
          await goLive(service, patchId);

          // Live with that naming: every other change can be saved, the read
          // for the role too, and a new wrong naming cannot.
          await save(service, changes[6]!.change);
          const read = await save(service, changes[5]!.change);
          if (shipped === shippedDigest())
            assert.equal(read.releaseRoot, changes[5]!.releaseRoot);
          await refused(service, {
            kind: 'changeSet',
            patches: [
              approverRole('porter', 'Porter'),
              approveLineChanges('porter'),
            ],
          });
        } finally {
          await first.close();
          await old.close();
        }

        // The platform is upgraded while that naming is live.
        const next = {
          ...options,
          compiledApplication:
            platformLabelVariant('New catalog code').envelope,
        };
        const boot = await openComposedApplicationRuntime(next);
        const second = await openCustomizeService(next);
        try {
          const upgrade = boot.customizationUpgrade;
          assert.ok(
            upgrade?.status === 'drafted',
            'the platform upgrade is refused: ' + JSON.stringify(upgrade),
          );
          await goLive(second.service, upgrade.upgradeId);
          const read = await save(second.service, changes[5]!.change);
          await goLive(second.service, read.patchId);
          const note = await save(second.service, changes[6]!.change);
          await goLive(second.service, note.patchId);
          assert.equal((await second.service.status()).activeChain.length, 7);
        } finally {
          await second.close();
          await boot.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
