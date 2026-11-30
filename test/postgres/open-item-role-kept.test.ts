// postgres-suite: postgres-commercial
/**
 * OPEN-ITEM-1 slice 3, fix round F1 on PostgreSQL: a declared open-item role
 * is one-way. A receipt type built by one change and declared an open item
 * by the next is live; the one-click rollback of the declaring change is
 * refused, typed, and the live release stays the declaring one (its issued
 * numbers count per company and series in a table no release owns, so a
 * dropped role would leave issued documents editable and the series behind).
 * test/evidence/OPEN-ITEM-1-s3.expected-red.json names the control.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  declareItem,
  patches,
  receipt,
  RECEIPT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Patch = Record<string, unknown>;
/** The account and the receipt type, its lifecycle and its account link. */
const receiptType = (patches as readonly Patch[]).filter(
  (patch) =>
    (patch.kind === 'addRecordType' &&
      (patch.label === 'Account' || patch.label === 'Receipt')) ||
    ((patch.kind === 'declareLifecycle' || patch.kind === 'addLink') &&
      patch.entity === RECEIPT),
);

test(
  'OPEN-ITEM-1-s3 F1: the rollback of the change that declared an open item is refused',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'open-item-role-kept',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'open-item-role-kept',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const live = async (change: unknown) => {
            const draft = await service.draft(change, 'visualBuilder');
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
            assert.equal(
              (await service.status()).activeReleaseRoot,
              draft.releaseRoot,
            );
            return draft.releaseRoot;
          };
          assert.equal(receiptType.length, 4);
          await live({ kind: 'changeSet', patches: receiptType });
          const declared = await live(
            declareItem('receipt', 'credit', {
              amountField: receipt('amount'),
            }),
          );
          await assert.rejects(
            () => service.rollback(),
            (error: { code?: string; message?: string }) => {
              assert.equal(
                error.code,
                'CUSTOMIZE_OPEN_ITEM_ROLE_KEPT',
                `a rollback that drops a declared open-item role was not refused: ${String(error.message)}`,
              );
              assert.match(
                error.message ?? '',
                /remove an open-item role from a record type/u,
                'a rollback that drops a declared open-item role was accepted',
              );
              return true;
            },
            'a rollback that drops a declared open-item role was accepted',
          );
          assert.equal(
            (await service.status()).activeReleaseRoot,
            declared,
            'the refused rollback moved the live release',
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
