"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-275, the general rule: a new refusal is asked of the change that is
 * being saved, never of a design that is live. MARKUP-1 refuses a price shown
 * without its cost where the role sees all that the cost is worked out from.
 * A company may have shown one before: it saves its next change, and only a
 * price shown like that from now on is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const parse = (input) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const saved = (chain, recorded = false) => (0, index_js_1.applyCustomizationPatches)(shipped, chain, undefined, true, undefined, undefined, undefined, recorded);
const authoredBy = (chain, recorded = false) => {
    const outcome = saved(chain, recorded);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome.authored;
};
const SELLING = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_selling_price`);
const COST = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.MATERIALS}_cost`);
/** What a material costs is worked out from its list price, which stays seen. */
const workedOut = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.MATERIALS),
    value: {
        kind: 'derived',
        fieldId: COST,
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.MATERIALS}_list_price`) },
            right: { kind: 'decimalLiteral', value: '2' },
        },
    },
};
const shows = { ...(0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.PARTS), shownPrices: [SELLING] };
const note = (label) => ({
    kind: 'addField',
    entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.MATERIALS),
    field: { label, type: 'text' },
});
(0, node_test_1.default)('a price shown before the new question stays, and the next change is saved', () => {
    const types = (0, starting_values_fixture_js_1.startingPatches)().map(parse);
    const before = [
        ...types,
        parse(starting_values_fixture_js_1.sellingRule),
        parse((0, role_reads_fixture_js_1.technicianRole)(authoredBy(types))),
        parse((0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.BANDS, (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.BANDS}_cost_up_to`), (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.BANDS}_percent`))),
        parse((0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.MATERIALS, COST)),
    ];
    // Live before: nobody asked what the cost is worked out from.
    const live = [...before, parse(workedOut), parse(shows)];
    const authored = { ...authoredBy(live, true), package: shipped.package };
    strict_1.default.doesNotThrow(() => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)));
    // An unrelated change is saved, and the one after it.
    authoredBy([...live, parse(note('Remark'))]);
    authoredBy([...live, parse(note('Remark')), parse(note('Shelf'))]);
    // Shown like that from now on, it is refused, whichever change came last.
    for (const chain of [live, [...before, parse(shows), parse(workedOut)]]) {
        const refused = saved(chain);
        strict_1.default.equal(refused.status, 'refused', JSON.stringify(refused));
        strict_1.default.match(refused.message, /which is worked out from “List price”, and this role sees that/u);
    }
});
