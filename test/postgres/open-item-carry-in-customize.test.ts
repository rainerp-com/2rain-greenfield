// postgres-suite: postgres-104 (estimate 125 s)
/**
 * OO-2a fix round 2 on PostgreSQL: a shop's Customize change declaring
 * "Carry in" on an invoice type with a posting rule is drafted, approved and
 * activated through the Customize service (the activation parity check
 * honours the release's declared withholding marker), while the assistant
 * still cannot see or plan the carry-in. Control oo-2a-withheld-marker (unit)
 * names the marker; open-item-carry-in.test.ts is the composed-runtime path.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { assertWithheldFromAssistant } from '../helpers/open-item-carry-in-live.js';
import {
  NOTE,
  NOTE_ORIGINAL_GROSS,
  openItemApplication,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'OO-2a: a Customize change declaring "Carry in" is approved and activated; the assistant is not offered it',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'open-item-carry-in-customize',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'open-item-carry-in-customize',
        };
        // The shop's invoice types, their open-item roles and the fee
        // note's posting rule are live (installed at boot); the change under
        // test is the Customize change that adds "Carry in".
        const installed = {
          ...options,
          compiledApplication: openItemApplication({ posting: true }),
        };
        const app = await startComposedApplication({ ...installed, port: 0 });
        const opened = await openCustomizeService(installed);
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
              'activation refused the change',
            );
          };
          // The change under test: the original gross and "Carry in" on the
          // fee note.
          await live({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addField',
                entity: NOTE,
                field: {
                  label: 'Original gross',
                  type: 'money',
                  currency: { kind: 'stored', fieldLabel: 'Currency' },
                },
              },
              {
                kind: 'declareOpenItemCarryIn',
                entity: NOTE,
                legacyGrossField: NOTE_ORIGINAL_GROSS,
              },
            ],
          });
          await assertWithheldFromAssistant(pool, options.tenantSlug);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
