import { declaresLinkedStep, } from '../../runtime/src/semantic-operation-gateway.js';
import { frozenLineStockBindings } from './line-stock-guard.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { PostingRuleRefusal, linkedMoveBypassesRule, postRuleStep, postingRuleRefusalMessage, postingRuleWriteOf, } from './posting-rule-step.js';
/** Changes of one record written twice: the first old value, the last new one. */
export function mergeFieldChanges(earlier, later) {
    const out = [...earlier];
    for (const change of later) {
        const at = out.findIndex((entry) => entry.fieldId === change.fieldId);
        if (at < 0)
            out.push(change);
        else
            out[at] = Object.freeze({ ...out[at], newState: change.newState });
    }
    return out;
}
const refuse = (move, message) => new ModuleRuntimeInterpreterError('MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', message, move.definition.operationId);
const postingRefused = (move, reason, message) => new ModuleRuntimeInterpreterError('MODULE_POSTING_RULE_REFUSED', message, move.definition.operationId, { reason });
/**
 * The run-time twins of the compile refusals: what a linked move may not do
 * yet. A press runs every block, so it is refused nothing here.
 */
function requireDoorRunsAll(move) {
    if (move.door === 'press')
        return;
    const { definition } = move;
    const effect = definition.effect;
    // POSTING-RULES-3 (review M-2): a linked move may not take a posting rule's
    // post or reverse step, nor move a record into or out of its posted state.
    if (effect.kind === 'transitionStateEffect' &&
        linkedMoveBypassesRule(move.view.projections.query.payload, move.entityId, {
            transitionId: effect.transition.targetId,
            fromStateId: effect.fromStateId,
            toStateId: effect.toStateId,
        }))
        throw postingRefused(move, 'postingRule.linkedStep', postingRuleRefusalMessage('postingRule.linkedStep'));
    if (definition.progress)
        throw refuse(move, 'A move that records progress cannot be a linked step yet.');
    if (declaresLinkedStep(definition))
        throw refuse(move, 'A linked step cannot do a move that has a linked step itself.');
}
/** The plan is worked out and kept in the database (migration 0315), from the
 * lines as they stand after this move. */
export async function keepCostPlan(client, { view, entityId, recordId, }, 
/** Absent (LINES-MOVE-1): whichever it stands in; the database asks it. */
stage) {
    if (!frozenLineStockBindings(view.projections.operation.payload).some(({ binding: { host } }) => host.entity === entityId &&
        host.costPlan &&
        (stage === undefined || host.costPlan.states.includes(stage))))
        return;
    await client.query('SELECT north_star_internal.cost_plan_keep($1::uuid, $2::text, $3::uuid)', [view.release.releaseId, entityId, recordId]);
}
export function recordMoveAfter(move) {
    requireDoorRunsAll(move);
    const { definition } = move;
    let done = 'write';
    const next = (after, now) => {
        if (done !== after)
            throw new Error(`what follows a move ran out of order: ${now} after ${done}`);
        done = now;
    };
    // POSTING-RULES-1: a step an approved posting rule names posts through the
    // kernel, and every other write to a type a rule posts (or to its lines)
    // meets the kernel's posted-record guard (orchestrator ruling 2).
    const transitionId = definition.effect.kind === 'transitionStateEffect'
        ? definition.effect.transition.targetId
        : null;
    const write = move.companyOwned && !move.verifying
        ? postingRuleWriteOf(move.view.projections.query.payload, move.entityId, transitionId)
        : null;
    const post = async (client, transition, kind) => {
        try {
            await postRuleStep(client, move.view.release.releaseId, move.entityId, transition, move.recordId, kind);
        }
        catch (error) {
            throw error instanceof PostingRuleRefusal
                ? postingRefused(move, error.reason, error.message)
                : error;
        }
    };
    return {
        async totals(parts) {
            next('write', 'totals');
            const lines = await parts.lines();
            // UNIVERSAL-CALCULATIONS-2 fix round 3 (1a): a header write that
            // re-derived its lines re-reads its own totals over them as now left.
            const own = lines.length ? await parts.own() : [];
            if (own.length)
                await parts.ownWritten?.();
            // Ruling 3: a line write refreshes its header's stored formulas.
            const header = await parts.header();
            await parts.kept?.();
            return {
                withChanges: (prepared) => lines.length || own.length || header.length
                    ? {
                        ...prepared,
                        changes: [
                            ...mergeFieldChanges(prepared.changes, own),
                            ...header,
                            ...lines,
                        ],
                    }
                    : prepared,
            };
        },
        async engines(client, steps) {
            next('totals', 'engines');
            if (write)
                await post(client, transitionId, write);
            // MADE-PLAN-1: a record that is opened keeps what it was planned to cost.
            if (definition.effect.kind === 'transitionStateEffect' &&
                move.companyOwned &&
                !move.verifying)
                await keepCostPlan(client, move, definition.effect.toStateId);
            // LINKED-STEP S1 (A3): the write, its occurrence, its posting, then the
            // steps, all in this transaction.
            return steps ? steps() : null;
        },
        counting(run) {
            if (done !== 'engines')
                throw new Error(`what follows a move ran out of order: counting after ${done}`);
            if (!definition.progress)
                return {};
            return {
                afterReceipt: (connection) => run(connection, async () => {
                    // Third review R1: a write deferred until after the receipt meets
                    // the kernel's held-entry check again, on the row as written.
                    if (write)
                        await post(connection, null, 'edit');
                }),
            };
        },
    };
}
