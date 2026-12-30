import { ZERO, compare, decimal, minus, over, plus, roundHalfUp, sign, times, fromMinor, } from '../../../../canonical-model/src/costing/rational.js';
/** The WIP pool lock, scoped by tenant and environment (review finding 9). */
export const wipLockKey = (tenant, environment, company, record) => JSON.stringify(['wip-pool', tenant, environment, company, record]);
/** Every WIP refusal is this typed error (review finding 2). */
export class WipRefused extends Error {
    code;
    detail;
    constructor(code, detail) {
        super(`${code}: ${detail}`);
        this.code = code;
        this.detail = detail;
        this.name = 'WipRefused';
    }
}
export function openWipPool(company, record, plannedQuantity) {
    let planned;
    try {
        planned = decimal(plannedQuantity);
    }
    catch {
        throw new WipRefused('WIP_QUANTITY_INVALID', 'Not a decimal quantity.');
    }
    if (sign(planned) <= 0)
        throw new WipRefused('WIP_QUANTITY_INVALID', 'WIP_PLANNED_QUANTITY_INVALID: the plan must be positive.');
    return { company, record, planned, facts: [] };
}
/** The pool's state from its facts alone. */
export function wipState(pool) {
    const balances = new Map();
    let completed = ZERO;
    let closed = false;
    const incomplete = new Set();
    for (const fact of pool.facts) {
        if (fact.currency !== null)
            balances.set(fact.currency, (balances.get(fact.currency) ?? 0n) + fact.minorDelta);
        completed = plus(completed, fact.completedQuantity);
        if (fact.kind === 'close')
            closed = true;
        if (fact.kind === 'inflow' && !fact.complete)
            incomplete.add(fact.id);
        if (fact.kind === 'mirror' && fact.mirrorOf)
            incomplete.delete(fact.mirrorOf);
    }
    return { balances, completed, closed, incomplete: incomplete.size > 0 };
}
export function applyWipStep(pool, step, context) {
    try {
        return { ok: true, ...wipStep(pool, step, context) };
    }
    catch (error) {
        if (error instanceof WipRefused)
            return {
                ok: false,
                refusal: { code: error.code, message: error.detail },
            };
        throw error;
    }
}
function wipStep(pool, step, context) {
    if (!context.locks.has(wipLockKey(context.tenant, context.environment, pool.company, pool.record)))
        throw new WipRefused('WIP_POOL_NOT_LOCKED', 'The caller does not hold the WIP pool lock.');
    if (pool.facts.some((fact) => fact.id === step.id))
        throw new WipRefused('WIP_STEP_REPLAYED', 'This step already has a WIP fact.');
    const state = wipState(pool);
    if (state.closed)
        throw new WipRefused('WIP_RECORD_CLOSED', 'The production record is closed.');
    const done = (facts, extra = {}) => {
        const next = { ...pool, facts: [...pool.facts, ...facts] };
        for (const balance of wipState(next).balances.values())
            if (balance < 0n)
                throw new WipRefused('WIP_NEGATIVE', 'Work in progress cannot go below zero.');
        const moved = facts.some((fact) => fact.minorDelta !== 0n);
        return {
            pool: next,
            facts,
            outcome: moved ? 'posted' : 'zeroValue',
            hold: null,
            finished: extra.finished ?? null,
            variance: extra.variance ?? null,
        };
    };
    const held = (hold) => ({
        pool,
        facts: [],
        outcome: 'held',
        hold,
        finished: null,
        variance: null,
    });
    const live = [...state.balances].filter(([, minor]) => minor !== 0n);
    // A completion or close never values an incomplete or mixed-currency pool.
    const hold = state.incomplete
        ? 'coverage'
        : live.length > 1
            ? 'mixedCurrencies'
            : null;
    switch (step.kind) {
        case 'inflow': {
            if (step.minor < 0n)
                throw new WipRefused('WIP_NEGATIVE', 'A WIP inflow cannot be negative.');
            if (!/^[A-Z]{3}$/u.test(step.currency))
                throw new WipRefused('WIP_CURRENCY_INVALID', 'A WIP inflow needs an ISO 4217 currency.');
            return done([
                {
                    id: step.id,
                    kind: 'inflow',
                    mirrorOf: null,
                    currency: step.currency,
                    minorDelta: step.minor,
                    completedQuantity: ZERO,
                    complete: step.complete,
                },
            ]);
        }
        case 'mirror': {
            const original = pool.facts.find((fact) => fact.id === step.original);
            if (!original || original.kind !== 'inflow')
                throw new WipRefused('WIP_MIRROR_UNKNOWN', 'Only a stored WIP inflow can be mirrored.');
            if (pool.facts.some((fact) => fact.mirrorOf === step.original))
                throw new WipRefused('WIP_MIRROR_REPEATED', 'The inflow was already mirrored.');
            return done([
                {
                    id: step.id,
                    kind: 'mirror',
                    mirrorOf: original.id,
                    currency: original.currency,
                    minorDelta: -original.minorDelta,
                    completedQuantity: ZERO,
                    complete: original.complete,
                },
            ]);
        }
        case 'completion': {
            let q;
            try {
                q = decimal(step.quantity);
            }
            catch {
                throw new WipRefused('WIP_QUANTITY_INVALID', 'Not a decimal quantity.');
            }
            if (sign(q) <= 0)
                throw new WipRefused('WIP_QUANTITY_INVALID', 'Completion quantity must be positive.');
            if (hold)
                return held(hold);
            const [currency, balance] = live[0] ?? ['', 0n];
            if (balance === 0n)
                throw new WipRefused('WIP_COMPLETION_ZERO', 'Completion against zero work in progress.');
            const remaining = minus(pool.planned, state.completed);
            const last = compare(q, remaining) >= 0;
            const relief = last
                ? balance
                : roundHalfUp(times(fromMinor(balance), over(q, minus(pool.planned, state.completed))));
            return done([
                {
                    id: step.id,
                    kind: 'completion',
                    mirrorOf: null,
                    currency,
                    minorDelta: -relief,
                    completedQuantity: q,
                    complete: true,
                },
            ], { finished: { currency, minor: relief } });
        }
        case 'close': {
            if (hold)
                return held(hold);
            const [entry] = live;
            const currency = entry?.[0] ?? null;
            const residual = entry?.[1] ?? 0n;
            return done([
                {
                    id: step.id,
                    kind: 'close',
                    mirrorOf: null,
                    currency,
                    minorDelta: -residual,
                    completedQuantity: ZERO,
                    complete: true,
                },
            ], currency ? { variance: { currency, minor: residual } } : {});
        }
    }
}
