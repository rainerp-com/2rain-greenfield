/**
 * SOURCES-MORE-1 took the filter "Issued, not sent" off the list of every
 * document: which papers were not sent is told by "Issued papers", a list the
 * company makes itself, ready with one press in Customize. A signed-in owner may
 * not make a list over an engine yet (`STAFF_PARTS_CLOSED`, saveListView
 * `listLabel`), so the installer's Customize service adds it before anybody can
 * sign in (after that the database takes no change past the sign-in), and that is
 * counted as a debt. The list needs a paper to stand on: "Office bill". The type
 * a journey asks it about is made later, by the owner's own clicks, and the list
 * takes it in by itself.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { PAPERS_SOURCE } from '../../packages/canonical-model/src/index.js';
import { draftSupplierSettlement } from '../../packages/customization/src/index.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  servicePublishesPapersList,
  type DebtLedger,
} from './from-blank-debts.js';
import type { OwnerClicks } from './owner-clicks.js';

const NS = 'northstar.app:';
const OFFICE_BILL = `${NS}entity.custom_office_bill`;

/** A bill the company writes for its supplier, and so sends. */
const officeBill = (authored: unknown) => {
  const change = draftSupplierSettlement(authored, 'Office bill', {
    target: NS + 'entity.party',
    prefix: 'OB',
    paymentLabel: 'Office payment',
    paymentPrefix: 'OP',
    applicationLabel: 'Office allocation',
  });
  assert.ok(change, 'no office bill');
  return {
    ...change,
    patches: change.patches.map((member) =>
      'entity' in member &&
      member.kind === 'declareOpenItem' &&
      member.entity === OFFICE_BILL
        ? { ...member, sending: 'marked' }
        : member,
    ),
  };
};

/** The ready list "Issued papers", for `afterInstall` of a staff fixture. */
export const publishPapersList = (
  debts: DebtLedger,
  installed: {
    readonly compiled: unknown;
    readonly databaseUrl: (user: string) => string;
  },
) =>
  servicePublishesPapersList(debts, async () => {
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
      compiledApplication: installed.compiled,
      databaseUrl: installed.databaseUrl('postgres'),
      tenantSlug: 'staff-browser',
      migrationsDirectory: 'db/migrations',
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    });
    try {
      const publish = async (change: unknown) => {
        const draft = await customize.service.draft(change, 'visualBuilder');
        assert.ok(draft.status === 'drafted', JSON.stringify(draft));
        await customize.service.approve(draft.patchId);
        const live = await customize.service.activate(draft.patchId);
        assert.equal(live.status, 'activated', JSON.stringify(live));
      };
      await publish(officeBill(authored));
      const { lists } = await customize.service.targets();
      const ready = lists.find(({ surfaceId }) => surfaceId === PAPERS_SOURCE)
        ?.ofSource?.ready?.[0];
      assert.ok(ready, 'Customize offers no ready list of the issued papers');
      await publish(
        ready.patches.length === 1
          ? ready.patches[0]
          : { kind: 'changeSet', patches: ready.patches },
      );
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
