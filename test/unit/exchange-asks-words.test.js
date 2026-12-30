"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EXCHANGE-ASKS-1, words: the signature places of a record before its
 * hand-over, by the record's own button and by a step of another record; the
 * kinds of an exchange named only as far as the person may read them; and the
 * form of Customize, which posts what the assistant drafts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const exchange_asks_js_1 = require("../../apps/web/src/exchange-asks.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const exchange_asks_steps_js_1 = require("../helpers/exchange-asks-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const place = (name, more = {}) => ({
    type: 'signature',
    entityId: (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.HIRE),
    fieldId: `${proof_names_js_1.N}field.${name}`,
    label: name,
    ...more,
});
const viewWith = (fields) => ({
    projections: {
        documents: { payload: { fields } },
        surface: {
            payload: {
                surfaces: [
                    { surfaceRole: 'record', surfaceId: `${proof_names_js_1.N}surface.${exchange_asks_steps_js_1.HIRE}_detail` },
                ],
            },
        },
        operation: { payload: { operations: [] } },
    },
});
const outcome = (kind, outcomeId, voids) => ({
    kind,
    outcomeId,
    voids: voids ?? null,
});
const signed = (lines, fields) => {
    let asked = 0;
    return (0, exchange_asks_js_1.unsignedSentence)(viewWith(fields), {
        signatures: () => {
            asked += 1;
            return lines instanceof Error
                ? Promise.reject(lines)
                : Promise.resolve({ roots: [], lines });
        },
    }, [], { entityId: (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.HIRE), recordId: 'r', companyId: 'c' }).then((said) => ({ said, asked }));
};
(0, node_test_1.default)('a place that nobody signed is named: never asked for, declined, voided or still open', async () => {
    const one = [place('Customer')];
    const empty = '“Customer” is not signed. You can still confirm.';
    const line = (...outcomes) => [
        { fieldId: `${proof_names_js_1.N}field.Customer`, outcomes },
    ];
    strict_1.default.equal((await signed([], one)).said, empty);
    strict_1.default.equal((await signed(line(), one)).said, empty);
    strict_1.default.equal((await signed(line(outcome('declined', 'a')), one)).said, empty);
    strict_1.default.equal((await signed(line(outcome('signed', 'a'), outcome('voided', 'b', 'a')), one)).said, empty);
    strict_1.default.equal((await signed(line(outcome('signed', 'a')), one)).said, null);
    strict_1.default.equal((await signed(line(outcome('signed', 'a'), outcome('voided', 'b', 'a'), outcome('signed', 'c')), one)).said, null);
    strict_1.default.equal((await signed([], [place('A'), place('B')])).said, '“A” and “B” are not signed. You can still confirm.');
});
(0, node_test_1.default)('a paper this person may not open is never said to be unsigned', async () => {
    const kept = (fields) => (0, exchange_asks_js_1.unsignedSentence)(viewWith(fields), {
        signatures: () => Promise.resolve({
            roots: [],
            lines: [],
            keptBack: [`${proof_names_js_1.N}field.A`],
        }),
    }, [], { entityId: (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.HIRE), recordId: 'r', companyId: 'c' });
    const words = 'There is a paper here that you may not open, so this page does not say whether it is signed.';
    strict_1.default.equal(await kept([place('A')]), `${words} You can still confirm.`);
    strict_1.default.equal(await kept([place('A'), place('B')]), `“B” is not signed. ${words} You can still confirm.`);
});
(0, node_test_1.default)('nothing is said, and nothing is read, of a type without a place; nor to a person who may not see signatures', async () => {
    const other = await signed([], [place('X', { entityId: (0, proof_names_js_1.entity)('custom_other') })]);
    strict_1.default.deepEqual(other, { said: null, asked: 0 });
    const retired = await signed([], [place('X', { lifecycle: 'retired' })]);
    strict_1.default.deepEqual(retired, { said: null, asked: 0 });
    const refused = await signed(new document_gateway_js_1.DocumentRequestError(403, 'no'), [
        place('X'),
    ]);
    strict_1.default.equal(refused.said, null);
    await strict_1.default.rejects(signed(new Error('down'), [place('X')]), /down/u);
});
(0, node_test_1.default)('a step of another record that hands over says it of that record', () => {
    const said = (unsigned) => (0, linked_step_review_js_1.linkedStepLine)({ outcome: 'handOver', operation: 'start', viewerName: 'Ana' }, {
        step: 'hand over pump',
        target: 'Hire',
        targetName: 'H-1',
        unitName: 'P-1',
        unitRole: 'pump',
        source: 'delivery',
        move: 'delivered',
        ...(unsigned ? { unsigned } : {}),
    });
    strict_1.default.doesNotMatch(said(), /signed/u);
    strict_1.default.match(said('“Customer” is not signed. You can still confirm.'), /when you confirm\. On .*H-1.*, “Customer” is not signed\. You can still confirm\.$/u);
});
(0, node_test_1.default)('a kind this person may not read is not named, only that it is another one', async () => {
    const words = (names, other) => (0, exchange_asks_js_1.exchangeAsksWords)(viewWith([]), {
        previewExchangeAsks: () => Promise.resolve({
            otherKind: { entityId: 'size', first: 'small', other },
        }),
    }, 'x', 'r', { id: 'b', revision: 1, resourceId: 'p1' }, 'c', 'p2', {
        first: 'P-1',
        other: 'P-2',
        typeLabel: () => 'Size',
        nameOf: (_type, id) => Promise.resolve(names[id] ?? null),
    });
    strict_1.default.equal((await words({ small: 'Small', large: 'Large' }, 'large')).refusal, 'P-2 is “Large” and P-1 is “Small”. Only one with the same Size can take its place. Choose another one.');
    strict_1.default.equal((await words({}, 'large')).refusal, 'P-2 has another Size and P-1 has another Size. Only one with the same Size can take its place. Choose another one.');
    strict_1.default.match((await words({ small: 'Small' }, null)).refusal, /^P-2 has no Size and P-1 is “Small”/u);
});
(0, node_test_1.default)('the form of Customize shows each choice off, and drafts exactly what is chosen', async () => {
    const app = (0, three_in_one_setup_js_1.composeSteps)(exchange_asks_steps_js_1.PLAIN_STEPS).authored;
    const drafted = [];
    const service = {
        history: () => Promise.resolve([]),
        list: () => Promise.resolve([]),
        release: () => Promise.resolve(app),
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        targets: () => Promise.resolve((0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(app))),
        draft: (patch) => {
            drafted.push(patch);
            return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
        },
    };
    const page = (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', form);
    const html = JSON.stringify(await page(null));
    strict_1.default.match(html, /name=\\"exchangeSame\\"/u);
    strict_1.default.match(html, /name=\\"exchangeReason\\" value=\\"yes\\">/u);
    const chosen = new RegExp(`value=\\\\"(\\d+) ${(0, proof_names_js_1.entity)(exchange_asks_steps_js_1.SWAP)}\\\\"`, 'u').exec(html);
    strict_1.default.ok(chosen, 'the Swap is offered');
    const part = (name) => `exchange_${chosen[1]}_${name}`;
    await page({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: exchange_asks_steps_js_1.SLOT,
        exchangeAction: 'allowExchange',
        exchangeSame: exchange_asks_steps_js_1.ASKS.sameLink,
        exchangeReason: 'yes',
        exchangeRecord: `${chosen[1]} ${(0, proof_names_js_1.entity)(exchange_asks_steps_js_1.SWAP)}`,
        [part('link')]: exchange_asks_steps_js_1.writeDown.link,
        [part('back')]: exchange_asks_steps_js_1.writeDown.cameBack,
        [part('out')]: exchange_asks_steps_js_1.writeDown.wentOut,
        [part('day')]: exchange_asks_steps_js_1.writeDown.day,
        [part('reason')]: exchange_asks_steps_js_1.writeDown.reason,
        [part('undo')]: exchange_asks_steps_js_1.writeDown.undo,
        [part(`copy_${exchange_asks_steps_js_1.writeDown.copies[0].to}`)]: exchange_asks_steps_js_1.writeDown.copies[0].from,
        // Of a type that is not chosen: it counts for nothing.
        exchange_99_day: exchange_asks_steps_js_1.writeDown.day,
    });
    strict_1.default.deepEqual(drafted[0], (0, booking_slot_exchange_js_1.draftSlotExchange)((0, exchange_asks_steps_js_1.targetsOf)(app), {
        action: 'allowExchange',
        slotId: exchange_asks_steps_js_1.SLOT,
        ...exchange_asks_steps_js_1.ASKS,
    }));
    await page({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: exchange_asks_steps_js_1.SLOT,
        exchangeAction: 'allowExchange',
    });
    strict_1.default.ok(!JSON.stringify(drafted[1]).includes('"asks"'));
});
