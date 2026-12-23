// postgres-suite: postgres-237 (estimate 170 s)
/**
 * BATCH-258: goods that go back to the supplier (SUPPLIER-CREDIT-1) beside lots
 * and serial numbers (LOT-SERIAL-2), booked units (BOOKED-STOCK-1) and what a
 * customer brings back. What comes in again carries the number that left.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';

test('BATCH-258: goods back to the supplier, by number, and beside a booking and a customer return', async (t) => {
  await withSupplierCredit('supplier-credit-numbers', async (w) => {
    const { operation: op } = w;
    await w.followNumbers();
    const supplier = await w.supplier('ACME');
    await w.account('5100', 'purchase_price_variance');
    const name = (kind: string, id: string) =>
      physicalNameFor(kind as 'table', `northstar.app:${id}`);
    /** What the ledger holds of an item, by number. */
    const held = async (item: string) => {
      const { rows } = await w.pool.query<{ c: Record<string, string> }>(
        `SELECT jsonb_object_agg(c->>'canonicalFieldId',c->>'physicalName') AS c
           FROM platform.active_release_pointers p
             CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') e
             CROSS JOIN LATERAL jsonb_array_elements(e->'columns') c
          WHERE e->>'entityId'='northstar.app:entity.inventory_movement' AND c ? 'canonicalFieldId'`,
      );
      const column = (field: string) =>
        `"${rows[0]!.c['northstar.app:field.inventory_movement_' + field]!}"`;
      return Object.fromEntries(
        (
          await w.pool.query<{ number: string; quantity: string }>(
            `SELECT coalesce(${column('tracking_number')},'-') AS number,trim_scale(sum(${column('quantity_delta')}))::text AS quantity
               FROM north_star_module.${name('table', 'entity.inventory_movement')}
              WHERE ${column('item_id')}::text=$1 AND archived_at IS NULL GROUP BY 1
              HAVING sum(${column('quantity_delta')})<>0 ORDER BY 1`,
            [item],
          )
        ).rows.map((r) => [r.number, r.quantity]),
      );
    };
    const billed = async (
      item: string,
      lines: readonly { quantity: string; cost: string; number?: string }[],
    ) => {
      const lot = await w.buy(supplier, item, lines);
      const bill = await w.draftBill(
        lot,
        lines.map((l) => ({
          quantity: l.quantity,
          price: l.cost,
          amount: String(Number(l.quantity) * Number(l.cost)),
        })),
      );
      await w.confirm(bill, op.issueBill);
      return lot;
    };

    await t.test(
      'a serial billed, sent back, taken in again and sent back once more keeps its number',
      async () => {
        const drill = await w.item('DRILL', 'unit');
        const lot = await billed(drill, [
          { quantity: '1', cost: '40', number: 'S-1' },
          { quantity: '1', cost: '40', number: 'S-2' },
        ]);
        assert.deepEqual(await held(drill), { 'S-1': '1', 'S-2': '1' });
        const sent = await w.draftReturn(lot, [{ line: 0, quantity: '1' }]);
        const looked = await w.confirm(sent.id, op.sendBack);
        // The person sees which one goes.
        assert.ok(
          looked.rows.some((row) => row.includes('S-1')),
          JSON.stringify(looked.rows),
        );
        assert.deepEqual(await held(drill), { 'S-2': '1' });
        await w.confirm(await w.draftAgain(sent, lot, '1'), op.takeBack);
        assert.deepEqual(await held(drill), { 'S-1': '1', 'S-2': '1' });
        const once = await w.draftReturn(lot, [{ line: 0, quantity: '1' }]);
        await w.confirm(once.id, op.sendBack);
        assert.deepEqual(await held(drill), { 'S-2': '1' });
        // Gone is gone: the line has nothing left, whatever else is on hand.
        // The order's own count says so already when it is marked ready.
        await assert.rejects(
          w.draftReturn(lot, [{ line: 0, quantity: '1' }]),
          /PROGRESS_QUANTITY_EXCEEDED/u,
        );
        const credit = await w.draftCredit(supplier, once, [
          { line: once.lines[0]!, quantity: '1', amount: '40' },
        ]);
        await w.confirm(credit, op.issueCredit);
        assert.equal(await w.waiting(T.sent, once.id), null);
        assert.deepEqual(await held(drill), { 'S-2': '1' });
        await w.agree('serials');
      },
    );

    await t.test(
      'a lot goes back in parts, each under its number',
      async () => {
        const glue = await w.item('GLUE', 'batch');
        const lot = await billed(glue, [
          { quantity: '10', cost: '3', number: 'L-1' },
          { quantity: '10', cost: '3', number: 'L-2' },
        ]);
        const first = await w.draftReturn(lot, [{ line: 1, quantity: '4' }]);
        await w.confirm(first.id, op.sendBack);
        const next = await w.draftReturn(lot, [{ line: 1, quantity: '3' }]);
        await w.confirm(next.id, op.sendBack);
        assert.deepEqual(await held(glue), { 'L-1': '10', 'L-2': '3' });
        await assert.rejects(
          w.draftReturn(lot, [{ line: 1, quantity: '4' }]),
          /PROGRESS_QUANTITY_EXCEEDED/u,
        );
        // Its draftAgain names the first order line; these goods came for the second.
        await w.confirm(
          await w.draftAgain(
            first,
            { ...lot, orderLines: [lot.orderLines[1]!] },
            '2',
          ),
          op.takeBack,
        );
        assert.deepEqual(await held(glue), { 'L-1': '10', 'L-2': '5' });
        await w.agree('lots');
      },
    );

    await t.test(
      'one item, a customer return and a supplier return: each order owes its own again',
      async () => {
        const kit = await w.item('KIT');
        await w.setup!.enableIssue(op.takeOut);
        await w.setup!.enable(op.putBack);
        const lot = await billed(kit, [{ quantity: '10', cost: '5' }]);
        const left = async () =>
          (
            await w.pool.query<{ left: string }>(
              `SELECT trim_scale(10-sum(quantity))::text AS left FROM platform.progress_allocations WHERE source_line_id=$1`,
              [lot.orderLines[0]!],
            )
          ).rows[0]!.left;
        const sale = await w.takeOut(kit, '3');
        await assert.rejects(w.takeOf(sale), 'the order owed what it had');
        const sent = await w.draftReturn(lot, [{ quantity: '2' }]);
        await w.confirm(sent.id, op.sendBack);
        assert.equal(await left(), '2', 'the purchase order owes 2 again');
        await assert.rejects(
          w.takeOf(sale),
          'goods sent to the supplier opened the sales order',
        );
        await w.putBack(w.slipOf(sale));
        assert.equal(await left(), '2', 'a customer opened the purchase order');
        assert.deepEqual(await held(kit), { '-': '8' });
        await w.takeOf(sale);
        assert.deepEqual(await held(kit), { '-': '5' });
        await w.agree('both returns');
      },
    );

    await t.test(
      'stock a booking holds does not go back to the supplier',
      async () => {
        const unit = await w.item('BOOKED');
        const lot = await billed(unit, [{ quantity: '1', cost: '50' }]);
        const sent = await w.draftReturn(lot, [{ quantity: '1' }]);
        const own = (
          await w.pool.query<{ def: string }>(
            "SELECT pg_get_functiondef('north_star_internal.booking_stock_left(uuid,uuid,uuid,uuid,regclass,jsonb,uuid,uuid)'::regprocedure) AS def",
          )
        ).rows[0]!.def;
        // The design has no bookings, so what they hold is stated: one of it.
        // What a booking holds is BOOKED-STOCK-1's own test; this is the door.
        await w.pool.query(
          own.replace(
            /\$function\$[\s\S]*\$function\$/u,
            () =>
              `$function$ BEGIN held:=1; reserved:=0; used:=false; turned:=false;
               EXECUTE format('SELECT coalesce(sum(m.%I),0) FROM %s m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I,m.%I)=($1,$2,$3,$4,$5)',
                 cols->>'quantityDelta',root,cols->>'itemId',cols->>'locationId') INTO on_hand USING t,e,c,item,place; END $function$`,
          ),
        );
        const before = await w.balances();
        try {
          await assert.rejects(
            w.confirm(sent.id, op.sendBack),
            /This stock is booked, or is out with somebody on a booking.*Nothing was moved/u,
          );
        } finally {
          await w.pool.query(own);
        }
        assert.deepEqual(await held(unit), { '-': '1' });
        assert.deepEqual(await w.balances(), before);
        await w.confirm(sent.id, op.sendBack);
        assert.deepEqual(await held(unit), {});
      },
    );

    await t.test(
      'BATCH-259: the very number a booking keeps does not go back to the supplier, another one does',
      async () => {
        const drill = await w.item('BOOKED-SERIAL', 'unit');
        const lot = await billed(drill, [
          { quantity: '1', cost: '50', number: 'S-1' },
          { quantity: '1', cost: '50', number: 'S-2' },
        ]);
        // Drafted in the order they can go: costs are fixed by date and time.
        const second = await w.draftReturn(lot, [{ line: 1, quantity: '1' }]);
        const first = await w.draftReturn(lot, [{ line: 0, quantity: '1' }]);
        const bodyOf = async (signature: string) =>
          (
            await w.pool.query<{ def: string }>(
              `SELECT pg_get_functiondef('north_star_internal.${signature}'::regprocedure) AS def`,
            )
          ).rows[0]!.def;
        // Stated again, because the design has no bookings: one unit is booked,
        // and it is S-1.
        const own = [
          await bodyOf(
            'booking_stock_left(uuid,uuid,uuid,uuid,regclass,jsonb,uuid,uuid)',
          ),
          await bodyOf(
            'booking_stock_numbers(uuid,uuid,uuid,uuid,uuid,uuid,text)',
          ),
        ];
        const stated = [
          `BEGIN held:=1; reserved:=0; used:=false; turned:=false;
           EXECUTE format('SELECT coalesce(sum(m.%I),0) FROM %s m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I,m.%I)=($1,$2,$3,$4,$5)',
             cols->>'quantityDelta',root,cols->>'itemId',cols->>'locationId') INTO on_hand USING t,e,c,item,place; END`,
          `BEGIN IF wanted='S-1' THEN RETURN QUERY SELECT 'none'::text,gen_random_uuid(),at_item,at_place,false,'S-1'::text; END IF; END`,
        ];
        for (const [index, def] of own.entries())
          await w.pool.query(
            def.replace(
              /\$function\$[\s\S]*\$function\$/u,
              () => `$function$ ${stated[index]!} $function$`,
            ),
          );
        try {
          await assert.rejects(
            w.confirm(first.id, op.sendBack),
            /Number S-1 is booked.*Nothing was moved/u,
            'a booked number went back to the supplier',
          );
          await w.confirm(second.id, op.sendBack);
          assert.deepEqual(await held(drill), { 'S-1': '1' });
        } finally {
          for (const def of own) await w.pool.query(def);
        }
        await w.confirm(first.id, op.sendBack);
        assert.deepEqual(await held(drill), {});
        await w.agree('booked numbers');
      },
    );
  });
});
