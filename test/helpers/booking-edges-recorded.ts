/**
 * BOOKING-EDGES-1, review round 9 (the GENERAL RULE): a company with a change
 * that would be refused today goes on changing its application. The changes of
 * three companies go through the Customize service, each with the root batch
 * 259 gave it (`test/helpers/older-designs.ts`). One change of each can no
 * longer be saved, so it is recorded here as a draft of that time: the rows
 * the service writes, with the release compiled in process by the replay of a
 * platform upgrade, which asks neither question.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import {
  parseSerializedRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  ensurePersistedRelease,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { platformLabelVariant } from './customization-upgrade-suite.js';
import {
  compiled,
  note,
  olderDesigns,
  shippedNow,
  type Company,
} from './older-designs.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export const designs = olderDesigns();
type Service = Awaited<ReturnType<typeof openCustomizeService>>['service'];

const LOCKED = 'the company is locked out of Customize';
/** What the service answers, or that it can no longer be used at all. */
const open = <T>(run: Promise<T>) =>
  run.catch((error: unknown) => assert.fail(`${LOCKED}: ${String(error)}`));
async function save(service: Service, change: CustomizationPatch) {
  const outcome = await open(service.draft(change, 'visualBuilder'));
  assert.ok(
    outcome.status === 'drafted',
    `${LOCKED}: ${JSON.stringify(outcome)}`,
  );
  return outcome;
}
/** Read by the approver, approved and live. */
async function goLive(service: Service, patchId: string) {
  await open(service.reviewChange(patchId));
  await open(service.approve(patchId));
  assert.equal((await open(service.activate(patchId))).status, 'activated');
}
export async function refused(
  service: Service,
  change: CustomizationPatch,
  said: RegExp,
) {
  for (const channel of ['visualBuilder', 'conversationalAi'] as const) {
    const outcome = await open(service.draft(change, channel));
    assert.equal(
      outcome.status,
      'refused',
      `a new change brings the problem: ${JSON.stringify(outcome)}`,
    );
    assert.match((outcome as { message: string }).message, said);
  }
}

/** The body of one company's test. */
export function company(
  name: Company,
  said: RegExp,
  /** Once the platform is upgraded. */
  afterwards?: (service: Service) => Promise<void>,
) {
  return async (t: TestContext) => {
    const { changes, offending } = designs[name];
    const sameRoot = (index: number, root: string) =>
      designs.shipped === shippedNow()
        ? assert.equal(root, changes[index]!.releaseRoot, 'another release')
        : t.diagnostic('the shipped application changed: no roots');
    await withEphemeralPostgres(
      'booking-edges-recorded',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'booking-edges-recorded',
        };
        const old = await openComposedApplicationRuntime(options);
        const first = await openCustomizeService(options);
        const { service } = first;
        const publish = async (from: number, to: number) => {
          for (let index = from; index < to; index += 1) {
            const drafted = await save(service, changes[index]!.change);
            sameRoot(index, drafted.releaseRoot);
            await goLive(service, drafted.patchId);
          }
        };
        try {
          await publish(0, offending);
          // Nobody can save it any more: not a person, not the assistant.
          await refused(service, changes[offending]!.change, said);

          // As it was recorded before.
          const chain = changes
            .slice(0, offending + 1)
            .map(({ change }) => change);
          const before = compiled(chain.slice(0, -1));
          assert.ok(before.status === 'compiled');
          const replay = compiled(chain, {
            tip: before.steps.at(-1)!.release,
            upgradeBaseRoot: before.steps.at(-1)!.release.releaseRoot,
          });
          assert.ok(replay.status === 'compiled', JSON.stringify(replay));
          const release = parseSerializedRelease(replay.steps[0]!.release);
          sameRoot(offending, release.compiled.releaseRoot);
          const live = await service.status();
          const patchId = randomUUID();
          const runtimePool = rolePool(
            options.databaseUrl,
            'north_star_runtime',
            2,
          );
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
              await trustedContext(old.identity),
              release,
              parent!.revision_id as Parameters<
                typeof ensurePersistedRelease
              >[3],
              'tenantAuthored',
            );
            const payload = Buffer.from(canonicalize(chain.at(-1) as never));
            const written = await pool.query(
              `INSERT INTO platform.customization_patches
               SELECT (jsonb_populate_record(p, $2::jsonb)).*
                 FROM platform.customization_patches p WHERE patch_id=$1`,
              [
                live.activeChain.at(-1)!.patchId,
                {
                  patch_id: patchId,
                  patch_kind: chain.at(-1)!.kind,
                  payload: '\\x' + payload.toString('hex'),
                  payload_digest: createHash('sha256')
                    .update(payload)
                    .digest('hex'),
                  display_label: 'A change of that time',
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

          // Everything after it: what puts it right, and an unrelated change.
          await publish(offending + 1, changes.length);
        } finally {
          await first.close();
          await old.close();
        }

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
            `the platform upgrade is refused: ${JSON.stringify(upgrade)}`,
          );
          await open(second.service.approve(upgrade.upgradeId));
          assert.equal(
            (await open(second.service.activate(upgrade.upgradeId))).status,
            'activated',
          );
          assert.equal(
            (await second.service.status()).activeChain.length,
            changes.length,
          );
          await save(second.service, note);
          await afterwards?.(second.service);
        } finally {
          await second.close();
          await boot.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  };
}
