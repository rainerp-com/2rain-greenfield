"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-627 (estimate 119 s)
/**
 * MADE-UNIT-1: the undo of a finish archives the record it made, and is
 * refused by name while something stands on that record: booked, out, named by
 * a repair, or sold. Each piece is worth 80.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('MADE-UNIT-1: the undo takes the record with it, or says what stands on it', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-unit-undo', async ({ connection, pool }) => {
        const w = await (0, made_unit_world_js_1.unitsWorld)('made-unit-undo', connection, pool);
        try {
            const cart = await w.byUnit('CART');
            const order = await w.job('Order', cart, '6');
            const made = async (serial) => {
                const finish = await w.piece(order, cart, serial);
                await w.putIn(finish);
                const unit = (await w.units()).find((u) => u.live && u.name === serial);
                return { finish, unit: unit.id };
            };
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(w.world, pool, {
                role: 'equipment',
                values: {},
            });
            const undo = async (finish) => w.undone(finish, '1');
            /** Refused at the review and at the press, and nothing moved. */
            const refused = async (document, words) => {
                const before = [
                    await w.names(),
                    await w.held(cart),
                    await w.ledger(),
                ];
                await strict_1.default.rejects(w.review(finish_world_js_1.IDS.undoFinish, document), words);
                await strict_1.default.rejects(w.takeOut(document), words);
                strict_1.default.deepEqual([await w.names(), await w.held(cart), await w.ledger()], before);
            };
            await t.test('nothing stands on it: both go', async () => {
                const { finish } = await made('SN-1');
                const document = await undo(finish);
                strict_1.default.match((await w.review(finish_world_js_1.IDS.undoFinish, document)).summary, /Equipment “SN-1” was made of this piece and is archived with it\./u);
                strict_1.default.deepEqual(await w.names(), ['SN-1'], 'reading archived it');
                await w.takeOut(document);
                strict_1.default.deepEqual(await w.names(), []);
                strict_1.default.deepEqual(await w.held(cart), ['0', '0.00']);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
                // The same number can be finished again: a record of its own.
                await made('SN-1');
                strict_1.default.deepEqual((await w.units()).map((x) => [x.name, x.live]).sort(), [
                    ['SN-1', false],
                    ['SN-1', true],
                ]);
            });
            await t.test('booked, then out, then back', async () => {
                const { finish, unit } = await made('SN-2');
                const document = await undo(finish);
                const visit = await u.confirmedVisit(unit);
                await refused(document, /Equipment “SN-2” was made of this piece, and it is booked or out on a booking/u);
                const gone = await visit.handOver();
                await refused(document, /SN-2 stays in stock\. Goods of this item were moved to another place/u);
                await visit.giveBack(gone.revision);
                await w.takeOut(await undo(finish));
                strict_1.default.ok(!(await w.names()).includes('SN-2'));
            });
            await t.test('a repair names it', async () => {
                const { finish, unit } = await made('SN-3');
                const document = await undo(finish);
                const { recordId } = await w.world.create(made_unit_world_js_1.REPAIR, { name: 'R-9' }, { unit });
                await refused(document, /Equipment “SN-3” was made of this piece, and Repair “R-9” still names it\. Archive that one first/u);
                await w.archive(made_unit_world_js_1.REPAIR, recordId);
                await w.takeOut(document);
                strict_1.default.ok(!(await w.names()).includes('SN-3'));
            });
            await t.test('two people undo it, and it is archived once', async () => {
                const { finish, unit } = await made('SN-4');
                const document = await undo(finish);
                await Promise.all([w.takeOut(document), w.takeOut(document)]);
                const gone = (await w.units()).find(({ id }) => id === unit);
                strict_1.default.deepEqual([gone.live, gone.revision], [false, 2]);
                strict_1.default.deepEqual(await w.held(cart), ['1', '80.00']);
            });
            await t.test('merged into another record of a unit', async () => {
                const { finish, unit } = await made('SN-6');
                const { recordId: keepId } = await w.world.create(made_unit_world_js_1.UNIT, { name: 'OLD-9' }, { stock_item: cart, available_at: w.main, out_at: w.out });
                const pair = { entityId: (0, part_for_record_designs_js_1.entity)(made_unit_world_js_1.UNIT), duplicateId: unit, keepId };
                const merges = w.runtime.recordMerges;
                const answer = await w.runtime.entry.run(w.manager, (view) => merges.preview(view, pair));
                strict_1.default.ok(answer.kind === 'preview' && answer.confirmation, JSON.stringify(answer));
                const { confirmation } = answer;
                const done = await w.runtime.entry.run(w.manager, (view) => merges.confirm(view, {
                    ...pair,
                    ...confirmation,
                    requestKey: (0, node_crypto_1.randomUUID)(),
                }));
                strict_1.default.equal(done.kind, 'merged', JSON.stringify(done));
                const document = await undo(finish);
                await refused(document, /Equipment “SN-6” was made of this piece and was merged into Equipment “OLD-9”, which stands for it now\. Restore the first one/u);
                w.succeeded(await w.world.invoke(`${made_unit_world_js_1.UNIT}_restore`, {
                    recordId: unit,
                    expectedRevision: (await w.units()).find((x) => x.id === unit)
                        .revision,
                }));
                await w.takeOut(document);
                strict_1.default.ok(!(await w.names()).includes('SN-6'));
            });
            await t.test('booked between the reading and the yes', async () => {
                const { finish, unit } = await made('SN-5');
                const document = await undo(finish);
                const read = await w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.prepareIssueConfirmation(view, finish_world_js_1.IDS.undoFinish, document, agent_world_js_1.COMPANY));
                const visit = await u.confirmedVisit(unit);
                const before = [await w.names(), await w.held(cart)];
                await strict_1.default.rejects(w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: finish_world_js_1.IDS.undoFinish,
                    input: read.review.input,
                    confirmationGrant: read.grant,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                }, w.runtime.operationMediation.issueInvocation(view, 'UI'))), /it is booked or out on a booking/u);
                strict_1.default.deepEqual([await w.names(), await w.held(cart)], before);
                strict_1.default.equal((await u.booked(visit.bookingId)).state, 'confirmed');
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
