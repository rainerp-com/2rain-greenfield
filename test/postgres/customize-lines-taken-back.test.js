"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-635 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 on PostgreSQL, through the Customize service, for two
 * companies: the first lines of a record type have the ID <type>_lines whatever
 * their name. Lines taken back never show under another name, though the fields
 * are the same, and come back as they were typed when they are added again.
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
(0, node_test_1.default)('lines taken back never read as other lines, and return under their own name', { timeout: 1_800_000 }, () => (0, taken_back_world_js_1.twoCompanies)('lines-taken-back', async (a, b, admin) => {
    await a.makeZorbles();
    await b.makeZorbles();
    const labour = lines('Labour', amount);
    // Saved before any lines were live, so it names no ID of its own.
    const early = await a.draft(labour);
    await a.ship(lines('Parts', amount), 'the first lines');
    const record = await a.add({ name: 'One' });
    await a.addLine(record, 'lines', 1, {
        description: 'Bolt',
        amount: '3200',
    });
    await a.takeBack();
    await strict_1.default.rejects(a.service.approve(early), {
        message: '"Labour" would show the lines of "Parts" from before those were taken away. Make this change again: the new lines are then kept apart.',
    });
    // The same fields under another name: a table of their own, empty.
    const drafted = await a.service.draft(labour, 'visualBuilder');
    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    strict_1.default.notEqual(drafted.patchId, early);
    strict_1.default.doesNotMatch(drafted.renderedDiff, /comes back/u);
    const { rows } = await admin.query('SELECT payload FROM platform.customization_patches WHERE patch_id = $1', [drafted.patchId]);
    strict_1.default.deepEqual(JSON.parse(rows[0].payload.toString('utf8')), {
        ...labour,
        key: 'labour',
    });
    await a.publish(drafted.patchId, 'lines of the same shape after others');
    strict_1.default.deepEqual(await a.linesOf(record, 'labour', 'amount'), [], 'the amounts typed as Parts stand under Labour');
    await a.addLine(record, 'labour', 1, {
        description: 'Fitting',
        amount: '90',
    });
    await a.takeBack();
    // Another company reads nothing of this one's, under either name.
    await b.ship(labour, "another company's lines refused these");
    const theirs = await b.add({ name: 'Theirs' });
    strict_1.default.deepEqual(await b.linesOf(theirs, 'lines', 'amount'), []);
    // Added again by their name, the first lines are there as typed.
    const again = await a.service.draft(lines('Parts', amount), 'visualBuilder');
    strict_1.default.ok(again.status === 'drafted', JSON.stringify(again));
    strict_1.default.match(again.renderedDiff, /was taken away: “Parts”\.$/u);
    await a.publish(again.patchId, 'the first lines again');
    strict_1.default.deepEqual((await a.linesOf(record, 'lines', 'amount')).map(Number), [3200], 'the lines do not come back under their own name');
}));
