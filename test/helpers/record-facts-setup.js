"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.composeFacts = exports.FACT_STEPS = exports.visitsStep = exports.FACT_RULES = exports.RECEIVED = exports.RECEIPT = exports.PURCHASE = exports.VISIT = void 0;
/**
 * FACTS-1: the company of THREE-IN-ONE-1 whose owner added visits that link to
 * a job, and three rules: a job closes when every visit is finished, a unit
 * sent to repair warns while a job on it is open, and a purchase order closes
 * when its goods receipts counted everything. All of it is design data.
 */
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.VISIT = 'custom_visits';
exports.PURCHASE = 'custom_purchase_orders';
exports.RECEIPT = 'custom_goods_receipts';
exports.RECEIVED = `northstar.app:measure.${exports.RECEIPT}`;
exports.FACT_RULES = {
    close: {
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.job),
        action: 'Close',
        requires: {
            kind: 'linkedHereIn',
            link: (0, three_in_one_setup_js_1.relation)(`${exports.VISIT}_job`),
            states: ['Finished', 'Cancelled'],
            whenNone: 'allow',
        },
    },
    repair: {
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.unit),
        action: 'Send to repair',
        requires: {
            kind: 'linkedHereIn',
            link: (0, three_in_one_setup_js_1.relation)(`${three_in_one_setup_js_1.TYPES.job}_fleet_unit`),
            states: ['Closed'],
            whenNone: 'allow',
        },
        otherwise: 'warn',
    },
    received: {
        kind: 'guardMove',
        entity: (0, three_in_one_setup_js_1.entity)(exports.PURCHASE),
        action: 'Close',
        requires: { kind: 'countedInFull', count: exports.RECEIVED },
    },
};
exports.visitsStep = {
    name: 'Visits of a job',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Visits', [{ label: 'Name', type: 'text', required: true }]),
        (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.VISIT), 'Job', (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.job)),
        {
            kind: 'declareLifecycle',
            entity: (0, three_in_one_setup_js_1.entity)(exports.VISIT),
            initial: 'Planned',
            states: [
                { label: 'Planned' },
                { label: 'Finished', role: 'success' },
                { label: 'Cancelled', role: 'blocked' },
            ],
            transitions: [
                { label: 'Finish', from: 'Planned', to: 'Finished' },
                { label: 'Reopen', from: 'Finished', to: 'Planned' },
                { label: 'Cancel', from: 'Planned', to: 'Cancelled', cancels: true },
            ],
        },
    ]),
};
exports.FACT_STEPS = [
    exports.visitsStep,
    ...Object.entries(exports.FACT_RULES).map(([name, rule]) => ({
        name: `rule: ${name}`,
        draft: () => rule,
    })),
];
const composeFacts = (steps = exports.FACT_STEPS) => (0, three_in_one_setup_js_1.composeCompany)([...three_in_one_setup_js_1.STEPS, ...steps]);
exports.composeFacts = composeFacts;
