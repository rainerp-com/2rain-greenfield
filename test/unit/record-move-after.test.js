"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ONE-DOOR-1 (a): what follows the write of a record move runs in one order,
 * for a press and for a linked move, and a block its door does not run yet is
 * refused before anything is written.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_move_after_js_1 = require("../../packages/postgres-provider/src/record-move-after.js");
const made_plan_yard_js_1 = require("../helpers/made-plan-yard.js");
const ENTITY = 'x.app:entity.job';
const KIT_TYPE = `northstar.app:entity.${made_plan_yard_js_1.KIT}`;
const change = (fieldId, old, now) => ({ fieldId, oldState: old, newState: now });
function move(door, extra = {}) {
    return {
        door,
        view: {
            release: { releaseId: 'r1' },
            projections: {
                query: { payload: { postingRules: { rules: extra.rules ?? [] } } },
                operation: { payload: { operations: [] } },
            },
        },
        definition: {
            operationId: 'x.app:operation.finish',
            ...(extra.progress ? { progress: extra.progress } : {}),
            effect: {
                kind: 'transitionStateEffect',
                entity: { targetId: ENTITY },
                transition: { targetId: 'x.app:transition.finish' },
                fromStateId: 'open',
                toStateId: 'done',
                ...(extra.linkedSteps ? { linkedSteps: extra.linkedSteps } : {}),
            },
        },
        entityId: ENTITY,
        recordId: 'rec',
        companyOwned: true,
        verifying: false,
    };
}
const rule = (post) => ({
    sourceTypeId: ENTITY,
    post: { transitionId: post, toStateId: 'posted' },
    reverse: null,
});
function world() {
    const log = [];
    const client = {
        query: async (_sql, values) => {
            log.push(`post:${String(values[2])}`);
            return { rows: [] };
        },
    };
    const parts = (own = [], lines = []) => ({
        lines: async () => (log.push('lines'), lines),
        own: async () => (log.push('own'), own),
        ownWritten: async () => void log.push('readBack'),
        header: async () => (log.push('header'), []),
        kept: async () => void log.push('kept'),
    });
    return { log, client, parts };
}
(0, node_test_1.default)('totals, posting, steps and counting run in this order, for a press', async () => {
    const w = world();
    const after = (0, record_move_after_js_1.recordMoveAfter)(move('press', {
        progress: { action: 'apply' },
        rules: [rule('x.app:transition.finish')],
    }));
    const { withChanges } = await after.totals(w.parts([change('f', 'b', 'c')], [change('line', '1', '2')]));
    strict_1.default.deepEqual(withChanges({ changes: [change('f', 'a', 'b')] }).changes, [
        change('f', 'a', 'c'),
        change('line', '1', '2'),
    ]);
    await after.engines(w.client, async () => void w.log.push('steps'));
    const { afterReceipt } = after.counting(async (_connection, guardAgain) => {
        w.log.push('count');
        await guardAgain();
    });
    await afterReceipt(w.client);
    strict_1.default.deepEqual(w.log, [
        'lines',
        'own',
        'readBack',
        'header',
        'kept',
        'post:x.app:transition.finish',
        'steps',
        'count',
        'post:null',
    ]);
});
(0, node_test_1.default)('a move nothing reads keeps its change list as it was, and counts nothing', async () => {
    const w = world();
    const after = (0, record_move_after_js_1.recordMoveAfter)(move('linkedMove'));
    const { withChanges } = await after.totals(w.parts());
    const prepared = { changes: [] };
    strict_1.default.equal(withChanges(prepared), prepared);
    await after.engines(w.client);
    strict_1.default.deepEqual(after.counting(async () => undefined), {});
    strict_1.default.deepEqual(w.log, ['lines', 'header', 'kept']);
});
(0, node_test_1.default)('a stage out of order is a fault, never a skipped block', async () => {
    const w = world();
    const after = (0, record_move_after_js_1.recordMoveAfter)(move('press'));
    await strict_1.default.rejects(after.engines(w.client), /out of order/u);
    strict_1.default.throws(() => after.counting(async () => undefined), /out of order/u);
    await after.totals(w.parts());
    await strict_1.default.rejects(after.totals(w.parts()), /out of order/u);
});
(0, node_test_1.default)('a linked move is refused before the write for every block its door does not run', () => {
    const refusal = (extra) => {
        // A press runs them all.
        (0, record_move_after_js_1.recordMoveAfter)(move('press', extra));
        try {
            (0, record_move_after_js_1.recordMoveAfter)(move('linkedMove', extra));
        }
        catch (error) {
            const { code, details } = error;
            return `${code}:${details.reason ?? ''}`;
        }
        return 'ran';
    };
    strict_1.default.equal(refusal({ rules: [rule('x.app:transition.finish')] }), 'MODULE_POSTING_RULE_REFUSED:postingRule.linkedStep', 'a linked move that posts was not refused');
    strict_1.default.equal(refusal({ progress: { action: 'apply' } }), 'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED:', 'a linked move that counts was not refused');
    strict_1.default.equal(refusal({ linkedSteps: [{ stepId: 's' }] }), 'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED:', 'a linked move with a step of its own was not refused');
});
(0, node_test_1.default)('MADE-PLAN-1: the planned cost is kept after the posting and before the steps, in the named stage only', async () => {
    const { operations } = (0, made_plan_yard_js_1.yardDesign)();
    const opened = (toStateId) => {
        const one = move('press', {
            rules: [{ ...rule('x.app:transition.finish'), sourceTypeId: KIT_TYPE }],
        });
        return {
            ...one,
            entityId: KIT_TYPE,
            view: {
                ...one.view,
                projections: {
                    ...one.view.projections,
                    operation: { payload: { operations } },
                },
            },
            definition: {
                ...one.definition,
                effect: {
                    ...one.definition.effect,
                    entity: { targetId: KIT_TYPE },
                    toStateId,
                },
            },
        };
    };
    for (const [stage, kept] of [
        [made_plan_yard_js_1.YARD_COST.stage, ['post:rec']],
        [made_plan_yard_js_1.YARD_COST.stage.replace(/_open$/u, '_waiting'), []],
    ]) {
        const w = world();
        const after = (0, record_move_after_js_1.recordMoveAfter)(opened(stage));
        await after.totals(w.parts());
        await after.engines(w.client, async () => void w.log.push('steps'));
        strict_1.default.deepEqual(w.log.slice(3), [
            'post:x.app:transition.finish',
            ...kept,
            'steps',
        ]);
    }
});
