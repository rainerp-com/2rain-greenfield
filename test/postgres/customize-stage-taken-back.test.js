"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-835 (estimate 290 s)
/**
 * ROLLBACK-DRIFT-2 slices 2 and 3 on PostgreSQL, through the Customize
 * service, for two companies: a stage added to a lifecycle, and a date-time
 * field, are taken back. Every later change goes live in both companies. A
 * record in the stage stays there, can be edited and makes no move until the
 * stage is added again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const taken_back_world_js_1 = require("../helpers/taken-back-world.js");
const paused = {
    kind: 'extendLifecycle',
    entity: taken_back_world_js_1.ZORBLE,
    states: [{ label: 'Paused' }],
    transitions: [
        { label: 'Pause', from: 'Open', to: 'Paused' },
        { label: 'Go on', from: 'Paused', to: 'Open' },
    ],
};
const dueAt = {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: taken_back_world_js_1.ZORBLE },
    fieldId: (0, record_follows_fixture_js_1.id)('field', 'zorble_due_at'),
    label: 'Due at',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
};
(0, node_test_1.default)('a stage and a date-time field taken back stop no company', { timeout: 1_200_000 }, () => (0, taken_back_world_js_1.twoCompanies)('stage-taken-back', async (a, b) => {
    await a.makeZorbles();
    await b.makeZorbles();
    await a.ship(dueAt, 'the date-time field');
    await a.takeBack();
    await b.ship((0, taken_back_world_js_1.field)('Note'), 'a date-time field another company took back refused this change');
    // The next change of the same company is the stage itself.
    await a.ship(paused, 'a date-time field taken back refused the next one');
    const held = await a.add({ name: 'One' });
    strict_1.default.equal(await a.move(held, 'pause'), 'saved');
    await a.takeBack();
    const stage = async () => Object.values((await a.read(held)).values).find((value) => String(value).includes(':state.'));
    strict_1.default.match(String(await stage()), /zorble_paused$/u);
    strict_1.default.equal(await a.edit(held, { name: 'One again' }), 'saved');
    strict_1.default.match(await a.move(held, 'close'), /PRECONDITION/u, 'a record in a stage that was taken back made a move');
    await b.ship((0, taken_back_world_js_1.field)('Note two'), 'a stage another company took back refused this change');
    await a.ship((0, taken_back_world_js_1.field)('Note'), 'a stage taken back refused the next change');
    await a.ship(paused, 'the stage does not come back');
    strict_1.default.equal(await a.move(held, 'go_on'), 'saved');
    strict_1.default.match(String(await stage()), /zorble_open$/u);
}));
