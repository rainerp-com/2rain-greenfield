/** READ-BILL-TWICE-1: how long an Issue takes; run on b058cad449 and on the commit read. */
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { T, withSupplierCredit } from '../../test/helpers/supplier-credit-world.js';

const log = (k: string, v: unknown) => console.log(`PRESS ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
test('speed', { timeout: 1_200_000 }, async () => {
  await withSupplierCredit('read-bill-speed', async (w) => {
    const op = w.operation.issueBill;
    const supplier = await w.supplier('ACME');
    const time = async (name: string, bill: string) => {
      const looks: number[] = [];
      let seen!: Awaited<ReturnType<typeof w.review>>;
      for (let k = 0; k < 3; k += 1) { const t = Date.now(); seen = await w.review(bill, op); looks.push(Date.now() - t); }
      const t = Date.now();
      await w.post(seen, op);
      log(name, { review: looks, issue: Date.now() - t });
    };
    const line = (quantity = '10') => ({ quantity, price: '5', amount: String(Number(quantity) * 5) });
    for (const count of (process.env.COUNTS ?? '1').split(',').map(Number)) {
      const lot = await w.buy(supplier, await w.item(`S-${count}-${randomUUID().slice(0, 4)}`), Array.from({ length: count }, () => ({ quantity: '10', cost: '5' })));
      await time(`${count} lines`, await w.draftBill(lot, Array.from({ length: count }, () => line())));
    }
    if (process.env.COUNTS && process.env.COUNTS !== '1') return;
    const lot = await w.buy(supplier, await w.item('OLD'), [{ quantity: '10', cost: '5' }]);
    const old = await w.draftBill(lot, [line('1')]);
    await w.confirm(old, op);
    const next = await w.draftBill(lot, [line('5')]);
    await time('1 line, 1 older bill', next);
    const last = await w.draftBill(lot, [line('1')]);
    const [head, lines] = [T.bill, `${T.bill}_lines`].map((one) => physicalNameFor('table', `northstar.app:entity.${one}`));
    const parent = physicalNameFor('column', `northstar.app:relation.${T.bill}_lines_parent/target-record-id`);
    const number = physicalNameFor('column', `northstar.app:field.${T.bill}_number`);
    const billed = physicalNameFor('column', `northstar.app:field.${T.bill}_lines_billed`);
    const db = await w.pool.connect();
    await db.query('SET session_replication_role = replica');
    await db.query(`CREATE TEMP TABLE made AS SELECT gen_random_uuid() AS id, g FROM generate_series(1,1000) g`);
    const clone = async (table: string, own: string, from: string, more: string) => {
      const { rows } = await db.query<{ c: string }>(`SELECT string_agg(quote_ident(column_name),',') AS c FROM information_schema.columns WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER'`, [table]);
      const c = rows[0]!.c;
      await db.query(`INSERT INTO north_star_module.${table}(${c}) SELECT ${c} FROM (SELECT (jsonb_populate_record(NULL::north_star_module.${table}, to_jsonb(o)||${more})).* FROM north_star_module.${table} o, made m WHERE o.${from}=$1) x`, [own])
        .catch((e: Error & { detail?: string }) => { log('clone', `${e.message} ${String(e.detail)}`); throw e; });
    };
    await clone(head!, old, 'record_id', `jsonb_build_object('record_id',m.id,'${number}','OLD-'||m.g)`);
    await clone(lines!, old, parent, `jsonb_build_object('record_id',gen_random_uuid(),'${parent}',m.id,'${billed}','0.001')`);
    await db.query('RESET session_replication_role');
    await db.query('ANALYZE');
    db.release();
    await time('1 line, 1000 older bills of it', last);
  }, false);
});
