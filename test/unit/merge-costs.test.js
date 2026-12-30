"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MERGE-RECORDS-1: the cost a merged part's stock carries. What leaves the
 * duplicate and what enters the part that stays are opposites to the minor
 * unit, nothing is left behind, and an unknown value refuses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_stock_cost_js_1 = require("../../packages/postgres-provider/src/document-stock-cost.js");
const at = (minute) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
function book(receipts) {
    const costs = new Map();
    const history = receipts.map((r, i) => {
        const id = 'r' + String(i);
        costs.set(JSON.stringify([id, 'l']), {
            item: r.item,
            unit: 'EA',
            known: r.cost !== undefined,
            currency: r.cost === undefined ? null : (r.currency ?? 'CAD'),
            unitCost: r.cost ?? null,
        });
        return {
            id,
            item: r.item,
            unit: 'EA',
            quantity: r.quantity,
            effectiveAt: at(i),
            recordedAt: at(i),
            sourceType: 'goodsReceipt',
            sourceId: id,
            sourceLine: 'l',
            role: 'receipt',
            reversal: null,
        };
    });
    return {
        history,
        receipts: costs,
        charges: new Map(),
        invalidItems: new Map(),
        facts: new Map(),
        minorUnits: { CAD: 2, USD: 2 },
    };
}
const merge = (inputs, shares, booked = false) => {
    const lines = shares.flatMap((quantity, i) => [
        { id: `out${String(i)}`, item: 'old', quantity: '-' + quantity },
        { id: `in${String(i)}`, item: 'kept', quantity },
    ]);
    return (0, document_stock_cost_js_1.freezeMergeCosts)(inputs, lines.map((l) => ({
        ...l,
        unit: 'EA',
        effectiveAt: at(999),
        recordedAt: at(999),
        sourceType: 'documentStock',
        sourceId: 'm',
        sourceLine: l.id,
        role: 'adjustment',
        reversal: null,
    })), new Map(shares.map((_, i) => [`in${String(i)}`, `out${String(i)}`])), booked);
};
const refused = (code) => (error) => error.code === code;
(0, node_test_1.default)('what enters is the opposite of what left, and the whole book leaves', () => {
    for (let seed = 1; seed <= 200; seed++) {
        const cost = `${String(seed % 7)}.${String((seed * 7919) % 10_000).padStart(4, '0')}`;
        const parts = Array.from({ length: 1 + (seed % 4) }, (_, i) => String(1 + ((seed * (i + 3)) % 9)));
        const total = parts.reduce((sum, p) => sum + Number(p), 0);
        const inputs = book([
            { item: 'old', quantity: String(total), cost },
            { item: 'kept', quantity: '3', cost: '2' },
        ]);
        const costs = merge(inputs, parts);
        let left = 0n;
        for (const [i] of parts.entries()) {
            const out = costs[`out${String(i)}`].components[0];
            const entered = costs[`in${String(i)}`].components[0];
            strict_1.default.equal(BigInt(out.minorDelta), -BigInt(entered.minorDelta));
            left -= BigInt(out.minorDelta);
        }
        // The receipt's own cents: quantity times cost, rounded once, half up.
        const units = BigInt(total) * BigInt(cost.replace('.', ''));
        strict_1.default.equal(left, (units + 50n) / 100n, cost + ' x ' + String(total));
    }
});
(0, node_test_1.default)('two currencies move apart, and a company with stock in its books refuses them', () => {
    const inputs = () => book([
        { item: 'old', quantity: '4', cost: '3', currency: 'USD' },
        { item: 'kept', quantity: '4', cost: '5' },
    ]);
    strict_1.default.deepEqual(merge(inputs(), ['4']).in0.components.map((c) => [
        c.currency,
        c.minorDelta,
    ]), [['USD', '1200']]);
    strict_1.default.throws(() => merge(inputs(), ['4'], true), refused('INVENTORY_MERGE_CURRENCY'));
});
(0, node_test_1.default)('stock without a cost moves without one, but never in a company that books it', () => {
    const inputs = () => book([{ item: 'old', quantity: '4' }]);
    const costs = merge(inputs(), ['4']);
    strict_1.default.deepEqual([costs.in0.disposition, costs.in0.unvaluedQuantityDelta.n], ['unknown', '4']);
    strict_1.default.throws(() => merge(inputs(), ['4'], true), refused('INVENTORY_MERGE_COST_UNKNOWN'));
});
(0, node_test_1.default)('a part of the stock, or a part whose value is damaged, never merges', () => {
    strict_1.default.throws(() => merge(book([{ item: 'old', quantity: '4', cost: '3' }]), ['3']), refused('INVENTORY_MERGE_COST_UNKNOWN'));
    strict_1.default.throws(() => merge(book([
        { item: 'old', quantity: '4', cost: '3' },
        { item: 'kept', quantity: '-1' },
    ]), ['4']), refused('INVENTORY_MERGE_COST_UNKNOWN'));
});
