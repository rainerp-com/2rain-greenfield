"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITTEN-AT-APPLY-1, test (b), the long chains the tests hold: every change
 * of each gives the same design on the stored release as on the chain made
 * again. `stored-start-combined.test.ts` has the others.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const stored_start_js_1 = require("../helpers/stored-start.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const { designs } = JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/stored-reads/designs.json', 'utf8'));
const chains = Object.entries(designs).flatMap(([name, { chain }]) => chain ? [[name, chain]] : []);
/** Of 33 and 88 changes, those that touch no built-in order or bill. */
const TAKEN = {
    'three in one': 32,
    'combined rental, repair and distribution': 84,
};
strict_1.default.deepEqual(chains.map(([name]) => name).sort(), Object.keys(TAKEN).sort());
for (const [name, chain] of chains)
    (0, node_test_1.default)(`${name}: every change gives the same design from the stored release as from the replayed chain`, () => {
        const taken = (0, stored_start_js_1.takenBy)(base, (0, stored_start_js_1.recordedChanges)(chain));
        strict_1.default.equal(taken.length, TAKEN[name]);
        (0, stored_start_js_1.assertSameBothWays)(name, base, taken);
    });
// What a save settles after every change, a platform upgrade settles too.
(0, node_test_1.default)('a line that asks for a machine by kind: the same design from the stored release, the chain and a platform upgrade', () => {
    const { changes, failed } = (0, three_in_one_setup_js_1.tryStepsOn)(base, (0, kind_count_steps_js_1.KIND_STEPS)('stop'));
    strict_1.default.deepEqual(failed, []);
    (0, stored_start_js_1.assertSameBothWays)('asked by kind', base, changes.map(({ patch }) => patch));
});
(0, node_test_1.default)('a record type given by name only that gets lines and a stock link afterwards: their rights are by name only too, at a platform upgrade as well', () => {
    (0, stored_start_js_1.assertSameBothWays)('given by name only', base, (0, stored_start_js_1.recordedChanges)([
        (0, line_stock_fixture_js_1.hostChange)(),
        {
            kind: 'declarePermissionByName',
            permission: `${line_stock_fixture_js_1.NS}:permission.custom_repair_order_read`,
            mark: 'byName',
        },
        {
            kind: 'addLineTable',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
            label: 'Repair notes',
            fields: [{ label: 'Note', type: 'text', required: true }],
        },
        (0, line_stock_fixture_js_1.lineStockMember)(),
    ]));
});
