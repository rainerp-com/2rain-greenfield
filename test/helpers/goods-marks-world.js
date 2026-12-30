"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.shopsInBooks = shopsInBooks;
exports.goodsMarksWorld = goodsMarksWorld;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const count_books_world_js_1 = require("./count-books-world.js");
const goods_marks_design_js_1 = require("./goods-marks-design.js");
const finish_world_js_1 = require("./finish-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
__exportStar(require("./goods-marks-design.js"), exports);
const STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
/** Net debit of income and cost in cents by shop; `-` is not marked. After every
 * step all shops and what is not marked are the books, and no balance line has
 * a mark. */
async function shopsInBooks(pool, names) {
    const { rows } = await pool.query(`SELECT coalesce($2::jsonb->>(SELECT m->>'recordId' FROM jsonb_array_elements(s.members) m WHERE m->>'dimensionId'='shop'),'-') AS shop,
            sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
       FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id AND r.role_class IN ('income','expense')
       LEFT JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
      WHERE l.company_id=$1 GROUP BY 1`, [
        agent_world_js_1.COMPANY,
        JSON.stringify(Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k]))),
    ]);
    const found = Object.fromEntries(rows.filter((r) => r.net !== '0').map((r) => [r.shop, Number(r.net)]));
    const [books] = (await pool.query(`SELECT coalesce(sum(b.debit_total-b.credit_total),0)::text AS net,
              (SELECT count(*) FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id
                WHERE l.company_id=$1 AND l.dimension_set_id IS NOT NULL AND r.role_class NOT IN ('income','expense'))::text AS stray
         FROM platform.ledger_balances b JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
         JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
        WHERE b.company_id=$1`, [agent_world_js_1.COMPANY])).rows;
    strict_1.default.equal(Object.values(found).reduce((sum, net) => sum + net, 0), Number(books.net), 'the shops and what is not marked are not the books');
    strict_1.default.equal(books.stray, '0', 'a balance line has a mark');
    return found;
}
async function goodsMarksWorld(slug, connection, pool, authored = (0, goods_marks_design_js_1.goodsMarksDesign)()) {
    const w = await (0, finish_world_js_1.finishWorld)(slug, connection, pool, authored);
    const shop = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        w.succeeded(await w.world.invoke('custom_shop_create', {
            recordId,
            values: { [`${part_for_record_designs_js_1.ns}field.custom_shop_name`]: name },
            relations: {},
        }));
        return recordId;
    };
    const names = {
        North: await shop('North'),
        South: await shop('South'),
    };
    const shops = w.table(goods_marks_design_js_1.SHOP);
    /** Which shop a stored record names, past every page. */
    const names_ = (type, record, to) => pool.query(`UPDATE ${w.table((0, part_for_record_designs_js_1.entity)(type)).name} SET ${w.table((0, part_for_record_designs_js_1.entity)(type)).link((0, goods_marks_design_js_1.shopLink)(type))}=$2 WHERE record_id=$1`, [record, to]);
    const shelfOf = async (code, to) => {
        const place = await w.place(code);
        if (to !== null)
            await names_('location', place, to);
        return place;
    };
    const byShop = async () => {
        const found = await shopsInBooks(pool, names);
        // The stock account still holds what the goods are worth.
        for (const row of await w.reconciled())
            strict_1.default.deepEqual(row, { difference: '0', first: null });
        return found;
    };
    /** What one job holds, in cents, by shop. */
    const jobByShop = async (job) => {
        const { rows } = await pool.query(`SELECT coalesce($2::jsonb->>(SELECT m->>'recordId' FROM jsonb_array_elements(s.members) m WHERE m->>'dimensionId'='shop'),'-') AS shop,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
        WHERE s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','recordId',$1::text)) GROUP BY 1`, [
            job,
            JSON.stringify(Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k]))),
        ]);
        return Object.fromEntries(rows.filter((r) => r.net !== '0').map((r) => [r.shop, Number(r.net)]));
    };
    const slipLines = w.table(STOCK.slipLineEntityId);
    const backLines = w.table((0, part_for_record_designs_js_1.entity)('custom_jobs_lines_stock_return_lines'));
    const of = (type, name) => (0, part_for_record_designs_js_1.relation)(`custom_jobs_lines_stock_${type}_lines_${name}`);
    /** The lines of a slip lie at these places instead of the job's own. */
    const takeFrom = async (job, places) => {
        const slip = await w.takeSlip(job);
        const { rows } = await pool.query(`SELECT record_id AS id FROM ${slipLines.name} WHERE ${slipLines.link(of('slip', 'parent'))}=$1
        ORDER BY ${slipLines.column((0, part_for_record_designs_js_1.field)('custom_jobs_lines_stock_slip_lines_line_number'))}`, [slip]);
        strict_1.default.equal(rows.length, places.length);
        for (const [k, place] of places.entries())
            await pool.query(`UPDATE ${slipLines.name} SET ${slipLines.link(of('slip', 'location'))}=$2 WHERE record_id=$1`, [rows[k].id, place]);
        await w.confirmTake(slip);
        return slip;
    };
    /** `quantity` of the one line of a slip, put back. */
    const partBack = async (slip, quantity) => {
        const { recordId } = w.succeeded(await w.press(STOCK.putBackOperationId, {
            recordId: slip,
            sendAgain: false,
        }));
        await pool.query(`UPDATE ${backLines.name} SET ${backLines.column((0, part_for_record_designs_js_1.field)('custom_jobs_lines_stock_return_lines_quantity'))}=$2
        WHERE ${backLines.link(of('return', 'parent'))}=$1`, [recordId, quantity]);
        await w.posted(STOCK.returnOperationId, recordId);
    };
    /** Goods bought onto one shelf: each item, how many, at what cost each. */
    const shelfAt = async (place, entries) => {
        const order = await w.order('Shelf', entries.map(([item, quantity, rate]) => ({ item, quantity, rate })));
        const truck = await w.arrival('Truck', order.recordId, entries.map(([item, quantity, cost], k) => ({
            item,
            quantity,
            cost,
            origin: order.lines[k],
            at: place,
        })));
        await w.receive(truck);
        return truck;
    };
    /** An open job of `parts`, for a shop or for none. */
    const jobFor = async (name, to, parts) => {
        const { recordId } = await w.job(name, parts);
        if (to !== null)
            await names_(part_for_record_designs_js_1.JOB, recordId, to);
        return recordId;
    };
    /** One account off, as it is when stock waits for its books. */
    const accountActive = (code, on) => pool.query('UPDATE platform.ledger_accounts SET active=$2 WHERE account_code=$1', [code, on]);
    /** What waited for the books is released today. */
    const release = (document) => w.scoped((db) => db.query(`SELECT north_star_internal.stock_release_hold($1,m.transaction_id,clock_timestamp())
           FROM (SELECT DISTINCT transaction_id FROM platform.inventory_movement_facts WHERE source_record_id=$2) m`, [agent_world_js_1.COMPANY, document]));
    const setArchived = (id, archived) => pool.query(`UPDATE ${shops.name} SET archived_at=${archived ? 'now()' : 'NULL'} WHERE record_id=$1`, [id]);
    /** The same person without the right to read the list of shops. */
    const withoutShopRead = async (work) => {
        const { rowCount } = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [`${part_for_record_designs_js_1.ns}permission.custom_shop_read`]);
        strict_1.default.ok(rowCount, 'nobody could read shops to begin with');
        try {
            return await work();
        }
        finally {
            await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [`${part_for_record_designs_js_1.ns}permission.custom_shop_read`]);
        }
    };
    /** Counts and scrap, posted as their page posts them. */
    const counts = async () => {
        const c = await (0, count_books_world_js_1.countBooks)({
            world: w.world,
            runtime: w.runtime,
            manager: w.manager,
            ns: part_for_record_designs_js_1.ns,
            location: w.main,
            pool,
        }, {
            scoped: w.scoped,
            account: (db, id, code, role, active = true) => db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)', [agent_world_js_1.COMPANY, id, code, `northstar.ledger:role.${role}`, active]),
        });
        await c.account();
        return c;
    };
    return {
        ...w,
        pool,
        shop,
        names,
        byShop,
        jobByShop,
        shelfOf,
        takeFrom,
        partBack,
        IDS: finish_world_js_1.IDS,
        TAKE: STOCK.issueOperationId,
        shelfAt,
        jobFor,
        accountActive,
        release,
        setArchived,
        withoutShopRead,
        counts,
        /** Another shop for a place, a job or a bill. */
        belongs: names_,
        finishedType: finish_world_js_1.FINISHED,
    };
}
