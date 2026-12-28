// postgres-suite: postgres-833 (estimate 400 s)
/**
 * INTERCO-BILL-1: the part goes the whole way an owner takes: saved, approved
 * and published. The change keeps the two buttons as they were when it was
 * drafted, and the changes after it are played again over the same bytes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { placedButton } from '../helpers/engine-press.js';
import {
  becomesBill,
  BEFORE_OWN_BILLS,
  INVOICE,
  ownBillsDesign,
} from '../helpers/own-company-bills-design.js';
import { withProofWorld } from '../helpers/proof-world.js';

/** What the company has already, as it is stored. */
const installed = ownBillsDesign(BEFORE_OWN_BILLS).changes.map(
  ({ patch }, at) => ({
    name: `before, ${String(at)}`,
    draft: () => patch,
  }),
);

test(
  'INTERCO-BILL-1: published with its two buttons, and the next change after it',
  { timeout: 900_000 },
  () =>
    withProofWorld(
      'own-company-bills-published',
      [],
      async (w) => {
        /** The buttons of the release that is live now. */
        const live = async () => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `SELECT set_config('north_star.tenant_id', tenant_id::text, true), set_config('north_star.environment_id', environment_id::text, true)
                 FROM platform.active_release_pointers`,
            );
            const { rows } = await client.query<{ surfaces: Surface[] }>(
              `SELECT north_star_internal.ledger_release_projection(release_id, 'northstar.compiler:projection-family.surface-manifest')->'surfaces' AS surfaces
                 FROM platform.active_release_pointers`,
            );
            assert.equal(rows.length, 1);
            return rows[0]!.surfaces
              .flatMap(({ popupActions }) => popupActions ?? [])
              .map(({ revision }) => revision?.actionId)
              .sort();
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        const both = [
          placedButton('makeBillThere', INVOICE, 'detail'),
          placedButton('nameOwnCompany', 'party', 'detail'),
        ];
        // Its invoices and bills have those of their own part (Mark as sent).
        const before = await live();
        assert.ok(!before.some((id) => both.includes(id!)));
        const added = async () =>
          (await live()).filter((id) => !before.includes(id));
        await w.ship([{ name: 'The part', draft: () => becomesBill() }]);
        assert.deepEqual(await added(), both);
        // The next change plays the recorded one again and compares the bytes.
        await w.ship([{ name: 'Off', draft: () => becomesBill(false) }]);
        assert.deepEqual(await added(), both);
        assert.equal((await live()).length, before.length + both.length);
      },
      installed,
    ),
);

interface Surface {
  readonly popupActions?: readonly {
    readonly revision?: { readonly actionId: string };
  }[];
}
