"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withOwnLines = exports.ownLinesChange = exports.HELPER = exports.withFollowing = exports.secondWay = exports.itemLaterChange = exports.eitherWay = exports.SALE_BILL = exports.REPAIR_BILL = exports.ALL = exports.followChange = exports.TRADES = exports.SALE = void 0;
exports.withoutFollowing = withoutFollowing;
const index_js_1 = require("../../packages/customization/src/index.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/**
 * LINES-FOLLOW-1: two trades whose lines hold and take stock: repair jobs and
 * sales from the shelf. Both hold when they are opened and stay editable then.
 */
exports.SALE = 'custom_counter_sales';
exports.TRADES = [part_for_record_designs_js_1.JOB, exports.SALE];
const followChange = (record, linesFollow) => ({
    kind: 'extendLifecycle',
    entity: (0, part_for_record_designs_js_1.entity)(record),
    states: [],
    transitions: [],
    stock: { lines: (0, part_for_record_designs_js_1.relation)(`${record}_lines_parent`), linesFollow },
});
exports.followChange = followChange;
exports.ALL = { held: true, putBack: true, help: true };
/** What each line costs the customer: a repair is billed as its lines say, a
 * sale by what was taken. */
exports.REPAIR_BILL = 'custom_repair_bill';
exports.SALE_BILL = 'custom_sale_bill';
const priced = (label, prefix, taken) => ({
    columns: [
        { label: 'Price', format: 'money' },
        { label: 'Charge', format: 'money' },
    ],
    invoice: {
        label,
        amountLabel: 'Charge',
        ...(taken && { priceLabel: 'Price' }),
        prefix,
    },
});
const holdsWhenOpened = {
    kind: 'extendLifecycle',
    states: [],
    transitions: [],
    stock: {
        moves: [
            { action: 'Open', does: 'holds' },
            { action: 'Close', does: 'releases' },
            { action: 'Cancel', does: 'releases' },
        ],
    },
};
/** Taken in every stage, and no stage in which a record always holds: “Start”
 * leaves the stock alone, “Open” holds it, and both lead to Open. */
const eitherWay = (record) => ({
    kind: 'extendLifecycle',
    entity: (0, part_for_record_designs_js_1.entity)(record),
    states: [{ label: 'Planned' }],
    transitions: [
        { label: 'Plan', from: 'Draft', to: 'Planned' },
        { label: 'Start', from: 'Planned', to: 'Open' },
        { label: 'Let the parts go', from: 'Open', to: 'Planned' },
    ],
    stock: {
        lines: (0, part_for_record_designs_js_1.relation)(`${record}_lines_parent`),
        moves: [
            { action: 'Plan', does: 'leaves' },
            { action: 'Start', does: 'leaves' },
            { action: 'Let the parts go', does: 'releases' },
        ],
    },
    editableIn: ['Open', 'Planned'],
});
exports.eitherWay = eitherWay;
/** Before anything is chosen: the hold stands in the way, as today.
 * `neverSure`: no stage tells whether a record holds (`eitherWay`). */
function withoutFollowing({ ordered = false, billed = false, neverSure = false, } = {}) {
    const jobs = (0, part_for_record_designs_js_1.withoutOrderingFor)(!neverSure, undefined, billed ? priced('Repair bill', 'RB', false) : {});
    const sales = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(jobs, (0, index_js_1.draftLinkedDocument)(jobs, (0, part_for_record_designs_js_1.entity)('location'), 'Counter sales', 'exactDecimal', {
        linesLabel: 'Goods',
        valueLabel: 'Needed',
        headerReference: { label: 'Customer', target: (0, part_for_record_designs_js_1.entity)('party') },
        reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
        ...(billed && priced('Sale bill', 'SB', true)),
    })), {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(exports.SALE),
        states: [],
        transitions: [],
        stock: {
            lines: (0, part_for_record_designs_js_1.relation)(`${exports.SALE}_lines_parent`),
            moves: [
                { action: 'Open', does: 'holds' },
                { action: 'Close', does: 'releases' },
                { action: 'Cancel', does: 'releases' },
            ],
            ...(!neverSure && { takeIn: ['Open'] }),
        },
    });
    const made = exports.TRADES.reduce((design, record) => {
        const parts = (0, index_js_1.draftRecordAdditions)(design, (0, part_for_record_designs_js_1.entity)(record), {
            partReturns: true,
        });
        strict_1.default.ok(parts, `part returns are not offered on ${record}`);
        return (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(design, parts), {
            kind: 'extendLifecycle',
            entity: (0, part_for_record_designs_js_1.entity)(record),
            states: [],
            transitions: [],
            editableIn: ['Open'],
        });
    }, neverSure
        ? (0, part_for_record_designs_js_1.changed)(sales, {
            ...holdsWhenOpened,
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            stock: {
                ...holdsWhenOpened.stock,
                lines: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`),
            },
        })
        : sales);
    return ordered ? (0, part_for_record_designs_js_1.changed)(made, (0, part_for_record_designs_js_1.orderingChange)(made)) : made;
}
const itemLaterChange = (record) => ({
    kind: 'extendLifecycle',
    entity: (0, part_for_record_designs_js_1.entity)(record),
    states: [],
    transitions: [],
    stock: { lines: (0, part_for_record_designs_js_1.relation)(`${record}_lines_parent`), itemLater: true },
});
exports.itemLaterChange = itemLaterChange;
/** A stage for planning, reached from the start with nothing held and from Open
 * with the hold still on: whether such a record holds is told by its own hold
 * and not by its stage. */
const secondWay = (record) => ({
    kind: 'extendLifecycle',
    entity: (0, part_for_record_designs_js_1.entity)(record),
    states: [{ label: 'Planned' }],
    transitions: [
        { label: 'Plan', from: 'Draft', to: 'Planned' },
        { label: 'Back to plan', from: 'Open', to: 'Planned' },
        { label: 'Start', from: 'Planned', to: 'Open' },
    ],
    stock: {
        lines: (0, part_for_record_designs_js_1.relation)(`${record}_lines_parent`),
        moves: [
            { action: 'Plan', does: 'leaves' },
            { action: 'Back to plan', does: 'leaves' },
            { action: 'Start', does: 'holds' },
        ],
    },
    editableIn: ['Open', 'Planned'],
});
exports.secondWay = secondWay;
const withFollowing = ({ itemLater = false, twoWays = [], ...more } = {}) => exports.TRADES.reduce((design, record) => {
    const follows = (0, part_for_record_designs_js_1.changed)(design, (0, exports.followChange)(record, exports.ALL));
    const ways = more.neverSure ? (0, part_for_record_designs_js_1.changed)(follows, (0, exports.eitherWay)(record)) : follows;
    const later = itemLater ? (0, part_for_record_designs_js_1.changed)(ways, (0, exports.itemLaterChange)(record)) : ways;
    return twoWays.includes(record) ? (0, part_for_record_designs_js_1.changed)(later, (0, exports.secondWay)(record)) : later;
}, withoutFollowing(more));
exports.withFollowing = withFollowing;
/** The key of the role that is held to the lines it made (LINES-FOLLOW-1). */
exports.HELPER = 'helper';
const ownLinesChange = (record) => ({
    kind: 'narrowPermission',
    target: { kind: 'operation', id: `${part_for_record_designs_js_1.ns}operation.${record}_lines_update` },
    roleKey: exports.HELPER,
    own: true,
});
exports.ownLinesChange = ownLinesChange;
const withOwnLines = (design) => exports.TRADES.reduce((made, record) => (0, part_for_record_designs_js_1.changed)(made, (0, exports.ownLinesChange)(record)), design);
exports.withOwnLines = withOwnLines;
