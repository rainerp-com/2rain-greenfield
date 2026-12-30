"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-633 (estimate 290 s)
/**
 * ROLLBACK-DRIFT-2 slice 3 on PostgreSQL, through the Customize service, for
 * two companies: a choice added to a live list is taken back while a record
 * holds it. Every later change goes live in both companies, the next choice of
 * the same list too. The record keeps what it held (the page says "Unknown
 * choice"); nobody can choose it again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const taken_back_world_js_1 = require("../helpers/taken-back-world.js");
const tint = (name) => (0, record_follows_fixture_js_1.id)('option', `zorble_tint_${name}`);
const addTint = (option) => ({
    kind: 'addChoice',
    enumField: taken_back_world_js_1.TINT,
    option,
});
(0, node_test_1.default)('a choice taken back stops no company, and a record that holds it keeps it', { timeout: 1_200_000 }, () => (0, taken_back_world_js_1.twoCompanies)('choice-taken-back', async (a, b) => {
    await a.makeZorbles();
    await b.makeZorbles();
    await a.ship(addTint('Mauve'), 'the choice');
    const held = await a.add({ name: 'One', tint: tint('mauve') });
    const plain = await a.add({ name: 'Two', tint: tint('red') });
    await a.takeBack();
    const holds = async () => (await a.read(held)).values[taken_back_world_js_1.TINT];
    strict_1.default.equal(await holds(), tint('mauve'), 'a kept value was changed');
    strict_1.default.equal(await a.edit(held, { name: 'One again' }), 'saved');
    strict_1.default.equal(await holds(), tint('mauve'));
    for (const [record, what] of [
        [held, 'again'],
        [plain, 'anew'],
    ])
        strict_1.default.match(await a.edit(record, { tint: tint('mauve') }), /MODULE_ENUM_VALUE_INVALID/u, `a choice that was taken back was saved ${what}`);
    await b.ship((0, taken_back_world_js_1.field)('Note'), 'a choice another company took back refused this change');
    await a.ship(addTint('Teal'), 'a choice taken back refused the next choice of the list');
    strict_1.default.equal(await a.edit(held, { tint: tint('teal') }), 'saved');
    strict_1.default.match(await a.edit(held, { tint: tint('mauve') }), /MODULE_ENUM_VALUE_INVALID/u);
}));
