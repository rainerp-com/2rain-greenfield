"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-517 (estimate 260 s)
/**
 * TAKEN-LINE-1 (PROOF-2: REPAIR S26, S30, MAKE 23) on PostgreSQL. A line whose
 * parts are out keeps asking for them; a part added to an open job is held as
 * the opening held the others; two on the shelf of five are held and an
 * arrival holds the rest. Every figure was worked out by hand:
 * held = min(needed - taken - held before, free).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const ordered_for_end_js_1 = require("../../packages/postgres-provider/src/ordered-for-end.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const LINES = `${part_for_record_designs_js_1.JOB}_lines`;
const KIT = 'custom_kits';
const STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(LINES));
const refusal = async (work) => {
    try {
        return `saved ${JSON.stringify(await work)}`;
    }
    catch (error) {
        return `${String(error.code)}: ${error.message}`;
    }
};
(0, node_test_1.default)('TAKEN-LINE-1: parts that are out, a part added later, two of five on the shelf', { timeout: 900_000 }, async (t) => {
    // Jobs whose opening holds their parts, and which stay editable while open.
    const ordering = (0, part_for_record_designs_js_1.withOrderingFor)(true);
    const parts = (0, index_js_1.draftRecordAdditions)(ordering, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        partReturns: true,
    });
    strict_1.default.ok(parts, 'putting back a part is not offered');
    // A kit whose items are copied into a job, also while it is open.
    const withKits = [
        (0, index_js_1.draftLinkedDocument)(ordering, (0, part_for_record_designs_js_1.entity)('location'), 'Kits', 'exactDecimal', {
            linesLabel: 'Items',
            valueLabel: 'Each',
            reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
        }),
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            field: { label: 'Kit count', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            label: 'Kit',
            target: (0, part_for_record_designs_js_1.entity)(KIT),
            required: false,
        },
        {
            kind: 'declareLineFill',
            schemaVersion: 'v6',
            recordType: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            lines: (0, part_for_record_designs_js_1.relation)(`${LINES}_parent`),
            sourceLink: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_kit`),
            sourceLines: (0, part_for_record_designs_js_1.relation)(`${KIT}_lines_parent`),
            quantity: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_kit_count`),
            mode: 'append',
            map: [
                ...['line_number', 'description'].map((name) => ({
                    from: (0, part_for_record_designs_js_1.field)(`${KIT}_lines_${name}`),
                    to: (0, part_for_record_designs_js_1.field)(`${LINES}_${name}`),
                    scaled: false,
                })),
                {
                    from: (0, part_for_record_designs_js_1.field)(`${KIT}_lines_each`),
                    to: (0, part_for_record_designs_js_1.field)(`${LINES}_needed`),
                    scaled: true,
                },
                {
                    from: (0, part_for_record_designs_js_1.relation)(`${KIT}_lines_product`),
                    to: (0, part_for_record_designs_js_1.relation)(`${LINES}_product`),
                    scaled: false,
                },
            ],
            states: [`${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_open`],
        },
    ].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), (0, part_for_record_designs_js_1.changed)(ordering, parts));
    const authored = (0, part_for_record_designs_js_1.changed)(withKits, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        // A stage without a mark, reached from Open and past it from Draft.
        states: [{ label: 'Paused' }],
        transitions: [
            { label: 'Pause', from: 'Open', to: 'Paused' },
            { label: 'Skip ahead', from: 'Draft', to: 'Paused' },
            { label: 'Finish', from: 'Paused', to: 'Closed' },
        ],
        editableIn: ['Open', 'Paused'],
        stock: {
            lines: (0, part_for_record_designs_js_1.relation)(`${LINES}_parent`),
            moves: [{ action: 'Finish', does: 'releases' }],
        },
    });
    await (0, postgres_js_1.withEphemeralPostgres)('taken-line', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'taken-line', connection, pool);
        /** Goods nobody is named for, on the shelf. */
        const shelve = async (name, item, quantity) => {
            const o = await w.order(name, [{ item, quantity }]);
            await w.receive(await w.arrival(name, o.recordId, [
                { item, quantity, origin: o.lines[0], cost: '2' },
            ]));
        };
        const revision = async (type, id) => (await w.world.read(type, id)).revision;
        const save = async (id, values) => w.world.invoke(`${LINES}_update`, {
            recordId: id,
            expectedRevision: await revision(LINES, id),
            patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                (0, part_for_record_designs_js_1.field)(`${LINES}_${k}`),
                v,
            ])),
        });
        const remove = async (id) => w.world.invoke(`${LINES}_archive`, {
            recordId: id,
            expectedRevision: await revision(LINES, id),
        });
        const add = async (job, item, needed) => (await w.world.create(LINES, { line_number: '9', description: 'Added', needed }, { parent: job, product: item })).recordId;
        const needed = async (id) => (await w.world.read(LINES, id)).values[(0, part_for_record_designs_js_1.field)(`${LINES}_needed`)];
        /** Some of a slip put back on the shelf. */
        const putBack = async (slip, quantity) => {
            const [line] = await w.linesOf(`${LINES}_stock_slip`, slip);
            const made = w.succeeded(await w.press(STOCK.putBackOperationId, {
                recordId: slip,
                sendAgain: true,
                ...(quantity && {
                    quantities: [{ lineId: line, quantity }],
                }),
            }));
            await w.posted(STOCK.returnOperationId, made.recordId);
        };
        /** An open job for two kits, each with 4 of every one of these items. */
        const kitJob = async (name, items) => {
            const kit = await w.world.create(KIT, { name: `${name} kit` }, { location: w.main });
            for (const [at, item] of items.entries())
                await w.world.create(`${KIT}_lines`, {
                    line_number: String(at + 1),
                    description: 'Kit part',
                    each: '4',
                }, { parent: kit.recordId, product: item });
            const { recordId } = await w.world.create(part_for_record_designs_js_1.JOB, { name, kit_count: '2' }, { customer: w.customer, location: w.main, kit: kit.recordId });
            await w.move(part_for_record_designs_js_1.JOB, recordId, 'open');
            return recordId;
        };
        /** The copy as its page asks it: read first, then the yes. */
        const readKit = async (job) => {
            const fill = `${part_for_record_designs_js_1.JOB}_fill_kit`;
            const seen = await w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.previewLineFill(view, `${part_for_record_designs_js_1.ns}operation.${fill}`, job));
            return () => w.world.invoke(fill, seen.input);
        };
        try {
            await t.test('S30: a line with 5 out is not lowered below 5 and not removed', async () => {
                const hose = await w.item('HOSE');
                await shelve('Shelf 1', hose, '10');
                const j = await w.job('S30', [[hose, '5']]);
                const line = j.lines[0];
                const slip = await w.takeSlip(j.recordId);
                await w.confirmTake(slip);
                const said = (cannot) => new RegExp(`^LINE_STOCK_PARTS_OUT: Line 1 · HOSE: 5 EA taken from stock and not put back, so this line cannot ${cannot}\\. First press “.+” on the slip S30/1\\. Nothing was changed on this line\\.$`, 'u');
                strict_1.default.match(await refusal(save(line, { needed: '1' })), said('be lowered to 1'), 'a line was lowered below what is out');
                strict_1.default.match(await refusal(remove(line)), said('be removed'), 'a line with parts out was removed');
                strict_1.default.equal(Number(await needed(line)), 5);
                // Words and a higher number are no lowering.
                w.succeeded(await save(line, { description: 'Long hose' }));
                w.succeeded(await save(line, { needed: '6' }));
                // 4 of the 5 are back: 1 is out, so 1 is allowed and less is not.
                // They are held for the job again, and that hold follows the line.
                await putBack(slip, '4');
                strict_1.default.equal(await w.heldFor(line), 5, 'what a raised line still needs is not held beside what came back');
                strict_1.default.match(await refusal(save(line, { needed: '0.5' })), /: 1 EA taken from stock and not put back, so this line cannot be lowered to 0\.5\./u);
                w.succeeded(await save(line, { needed: '1' }));
                strict_1.default.equal(await w.heldFor(line), 0);
            });
            await t.test('a line that was below already stays editable, and is not lowered further', async () => {
                const nut = await w.item('NUT');
                await shelve('Shelf 2', nut, '8');
                const j = await w.job('Old', [[nut, '5']]);
                await w.confirmTake(await w.takeSlip(j.recordId));
                // From before this rule: the line asks for less than is out.
                const lines = w.table((0, part_for_record_designs_js_1.entity)(LINES));
                await pool.query(`UPDATE ${lines.name} SET ${lines.column((0, part_for_record_designs_js_1.field)(`${LINES}_needed`))} = 3 WHERE record_id = $1`, [j.lines[0]]);
                w.succeeded(await save(j.lines[0], { description: 'Steel' }));
                w.succeeded(await save(j.lines[0], { needed: '4' }));
                strict_1.default.match(await refusal(save(j.lines[0], { needed: '3' })), /5 EA taken from stock/u, 'a line that was below what is out was lowered further');
            });
            await t.test('S26: a part added to an open job is held at once, and follows its line', async () => {
                const filter = await w.item('FILTER');
                const bolt = await w.item('BOLT');
                await shelve('Shelf 3', filter, '20');
                await shelve('Shelf 4', bolt, '4');
                // Nothing was held yet: an open job without a line.
                const empty = await w.job('S26', []);
                const line = await add(empty.recordId, filter, '2');
                strict_1.default.equal(await w.heldFor(line), 2, 'a part added to an open job is not held');
                // Beside a part the opening held; that one keeps today's rule.
                const j = await w.job('S26 b', [[bolt, '3']]);
                strict_1.default.equal(await w.heldFor(j.lines[0]), 3);
                const added = await add(j.recordId, filter, '5');
                strict_1.default.deepEqual([await w.heldFor(j.lines[0]), await w.heldFor(added)], [3, 5]);
                strict_1.default.match(await refusal(save(j.lines[0], { needed: '1' })), /Release the hold before changing the lines/u);
                w.succeeded(await save(added, { needed: '4' }));
                strict_1.default.equal(await w.heldFor(added), 4);
                w.succeeded(await save(added, { needed: '19' }));
                strict_1.default.equal(await w.heldFor(added), 18, 'more is held than is free');
                w.succeeded(await remove(line));
                strict_1.default.equal(await w.heldFor(line), 0);
                w.succeeded(await remove(added));
                strict_1.default.equal(await w.heldFor(added), 0);
                // A draft holds nothing.
                const draft = await w.job('S26 c', [[filter, '2']], true);
                strict_1.default.equal(await w.heldFor(draft.lines[0]), 0);
                // Paused does not say whether a job there holds. One that came past
                // the opening holds nothing; one that was opened still does.
                await w.move(part_for_record_designs_js_1.JOB, draft.recordId, 'skip_ahead');
                strict_1.default.equal(await w.heldFor(await add(draft.recordId, filter, '1')), 0, 'a part is held for a job that no move made hold');
                const paused = await w.job('S26 d', [[bolt, '1']]);
                await w.move(part_for_record_designs_js_1.JOB, paused.recordId, 'pause');
                strict_1.default.equal(await w.heldFor(await add(paused.recordId, filter, '1')), 1);
                // Closed, all of it is free again.
                await add(j.recordId, filter, '6');
                await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'close');
                strict_1.default.deepEqual((await w.holds()).filter((h) => h.record === j.recordId), []);
            });
            await t.test('RULE J: a paused job, which the design does not say holds, keeps its lines free to change', async () => {
                const cable = await w.item('CABLE');
                await shelve('Shelf P', cable, '10');
                const inPaused = async (name) => {
                    const j = await w.job(name, [[cable, '5']]);
                    await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'pause');
                    strict_1.default.equal(await w.heldFor(j.lines[0]), 5);
                    return { job: j.recordId, line: j.lines[0] };
                };
                const lowered = await inPaused('Paused 1');
                strict_1.default.match(await refusal(save(lowered.line, { needed: '3' })), /^saved /u, 'a line of a paused job cannot be lowered any more');
                // The 2 it gave up are free, and another job gets them.
                strict_1.default.equal(await w.heldFor(lowered.line), 3);
                const removed = await inPaused('Paused 2');
                strict_1.default.match(await refusal(remove(removed.line)), /^saved /u, 'a line of a paused job cannot be taken off any more');
                strict_1.default.equal(await w.heldFor(removed.line), 0);
                // Open says plainly that it holds: there the refusal stands.
                const open = await w.job('Not paused', [[cable, '5']]);
                strict_1.default.match(await refusal(save(open.lines[0], { needed: '3' })), /Release the hold before changing the lines/u);
            });
            await t.test('lines copied from a kit into an open job are held as typed ones are', async () => {
                const clip = await w.item('CLIP');
                await shelve('Shelf K', clip, '10');
                const recordId = await kitJob('Kit job', [clip]);
                const filled = await (await readKit(recordId))();
                const { lines } = filled.capabilityResult;
                strict_1.default.equal(await w.heldFor(lines[0]), 8, 'a line copied into an open job is not held');
            });
            await t.test('a kit is copied into one job while a line with the same part is added to another', async () => {
                const pin = await w.item('PIN');
                await shelve('Shelf of pins', pin, '40');
                const copying = await kitJob('Copies', [pin]);
                const adding = await w.job('Adds', []);
                const company = w.storage.entities.find((e) => e.legalEntityMaster !== undefined);
                const waiting = async (count) => {
                    for (let i = 0;; i += 1) {
                        const { rows } = await pool.query(`SELECT wait_event FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'`);
                        if (rows.length >= count)
                            return rows.map((row) => row.wait_event);
                        strict_1.default.ok(i < 400, 'a write does not come to its wait');
                        await (0, promises_1.setTimeout)(25);
                    }
                };
                // The copy comes as far as the company's row, and has its stock by
                // then: the line waits for that. Had it not, the line would take
                // the stock and wait for the company behind the copy, and the two
                // would end up waiting for each other.
                // The preview waits for the company too, so it comes before.
                const copy = await readKit(copying);
                const blocker = await pool.connect();
                const writes = [];
                try {
                    await blocker.query('BEGIN');
                    await blocker.query(`SELECT 1 FROM ${w.table(company.entityId).name} WHERE record_id = $1 FOR NO KEY UPDATE`, [w.scope[2]]);
                    writes.push(refusal(copy()));
                    await waiting(1);
                    writes.push(refusal(add(adding.recordId, pin, '3')));
                    strict_1.default.ok((await waiting(2)).includes('advisory'), 'a copy comes to the company without its stock');
                }
                finally {
                    await blocker.query('COMMIT');
                    blocker.release();
                }
                for (const said of await Promise.all(writes))
                    strict_1.default.match(said, /^saved /u);
            });
            await t.test('MAKE 23: 2 on the shelf and 5 needed: 2 are held, the 3 that come are held, another job gets none', async () => {
                const valve = await w.item('VALVE');
                await shelve('Shelf 5', valve, '2');
                const j = await w.job('Valves', [[valve, '5']]);
                const line = j.lines[0];
                strict_1.default.equal(await w.heldFor(line), 2, 'the 2 here are not held');
                const later = await w.job('Later', [[valve, '1']]);
                strict_1.default.equal(await w.heldFor(later.lines[0]), 0, 'one part is held for two jobs');
                const o = await w.order('For Valves', [
                    { item: valve, quantity: '3', for: line },
                ]);
                await w.receive(await w.arrival('Truck V', o.recordId, [
                    {
                        item: valve,
                        quantity: '3',
                        origin: o.lines[0],
                        cost: '2',
                    },
                ]));
                strict_1.default.deepEqual([await w.heldFor(line), await w.heldFor(later.lines[0])], [5, 0]);
                const slip = await w.takeSlip(j.recordId);
                await w.confirmTake(slip);
                strict_1.default.equal(await w.heldFor(line), 0);
                await putBack(slip);
                strict_1.default.equal(await w.heldFor(line), 5);
            });
            await t.test('S35: every door reads what is still to come, and only who may see it reads a figure', async () => {
                const seal = await w.item('SEAL');
                const j = await w.job('S35', [[seal, '5']]);
                const o = await w.order('PO-35', [
                    { item: seal, quantity: '5', for: j.lines[0] },
                ]);
                await w.receive(await w.arrival('Truck 35', o.recordId, [
                    { item: seal, quantity: '3', origin: o.lines[0], cost: '2' },
                ]));
                const move = {
                    operationId: `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_close`,
                    recordId: j.recordId,
                    company: w.scope[2],
                };
                const [said, atEnd, unseen] = await w.runtime.entry.run(w.manager, async (view) => [
                    await w.runtime.operationGateway.previewMoveWarnings(view, move.operationId, move.recordId, move.company),
                    await w.runtime.orderedFor.endsWith(view, move.company, move.operationId, move.recordId),
                    await (0, ordered_for_end_js_1.stillToComeWarning)(
                    // Refused before anything is read.
                    null, w.storage, view, move, (reads) => Promise.resolve(new Set([...reads.keys()].filter((id) => !id.includes(part_for_record_designs_js_1.ORDER)))), (run) => run()).catch(() => 'read without the right'),
                ]);
                strict_1.default.deepEqual(said, [
                    'Still on order for this record: line 1 · Sample SEAL, 2 EA on PO-35. Unless it is taken off the order, it stays there, and what arrives after this is not kept for this record.',
                ]);
                // This owner's orders are fixed once they are open.
                strict_1.default.deepEqual(atEnd?.lines.map((line) => [
                    line.ordered,
                    line.received,
                    line.coming,
                    line.closedTo,
                ]), [['5', '3', '2', { state: 'Open', actions: [] }]]);
                strict_1.default.equal(unseen, 'Whether something is still on order for this record is not shown to you. What is stays on its order.');
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
