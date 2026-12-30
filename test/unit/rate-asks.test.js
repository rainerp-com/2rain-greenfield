"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MADE-COST-1: "Pay rates" in Customize may let a rate be for work. The change
 * writes what a rate may name, the page asks it, and a rate that leads to a
 * person is marked by where its link leads.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const rate_asks_js_1 = require("../../packages/canonical-model/src/rate-asks.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const declare_labour_cost_js_1 = require("../../packages/customization/src/change-kinds/declare-labour-cost.js");
const rate_asks_fixture_js_1 = require("../helpers/rate-asks-fixture.js");
const TYPE = `northstar.app:entity.${rate_asks_fixture_js_1.LOAD}`;
const taskOf = (authored) => {
    const page = authored.surfaces.find(({ surfaceId }) => surfaceId === `northstar.app:surface.${rate_asks_fixture_js_1.LOAD}_detail`);
    const composition = (0, rate_asks_js_1.withRateAsks)(authored, page.composition);
    return composition.actions.find(({ actionId }) => String(actionId).endsWith('_set_rate'));
};
const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(design));
const plain = (0, rate_asks_fixture_js_1.loadsAuthored)([rate_asks_fixture_js_1.RATES]);
const work = (0, rate_asks_fixture_js_1.loadsAuthored)();
(0, node_test_1.default)('without the choice a rate names a person, and the release needs no newer server', () => {
    strict_1.default.equal((0, rate_asks_js_1.hasRateAsks)(plain.authored), false);
    strict_1.default.equal((0, rate_asks_js_1.rateAsksOf)(plain.authored, TYPE), null);
    const [person] = taskOf(plain.authored).inputs;
    strict_1.default.deepEqual([person.label, person.required], ['Person', true]);
    strict_1.default.ok(!floors(plain.authored).includes(rate_asks_js_1.RATE_ASKS_OPERATION_READER));
});
(0, node_test_1.default)('with it the person may be left out, and the page asks each thing a rate may name', () => {
    const task = taskOf(work.authored);
    strict_1.default.deepEqual(task.inputs.map(({ label, required }) => [label, required]), [
        ['Person (empty: whoever does the work)', false],
        ['From date (YYYY-MM-DD)', true],
        ['Rate per hour', true],
        ['Currency (for example CAD)', true],
        ['Only for this Kiln (empty: for every one)', false],
        ['Only for this Potter (empty: for every one)', false],
        ['Only for this Work (empty: for every one)', false],
    ]);
    strict_1.default.deepEqual(task.steps[0].bindings
        .map(({ path }) => path[1])
        .filter((name) => name?.startsWith('about:')), [rate_asks_fixture_js_1.KILN_LINK, rate_asks_fixture_js_1.POTTER_LINK, rate_asks_fixture_js_1.WORK].map((id) => `about:${id}`));
    strict_1.default.ok(floors(work.authored).includes(rate_asks_js_1.RATE_ASKS_OPERATION_READER));
});
(0, node_test_1.default)('a link that leads to a person marks the rate as theirs, by its target', () => {
    const { by } = (0, rate_asks_js_1.compiledRateAsks)(work.authored, {
        entityId: TYPE,
        by: [...(0, rate_asks_js_1.rateAsksOf)(work.authored, TYPE)],
    });
    strict_1.default.deepEqual(by.map(({ fieldId, person }) => [fieldId, person === true]), [
        [rate_asks_fixture_js_1.WORK, false],
        [rate_asks_fixture_js_1.KILN_LINK, false],
        [rate_asks_fixture_js_1.POTTER_LINK, true],
    ]);
});
(0, node_test_1.default)('a type with rates is offered again; it changes what they may name, never whose they are', () => {
    const [offer] = (0, declare_labour_cost_js_1.labourCostOffers)(plain.authored);
    strict_1.default.equal(offer.declared, true);
    strict_1.default.deepEqual(offer.work.map(({ id }) => id), [rate_asks_fixture_js_1.WORK, rate_asks_fixture_js_1.KILN_LINK, rate_asks_fixture_js_1.POTTER_LINK]);
    const after = (patch, from = plain) => (0, index_js_2.applyCustomizationPatches)(from.base, [
        ...from.patches,
        patch,
    ]);
    const widened = after(rate_asks_fixture_js_1.RATES_FOR_WORK);
    strict_1.default.equal(widened.status, 'applied', JSON.stringify(widened));
    strict_1.default.deepEqual(taskOf(widened.authored).inputs, taskOf(work.authored).inputs, 'widened later, the page is the one that was made so at once');
    strict_1.default.deepEqual(taskOf(after(rate_asks_fixture_js_1.RATES, work).authored), taskOf(plain.authored));
    for (const [patch, said] of [
        [rate_asks_fixture_js_1.RATES, /already has pay rates/u],
        [
            { ...rate_asks_fixture_js_1.RATES_FOR_WORK, worker: 'northstar.app:entity.location' },
            /linked to as workers|cannot be changed/u,
        ],
        [{ ...rate_asks_fixture_js_1.RATES, by: [rate_asks_fixture_js_1.WORK] }, /Say first/u],
        [{ ...rate_asks_fixture_js_1.RATES_FOR_WORK, by: [rate_asks_fixture_js_1.WORK, rate_asks_fixture_js_1.WORK] }, /each once/u],
        [
            {
                ...rate_asks_fixture_js_1.RATES_FOR_WORK,
                by: ['northstar.app:field.custom_kiln_loads_name'],
            },
            /Work, Kiln, Potter/u,
        ],
    ]) {
        const refused = after(patch);
        strict_1.default.equal(refused.status, 'refused', JSON.stringify(patch));
        strict_1.default.match(String(refused.message), said);
    }
});
