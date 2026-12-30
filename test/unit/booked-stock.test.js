"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** BOOKED-STOCK-1: the words a person reads about stock a booking holds. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booked_stock_js_1 = require("../../apps/web/src/booked-stock.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const stock_numbers_js_1 = require("../../apps/web/src/stock-numbers.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const booked_stock_js_2 = require("../../packages/canonical-model/src/booked-stock.js");
const reserved_unit_refusal_js_1 = require("../../packages/postgres-provider/src/reserved-unit-refusal.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
(0, node_test_1.default)('the refusals of booked stock reach the page as whole sentences', () => {
    const said = (message, detail) => (0, plain_refusals_js_1.plainRefusalSentence)((0, inventory_posting_service_js_1.translateInventoryPostingError)({ code: 'P0001', message, detail }));
    strict_1.default.equal(said('stock.heldByBooking', '{"booked":"1","freeAfter":"-1"}'), 'This stock is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. Return it or cancel its booking first, then try again.');
    strict_1.default.equal(said('stock.heldByBookingAndOrders'), 'What would be left of this stock is booked or reserved for an order, so this much is not free to take. Nothing was moved. Take less, or release a reservation or cancel a booking first, then try again.');
    strict_1.default.equal(said('stock.bookingChanging'), 'A booking of a unit of this item is being changed right now. Nothing was moved. Try again.');
});
(0, node_test_1.default)('free to take is on hand less booked less reserved, never below nothing', () => {
    strict_1.default.equal((0, booked_stock_js_2.freeToTake)(5n, 1n, 0n), 4n);
    strict_1.default.equal((0, booked_stock_js_2.freeToTake)(5n, 1n, 4n), 0n);
    strict_1.default.equal((0, booked_stock_js_2.freeToTake)(1n, 1n, 1n), 0n);
});
(0, node_test_1.default)('Hand over and Return name the orders in the way, and never one the person may not see', () => {
    const none = { names: [], more: 0, unnamed: true };
    strict_1.default.equal((0, reserved_unit_refusal_js_1.reservedUnitSentence)('out', none), 'This unit cannot be handed over yet: its stock there is reserved for an order you may not see. Nothing was moved. Release that reservation first, then try again.');
    strict_1.default.match((0, reserved_unit_refusal_js_1.reservedUnitSentence)('back', {
        names: ['sales order SO-1', 'sales order SO-2'],
        more: 2,
        unnamed: true,
    }), /cannot be returned yet: .* reserved for sales order SO-1, sales order SO-2, 2 more and an order you may not see\./u);
});
(0, node_test_1.default)('nothing booked shows nothing; a read that is not theirs says so and shows no figure', () => {
    strict_1.default.equal((0, component_registry_js_1.renderBookedStock)(undefined), '');
    const ready = {
        status: 'ready',
        rows: [],
        morePlaces: 0,
        uncounted: { count: 0, names: [] },
    };
    strict_1.default.equal((0, component_registry_js_1.renderBookedStock)(ready), '');
    const withheld = (0, component_registry_js_1.renderBookedStock)({ status: 'withheld' });
    strict_1.default.match(withheld, /is not shown to you\./u);
    strict_1.default.doesNotMatch(withheld, /\d<|<table/u);
    // A read that failed is not a right the person lacks.
    const failed = (0, component_registry_js_1.renderBookedStock)({ status: 'failed' });
    strict_1.default.match(failed, /could not be worked out here\./u);
    strict_1.default.doesNotMatch(failed, /not shown to you|<table/u);
    const row = {
        item: '<b>Kit</b>',
        place: 'Yard',
        onHand: '5',
        booked: '1',
        reserved: '3',
        free: '1',
        units: [{ name: 'One', out: true }],
        moreUnits: 0,
    };
    const shown = (0, component_registry_js_1.renderBookedStock)({ ...ready, rows: [row] });
    strict_1.default.match(shown, /&lt;b&gt;Kit/u);
    strict_1.default.match(shown, /<td>5<\/td><td>1<\/td><td>3<\/td><td>1<\/td><td>One \(out\)<\/td>/u);
    strict_1.default.doesNotMatch(shown, /not counted|not in this table/u);
    // Without the right to read reservations, no figure is called free.
    strict_1.default.match((0, component_registry_js_1.renderBookedStock)({
        ...ready,
        rows: [{ ...row, reserved: null, free: null, moreUnits: 4 }],
        morePlaces: 2,
    }), /<td>1<\/td><td>Not shown to you<\/td><td>Not shown to you<\/td><td>One \(out\), 4 more<\/td>.*2 more places hold booked stock and are not in this table\./u);
});
(0, node_test_1.default)('booked units no figure can count are named beside the table, or alone', () => {
    const ready = { status: 'ready', rows: [], morePlaces: 0 };
    const one = (0, component_registry_js_1.renderBookedStock)({
        ...ready,
        uncounted: { count: 1, names: ['Old saw'] },
    });
    strict_1.default.match(one, /1 booked unit has no item or place and is not counted: Old saw\./u);
    strict_1.default.doesNotMatch(one, /<table/u);
    strict_1.default.match((0, component_registry_js_1.renderBookedStock)({ ...ready, uncounted: { count: 3, names: ['A', 'B'] } }), /3 booked units have no item or place and are not counted: A, B, 1 more\./u);
});
(0, node_test_1.default)('only the two stock Lists carry the table', () => {
    strict_1.default.ok((0, booked_stock_js_1.showsBookedStock)('northstar.app:query.item_stock_list'));
    strict_1.default.ok((0, booked_stock_js_1.showsBookedStock)('northstar.app:query.posted_stock_balance_list'));
    strict_1.default.ok(!(0, booked_stock_js_1.showsBookedStock)('northstar.app:query.item_list'));
    strict_1.default.ok(!(0, booked_stock_js_1.showsBookedStock)(undefined));
});
(0, node_test_1.default)('BOOKED-NUMBER-1: a booked number is refused by its own name, a list says one is missing, and a typed one says why', () => {
    const said = (detail) => (0, plain_refusals_js_1.plainRefusalSentence)((0, inventory_posting_service_js_1.translateInventoryPostingError)({
        code: 'P0001',
        message: 'stock.numberHeldByBooking',
        detail: JSON.stringify(detail),
    }));
    strict_1.default.equal(said({ trackingNumber: 'D-2', booked: '1', onHandAfter: '0' }), 'Number D-2 is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. Take another number, or less of a lot, or return it or cancel its booking first, then try again.');
    strict_1.default.match(said({ trackingNumber: 'P-1', booked: '1', onHandAfter: '4' }) ?? '', /^Number P-1 .*, and an order reserves some of it, so this much is not free to take\. Nothing was moved\./u);
    strict_1.default.equal((0, stock_numbers_js_1.moreNumbers)({ rows: [{ number: 'D-1', free: '1' }], total: 1 }), null);
    strict_1.default.equal((0, stock_numbers_js_1.moreNumbers)({ rows: [{ number: 'D-1', free: '1' }], total: 3, booked: 2 }), '1 of the 3 numbers here are listed. Type any other one. 2 more are booked and not listed. Type one to see for what.');
    const here = {
        rows: [
            { number: 'D-2', free: '0', booked: 'is booked for Smith' },
            { number: 'P-1', free: '9', booked: 'is booked for Smith' },
            { number: 'D-3', free: '0' },
        ],
        total: 1,
    };
    strict_1.default.equal((0, stock_numbers_js_1.notFree)([{ number: 'd-2', quantity: '1' }], here), 'Number d-2 is booked for Smith, so it cannot be taken here.');
    strict_1.default.equal((0, stock_numbers_js_1.notFree)([{ number: 'P-1', quantity: '10' }], here), 'Only 9 of P-1 can be taken here. Some of it is booked for Smith.');
    strict_1.default.equal((0, stock_numbers_js_1.notFree)([{ number: 'D-3', quantity: '1' }], here), 'Number D-3 is here, but it is kept for something else.');
});
(0, node_test_1.default)('BOOKED-NUMBER-1: where bookings could not be read, every kind of list says so and stays a list', () => {
    const here = { rows: [{ number: 'D-1', free: '1' }], total: 1 };
    const unread = { ...here, bookingsUnknown: true };
    strict_1.default.equal((0, stock_numbers_js_1.bookingsNote)(here), null);
    const row = { key: 'k', label: 'Numbers', value: '', attributes: '' };
    for (const mode of ['unit', 'batch']) {
        const listed = (onHand) => (0, surface_composition_js_1.renderNumbers)({ ...row, mode, onHand });
        strict_1.default.doesNotMatch(listed(here), /unchecked/u);
        strict_1.default.match(listed(unread), /k~D-1.*Bookings could not be checked here/su);
        strict_1.default.match(listed({ ...unread, rows: [], total: 0 }), /No number is free here.*Bookings could not be checked here/su);
    }
    strict_1.default.doesNotMatch((0, surface_composition_js_1.renderOneNumber)('k', here, '', ''), /unchecked/u);
    // Few numbers stay a choice; many stay a search box.
    strict_1.default.match((0, surface_composition_js_1.renderOneNumber)('k', unread, '', ''), /^<select.*D-1.*Bookings could not be checked here/su);
    strict_1.default.match((0, surface_composition_js_1.renderOneNumber)('k', { ...unread, total: 9 }, '', ''), /^<input.*D-1.*Bookings could not be checked here/su);
});
