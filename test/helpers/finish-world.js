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
Object.defineProperty(exports, "__esModule", { value: true });
exports.finishWorld = finishWorld;
exports.finishSteps = finishSteps;
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_designs_js_1 = require("./finish-designs.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const part_for_record_books_js_1 = require("./part-for-record-books.js");
const part_for_record_world_js_1 = require("./part-for-record-world.js");
__exportStar(require("./finish-designs.js"), exports);
const STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
async function finishWorld(slug, connection, pool, authored = (0, finish_designs_js_1.finishDesign)()) {
    return finishSteps(await (0, part_for_record_world_js_1.partForRecordWorld)(authored, slug, connection, pool), pool);
}
/** The same steps in a business that is already open. */
async function finishSteps(w, pool) {
    const b = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
    await b.books.enable(finish_designs_js_1.IDS.finish);
    await b.books.enable(finish_designs_js_1.IDS.undoFinish);
    await b.books.enable(STOCK.returnOperationId);
    /** Goods on the shelf: each item, how many, at what cost each. */
    const shelf = async (entries, 
    /** Now, for goods of an item that was finished already. */
    now = false) => {
        const order = await w.order('Shelf', entries.map(([item, quantity, rate]) => ({ item, quantity, rate })));
        const truck = await w.arrival('Shelf truck', order.recordId, entries.map(([item, quantity, cost], k) => ({
            item,
            quantity,
            cost,
            origin: order.lines[k],
        })), ...(now ? [instant()] : []));
        await w.receive(truck);
        return truck;
    };
    /** An open job that makes `count` of `makes` out of `parts`. */
    const making = async (name, makes, count, parts, 
    /** What else a design's jobs say. */
    more = {}) => {
        const { recordId } = await w.world.create(part_for_record_designs_js_1.JOB, { name, how_many: count, ...more.values }, { customer: w.customer, location: w.main, makes, ...more.links });
        const lines = [];
        for (const [k, [product, needed]] of parts.entries())
            lines.push((await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, { line_number: String(k + 1), description: 'Part', needed }, { parent: recordId, product })).recordId);
        await w.move(part_for_record_designs_js_1.JOB, recordId, 'open');
        return { recordId, lines };
    };
    const take = async (job) => {
        const slip = await w.takeSlip(job);
        await w.confirmTake(slip);
        return slip;
    };
    /** This moment, to the millisecond, by the company's own clock. */
    const instant = (ago = 0) => {
        const at = new Date(Date.now() - ago);
        const local = at.toLocaleString('sv-SE', { timeZone: 'America/Edmonton' });
        return {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${local.replace(' ', 'T')}.${String(at.getMilliseconds()).padStart(3, '0')}`,
        };
    };
    /** Finished goods of `job`, ready to go into stock. */
    const finished = async (job, item, quantity, more = {}) => {
        const { recordId } = await w.world.create(finish_designs_js_1.FINISHED, {
            name: 'Finish',
            finished_at: more.at ?? instant(),
            ...(more.usedFor && {
                cost_so_far_was_for_how_many: more.usedFor,
            }),
        }, { made_on: job });
        await w.world.create(`${finish_designs_js_1.FINISHED}_lines`, {
            line_number: '1',
            quantity,
            unit: 'EA',
            ...(more.serial && { lot_or_serial_number: more.serial }),
        }, { parent: recordId, item, stock_location: more.place ?? w.main });
        await w.move(finish_designs_js_1.FINISHED, recordId, 'mark_ready');
        return recordId;
    };
    /** A button that makes a document of a record; the document, made ready. */
    const pressed = async (type, record, made) => {
        w.succeeded(await w.press(`${part_for_record_designs_js_1.ns}operation.${type}_${made.slice('custom_'.length)}_generate`, {
            recordId: record,
            expectedRevision: (await w.world.read(type, record)).revision,
        }));
        const back = made === finish_designs_js_1.FINISHED ? 'made_on' : 'finish';
        const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, part_for_record_designs_js_1.entity)(made)).name}
        WHERE ${w.table((0, part_for_record_designs_js_1.entity)(made)).link((0, part_for_record_designs_js_1.relation)(`${made}_${back}`))} = $1
        ORDER BY age(xmin) LIMIT 1`, [record]);
        const recordId = rows[0].id;
        await w.move(made, recordId, 'mark_ready');
        return recordId;
    };
    /** The sentence and the lines a person reads before the yes. */
    const review = async (operationId, id) => (await w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY))).review;
    /** The document that takes the goods of `finish` out again, ready. */
    const undone = async (finish, quantity, at) => {
        const [line] = await w.linesOf(finish_designs_js_1.FINISHED, finish);
        const { recordId } = await w.world.create(finish_designs_js_1.UNDONE, { name: 'Undo', taken_out_at: at ?? instant() }, { finish });
        await w.world.create(`${finish_designs_js_1.UNDONE}_lines`, { line_number: '1', quantity, unit: 'EA' }, { parent: recordId, finished_line: line });
        await w.move(finish_designs_js_1.UNDONE, recordId, 'mark_ready');
        return recordId;
    };
    /** Work done outside, billed with the job named. */
    const outside = (job, amount) => b.issue(part_for_record_books_js_1.OUTSIDE, { item: 'Outside work' }, { job }, amount);
    /** One transaction of the database as the person who works here. */
    const asPerson = () => w.runtime.entry.run(w.manager, (view) => Promise.resolve([
        view.tenantId,
        view.environmentId,
        view.principalId,
        view.release.releaseId,
    ]));
    const scoped = async (run) => {
        const person = await asPerson();
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", person.slice(0, 3));
            const result = await run(db, person[3]);
            await db.query('COMMIT');
            return result;
        }
        catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
        finally {
            db.release();
        }
    };
    /** "Add cost to stock" on an issued bill, for the goods of one document. */
    const addToStock = (bill, amount, document, line = 0) => scoped(async (db, release) => {
        const { rows } = await db.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY quantity_delta DESC', [document]);
        const of = [
            release,
            agent_world_js_1.COMPANY,
            (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE),
            bill,
            JSON.stringify({ amount, split: 'quantity', receipts: rows[line].id }),
        ];
        const { plan } = (await db.query('SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan', of)).rows[0];
        await db.query('SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)', [
            release,
            'test:operation.add',
            ...of.slice(1),
            plan.digest,
            (0, node_crypto_1.randomUUID)(),
        ]);
        return plan;
    });
    /** A journal by hand that puts an expense on the job; its number. */
    const journalOn = (job, minor) => scoped(async (db) => {
        const { rows } = await db.query("SELECT account_id AS id,account_code AS code FROM platform.ledger_accounts WHERE account_code IN ('6000','2100','4000')");
        const of = (code) => rows.find((r) => r.code === code).id;
        const entry = await db.query(`WITH e AS (SELECT north_star_internal.ledger_write_entry(
                   (SELECT release_id FROM platform.active_release_pointers LIMIT 1),$1,'manual',$2,'CAD',$3,jsonb_build_object('operationReceiptId',gen_random_uuid(),'entryOrdinal',1),NULL) AS id)
                 SELECT id::text AS n FROM e`, [
            agent_world_js_1.COMPANY,
            JSON.stringify({ civil: '2026-01-05' }),
            JSON.stringify([
                {
                    accountId: of('6000'),
                    side: 'D',
                    amount: minor,
                    costObject: {
                        dimensionId: 'costObject',
                        entityId: `northstar.app:entity.${part_for_record_designs_js_1.JOB}`,
                        recordId: job,
                    },
                },
                { accountId: of('4000'), side: 'C', amount: minor },
            ]),
        ]);
        return (await db.query('SELECT entry_number::int AS n FROM platform.ledger_entries WHERE entry_id=$1', [entry.rows[0].n])).rows[0].n;
    });
    /** "Take cost out of stock" on that bill: what it added, off again. */
    const offStock = (bill) => scoped(async (db, release) => {
        const { rows } = await db.query('SELECT addition_id AS id FROM platform.stock_cost_additions WHERE source_record_id=$1 AND undoes IS NULL AND north_star_internal.stock_cost_standing(company_id,addition_id)', [bill]);
        const of = [agent_world_js_1.COMPANY, (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE), bill, rows[0].id];
        const { plan } = (await db.query('SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan', of)).rows[0];
        await db.query('SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8)', [release, 'test:operation.undo', ...of, plan.digest, (0, node_crypto_1.randomUUID)()]);
    });
    /** The outside bill, issued; its ID. */
    const outsideBill = async (job, amount, currency = 'CAD') => {
        const id = await b.drafted(part_for_record_books_js_1.OUTSIDE, { item: 'Outside work' }, job ? { job } : {}, amount, currency);
        await w.posted(`${part_for_record_designs_js_1.ns}operation.${part_for_record_books_js_1.OUTSIDE}_action_issue`, id);
        return id;
    };
    /** That bill, void: the exact mirror of its entry, as its page writes it. */
    const voidBill = (id) => scoped(async (db, release) => {
        const { rows } = await db.query("SELECT entry_id AS entry,accounting_date::text AS day FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='openItem.issue'", [id]);
        await db.query(`SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',NULL,$4,$5)`, [
            release,
            agent_world_js_1.COMPANY,
            JSON.stringify({ civil: rows[0].day }),
            JSON.stringify({
                sourceTypeId: (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE),
                recordId: id,
                sourceHeaderRevision: 9,
                sourceLineSetVersion: 1,
                ruleId: 'test:bill',
                ruleVersion: 1,
                reasonCode: 'openItem.void',
            }),
            rows[0].entry,
        ]);
    });
    /** Everything a slip took, put back. */
    const putBack = async (slip) => {
        const { recordId } = w.succeeded(await w.press(STOCK.putBackOperationId, { recordId: slip }));
        await w.posted(STOCK.returnOperationId, recordId);
    };
    /** Units and cents the books hold of one item. */
    const held = (item) => scoped(async (db) => {
        const { rows } = await db.query(`SELECT trim_scale(units)::text AS units,(minor/100)::numeric(14,2)::text AS value
           FROM north_star_internal.stock_cost_pool($1,$2)`, [w.scope[2], item]);
        return [rows[0].units, rows[0].value];
    });
    /** The independent check of the stock books: no cent apart. */
    const reconciled = () => scoped(async (db) => (await db.query('SELECT difference::text,first_movement::text AS first FROM north_star_internal.stock_books_reconcile($1)', [w.scope[2]])).rows);
    return {
        ...w,
        ...b,
        shelf,
        making,
        take,
        finished,
        pressFinish: (job) => pressed(part_for_record_designs_js_1.JOB, job, finish_designs_js_1.FINISHED),
        pressUndo: (finish) => pressed(finish_designs_js_1.FINISHED, finish, finish_designs_js_1.UNDONE),
        review,
        undone,
        outside,
        outsideBill,
        voidBill,
        instant,
        putBack,
        addToStock,
        offStock,
        journalOn,
        scoped,
        held,
        reconciled,
        putIn: (id) => w.posted(finish_designs_js_1.IDS.finish, id),
        takeOut: (id) => w.posted(finish_designs_js_1.IDS.undoFinish, id),
        operation: (local) => `${part_for_record_designs_js_1.ns}operation.${local}`,
    };
}
