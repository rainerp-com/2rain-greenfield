"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EXCHANGE-ASKS-1 without a database: what the form lists, what is stored, the
 * words the owner and the approver read, and what is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const exchange_asks_js_1 = require("../../packages/canonical-model/src/exchange-asks.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const exchange_asks_steps_js_1 = require("../helpers/exchange-asks-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const base = (0, three_in_one_setup_js_1.composeSteps)(exchange_asks_steps_js_1.PLAIN_STEPS).authored;
const over = (...more) => (0, three_in_one_setup_js_1.composeSteps)([...exchange_asks_steps_js_1.PLAIN_STEPS, ...more]).authored;
const swapOf = (authored) => authored.operations.find((op) => op.operationId === (0, booking_slot_exchange_js_1.slotExchangeIds)(exchange_asks_steps_js_1.SLOT).operationId);
const choose = (asks, authored = base) => (0, booking_slot_exchange_js_1.draftSlotExchange)((0, exchange_asks_steps_js_1.targetsOf)(authored), {
    action: 'allowExchange',
    slotId: exchange_asks_steps_js_1.SLOT,
    ...asks,
});
(0, node_test_1.default)('off until chosen: an exchange that asks nothing keeps its bytes', () => {
    const plain = over((0, exchange_asks_steps_js_1.exchangeStep)());
    strict_1.default.equal((0, exchange_asks_js_1.exchangeAsksOf)(swapOf(plain)), null);
    strict_1.default.ok(!(0, exchange_asks_js_1.declaresExchangeAsks)(plain));
    strict_1.default.ok(!JSON.stringify(choose({})).includes('"asks"'));
    const inputs = JSON.stringify(plain.surfaces);
    strict_1.default.match(inputs, /"label":"Note"/u);
});
(0, node_test_1.default)('the form lists the links that tell a kind, and the types that link to both', () => {
    const [target] = (0, exchange_asks_steps_js_1.targetsOf)(base);
    strict_1.default.ok(target.sameLinks.some(({ label }) => label === 'Size'));
    const swap = target.records.find(({ id }) => id === (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.SWAP));
    strict_1.default.deepEqual(swap.bookedLinks.map(({ label }) => label).sort(), [
        'Brought',
        'Fetched',
    ]);
    strict_1.default.deepEqual(swap.days.map(({ label }) => label), ['Day']);
    strict_1.default.ok(swap.texts.some(({ label }) => label === 'Why'));
    strict_1.default.deepEqual(swap.undos.map(({ label }) => label), ['Take back']);
    // A trip links to no pump, so no exchange is written down as one.
    strict_1.default.ok(!target.records.some(({ id }) => id === (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.TRIP)));
});
(0, node_test_1.default)('chosen, it is stored on the step, said in words, and an older runtime refuses it', () => {
    const asked = over((0, exchange_asks_steps_js_1.exchangeStep)(exchange_asks_steps_js_1.ASKS));
    strict_1.default.deepEqual((0, exchange_asks_js_1.exchangeAsksOf)(swapOf(asked)), {
        sameRelationId: (0, proof_names_js_1.relation)(`${exchange_asks_steps_js_1.PUMP}_size`),
        reason: true,
        record: {
            entityId: (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.SWAP),
            ownerRelationId: exchange_asks_steps_js_1.writeDown.link,
            backRelationId: exchange_asks_steps_js_1.writeDown.cameBack,
            outRelationId: exchange_asks_steps_js_1.writeDown.wentOut,
            header: exchange_asks_steps_js_1.writeDown.copies,
            dayFieldId: exchange_asks_steps_js_1.writeDown.day,
            reasonFieldId: exchange_asks_steps_js_1.writeDown.reason,
            undoOperationId: exchange_asks_steps_js_1.writeDown.undo,
        },
    });
    const [target] = (0, exchange_asks_steps_js_1.targetsOf)(asked);
    const words = target.asked.join(' ');
    strict_1.default.match(words, /Only one with the same Size can take its place/u);
    strict_1.default.match(words, /A reason must be typed/u);
    strict_1.default.match(words, /written down as one Swap record/u);
    strict_1.default.match(words, /“Take back” can be pressed, it is pressed/u);
    strict_1.default.doesNotMatch(words, /relation\.|custom_/u);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, three_in_one_setup_js_1.normalized)(asked)).includes(exchange_asks_js_1.EXCHANGE_ASKS_OPERATION_READER));
    // The reason is a required input of the button.
    strict_1.default.match(JSON.stringify(asked.surfaces), /"label":"Reason","orderKey":2,"type":"text"[^}]*"required":true|"label":"Reason","required":true/u);
});
(0, node_test_1.default)('allowed already: other choices replace the ones before, the same are refused, none takes them off', () => {
    const asked = over((0, exchange_asks_steps_js_1.exchangeStep)(exchange_asks_steps_js_1.ASKS));
    strict_1.default.throws(() => choose(exchange_asks_steps_js_1.ASKS, asked), /asks exactly this/u);
    const less = over((0, exchange_asks_steps_js_1.exchangeStep)(exchange_asks_steps_js_1.ASKS), (0, exchange_asks_steps_js_1.exchangeStep)({ askReason: true }));
    strict_1.default.deepEqual((0, exchange_asks_js_1.exchangeAsksOf)(swapOf(less)), { reason: true });
    const none = over((0, exchange_asks_steps_js_1.exchangeStep)(exchange_asks_steps_js_1.ASKS), (0, exchange_asks_steps_js_1.exchangeStep)());
    strict_1.default.equal((0, exchange_asks_js_1.exchangeAsksOf)(swapOf(none)), null);
    strict_1.default.equal(JSON.stringify(none.permissions), JSON.stringify(over((0, exchange_asks_steps_js_1.exchangeStep)()).permissions), 'the right stays the same');
});
(0, node_test_1.default)('refused in words: not listed, nothing to fill what is required, two values', () => {
    const down = (change) => () => choose({ writeDown: { ...exchange_asks_steps_js_1.writeDown, ...change } });
    strict_1.default.throws(() => choose({ sameLink: (0, proof_names_js_1.relation)(`${exchange_asks_steps_js_1.HIRE}_customer`) }), /Choose a listed link/u);
    strict_1.default.throws(down({ record: (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.TRIP) }), /listed record type/u);
    strict_1.default.throws(down({ copies: [] }), /Choose what is copied into Name/u);
    strict_1.default.throws(down({ undo: `${exchange_asks_steps_js_1.SWAP}` }), /calls the Swap off/u);
    strict_1.default.throws(down({ day: (0, proof_names_js_1.field)(`${exchange_asks_steps_js_1.SWAP}_why`) }), /listed date/u);
    const twice = over((0, exchange_asks_steps_js_1.exchangeStep)({
        writeDown: { ...exchange_asks_steps_js_1.writeDown, wentOut: exchange_asks_steps_js_1.writeDown.cameBack },
    }));
    strict_1.default.match((0, exchange_asks_js_1.exchangesAskProblem)((0, three_in_one_setup_js_1.normalized)(twice)).rule, /two values for one field/u);
});
(0, node_test_1.default)('the compiler holds the same rule against a design nobody drafted', () => {
    const asked = over((0, exchange_asks_steps_js_1.exchangeStep)(exchange_asks_steps_js_1.ASKS));
    const forged = structuredClone(asked);
    const start = forged.operations.find((op) => String(op.operationId).endsWith('_pump_start'));
    start.booking.asks = { reason: true };
    strict_1.default.equal((0, exchange_asks_js_1.exchangesAskProblem)((0, three_in_one_setup_js_1.normalized)(asked)), null);
    strict_1.default.match((0, exchange_asks_js_1.exchangesAskProblem)((0, three_in_one_setup_js_1.normalized)(forged)).rule, /^Only the exchange of a booked record/u);
});
