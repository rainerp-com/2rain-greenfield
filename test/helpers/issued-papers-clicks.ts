/**
 * SOURCES-MORE-1 took the filter "Issued, not sent" off the list of every
 * document: which papers were not sent is told by "Issued papers", a list the
 * company makes itself, ready with one press in Customize. A signed-in owner may
 * not make a list over an engine yet (`STAFF_PARTS_CLOSED`, saveListView
 * `listLabel`), so a clicked journey has the installer's Customize service press
 * it, on what the owner built, and counts that as a debt.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import type { Pool } from 'pg';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { PAPERS_SOURCE } from '../../packages/canonical-model/src/index.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  servicePublishesPapersList,
  type DebtLedger,
} from './from-blank-debts.js';
import type { OwnerClicks } from './owner-clicks.js';

/** The ready list "Issued papers", live on what the company has by now. */
export const publishPapersList = (f: {
  readonly debts?: DebtLedger;
  readonly pool: Pool;
}) =>
  servicePublishesPapersList(f.debts, async () => {
    const authoredPath = 'apps/web/release/app.authored.json';
    const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as Record<
      string,
      unknown
    > & { package: { packageId: string } };
    const customize = await openCustomizationService({
      acknowledgement: readUnboundPermissionAcknowledgementFor(
        authoredPath,
        authored.package.packageId,
      ),
      firstPartyAuthored: authored,
      compiledApplication: readCompiledRelease('apps/web/release/app.compiled'),
      databaseUrl: `postgresql://postgres@127.0.0.1:${String(f.pool.options.port)}/postgres`,
      tenantSlug: 'staff-browser',
      migrationsDirectory: 'db/migrations',
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    });
    try {
      const { lists } = await customize.service.targets();
      const ready = lists.find(({ surfaceId }) => surfaceId === PAPERS_SOURCE)
        ?.ofSource?.ready?.[0];
      assert.ok(ready, 'Customize offers no ready list of the issued papers');
      const draft = await customize.service.draft(
        ready.patches.length === 1
          ? ready.patches[0]
          : { kind: 'changeSet', patches: ready.patches },
        'visualBuilder',
      );
      assert.ok(draft.status === 'drafted', JSON.stringify(draft));
      await customize.service.approve(draft.patchId);
      const live = await customize.service.activate(draft.patchId);
      assert.equal(live.status, 'activated', JSON.stringify(live));
    } finally {
      await customize.close();
    }
  });

/** The papers that wait on "Issued, not sent", the first view of the list. */
export async function papersNotSent(o: OwnerClicks) {
  await o.home();
  await o.sidebar('Issued papers');
  assert.match(await o.text(), /Issued, not sent/u);
  return (await o.table()).rows;
}
