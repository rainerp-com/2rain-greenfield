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
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-532 (estimate 255 s)
/**
 * PARTS-FROM-STOCK slice 1 on PostgreSQL (`docs/design-notes/PARTS-FROM-STOCK.md`),
 * through the Customize service a person uses: a repair order built in
 * Customize, "Lines take stock" on its lines (button take, quantity only, a
 * company not enrolled in stock accounting), and 10 of an item at the van.
 *
 * - Take prepares one slip from the stocked lines only (C3); nothing moves
 *   until a person confirms it through the kernel's review; then the van
 *   moves by the lines' quantity and the slip is Taken.
 * - While the slip waits, the lines cannot change (C15) and the record
 *   cannot be reopened (C6); a second Take refuses.
 * - Two Takes together make one slip (C1).
 * - No slip can be made by hand, and the draft takes no time (C12, A2).
 * - Not enough stock refuses the confirmation and moves nothing.
 * - A slip prepared on an earlier day is discarded by the next Take (C17);
 *   a direct confirmation of it refuses on the kernel's backdate bound (C27).
 * - A stale discard never discards a slip a confirmation took first (C26).
 *
 * A repair order is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const SLIP_STATE = 'northstar.app:derived_state_field.machine.custom_repair_order_lines_stock_slip';
const postgres_js_1 = require("../helpers/postgres.js");
const refusal = (result) => {
    const r = result;
    return `${r.error?.code ?? r.code ?? r.outcome}: ${r.error?.message ?? r.message ?? ''}`;
};
const rejected = async (promise) => {
    try {
        return refusal(await promise);
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)}`;
    }
};
(0, node_test_1.default)('PARTS-FROM-STOCK slice 1: lines take parts from stock through a slip a person confirms', { timeout: 1_500_000 }, async (t) => {
    // Install before the request meter binds each client. For one request
    // only, open plain transactions at a stricter server default. PostgreSQL
    // itself supplies the isolation reading used by the writer.
    const query = pg_1.default.Client.prototype.query;
    let repeatable = false;
    let isolationReads = 0;
    t.mock.method(pg_1.default.Client.prototype, 'query', function (...args) {
        if (repeatable && args[0] === 'BEGIN')
            args[0] = 'BEGIN ISOLATION LEVEL REPEATABLE READ';
        if (repeatable &&
            typeof args[0] === 'string' &&
            args[0].includes("current_setting('transaction_isolation')"))
            isolationReads++;
        return Reflect.apply(query, this, args);
    });
    await (0, postgres_js_1.withEphemeralPostgres)('line-stock', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'line-stock');
        try {
            await t.test('the service refuses a change that carries stock IDs', async () => {
                const withIds = customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts', label: 'Repair order' })));
                const refused = await w.opened.service.draft(withIds, 'visualBuilder');
                strict_1.default.deepEqual(refused.status === 'refused'
                    ? { code: refused.code, message: refused.message }
                    : refused, {
                    code: 'CUSTOMIZE_LINE_STOCK_INVALID',
                    message: 'Stock IDs are assigned when the change is saved.',
                });
            });
            const stockBefore = await w.onHand();
            const rp4 = await w.order('RP-4', [
                {
                    description: 'Hydraulic hose',
                    qty: '2',
                    item: w.item,
                    price: '85',
                },
                { description: 'Labour', qty: '1.5', item: w.labour, price: '135' },
                { description: 'Shop supplies', qty: '1' },
            ]);
            await t.test('C3: Take prepares one slip from the stocked lines only, and nothing moves yet', async () => {
                const result = await w.take(rp4.recordId);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                const [slip] = await w.slips(rp4.recordId);
                strict_1.default.equal(slip?.name, 'RP-4/1');
                strict_1.default.equal(slip?.state, line_stock_world_js_1.STATE.ready);
                const lines = await w.slipLines(slip.id);
                strict_1.default.deepEqual(lines.map((l) => [l.quantity, l.unit, l.host_line, l.item]), [['2', w.baseUnit, rp4.lineIds[0], w.item]], 'the labour line (a non-stocked item) and the line without an item never reach the slip');
                strict_1.default.equal(await w.onHand(), stockBefore, 'preparing a slip moves nothing');
            });
            await t.test('C15: while the slip waits, the lines cannot be changed, added or removed', async () => {
                const update = await rejected(w.world.invoke('custom_repair_order_lines_update', {
                    recordId: rp4.lineIds[0],
                    expectedRevision: 1,
                    patch: { [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: '6' },
                }));
                strict_1.default.match(update, /LINE_STOCK_SLIP_WAITING: Parts slip RP-4\/1 is waiting\. Take or discard it before changing the lines\./u);
                const add = await rejected(w.world.invoke('custom_repair_order_lines_create', {
                    recordId: crypto.randomUUID(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_line_number')]: '4',
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: '1',
                    },
                    relations: {
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')]: rp4.recordId,
                    },
                }));
                strict_1.default.match(add, /LINE_STOCK_SLIP_WAITING/u);
                const remove = await rejected(w.world.invoke('custom_repair_order_lines_archive', {
                    recordId: rp4.lineIds[1],
                    expectedRevision: 1,
                }));
                strict_1.default.match(remove, /LINE_STOCK_SLIP_WAITING/u);
                const again = await rejected(w.take(rp4.recordId));
                strict_1.default.match(again, /Parts slip RP-4\/1 is waiting\. Take or discard it first\./u);
            });
            await t.test('a person confirms the slip through the kernel review: the van moves by 2 and the slip is Taken', async () => {
                const [slip] = await w.slips(rp4.recordId);
                const reviewed = await w.review(slip.id);
                const posted = await w.post(reviewed);
                strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
                strict_1.default.equal(await w.onHand(), stockBefore - 2);
                strict_1.default.equal((await w.slips(rp4.recordId))[0]?.state, line_stock_world_js_1.STATE.taken);
                // The lines can change again, and nothing is left to take.
                const update = await w.world.invoke('custom_repair_order_lines_update', {
                    recordId: rp4.lineIds[2],
                    expectedRevision: 1,
                    patch: {
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_description')]: 'Shop rags',
                    },
                });
                strict_1.default.equal(update.outcome, 'succeeded', JSON.stringify(update));
                strict_1.default.match(await rejected(w.take(rp4.recordId)), /Nothing on this record is left to take from stock\./u);
            });
            await t.test('C6: a record cannot be reopened while its slip waits; after Discard it can', async () => {
                const before = await w.onHand();
                const rp5 = await w.order('RP-5', [
                    { description: 'Hose', qty: '1', item: w.item },
                ]);
                const move = (local, revision) => w.world.invoke(`custom_repair_order_action_${local}`, {
                    recordId: rp5.recordId,
                    expectedRevision: revision,
                });
                w.succeeded(await move('parts_used', 1));
                w.succeeded(await w.take(rp5.recordId));
                strict_1.default.match(await rejected(move('reopen', 2)), /LINE_STOCK_SLIP_WAITING: Parts slip RP-5\/1 is waiting\. Take or discard it before reopening\./u);
                const [slip] = await w.slips(rp5.recordId);
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_action_discard', { recordId: slip.id, expectedRevision: 2 }));
                strict_1.default.equal((await w.slips(rp5.recordId))[0]?.state, line_stock_world_js_1.STATE.discarded);
                w.succeeded(await move('reopen', 2));
                strict_1.default.equal(await w.onHand(), before, 'a discarded slip moves nothing');
            });
            await t.test('C1: two Takes pressed together make exactly one slip', async () => {
                const rp6 = await w.order('RP-6', [
                    { description: 'Hose', qty: '1', item: w.item },
                ]);
                // Force the overlap: while the slip table is held in SHARE
                // mode, a Take can pass "nothing waiting" but cannot insert.
                // Only the record's row lock then keeps the second Take from
                // passing the same check before the first slip exists.
                const holder = await w.pool.connect();
                let results;
                try {
                    await holder.query('BEGIN');
                    await holder.query(`LOCK TABLE ${w.table(line_stock_world_js_1.SLIP)} IN SHARE MODE`);
                    const both = Promise.allSettled([
                        w.take(rp6.recordId),
                        w.take(rp6.recordId),
                    ]);
                    await new Promise((resolve) => setTimeout(resolve, 2_000));
                    await holder.query('COMMIT');
                    results = await both;
                }
                finally {
                    holder.release();
                }
                const ok = results.filter((r) => r.status === 'fulfilled' && r.value.outcome === 'succeeded');
                strict_1.default.equal(ok.length, 1, JSON.stringify(results));
                const slips = await w.slips(rp6.recordId);
                strict_1.default.equal(slips.length, 1);
                strict_1.default.deepEqual((await w.slipLines(slips[0].id)).map((l) => l.quantity), ['1']);
                const [slip] = slips;
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_action_discard', { recordId: slip.id, expectedRevision: 2 }));
            });
            await t.test("C12 (A2): a slip made by hand is never readied or confirmed, a Ready slip's lines cannot change, and the draft takes no time", async () => {
                const before = await w.onHand();
                const rp7 = await w.order('RP-7', [
                    { description: 'Hose', qty: '1', item: w.item },
                ]);
                // No Ready move exists for anyone; a slip made by hand stays
                // in Draft, cannot be confirmed, and blocks nothing.
                strict_1.default.match(await rejected(w.world.invoke('custom_repair_order_lines_stock_slip_action_ready', {
                    recordId: crypto.randomUUID(),
                    expectedRevision: 1,
                })), /no operation/u);
                const handMade = crypto.randomUUID();
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_create', {
                    recordId: handMade,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_name')]: 'PS-13',
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_taken_at')]: '2026-01-01T00:00:00.000Z',
                    },
                    relations: {
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_repair_order')]: rp7.recordId,
                    },
                }));
                strict_1.default.match(await rejected((async () => w.post(await w.review(handMade)))()), /INVENTORY_DOCUMENT_REVIEW_CHANGED|reviewed document changed/u, 'a slip made by hand is never confirmed');
                strict_1.default.equal(await w.onHand(), before);
                strict_1.default.match(await rejected(w.take(rp7.recordId, {
                    recordId: rp7.recordId,
                    effectiveAt: '2026-01-01T00:00:00.000Z',
                })), 
                // The compiled input contract refuses it first; the draft
                // step itself refuses any other key too.
                /key outside its compiled contract|Take from stock needs the record and nothing else\./u);
                w.succeeded(await w.take(rp7.recordId));
                const slip = (await w.slips(rp7.recordId)).find((candidate) => candidate.state === line_stock_world_js_1.STATE.ready);
                // The slip's own lines inherit its Draft-only guard: a Ready
                // slip's line cannot be added or changed by anyone.
                const add = await rejected(w.world.invoke('custom_repair_order_lines_stock_slip_lines_create', {
                    recordId: crypto.randomUUID(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_line_number')]: '2',
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_quantity')]: '50',
                        [(0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_unit')]: w.baseUnit,
                    },
                    relations: {
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_parent')]: slip.id,
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_item')]: w.item,
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_location')]: w.van,
                        [(0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_repair_order_line')]: rp7.lineIds[0],
                    },
                }));
                strict_1.default.doesNotMatch(add, /^succeeded/u, add);
                strict_1.default.equal((await w.slipLines(slip.id)).length, 1);
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_action_discard', { recordId: slip.id, expectedRevision: 2 }));
            });
            await t.test('not enough stock: the confirmation refuses, nothing moves and the slip stays Ready', async () => {
                const before = await w.onHand();
                const rp8 = await w.order('RP-8', [
                    { description: 'Hose', qty: '20', item: w.item },
                ]);
                w.succeeded(await w.take(rp8.recordId));
                const [slip] = await w.slips(rp8.recordId);
                const outcome = await rejected((async () => w.post(await w.review(slip.id)))());
                strict_1.default.match(outcome, /INVENTORY_STOCK_NEGATIVE/u);
                strict_1.default.equal(await w.onHand(), before);
                strict_1.default.equal((await w.slips(rp8.recordId))[0]?.state, line_stock_world_js_1.STATE.ready);
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_action_discard', { recordId: slip.id, expectedRevision: 2 }));
            });
            await t.test("C27, C17 (A5): yesterday's slip cannot be confirmed, and the next Take discards it and prepares today's", async () => {
                const before = await w.onHand();
                const rp9 = await w.order('RP-9', [
                    { description: 'Hose', qty: '1', item: w.item },
                ]);
                w.succeeded(await w.take(rp9.recordId));
                const [old] = await w.slips(rp9.recordId);
                // This tenant allows 7 days of backdating (the composed
                // scope); a slip prepared 8 days ago is past the kernel's bound.
                await w.ageSlip(old.id, 8);
                const direct = await rejected((async () => w.post(await w.review(old.id)))());
                // The kernel refuses it: past its backdate bound, or, as here
                // where no stock existed then, by its negative-stock check
                // evaluated at the slip's own time. Either way no movement is
                // dated eight days ago.
                strict_1.default.match(direct, /INVENTORY_BACKDATE_LIMIT_EXCEEDED|INVENTORY_STOCK_NEGATIVE/u);
                const result = await w.take(rp9.recordId);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                const slips = await w.slips(rp9.recordId);
                strict_1.default.deepEqual(slips.map((s) => [s.name, s.state]), [
                    ['RP-9/1', line_stock_world_js_1.STATE.discarded],
                    ['RP-9/2', line_stock_world_js_1.STATE.ready],
                ]);
                strict_1.default.ok(Date.now() - slips[1].at.getTime() < 3_600_000, "the new slip carries today's instant");
                strict_1.default.equal(await w.onHand(), before, 'no movement is dated yesterday');
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_action_discard', { recordId: slips[1].id, expectedRevision: 2 }));
            });
            await t.test('C26 (N8): a stale discard leaves alone a slip a confirmation took first', async () => {
                const rp10 = await w.order('RP-10', [
                    { description: 'Hose', qty: '1', item: w.item },
                ]);
                w.succeeded(await w.take(rp10.recordId));
                const [slip] = await w.slips(rp10.recordId);
                await w.ageSlip(slip.id, 1);
                // An in-flight confirmation: it holds the slip's row and takes
                // it; the Take that would discard it waits for that row.
                const confirming = await w.pool.connect();
                try {
                    await confirming.query('BEGIN');
                    await confirming.query(`UPDATE ${w.table(line_stock_world_js_1.SLIP)}
                      SET ${w.column(line_stock_world_js_1.SLIP, SLIP_STATE)} = $2, revision = revision + 1
                    WHERE record_id = $1`, [slip.id, line_stock_world_js_1.STATE.taken]);
                    // Settled at once, so its outcome is read below, never lost.
                    const take = rejected(w.take(rp10.recordId));
                    await new Promise((resolve) => setTimeout(resolve, 1_500));
                    await confirming.query('COMMIT');
                    await take;
                }
                finally {
                    confirming.release();
                }
                strict_1.default.equal((await w.slips(rp10.recordId))[0]?.state, line_stock_world_js_1.STATE.taken, 'a slip a confirmation took first is never discarded');
            });
            await t.test("C5 (P2): two companies in one tenant, a record ID reused in company B: the guard and the draft read only the write's own company", async () => {
                const { tenantId, environmentId } = w.app.runtime.identity;
                const other = crypto.randomUUID();
                w.succeeded(await w.world.invoke('legal_entity_create', {
                    recordId: other,
                    values: {
                        'northstar.app:field.legal_entity_code': 'LSK-B',
                        'northstar.app:field.legal_entity_name': 'Second company',
                        'northstar.app:field.legal_entity_is_default': false,
                        'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                    },
                }));
                const inB = async (local, recordId, values, relations = {}) => w.succeeded(await w.world.invoke(`custom_repair_order${local}_create`, {
                    recordId,
                    legalEntityId: other,
                    values,
                    relations,
                }));
                const archiveInB = (table, recordId) => w.pool.query(`UPDATE ${table} SET archived_at = now()
                    WHERE record_id = $1 AND legal_entity_id = $2`, [recordId, other]);
                // (a) The guard is not skipped by another company's line that
                // carries A's line ID under a record with no slip.
                const rpA = await w.order('RP-C5A', [
                    { description: 'Hose', qty: '4', item: w.item },
                ]);
                w.succeeded(await w.take(rpA.recordId));
                const bHost = crypto.randomUUID();
                await inB('', bHost, { [(0, line_stock_fixture_js_1.fld)('repair_order_name')]: 'B-1' });
                await inB('_lines', rpA.lineIds[0], {
                    [(0, line_stock_fixture_js_1.fld)('repair_order_lines_line_number')]: '1',
                    [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: '4',
                }, { [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')]: bHost });
                await archiveInB(w.table((0, line_stock_fixture_js_1.ent)('repair_order_lines')), rpA.lineIds[0]);
                // A's row is rewritten last, so an ID-only lookup that takes
                // the first row finds company B's copy, not A's.
                await w.pool.query(`UPDATE ${w.table((0, line_stock_fixture_js_1.ent)('repair_order_lines'))}
                    SET ${w.column((0, line_stock_fixture_js_1.ent)('repair_order_lines'), (0, line_stock_fixture_js_1.fld)('repair_order_lines_description'))} =
                        ${w.column((0, line_stock_fixture_js_1.ent)('repair_order_lines'), (0, line_stock_fixture_js_1.fld)('repair_order_lines_description'))}
                  WHERE record_id = $1 AND legal_entity_id = $2`, [rpA.lineIds[0], agent_world_js_1.COMPANY]);
                strict_1.default.match(await rejected(w.world.invoke('custom_repair_order_lines_update', {
                    recordId: rpA.lineIds[0],
                    expectedRevision: 1,
                    patch: { [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: '6' },
                })), /LINE_STOCK_SLIP_WAITING: Parts slip RP-C5A\/1 is waiting/u, "company B's archived copy of the line never hides A's waiting slip");
                // Physical order must not matter: now B's copy is the row
                // rewritten last, so a lookup by ID alone finds A's first.
                await w.pool.query(`UPDATE ${w.table((0, line_stock_fixture_js_1.ent)('repair_order_lines'))}
                    SET ${w.column((0, line_stock_fixture_js_1.ent)('repair_order_lines'), (0, line_stock_fixture_js_1.fld)('repair_order_lines_description'))} =
                        ${w.column((0, line_stock_fixture_js_1.ent)('repair_order_lines'), (0, line_stock_fixture_js_1.fld)('repair_order_lines_description'))}
                  WHERE record_id = $1 AND legal_entity_id = $2`, [rpA.lineIds[0], other]);
                strict_1.default.match(await rejected(w.world.invoke('custom_repair_order_lines_update', {
                    recordId: rpA.lineIds[0],
                    expectedRevision: 1,
                    patch: { [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: '6' },
                })), /LINE_STOCK_SLIP_WAITING: Parts slip RP-C5A\/1 is waiting/u, "the same holds with company B's copy first in the table");
                // (b) B reuses A's record ID and has its own Ready slip and a
                // live line on it. A's line write must not be refused by B's
                // slip, and A's Take must read only A's lines.
                const rpB = await w.order('RP-C5B', [
                    { description: 'Seal', qty: '3', item: w.item },
                ]);
                await inB('', rpB.recordId, {
                    [(0, line_stock_fixture_js_1.fld)('repair_order_name')]: 'B-2',
                });
                await inB('_lines', crypto.randomUUID(), {
                    [(0, line_stock_fixture_js_1.fld)('repair_order_lines_line_number')]: '1',
                    [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: '9',
                }, {
                    [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')]: rpB.recordId,
                    [(0, line_stock_fixture_js_1.rel)('repair_order_lines_item')]: w.item,
                });
                await w.pool.query(`INSERT INTO ${w.table(line_stock_world_js_1.SLIP)}
                   (tenant_id, environment_id, legal_entity_id, record_id, revision, archived_at,
                    ${w.column(line_stock_world_js_1.SLIP, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_name'))},
                    ${w.column(line_stock_world_js_1.SLIP, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_taken_at'))},
                    ${w.relation((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_repair_order'))},
                    ${w.column(line_stock_world_js_1.SLIP, SLIP_STATE)})
                 VALUES ($1, $2, $3, $4, 1, NULL, 'B-SLIP/1', now(), $5, $6)`, [
                    tenantId,
                    environmentId,
                    other,
                    crypto.randomUUID(),
                    rpB.recordId,
                    line_stock_world_js_1.STATE.ready,
                ]);
                w.succeeded(await w.world.invoke('custom_repair_order_lines_update', {
                    recordId: rpB.lineIds[0],
                    expectedRevision: 1,
                    patch: { [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: '3' },
                }));
                // Company B's record is archived (so only A's is live for the
                // draft's company lookup); B's slip and line stay live.
                await archiveInB(w.table((0, line_stock_fixture_js_1.ent)('repair_order')), rpB.recordId);
                w.succeeded(await w.take(rpB.recordId));
                const slip = (await w.slips(rpB.recordId)).find((row) => row.name === 'RP-C5B/1');
                strict_1.default.ok(slip, "A's own slip was made");
                const made = (await w.slipLines(slip.id)).map((l) => [
                    l.quantity,
                    l.host_line,
                ]);
                strict_1.default.deepEqual(made, [['3', rpB.lineIds[0]]], "A's slip carries only A's line, and B's slip is never named");
            });
            await t.test('a whole return follows the original slip, serializes with the host and restores outstanding quantities', async () => {
                const order = await w.order('RP-11', [
                    { description: 'First', qty: '1', item: w.item },
                    { description: 'Second', qty: '2', item: w.item },
                ]);
                const before = await w.onHand();
                w.succeeded(await w.take(order.recordId));
                const [slip] = await w.slips(order.recordId);
                strict_1.default.ok(slip);
                const draft = 'custom_repair_order_lines_stock_draft_put_back';
                const confirm = 'northstar.app:operation.custom_repair_order_lines_stock_return_put_back';
                const prepare = () => w.world.invoke(draft, { recordId: slip.id });
                strict_1.default.match(await rejected(prepare()), /Unavailable/u, 'an unconfirmed slip is not a return source');
                w.succeeded(await w.post(await w.review(slip.id)));
                strict_1.default.equal(await w.onHand(), before - 3);
                strict_1.default.match(await rejected(w.world.invoke(draft, { recordId: slip.id, quantity: '1' })), /MALFORMED_SEMANTIC_OPERATION_REQUEST: semantic operation input contains a key outside its compiled contract/u, 'the requester supplied a partial return');
                const returns = async () => (await pool.query(`SELECT record_id FROM ${w.table((0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_return'))}`)).rows;
                const prior = await returns();
                repeatable = true;
                try {
                    strict_1.default.match(await rejected(prepare()), 
                    // The gateway hides the internal database guard message.
                    /SEMANTIC_OPERATION_EXECUTION_FAILED/u, 'a stale snapshot was allowed to draft a return');
                    strict_1.default.ok(isolationReads > 0, 'the writer never checked isolation');
                }
                finally {
                    repeatable = false;
                }
                strict_1.default.deepEqual(await returns(), prior, 'isolation refusal wrote a return');
                const results = await Promise.allSettled([prepare(), prepare()]);
                const accepted = results.flatMap((result) => result.status === 'fulfilled' &&
                    result.value.outcome === 'succeeded'
                    ? [result.value]
                    : []);
                strict_1.default.equal(accepted.length, 1, 'two simultaneous drafts must make one return ' +
                    results
                        .map((r) => r.status === 'rejected'
                        ? String(r.reason)
                        : r.value.outcome)
                        .join(', '));
                const back = w.succeeded(accepted[0]);
                strict_1.default.ok(back, 'the return must have a read-back');
                strict_1.default.match(await rejected(prepare()), /stock slip is waiting/u, 'a second draft bypassed a Ready return');
                strict_1.default.match(await rejected(w.take(order.recordId)), /is waiting/u, 'a waiting return did not block Take');
                strict_1.default.equal(await w.onHand(), before - 3, 'a draft restored stock before review');
                const review = await w.review(back.recordId, confirm);
                strict_1.default.deepEqual(review.review.rows.map((row) => row[2]).sort(), ['1', '2'], 'review lost an issued line');
                w.succeeded(await w.post(review, confirm));
                strict_1.default.equal(await w.onHand(), before, 'the full return did not reconcile stock');
                strict_1.default.match(await rejected(prepare()), /already been put back/u, 'a returned slip remained available');
                w.succeeded(await w.take(order.recordId));
                const next = (await w.slips(order.recordId)).find((s) => s.state === line_stock_world_js_1.STATE.ready);
                strict_1.default.ok(next, 'the returned issue still reduced outstanding quantity');
                strict_1.default.deepEqual((await w.slipLines(next.id)).map((l) => l.quantity).sort(), ['1', '2']);
            });
            await t.test('F1: more simultaneous first Takes than the runtime pool holds all finish (one connection per Take)', { timeout: 150_000 }, async () => {
                // The runtime pool has 6 connections. A Take that held a second
                // one while its first was open would, with 8 at once, leave every
                // connection waiting for another: the API would hang.
                const takes = 8;
                const orders = [];
                for (let n = 0; n < takes; n += 1)
                    orders.push(await w.order(`RP-F1-${n}`, [
                        { description: 'Hose', qty: '1', item: w.item },
                    ]));
                // Watch which pools the Takes draw from, so a hang can be undone
                // without killing connections (a killed checked-out client
                // would crash the process).
                const pools = new Set();
                const connect = pg_1.default.Pool.prototype.connect;
                pg_1.default.Pool.prototype.connect = function (...args) {
                    pools.add(this);
                    return connect.apply(this, args);
                };
                let finished;
                try {
                    const all = Promise.allSettled(orders.map((o) => w.take(o.recordId)));
                    let timer;
                    finished = await Promise.race([
                        all,
                        new Promise((resolve) => {
                            timer = setTimeout(() => resolve('hung'), 60_000);
                        }),
                    ]);
                    clearTimeout(timer);
                    if (finished === 'hung') {
                        // Widen the pools so the queued Takes can finish and the
                        // run can end, then fail.
                        for (const pool of pools) {
                            pool.options.max = 64;
                            const spare = await pool.connect();
                            spare.release();
                        }
                        await Promise.race([
                            all,
                            new Promise((resolve) => setTimeout(resolve, 30_000)),
                        ]);
                    }
                }
                finally {
                    pg_1.default.Pool.prototype.connect = connect;
                }
                if (finished === 'hung')
                    strict_1.default.fail('Take hung: a Take held two pool connections (F1: deadlock)');
                strict_1.default.deepEqual(finished.map((r) => r.status === 'fulfilled' ? r.value.outcome : 'rejected'), new Array(takes).fill('succeeded'), 'every simultaneous first Take prepared its slip');
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
