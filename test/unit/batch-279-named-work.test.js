"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-279: CLOCKS-1 with LINK-START-1 and PRICE-LIST-ANY-1 (money). Work a
 * person only names while clocking in is charged by nobody. An item that fills
 * itself in from the job brings a price with it, so such a type cannot have the
 * choice, whichever way the price comes; an item the form only suggests brings
 * none. Jobs and tasks are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const clock_starts_js_1 = require("../../packages/canonical-model/src/clock-starts.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const NS = 'northstar.app';
const TASKS = `${NS}:entity.${line_host_fixture_js_1.TASK}`;
const PARENT = `${NS}:relation.${line_host_fixture_js_1.TASK}_parent`;
const ITEM = `${NS}:relation.${line_host_fixture_js_1.TASK}_item`;
const PRICE = `${NS}:field.${line_host_fixture_js_1.TASK}_price`;
const base = (0, time_totals_fixture_js_1.readApp)();
const design = (0, line_host_fixture_js_1.applied)((0, line_host_fixture_js_1.applied)(base, (0, clocks_fixture_js_1.repairBefore)(base)), clocks_fixture_js_1.REPAIR_CHOICES);
/** The job's tasks with a link to an item and a price, and what fills them. */
const withRules = (...rules) => {
    const next = structuredClone(design);
    next.fields.push({
        fieldId: PRICE,
        label: 'Price',
        entity: { targetId: TASKS },
        fieldType: { kind: 'exactDecimalFieldType' },
    });
    next.resolvedValues = rules.map((rule) => ({
        kind: 'start',
        entityId: TASKS,
        ...rule,
    }));
    return next;
};
/** Item starts from the job's own item. */
const itemFromJob = {
    fieldId: ITEM,
    relationId: PARENT,
    sourceFieldId: `${NS}:relation.custom_job_item`,
};
const priceFromItem = {
    fieldId: PRICE,
    relationId: ITEM,
    sourceFieldId: `${NS}:field.item_price`,
};
const refused = (next) => {
    strict_1.default.equal((0, clock_starts_js_1.selfPricedBy)(next, TASKS, PARENT), 'Price');
    strict_1.default.match((0, clock_starts_js_1.clockStartProblem)(next).rule, /“Price” of Tasks fills itself in, so a Tasks somebody only named would be charged with nobody pricing it/u);
};
(0, node_test_1.default)('an item that fills itself in from the job, and a price from that item: refused, in either order', () => {
    refused(withRules(itemFromJob, priceFromItem));
    refused(withRules(priceFromItem, itemFromJob));
    // The price alone waits for an item that a person chooses.
    strict_1.default.equal((0, clock_starts_js_1.clockStartProblem)(withRules(priceFromItem)), null);
});
(0, node_test_1.default)('the same where the price comes from the price lists: refused', () => {
    refused(withRules(itemFromJob, {
        ...priceFromItem,
        prices: { source: { kind: 'lists' } },
    }));
});
(0, node_test_1.default)('an item that the form only suggests fills nothing in: allowed', () => {
    strict_1.default.equal((0, clock_starts_js_1.clockStartProblem)(withRules({ ...itemFromJob, suggest: true }, priceFromItem)), null);
});
(0, node_test_1.default)('a price whose second place is the job: refused', () => {
    const chosen = `${NS}:relation.${line_host_fixture_js_1.TASK}_machine`;
    const price = {
        fieldId: PRICE,
        relationId: chosen,
        sourceFieldId: `${NS}:field.machine_price`,
    };
    strict_1.default.equal((0, clock_starts_js_1.clockStartProblem)(withRules(price)), null);
    refused(withRules({
        ...price,
        next: [{ relationId: PARENT, fieldId: `${NS}:field.custom_job_price` }],
    }));
});
