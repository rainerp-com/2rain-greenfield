"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-662 (estimate 330 s)
/**
 * ROLLBACK-DRIFT-2 on PostgreSQL: lines that got an ID of their own name keep
 * it, and what was typed, when a newer version of the product goes live in
 * between, while another company stays on the older one. The stored change is
 * read, never decided again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const taken_back_world_js_1 = require("../helpers/taken-back-world.js");
const lines = (label, value) => ({
    kind: 'addLineTable',
    entity: taken_back_world_js_1.ZORBLE,
    label,
    fields: [{ label: 'Description', type: 'text' }, value],
});
const count = { label: 'Count', type: 'number' };
const hours = { label: 'Hours', type: 'decimal', scale: 2 };
(0, node_test_1.default)('lines under a name of their own go through an upgrade of the product', { timeout: 1_800_000 }, () => (0, taken_back_world_js_1.twoCompanies)('lines-upgrade', async (a, b) => {
    await a.makeZorbles();
    await a.ship(lines('Parts', count), 'the first lines');
    const record = await a.add({ name: 'One' });
    await a.addLine(record, 'lines', 1, { description: 'Bolt', count: '14' });
    await a.takeBack();
    await a.ship(lines('Labour', hours), 'other lines after a take back');
    await a.addLine(record, 'labour', 1, {
        description: 'Fitting',
        hours: '1.5',
    });
    const newer = await (0, taken_back_world_js_1.openedBy)(a, (0, customization_upgrade_suite_js_1.platformLabelVariant)('Stock number').envelope);
    try {
        const { upgrade } = newer;
        strict_1.default.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
        await newer.publish(upgrade.upgradeId, 'the upgrade');
        strict_1.default.deepEqual((await newer.linesOf(record, 'labour', 'hours')).map(Number), [1.5], 'the upgrade gave the lines another ID');
        await newer.ship({ ...(0, taken_back_world_js_1.field)('Shift'), entity: (0, record_follows_fixture_js_1.entity)('zorble_labour') }, 'a field on those lines after the upgrade');
        await newer.ship(lines('Parts', count), 'further lines after the upgrade');
        strict_1.default.deepEqual(await newer.linesOf(record, 'parts', 'count'), []);
        strict_1.default.deepEqual((await newer.linesOf(record, 'labour', 'hours')).map(Number), [1.5]);
    }
    finally {
        await newer.close();
    }
    // The other company is on the older product and has its own first lines.
    await b.makeZorbles();
    await b.ship(lines('Parts', hours), "another company's lines and upgrade");
    const theirs = await b.add({ name: 'Theirs' });
    // Both IDs hold lines counted in numbers in the first company.
    strict_1.default.deepEqual(await b.linesOf(theirs, 'parts_2', 'hours'), []);
}));
