// postgres-suite: postgres-277 (estimate 150 s)
/**
 * GREEN-TAG-1 (review round 3, the GENERAL RULE): a company that recorded its
 * approvals and its locked stage with batch 259 goes on changing its
 * application through the Customize service, and is upgraded. What this packet
 * refuses is asked only of the change that opens a stage for editing, in
 * words that name what stands against it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { shippedNow } from '../helpers/older-designs.js';
import { CONTRACTS, olderSettled } from '../helpers/older-settled.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Service = Awaited<ReturnType<typeof openCustomizeService>>['service'];
const field = (label: string) =>
  ({
    kind: 'addField',
    entity: CONTRACTS,
    field: { label, type: 'text' },
  }) as CustomizationPatch;
const open = (stage: string) =>
  ({
    kind: 'extendLifecycle',
    entity: CONTRACTS,
    states: [],
    transitions: [],
    editableIn: [stage],
  }) as unknown as CustomizationPatch;

async function live(service: Service, change: CustomizationPatch) {
  const drafted = await service.draft(change, 'visualBuilder');
  assert.ok(
    drafted.status === 'drafted',
    `the company is locked out of Customize: ${JSON.stringify(drafted)}`,
  );
  await service.reviewChange(drafted.patchId);
  await service.approve(drafted.patchId);
  assert.equal((await service.activate(drafted.patchId)).status, 'activated');
  return drafted.releaseRoot;
}
/** A change that opens a stage is refused, by hand and by the assistant. */
async function refused(service: Service, stage: string, said: string) {
  for (const channel of ['visualBuilder', 'conversationalAi'] as const) {
    const outcome = await service.draft(open(stage), channel);
    assert.notEqual(outcome.status, 'drafted', `${stage} was opened`);
    assert.ok(
      JSON.stringify(outcome).includes(said),
      `${stage}: ${JSON.stringify(outcome)}`,
    );
  }
}

test(
  'a company with older approvals and a locked stage goes on changing its application; only opening a stage is refused',
  { timeout: 900_000 },
  async (t) => {
    const recorded = olderSettled();
    await withEphemeralPostgres(
      'returned-unit-recorded',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'returned-unit-recorded',
        };
        const old = await openComposedApplicationRuntime(options);
        const first = await openCustomizeService(options);
        try {
          for (const [
            index,
            { change, releaseRoot },
          ] of recorded.changes.entries()) {
            const root = await live(first.service, change);
            if (recorded.shipped === shippedNow())
              assert.equal(root, releaseRoot, `change ${String(index)}`);
            else t.diagnostic('the shipped application changed: no roots');
          }
          await live(first.service, field('Remark'));
          await refused(
            first.service,
            'Agreed',
            'Contracts is set to be never edited while it is “Agreed”, so it cannot also be opened for editing there: take one of the two away.',
          );
          await refused(
            first.service,
            'Offered',
            'Contracts cannot have both editing while it is “Offered” and the approval of “Agree”: take one of the two away.',
          );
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
          await second.service.approve(upgrade.upgradeId);
          assert.equal(
            (await second.service.activate(upgrade.upgradeId)).status,
            'activated',
          );
          const saved = await second.service.draft(
            field('Colour'),
            'visualBuilder',
          );
          assert.equal(saved.status, 'drafted', JSON.stringify(saved));
        } finally {
          await second.close();
          await boot.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
