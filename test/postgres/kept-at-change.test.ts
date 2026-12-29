// postgres-suite: postgres-661 (estimate 150 s)
/**
 * MOVE-IN-BOOKS-1 (b): where a booked record is kept may be put right after the
 * first save, and never without its stock. The pieces of these units carry no
 * number unless a test says so, as in the design read's own cases; each count
 * is [first yard, second yard, out].
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { withKeptAt } from '../helpers/kept-at-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

test(
  'the place of a booked record changes with its stock, or not at all',
  { timeout: 900_000 },
  async (t) =>
    withKeptAt('kept-at-change', async (w) => {
      const { change, keptAtOf } = w;

      await t.test(
        'transferred first, then put right: [1, 2] of 3, and it goes out from there',
        async () => {
          const y = await w.yard(3);
          const [pump] = y.units as [string];
          await assert.rejects(
            change(pump, y.second),
            /stock still stands at the old place/u,
          );
          assert.equal(await keptAtOf(pump), y.main);
          await y.transfer(y.main, y.second);
          await change(pump, y.second);
          assert.equal(await keptAtOf(pump), y.second);
          assert.deepEqual(await y.at(), [2, 1, 0]);
          await assert.rejects(change(pump, y.second), /already points there/u);
          // A second one cannot follow without a piece of its own.
          await assert.rejects(
            change(y.units[1]!, y.second),
            /stock still stands at the old place/u,
          );
          const v = await w.confirmedVisit(pump);
          await v.handOver();
          assert.deepEqual(await y.at(), [2, 0, 1]);
        },
      );

      await t.test(
        'on its page: both places are named before the yes, and a refusal is said in words',
        async () => {
          const y = await w.yard(1);
          const [pump] = y.units as [string];
          const { page, editForm, choose } = w.pageOf(pump);
          const shown = await page();
          assert.match(shown, />Change a link<\/button>/u);
          // The edit form leads there, and no longer says that it is fixed.
          const edit = await editForm();
          assert.match(
            edit,
            /Available at<\/strong> is not changed here: that is a button/u,
          );
          assert.doesNotMatch(
            edit,
            /Available at<\/strong> is chosen when this record is created/u,
          );
          assert.match(
            edit,
            /Out at<\/strong> is chosen when this record is created/u,
          );
          const [refused, said] = await choose(y.second);
          assert.equal(refused, 422);
          assert.match(said, /Its stock still stands at the old place/u);
          await y.transfer(y.main, y.second);
          const [done, , asked] = await choose(y.second);
          // Each test made a “Main” and a “Second”: their codes tell them apart.
          const place = (name: string, id: string) =>
            `<td><a [^>]*>${name} \\(L-${id.slice(0, 8)}\\)</a>`;
          assert.match(
            asked,
            new RegExp(
              `<th scope="row">Available at</th>${place('Main', y.main)}</td>${place('Second', y.second)}`,
              'u',
            ),
          );
          assert.match(asked, /No stock moves/u);
          assert.equal(done, 200);
          assert.equal(await keptAtOf(pump), y.second);
        },
      );

      await t.test(
        'moved and not put right yet: the hand-over is refused, and nothing leaves the wrong yard',
        async () => {
          const y = await w.yard(3);
          const pump = y.units[0]!;
          await y.transfer(y.main, y.second);
          const v = await w.confirmedVisit(pump);
          await assert.rejects(v.handOver(), /booking\.stockMovedElsewhere/u);
          assert.deepEqual(await y.at(), [2, 1, 0]);
          // Put right by moving the stock back; then it goes.
          await y.transfer(y.second, y.main);
          await v.handOver();
          assert.deepEqual(await y.at(), [2, 0, 1]);
        },
      );

      await t.test('a piece that is only lost stops no hand-over', async () => {
        const y = await w.yard(3);
        await w.found(y.item, y.main, '-1');
        await (await w.confirmedVisit(y.units[0]!)).handOver();
        assert.deepEqual(await y.at(), [1, 0, 1]);
      });

      await t.test(
        'units that are out do not count at the yard they are kept at',
        async () => {
          const y = await w.yard(3);
          const [first, second] = y.units as [string, string];
          await (await w.confirmedVisit(first)).handOver();
          await w.found(y.item, y.second, '1');
          assert.deepEqual(await y.at(), [2, 1, 1]);
          // No transfer was made: 2 pieces for 2 units still stand there.
          await assert.rejects(
            change(second, y.second),
            /stock still stands at the old place/u,
          );
          assert.equal(await keptAtOf(second), y.main);

          // One kept at the second yard is out; another truly moves there.
          const z = await w.yard(2);
          const other = await w.equipment('P-9', z.item, z.second, z.out);
          await w.found(z.item, z.second, '1');
          await (await w.confirmedVisit(other)).handOver();
          await z.transfer(z.main, z.second);
          await change(z.units[0]!, z.second);
          assert.equal(await keptAtOf(z.units[0]!), z.second);
        },
      );

      await t.test(
        'the piece of a unit that is out is not free at the place where it is out',
        async () => {
          // One unit is kept in the van another one is out at, each with its piece.
          const van = async () => {
            const y = await w.yard(1);
            const kept = await w.equipment(
              'P-5',
              y.item,
              y.out,
              await w.location('Out 2'),
            );
            await w.found(y.item, y.out, '1');
            const gone = await w.confirmedVisit(y.units[0]!);
            const sent = await gone.handOver();
            await y.transfer(y.out, y.second);
            assert.deepEqual(await y.at(), [0, 1, 1]);
            return { y, kept, back: () => gone.giveBack(sent.revision) };
          };
          const a = await van();
          const v = await w.confirmedVisit(a.kept);
          await assert.rejects(v.handOver(), /booking\.stockMovedElsewhere/u);
          assert.deepEqual(await a.y.at(), [0, 1, 1]);
          await a.back();
          assert.deepEqual(await a.y.at(), [1, 1, 0]);

          // Put right after the transfer, it goes out from where it stands.
          const b = await van();
          await change(b.kept, b.y.second);
          await (await w.confirmedVisit(b.kept)).handOver();
          assert.deepEqual(await b.y.at(), [0, 0, 1]);
          await b.back();
          assert.deepEqual(await b.y.at(), [1, 0, 0]);
        },
      );

      await t.test(
        'no unit is kept on the piece of another one that is out there',
        async () => {
          const y = await w.yard(3);
          const van = await w.location('Out 2');
          const other = await w.equipment('P-9', y.item, y.main, van);
          await w.found(y.item, y.main, '1');
          const gone = await w.confirmedVisit(other);
          const sent = await gone.handOver();
          await y.transfer(y.main, y.second);
          assert.deepEqual(await y.at(), [2, 1, 0]);
          await assert.rejects(
            change(y.units[1]!, van),
            /No stock of it stands free at the new place/u,
          );
          assert.equal(await keptAtOf(y.units[1]!), y.main);
          await change(y.units[1]!, y.second);
          await gone.giveBack(sent.revision);
          assert.deepEqual(await y.at(), [3, 1, 0]);
        },
      );

      await t.test(
        'held, booked, out, its own out place, no place: refused in words',
        async () => {
          const y = await w.yard(1);
          const [pump] = y.units as [string];
          await assert.rejects(change(pump, null), /link is required/u);
          await assert.rejects(change(pump, y.out), /when it is out/u);
          const v = await w.confirmedVisit(pump);
          await assert.rejects(change(pump, y.second), /This is booked/u);
          const sent = await v.handOver();
          await assert.rejects(change(pump, y.second), /out on a booking/u);
          await v.giveBack(sent.revision);
          // Nothing stands at the second yard yet, though a piece has left.
          await w.found(y.item, y.main, '-1');
          await assert.rejects(
            change(pump, y.second),
            /No stock of it stands free at the new place/u,
          );
          assert.equal(await keptAtOf(pump), y.main);
        },
      );

      await t.test(
        'an item that never moved rests on nothing: a wrong first place is put right',
        async () => {
          const y = await w.yard(1);
          const fresh = await w.yard(0);
          const pump = await w.equipment('P-new', fresh.item, y.main, y.out);
          await change(pump, y.second);
          assert.equal(await keptAtOf(pump), y.second);
        },
      );

      await t.test(
        'a return is not taken back once it is kept elsewhere',
        async () => {
          const y = await w.yard(3);
          const [pump] = y.units as [string];
          const v = await w.confirmedVisit(pump);
          const sent = await v.handOver();
          await v.giveBack(sent.revision);
          await y.transfer(y.main, y.second);
          await change(pump, y.second);
          await assert.rejects(
            w.correct(v.visit, { takeBack: true }),
            /booking\.stockKeptElsewhere/u,
          );
          assert.deepEqual(await y.at(), [2, 1, 0]);
          // Moved back and put back, it goes out from where it left.
          await y.transfer(y.second, y.main);
          await change(pump, y.main);
          await w.correct(v.visit, { takeBack: true });
          assert.deepEqual(await y.at(), [2, 0, 1]);
        },
      );

      await t.test(
        'a transfer and a change of place at once never leave the two apart',
        async () => {
          for (let round = 0; round < 4; round += 1) {
            const y = await w.yard(1);
            const [pump] = y.units as [string];
            const step = await y.transferDraft(y.main, y.second);
            const [moved, changed] = await Promise.allSettled([
              w.post(step),
              change(pump, y.second),
            ]);
            assert.equal(moved.status, 'fulfilled');
            assert.deepEqual(await y.at(), [0, 1, 0]);
            if (changed.status === 'rejected') await change(pump, y.second);
            assert.equal(await keptAtOf(pump), y.second);
          }
        },
      );

      await t.test(
        'by number: a serial is asked for itself, a lot is counted',
        async () => {
          const scope = (
            await w.admin.query<{ tenantId: string; environmentId: string }>(
              'SELECT tenant_id::text AS "tenantId",environment_id::text AS "environmentId" FROM platform.active_release_pointers',
            )
          ).rows[0]!;
          await switchStockTracking(
            w.admin,
            scope,
            await seatStaffAccount(w.admin, scope, 'staff-owner'),
            COMPANY,
          );
          const s = await w.yard(2, 'unit');
          await s.transfer(s.main, s.second, s.numbers[0]!);
          await assert.rejects(
            change(s.units[1]!, s.second),
            /stock still stands at the old place/u,
          );
          await change(s.units[0]!, s.second);

          const lot = await w.yard(2, 'batch');
          await lot.transfer(lot.main, lot.second, lot.numbers[0]!);
          await change(lot.units[0]!, lot.second);
          await assert.rejects(
            change(lot.units[1]!, lot.second),
            /stock still stands at the old place/u,
          );
          assert.equal(await keptAtOf(lot.units[1]!), lot.main);

          // Two of one lot: one is out at the van the other is kept in.
          const l = await w.yard(1, 'batch');
          const kept = await w.equipment(
            'LOT-1',
            l.item,
            l.out,
            await w.location('Out 2'),
          );
          await w.found(l.item, l.out, '1', 'LOT-1');
          await (await w.confirmedVisit(l.units[0]!)).handOver();
          await l.transfer(l.out, l.second, 'LOT-1');
          assert.deepEqual(await l.at(), [0, 1, 1]);
          await assert.rejects(
            (await w.confirmedVisit(kept)).handOver(),
            /booking\.stockMovedElsewhere/u,
          );
          assert.deepEqual(await l.at(), [0, 1, 1]);
        },
      );
    }),
);
