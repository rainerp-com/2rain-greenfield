"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PROOF-2, SCENARIOS-HIRE.md: scenarios that no change of Customize sets up
 * today, each with the words it is refused in. The cure turns the test over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const move_number_fixture_js_1 = require("../helpers/move-number-fixture.js");
const proof_hire_designs_js_1 = require("../helpers/proof-hire-designs.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const taxed = {
    name: 'The hire invoice is taxed',
    draft: () => ({
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE),
        lineExemptions: true,
    }),
};
const HIRES = (0, proof_hire_designs_js_1.hireSteps)([(0, proof_hire_designs_js_1.hireType)('Hires')]);
(0, node_test_1.default)('S34: an invoice that rent is billed on can be taxed', () => {
    // Cured by SALES-TAX-T3A: what was refused here compiles, also with a second
    // price rule onto an invoice that is taxed already. The figures by the code
    // of each line are in `proof2-cured`, those of drafted rent in
    // `sales-tax-amounts`.
    strict_1.default.ok((0, three_in_one_setup_js_1.threeInOneInitial)([...HIRES, taxed]));
    const both = (0, proof_hire_designs_js_1.hireSteps)([(0, proof_hire_designs_js_1.hireType)('Hires'), (0, proof_hire_designs_js_1.hireType)('More hires')]);
    const second = both.slice(HIRES.length);
    const { failed } = (0, three_in_one_setup_js_1.tryStepsOn)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [...HIRES, taxed, ...second]);
    strict_1.default.deepEqual(failed, []);
});
(0, node_test_1.default)('S34, S36: one page enters tax codes and registrations', () => {
    const files = (folder) => (0, node_fs_1.readdirSync)(folder).flatMap((name) => {
        const path = (0, node_path_1.join)(folder, name);
        if (name === 'node_modules' || name === 'dist')
            return [];
        return (0, node_fs_1.statSync)(path).isDirectory()
            ? files(path)
            : /\.tsx?$/u.test(name)
                ? [path]
                : [];
    });
    // SALES-TAX-T2: "Sales tax", closed in the real sign-in until it is opened.
    strict_1.default.deepEqual([...files('apps'), ...files('packages')].filter((path) => !path.endsWith('tax-catalog.ts') &&
        /PostgresTaxCatalog/u.test((0, node_fs_1.readFileSync)(path, 'utf8'))), ['packages/postgres-provider/src/tax-settings-page.ts']);
});
(0, node_test_1.default)('S41: a hire has its quote number when it is made, and its contract number when it is agreed', () => {
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const number = (label, prefix, action) => ({
        name: label,
        draft: (authored) => ({
            kind: 'declareNumbering',
            entity: (0, proof_names_js_1.entity)('custom_hires'),
            label,
            prefix,
            start: '1',
            ...(action
                ? { onMoves: [(0, move_number_fixture_js_1.moveId)(authored, 'custom_hires', action)] }
                : { earlier: 'inOrder' }),
        }),
    });
    const quote = number('Quote number', 'Q');
    strict_1.default.deepEqual((0, three_in_one_setup_js_1.tryStepsOn)(shipped, [...HIRES, quote]).failed, []);
    // SMALL-GAPS-275: the contract's own number comes with the action.
    strict_1.default.deepEqual((0, three_in_one_setup_js_1.tryStepsOn)(shipped, [
        ...HIRES,
        quote,
        number('Contract number', 'C', 'Agree'),
    ]).failed, []);
    // Two numbers at the first save are still refused.
    const { failed } = (0, three_in_one_setup_js_1.tryStepsOn)(shipped, [
        ...HIRES,
        quote,
        number('Contract number', 'C'),
    ]);
    strict_1.default.deepEqual(failed.map(({ name }) => name), ['Contract number']);
    strict_1.default.match(failed[0].why, /number/iu);
});
