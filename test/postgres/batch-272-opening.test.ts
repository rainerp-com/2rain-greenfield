// postgres-suite: postgres-306 (estimate 120 s)
/**
 * BATCH-272, the second join: open bills from the old system (MOVE-IN-1) on
 * types that have sales tax (SALES-TAX-T3A, T7A) and tax rules (T4A). They are
 * no sale of these books: no rule is asked for them, and the tax report (T8)
 * stays as it is, also when one is taken back. Invented: tax A 10 %.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { BILL, INVOICE, MOVE_IN_STEPS, NS } from '../helpers/move-in-design.js';
import { moveInWorld } from '../helpers/move-in-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { taxCatalog } from '../helpers/sales-tax-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const taxed = (local: string, rules = false) => ({
  name: `Tax on ${local}`,
  draft: () => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: `${NS}entity.${local}`,
    ...(rules && { rules: { places: [] } }),
  }),
});

test(
  'BATCH-272: open bills on types with tax are no sale and no purchase',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'batch-272-opening',
      async ({ connection, pool }) => {
        const w = await moveInWorld(
          connection as never,
          pool,
          'batch-272-opening',
          composeSteps([
            ...MOVE_IN_STEPS,
            taxed(INVOICE, true),
            taxed(BILL),
          ] as never),
        );
        try {
          await w.party('C-01', 'Aspen');
          await w.party('S-01', 'Cedar Supply');
          await w.books();
          await taxCatalog(pool, [...w.scope, COMPANY]);
          const report = () =>
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const answer = await w.app.runtime.taxReport.read(view, {
                  company: COMPANY,
                  from: '2026-01-01',
                  through: '2026-12-31',
                });
                assert.ok(answer.kind === 'report', JSON.stringify(answer));
                assert.equal(answer.ties, true, JSON.stringify(answer.broken));
                return answer.taxes;
              },
            );
          const before = await report();

          await t.test(
            '1,500.00 owed by a customer and 450.00 to a supplier: no rule is asked, and the report stays',
            async () => {
              for (const [type, who, number, amount] of [
                [INVOICE, 'Aspen', 'INV-71', '1500.00'],
                [BILL, 'Cedar Supply', 'S-9', '450.00'],
              ] as const) {
                const read = await w.read(type, [
                  [
                    type === INVOICE ? 'Customer' : 'Supplier',
                    'Number',
                    'Date',
                    'Due date',
                    'Amount left',
                  ],
                  [who, number, '2025-11-20', '2025-12-20', amount],
                ]);
                assert.equal(read.status, 200, read.text.slice(0, 900));
                assert.match(
                  read.text,
                  /Tax inside an open one is not worked out/u,
                );
                const done = await w.confirm(type, read);
                assert.equal(done.status, 200, done.text.slice(0, 900));
                assert.match(done.text, /Added 1 record/u);
              }
              assert.deepEqual(await w.net(), {
                1100: 150_000,
                2000: -45_000,
                3900: -105_000,
              });
              assert.deepEqual(
                await report(),
                before,
                'it stands in the report',
              );
              const { rows } = await pool.query(
                'SELECT FROM platform.document_tax_assessments',
              );
              assert.equal(rows.length, 0);
            },
          );

          await t.test('taken back: nothing of it was tax', async () => {
            const [open] = await w.world.list(`${NS}query.${INVOICE}_list`);
            const done = await w.world.invoke(`${INVOICE}_action_void`, {
              recordId: open!.recordId,
              expectedRevision: (await w.world.read(INVOICE, open!.recordId))
                .revision,
              arguments: {},
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.deepEqual(await w.net(), { 2000: -45_000, 3900: 45_000 });
            assert.deepEqual(await report(), before);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
