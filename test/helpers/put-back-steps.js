"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HOLDING = exports.HOST = void 0;
exports.putBackSteps = putBackSteps;
/**
 * RETURN-PART-2, review round 1: the steps the rollback tests share, over a
 * record type an owner builds in Customize whose slips come back whole until
 * `partReturns` ships the change. (A repair order is a test case only.)
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
exports.HOST = (0, line_stock_fixture_js_1.ent)('repair_order');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${line_stock_world_js_1.NS}operation.custom_repair_order_lines_stock_return_put_back`;
exports.HOLDING = {
    on: [(0, line_stock_fixture_js_1.op)('repair_order_action_parts_used')],
    releaseOn: [
        (0, line_stock_fixture_js_1.op)('repair_order_action_cancel'),
        (0, line_stock_fixture_js_1.op)('repair_order_action_invoice'),
        (0, line_stock_fixture_js_1.op)('repair_order_action_reopen'),
    ],
};
async function putBackSteps(w) {
    const kit = await w.stockItem('KIT-1', '60');
    const gateway = () => w.app.runtime.queryGateway;
    const order = async (recordId, lineId) => {
        const [table] = await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, line_stock_position_read_js_1.lineStockPositionRead)(gateway())(view, agent_world_js_1.COMPANY, {
            entityId: exports.HOST,
            recordId,
        }));
        strict_1.default.ok(table?.status === 'ready', JSON.stringify(table));
        const l = table.lines.find((line) => line.lineId === lineId);
        return [l.ordered, l.taken, l.putBack, l.notAgain ?? '0', l.owed];
    };
    const slipLines = async (slipId) => {
        const slip = await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, line_stock_position_read_js_1.slipStockPositionRead)(gateway())(view, agent_world_js_1.COMPANY, {
            entityId: line_stock_world_js_1.SLIP,
            recordId: slipId,
        }));
        strict_1.default.ok(slip?.status === 'ready', JSON.stringify(slip));
        return slip.lines;
    };
    const takeAll = async (recordId) => {
        w.succeeded(await w.take(recordId));
        const slip = (await w.slips(recordId)).find((s) => s.state.endsWith('_ready'));
        w.succeeded(await w.post(await w.review(slip.id)));
        return slip.id;
    };
    const draftBack = async (slipId, input = {}) => w.succeeded(await w.world.invoke(PUT_BACK, {
        recordId: slipId,
        ...input,
    })).recordId;
    const confirmBack = async (returnId) => {
        const reviewed = await w.review(returnId, RETURN);
        w.succeeded(await w.post(reviewed, RETURN));
        return reviewed.review.summary;
    };
    const part = async (slipId, quantity, sendAgain) => draftBack(slipId, {
        quantities: [{ lineId: (await slipLines(slipId))[0].lineId, quantity }],
        sendAgain,
    });
    const rollback = async (service = w.opened.service) => {
        try {
            return (await service.rollback()).status;
        }
        catch (error) {
            const e = error;
            return `${String(e.code)}: ${String(e.message)}`;
        }
    };
    const partReturns = () => w.ship((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { partReturns: true }));
    /** The same lines take stock again, whole slips only: a draft, not shipped. */
    const wholeAgain = () => w.opened.service.draft((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }), 'visualBuilder');
    const remark = (label) => w.ship({
        kind: 'addField',
        entity: exports.HOST,
        field: { label, type: 'text' },
    });
    const newOrder = async (name, qty) => {
        const o = await w.order(name, [{ description: 'Kits', qty, item: kit }]);
        return { id: o.recordId, line: o.lineIds[0] };
    };
    return {
        order,
        takeAll,
        confirmBack,
        draftBack,
        part,
        rollback,
        partReturns,
        wholeAgain,
        remark,
        newOrder,
    };
}
