"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SHOP-STOCK-1, without a database: the words of stock typed in too late, one
 * lot shared by several lines, and what the source of what is to be taken
 * says of what it does not know.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const daily_stock_js_1 = require("../../apps/web/src/daily-stock.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const stock_numbers_js_1 = require("../../apps/web/src/stock-numbers.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const to_take_source_js_1 = require("../../packages/postgres-provider/src/to-take-source.js");
const stock_sources_js_1 = require("../../packages/canonical-model/src/stock-sources.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const late = (days, more = {}) => new inventory_posting_error_js_1.InventoryPostingError('INVENTORY_BACKDATE_LIMIT_EXCEEDED', `effective period 2027-02-20 exceeds the ${days} day backdate window`, { effectivePeriod: '2027-02-20', recordedPeriod: '2027-03-03', ...more });
(0, node_test_1.default)('SHOP-STOCK-1 late: the page and the assistant say the last day possible and the way out', () => {
    // Seven days before 3 March 2027 is 24 February.
    const sentence = 'Stock can be entered at most 7 days late, and this is for 2027-02-20. The last day possible today is 2027-02-24. Nothing was changed. Date it 2027-02-24 or later and write the real day in its note. If only the quantity on hand has to be right, enter a stock count today.';
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(late('7')), sentence);
    strict_1.default.equal((0, refusal_sentences_js_1.personFacingRefusal)(late('7'))?.sentence, sentence);
    strict_1.default.match((0, plain_refusals_js_1.plainRefusalSentence)(late('1')) ?? '', /at most 1 day late/u);
    strict_1.default.match((0, plain_refusals_js_1.plainRefusalSentence)(late('0')) ?? '', /does not take stock entries for an earlier day.*Date it today \(2027-03-03\)/u);
    // A closed time has words of its own (LOST-UNIT-2); another refusal has none.
    strict_1.default.match((0, plain_refusals_js_1.plainRefusalSentence)(new inventory_posting_error_js_1.InventoryPostingError('INVENTORY_PERIOD_CLOSED', 'closed', {})) ?? '', /^Stock is closed for that day, .* Nothing was changed\./u);
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(new inventory_posting_error_js_1.InventoryPostingError('INVENTORY_ITEM_INACTIVE', 'inactive', {})), null);
});
(0, node_test_1.default)('SHOP-STOCK-1 late: a closed day is never named, and a slip is not told to change its date', () => {
    const closed = (0, plain_refusals_js_1.plainRefusalSentence)(late('7', { openFrom: '2027-03-01' }));
    strict_1.default.match(closed, /The last day possible today is 2027-03-01, because/u);
    strict_1.default.doesNotMatch(closed, /2027-02-24/u);
    strict_1.default.match((0, plain_refusals_js_1.plainRefusalSentence)(late('7', { openFrom: '2027-03-04' })), /closed for every day that is possible today.*Reopen the period first/u);
    const slip = (0, plain_refusals_js_1.plainRefusalSentence)(late('7', { prepared: 'slip' }));
    strict_1.default.match(slip, /prepared on 2027-02-20.*Discard it and prepare it again today/u);
    strict_1.default.doesNotMatch(slip, /Date it/u);
});
(0, node_test_1.default)('SHOP-STOCK-1 lots: 5 of X and 8 of Y for lines of 4 and 3 are X 4, then X 1 and Y 2', () => {
    const here = (shelf) => ({
        shelf,
        total: 2,
        rows: [
            { number: 'X', free: '5', expires: '2027-01-31', expired: false },
            { number: 'Y', free: '8.000', expires: '2027-03-31', expired: false },
        ],
    });
    const lots = new stock_numbers_js_1.SharedLots();
    strict_1.default.deepEqual(lots.first(here('a'), '4'), [
        { number: 'X', quantity: '4' },
    ]);
    strict_1.default.deepEqual(lots.first(here('a'), '3'), [
        { number: 'X', quantity: '1' },
        { number: 'Y', quantity: '2' },
    ]);
    // Another place has its own.
    strict_1.default.deepEqual(lots.first(here('b'), '3'), [
        { number: 'X', quantity: '3' },
    ]);
    const typed = new stock_numbers_js_1.SharedLots();
    strict_1.default.equal(typed.take([{ number: 'X', quantity: '4' }], here('a')), null);
    strict_1.default.equal(typed.take([{ number: 'x', quantity: '3' }], here('a')), 'Only 5 of x can be taken here, and the lines above take all but 1 of it.');
});
(0, node_test_1.default)('SHOP-STOCK-1 to take: it says nothing is short, or to take, only when it knows', () => {
    const line = (more = {}) => ({
        record: { entityId: 'job', recordId: 'j1', name: 'Job 1', day: null },
        take: '2',
        gets: '2',
        lots: [],
        choose: null,
        inUnit: null,
        notYet: false,
        ...more,
    });
    const item = (short, lines = [line()]) => ({
        what: 'Bolt',
        unit: 'EA',
        needed: '2',
        there: short === null ? null : '2',
        short,
        lines,
    });
    const sheet = (more = {}) => ({
        made: { day: '2027-01-04', time: '07:15', zone: 'America/Edmonton' },
        groups: [],
        records: [],
        noDay: 0,
        earlier: 0,
        notAsked: 0,
        unitsUnread: [],
        ...more,
    });
    const group = (...items) => ({
        groups: [{ placeId: 'p', place: 'Shelf', items, units: [] }],
    });
    const said = (more) => (0, to_take_source_js_1.toTakeSaid)(sheet(more)).join(' ');
    strict_1.default.match(said(group(item('0'))), /Nothing is short\./u);
    const unknown = said(group(item('0'), item(null)));
    strict_1.default.doesNotMatch(unknown, /Nothing is short/u);
    strict_1.default.match(unknown, /Of 1 item it is not known whether anything is short/u);
    strict_1.default.match(said({}), /Nothing is to be taken\./u);
    strict_1.default.match(said({ ...group(item('0')), unitsUnread: ['Job 2'] }), /What Job 2 booked could not be read here/u);
    strict_1.default.doesNotMatch(said({ unitsUnread: ['Job 2'] }), /Nothing is to be taken/u);
    // A line whose share nobody knows has no figure for it, never 0.
    const rows = (0, to_take_source_js_1.toTakeRows)(sheet(group(item(null, [line({ gets: null, inUnit: 'EA' })]), item('1', [line({ gets: '1', choose: 'lot' })])))).map(({ values }) => [stock_sources_js_1.STOCK_COLUMNS.needed, stock_sources_js_1.STOCK_COLUMNS.gets, stock_sources_js_1.STOCK_COLUMNS.short, stock_sources_js_1.STOCK_COLUMNS.which].map((id) => values[id]));
    strict_1.default.deepEqual(rows, [
        ['2', null, null, 'change the line to EA before it is taken'],
        ['2', '1', '1', 'choose the lot'],
    ]);
});
(0, node_test_1.default)('SHOP-STOCK-1 menu: a page is named only where it leads somewhere', () => {
    const shown = { lotExpiry: true, pickList: true, owner: false, added: [] };
    strict_1.default.equal((0, daily_stock_js_1.leadsToExpiry)(shown), false);
    strict_1.default.equal((0, daily_stock_js_1.leadsToExpiry)({ ...shown, owner: true }), true);
    const added = [{ company: 'b', part: 'lotExpiry', item: 'i' }];
    strict_1.default.equal((0, daily_stock_js_1.leadsToExpiry)({ ...shown, added }), true);
    strict_1.default.equal((0, daily_stock_js_1.leadsToExpiry)({ ...shown, added, lotExpiry: false }), false);
    // Which records take from stock: for the owner alone.
    strict_1.default.equal((0, daily_stock_js_1.pickChoiceFor)(shown), null);
    strict_1.default.equal((0, daily_stock_js_1.pickChoiceFor)({ ...shown, owner: true }), '/?pickList=');
    strict_1.default.equal((0, daily_stock_js_1.pickChoiceFor)({ ...shown, owner: true, pickList: false }), null);
});
