"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-637 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 on PostgreSQL, through the Customize service, for two
 * companies: after a type's first lines were taken back, lines with other
 * fields go live on it, whatever their name, in the same company and in one
 * that never had any and cannot know why they would not.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const taken_back_world_js_1 = require("../helpers/taken-back-world.js");
const lines = (label, ...fields) => ({
    kind: 'addLineTable',
    entity: taken_back_world_js_1.ZORBLE,
    label,
    fields: [{ label: 'Description', type: 'text' }, ...fields],
});
const amount = {
    label: 'Amount',
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
};
const hours = { label: 'Hours', type: 'decimal', scale: 2 };
(0, node_test_1.default)('lines with other fields go live after a take back, in every company', { timeout: 1_800_000 }, () => (0, taken_back_world_js_1.twoCompanies)('lines-other-fields', async (a, b) => {
    await a.makeZorbles();
    await b.makeZorbles();
    await a.ship(lines('Labour', amount), 'the first lines');
    const record = await a.add({ name: 'One' });
    await a.takeBack();
    // Other fields under the very same name.
    await a.ship(lines('Labour', hours), 'lines with other fields can never go live after a take back');
    await a.addLine(record, 'labour', 1, {
        description: 'Fitting',
        hours: '1.5',
    });
    strict_1.default.deepEqual((await a.linesOf(record, 'labour', 'hours')).map(Number), [1.5]);
    // The other company never had lines and cannot know why: both go live.
    await b.ship(lines('Work', hours), "another company's lines refused these");
    const theirs = await b.add({ name: 'Theirs' });
    await b.addLine(theirs, 'work', 1, { description: 'Cut', hours: '2' });
    await b.takeBack();
    await b.ship(lines('Parts', amount), 'the same lines in both companies');
    strict_1.default.deepEqual(await b.linesOf(theirs, 'lines', 'amount'), []);
}));
