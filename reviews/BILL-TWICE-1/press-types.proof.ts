/** READ-BILL-TWICE-1: two made-up types of bill; who may not read the other; opposite order. */
import test from 'node:test';
import { draftReceiptPayable } from '../../packages/customization/src/index.js';
import { changed } from '../../test/helpers/part-for-record-designs.js';
import { billFirstDesign, D, id, looseArrivals, looseBills } from '../../test/helpers/bill-first-design.js';
import { ago, dayOf, instantOf, withBillFirst } from '../../test/helpers/bill-first-world.js';

const OTHER = 'custom_late_bills';
const log = (k: string, v: unknown) => console.log(`PRESS ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const design = looseBills(looseArrivals(billFirstDesign()));
test('two types', { timeout: 900_000 }, async (t) => {
  await withBillFirst('read-bill-types', changed(design, draftReceiptPayable(design, 'Late bills', {
    target: id('entity', `${D.arrival}_lines`), account: id('entity', 'party'), product: id('entity', 'item'), prefix: 'LT',
    comparison: { arrivalAccountRelationId: id('relation', `${D.arrival}_supplier`) },
  })), async (w) => {
    await w.account('5900', 'expense');
    const issueOf = (type: string) => id('operation', `${type}_action_issue`);
    const say = (p: Promise<unknown>) => p.then(() => 'WENT', (e: unknown) => 'REFUSED ' + String((e as Error).message));
    const arrive = async (sku: string, count = 1) => {
      const item = await w.item(sku);
      const arrival = await w.create(D.arrival, { name: 'Truck of Tuesday', currency: 'CAD', received_at: instantOf(ago(4)) }, { location: w.location, paper: await w.paper(item), supplier: w.supplierId });
      const lines: string[] = [];
      for (let k = 0; k < count; k += 1)
        lines.push(await w.create(`${D.arrival}_lines`, { line_number: String(k + 1), description: 'Reeds', received: '10', unit: 'EA', unit_cost: '12', amount: '120' }, { parent: arrival, product: item, stock_location: w.location }));
      await w.move(D.arrival, arrival, 'mark_ready');
      await w.confirm(arrival, id('operation', `${D.arrival}_action_receive_stock`));
      return { item, lines };
    };
    const bill = async (type: string, item: string, lines: string[]) => {
      const b = await w.create(type, { name: 'A quiet bill', currency: 'CAD', document_date: dayOf() }, { supplier: w.supplierId });
      for (const [k, line] of lines.entries())
        await w.create(`${type}_lines`, { line_number: String(k + 1), billed: '10', unit: 'EA', price: '12', amount: '120' }, { parent: b, delivery: line, product: item });
      return b;
    };
    const step = (name: string, run: () => Promise<void>) =>
      t.test(name, async () => { try { await run(); } catch (e) { log(name + ' THREW', String((e as Error).stack).slice(0, 700)); } });
    await step('W4', async () => {
      const a = await arrive('HID');
      await w.confirm(await bill(D.bill, a.item, a.lines), issueOf(D.bill));
      const second = await bill(OTHER, a.item, a.lines);
      log('W4 who may read', await say(w.confirm(second, issueOf(OTHER))));
      const { rows } = await w.pool.query<{ permission_id: string; role_id: string }>(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE (tenant_id,environment_id)=($1,$2)
          AND permission_id = ANY($3) AND revoked_at IS NULL RETURNING permission_id, role_id`,
        [w.scope.t, w.scope.e, [id('permission', `${D.bill}_read`)]]);
      log('W4 rights taken', rows.length);
      log('W4 who may not', await say(w.confirm(second, issueOf(OTHER))));
      await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE (tenant_id,environment_id)=($1,$2)
          AND permission_id = ANY($3) AND revoked_at IS NULL`, [w.scope.t, w.scope.e, [id('permission', `${D.arrival}_read`)]]);
      log('W4 nor the arrival', await say(w.confirm(second, issueOf(OTHER))));
      await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE (tenant_id,environment_id)=($1,$2)
          AND permission_id = ANY($3)`, [w.scope.t, w.scope.e, [id('permission', `${D.bill}_read`), id('permission', `${D.arrival}_read`)]]);
    });
    await step('M1', async () => {
      for (let k = 0; k < 6; k += 1) {
        const a = await arrive(`AT-${k}`, 4);
        const x = await bill(D.bill, a.item, a.lines);
        const y = await bill(OTHER, a.item, [...a.lines].reverse());
        const [sx, sy] = [await w.review(x, issueOf(D.bill)), await w.review(y, issueOf(OTHER))];
        const t0 = Date.now();
        const said = await Promise.all([
          say(w.post(sx, issueOf(D.bill))),
          say(w.post(sy, issueOf(OTHER))),
          say(w.post(sx, issueOf(D.bill))),
        ]);
        log(`M1 round ${k}`, [...said.map((one) => one.slice(0, 90)), Date.now() - t0]);
      }
    });
  }, false);
});
