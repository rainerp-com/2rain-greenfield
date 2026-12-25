// postgres-suite: postgres-446 (estimate 115 s)
/**
 * RUNNING-CHARGE-2 review round 1, on PostgreSQL: a price rule billed once,
 * when the unit comes back. While it is out, the list and the record page say
 * why the figure is 0.00; once all is billed, neither says that nothing is
 * due yet.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';
import {
  buyer,
  permissionGrant,
  chargePages,
  chargeReads,
  chargeRentals,
} from '../helpers/charge-so-far-reads.js';
import { AGREEMENT } from '../helpers/role-binding-fixture.js';

test(
  'RUNNING-CHARGE-2: the charge so far of a rule billed once, at the end',
  { timeout: 1_200_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'charge-so-far-at-end',
      { possession: { maxBackdateDays: 2 }, chargeColumn: true, atEnd: true },
      { daily: '30' },
      async (w) => {
        const { charge } = chargeReads(w);
        const rental = await chargeRentals(w);
        const pages = await chargePages(w);
        try {
          const { s, start, back } = await rental('Rowan', 8);
          const id = s.hire.recordId;
          const out = await start();

          await t.test('while it is out, 0.00 carries its reason', async () => {
            const cell = await charge(id);
            assert.equal(cell.total, '0.00');
            assert.equal(cell.atEnd, 'all');
            assert.match(
              await pages.list(),
              /data-charge-split>0\.00 billed, 0\.00 not yet billed\. Billed once, when it ends\.</u,
              'the list must say why nothing is charged yet',
            );
            const record = await pages.record(id);
            assert.match(record, /Billed once, when it ends\./u);
          });

          await t.test(
            'back and fully billed: nothing says that no period is due yet',
            async () => {
              await back(out);
              const owed = await charge(id);
              assert.deepEqual(
                [owed.unbilled, owed.atEnd, owed.nothingDueYet],
                ['240.00', null, false],
              );
              assert.equal(await w.generate(id), 'succeeded');
              const billed = await charge(id);
              assert.deepEqual(
                [billed.billed, billed.unbilled],
                ['240.00', '0.00'],
              );
              const record = await pages.record(id);
              assert.match(record, /CAD 240\.00/u);
              assert.doesNotMatch(record, /No billing period is due yet/u);
              assert.match(record, /Nothing more is due now\./u);
              assert.match(
                await pages.list(),
                /data-charge-split>240\.00 billed, 0\.00 not yet billed</u,
              );
            },
          );

          await t.test(
            'MERGE-RECORDS-1: time that is not billed yet keeps its record from being merged away',
            async () => {
              const { runtime } = w.world;
              const mine = await rental('Rowan old', 8, 40);
              const recordId = mine.s.hire.recordId;
              const blockers = () =>
                runtime.entry.run(buyer, async (view) => {
                  const answer = await runtime.recordMerges.preview(view, {
                    entityId: AGREEMENT,
                    duplicateId: recordId,
                    keepId: id,
                  });
                  assert.ok(answer.kind === 'preview', JSON.stringify(answer));
                  return [
                    ...answer.guards,
                    ...answer.blockers.flatMap((group) =>
                      group.shown.map((one) => one.recordId),
                    ),
                  ];
                });
              await mine.back(await mine.start());
              assert.deepEqual(
                await blockers(),
                [recordId],
                '240.00 of time that was never billed was taken for finished',
              );
              assert.equal(await w.generate(recordId), 'succeeded');
              assert.deepEqual(await blockers(), []);
              // A person who may not see the charge is told why it stops.
              const read = 'custom_agreement_billing_quote';
              await permissionGrant(w, read, true);
              try {
                assert.deepEqual(await blockers(), ['chargesUnread']);
              } finally {
                await permissionGrant(w, read, false);
              }
            },
          );
        } finally {
          await pages.close();
        }
      },
    );
  },
);
