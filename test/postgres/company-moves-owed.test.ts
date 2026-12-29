// postgres-suite: postgres-623 (estimate 110 s)
/**
 * INTERCO-STOCK-1, the cases the code review asked for: stock closed in the
 * receiver only, an answer that was lost, a movement dated ahead, costs that
 * are readable in one company only, an undo of goods that are held, a lot past
 * its date and a place for damaged goods. The amounts are this file's own.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import { companyMoves, RENTAL } from '../helpers/company-move-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import { stockReceipts } from '../helpers/stock-books-fixture.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';

test(
  'goods between companies: closed stock, a lost answer, hidden costs, held and expired goods',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const { pool, scope, ns } = w;
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        await m.company(RENTAL, 'Rental', true);
        await m.pair(SHOP, RENTAL);
        const at = { tenantId: scope.t, environmentId: scope.e };
        const bought = async (quantity: string, unitCost: string) => {
          const item = await p.newItem();
          await p.receive(item, [[quantity, unitCost]]);
          return item;
        };

        await t.test(
          'stock closed for today in the receiver only: refused at the review',
          async () => {
            const item = await bought('6', '5');
            const lock = w.f.storage.entities.find(
              (e) => e.entityId === ns + 'entity.inventory_period_lock',
            )!;
            const column = lock.columns.find(
              (c) =>
                c.canonicalFieldId ===
                ns + 'field.inventory_period_lock_closed_through',
            )!.physicalName;
            const closed = (until: string) =>
              pool.query(
                `UPDATE north_star_module."${lock.physicalTableName}" SET "${column}"=${until} WHERE "${lock.legalEntity!.column}"=$1`,
                [RENTAL],
              );
            await closed("clock_timestamp()+interval '1 hour'");
            await m.refused(
              m.goods(SHOP, RENTAL, [{ item, quantity: '4' }]),
              /Stock is closed for today in RENTAL\. .*This press moved nothing/u,
            );
            assert.deepEqual(await m.book(SHOP, item), [6, 3000]);
            assert.deepEqual(await m.book(RENTAL, item), [0, 0]);
            assert.equal(await m.owed(SHOP, RENTAL), 0);
            assert.equal(await m.owes(RENTAL, SHOP), 0);
            await closed('NULL');
          },
        );

        await t.test(
          'the answer was lost: the same yes says what it did',
          async () => {
            const item = await bought('10', '5');
            const four = m.goods(SHOP, RENTAL, [{ item, quantity: '4' }]);
            const shown = m.said(await m.preview(four));
            const moved = m.done(await m.confirm(four, shown));
            const before = await m.everything();
            // The yes ran out, and the act was closed meanwhile.
            const late = { ...shown, token: 'gone' };
            await m.open(false);
            const closed = await m.confirm(four, late).finally(() => m.open());
            assert.deepEqual(m.done(closed), moved);
            assert.deepEqual(m.done(await m.confirm(four, late)), moved);
            assert.deepEqual(await m.everything(), before);
            assert.deepEqual(await m.book(RENTAL, item), [4, 2000]);
            // Its key says yes to nothing else.
            const five = m.goods(SHOP, RENTAL, [{ item, quantity: '5' }]);
            const other = await m
              .confirm(five, shown)
              .catch(() => ({ kind: 'refused' as const }));
            assert.equal(other.kind, 'refused');
            // Who lost the right since is told that it went, and nothing more.
            await m.onlyIn(SHOP, async () => {
              const alone = await m.confirm(four, shown);
              assert.equal(alone.kind, 'went');
              assert.doesNotMatch(JSON.stringify(alone), /RENTAL|20\.00/u);
            });
            // The same for the way back.
            const back = { undoes: moved.moveId };
            const undo = m.said(await m.preview(back));
            const undone = m.done(await m.confirm(back, undo));
            assert.deepEqual(
              m.done(await m.confirm(back, { ...undo, token: 'gone' })),
              undone,
            );
            assert.deepEqual(await m.book(SHOP, item), [10, 5000]);
          },
        );

        await t.test(
          'a movement dated later today in the receiver: said at the review',
          async () => {
            const item = await bought('4', '5');
            const { rows } = await pool.query<{ near: boolean }>(
              "SELECT (now() AT TIME ZONE 'America/Edmonton')::date<>((now()+interval '3 minutes') AT TIME ZONE 'America/Edmonton')::date AS near",
            );
            // Nothing can be dated tomorrow: wait for midnight to pass.
            if (rows[0]!.near) await new Promise((r) => setTimeout(r, 181_000));
            const ahead = await stockReceipts(
              { ...w, item } as never,
              p.supplier,
            ).receive(
              [{ quantity: '1', unitCost: '5' }],
              RENTAL,
              new Date(Date.now() + 150_000).toISOString(),
            );
            assert.equal(ahead.result.outcome, 'succeeded');
            await m.refused(
              m.goods(SHOP, RENTAL, [{ item, quantity: '1' }]),
              /DEFAULT or RENTAL has a stock movement of one of these products that is dated later than now/u,
            );
          },
        );

        await t.test(
          'goods that are held where they came are not taken back',
          async () => {
            const item = await p.newItem();
            await m.receiveIn(RENTAL, item, [{ quantity: '4', unitCost: '5' }]);
            const { moved } = await m.move(
              m.goods(RENTAL, SHOP, [{ item, quantity: '4' }]),
            );
            const letGo = await m.hold(item, '3');
            await m.refused(
              { undoes: moved.moveId },
              /in DEFAULT is held for .*This press moved nothing/u,
            );
            await letGo();
            await m.move({ undoes: moved.moveId });
            assert.deepEqual(await m.book(RENTAL, item), [4, 2000]);
          },
        );

        await t.test(
          'a lot past its date moves, and is past its date there too',
          async () => {
            await openStockDifferences(pool, true, 'lotExpiry');
            const paint = await m.numbered('batch', [SHOP, RENTAL]);
            await m.receiveIn(SHOP, paint, [
              { quantity: '10', unitCost: '2', number: 'OLD-1' },
            ]);
            const who = await w.runtime.entry.run(
              w.manager,
              async (view) => view.principalId,
            );
            for (const company of [SHOP, RENTAL])
              await pool.query(
                `INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
                 VALUES ($1,$2,$3,'lotExpiry',$4,true,$5)`,
                [scope.t, scope.e, company, paint, who],
              );
            await pool.query(
              `INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,principal_id,lot,expires_on)
               VALUES ($1,$2,$3,$4,$5,'OLD-1','2026-01-31')`,
              [scope.t, scope.e, SHOP, paint, who],
            );
            await m.move(
              m.goods(SHOP, RENTAL, [
                { item: paint, quantity: '4', number: 'OLD-1' },
              ]),
            );
            const { rows } = await pool.query<{ d: string }>(
              "SELECT to_char(expires_on,'YYYY-MM-DD') AS d FROM platform.stock_lot_dates WHERE company_id=$1 AND item_id=$2",
              [RENTAL, paint],
            );
            assert.deepEqual(rows, [{ d: '2026-01-31' }]);
          },
        );

        await t.test(
          'goods in a place for damaged ones move at their cost like any other',
          async () => {
            const item = await bought('5', '3');
            const { rowCount } = await pool.query(
              `UPDATE north_star_module."${place().table}" SET "${place().status}"=$2 WHERE "${place().id}"=$1`,
              [w.location, `${ns}option.location_status_damaged`],
            );
            assert.equal(rowCount, 1);
            const { shown } = await m.move(
              m.goods(SHOP, RENTAL, [{ item, quantity: '2' }]),
            );
            assert.equal(shown.total, 'CAD 6.00');
            assert.deepEqual(await m.book(RENTAL, item), [2, 600]);
            await pool.query(
              `UPDATE north_star_module."${place().table}" SET "${place().status}"=$2 WHERE "${place().id}"=$1`,
              [w.location, `${ns}option.location_status_usable`],
            );
          },
        );

        await t.test(
          'costs readable in the sender only: no amount, no total, no entry number',
          async () => {
            const item = await bought('4', '7.77');
            const permission = `${ns}permission.goods_receipt_line_read`;
            const manager = await w.runtime.entry.run(
              w.manager,
              async (view) => view.principalId,
            );
            const { rowCount } = await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
              [permission],
            );
            assert.ok(rowCount);
            // The same person, with a role that reads costs in the shop alone.
            const seat = await seatStaffAccount(pool, at, 'costs-in-the-shop');
            await pool.query(
              'UPDATE platform.current_policy_memberships SET legal_entity_id=$2,principal_id=$3 WHERE principal_id=$1',
              [seat, SHOP, manager],
            );
            const { rows } = await pool.query<{ open: string }>(
              `SELECT count(*)::text AS open FROM platform.current_policy_permission_grants g JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
                WHERE r.role_key='costs-in-the-shop' AND g.permission_id=$1 AND g.revoked_at IS NULL`,
              [permission],
            );
            assert.notEqual(rows[0]!.open, '0', 'costs are read nowhere');
            const { shown, moved } = await m.move(
              m.goods(SHOP, RENTAL, [{ item, quantity: '3' }]),
            );
            assert.deepEqual(
              [shown.withheld, shown.total, shown.lines[0]!.cost],
              [true, null, null],
            );
            assert.deepEqual(
              [...shown.entries!.from, ...shown.entries!.to].map(
                (l) => l.amount,
              ),
              [null, null, null, null],
            );
            assert.deepEqual(
              [moved.withheld, moved.total, moved.entryNumbers],
              [true, null, { from: null, to: null }],
            );
            // Whole amounts; an ID may hold any digits.
            assert.doesNotMatch(
              JSON.stringify([{ ...shown, token: '', digest: '' }, moved]),
              /(?<![-\w])(?:7\.77|23\.31|2331)(?![-\w])/u,
            );
            assert.deepEqual(await m.book(RENTAL, item), [3, 2331]);
          },
        );

        function place() {
          const e = w.f.storage.entities.find(
            (one) => one.entityId === ns + 'entity.location',
          )!;
          return {
            table: e.physicalTableName,
            id: e.recordIdentity.column,
            status: e.columns.find(
              (c) => c.canonicalFieldId === ns + 'field.location_status',
            )!.physicalName,
          };
        }
      },
      true,
      'purchases',
    ),
);
