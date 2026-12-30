"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KETTLE_STEPS = exports.KETTLES = exports.KETTLE_HAND = exports.CHECK = exports.ROUND = void 0;
/**
 * SMALL-CURES-1: a company with two record types that no code names, kettle
 * rounds and the checks of them, beside the ready-made fabrication shop, and a
 * person who writes rounds and may move, archive and count nothing. Every part
 * is the draft of a form of Customize. Invented names only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const proof_names_js_1 = require("./proof-names.js");
const tasks_making_shop_js_1 = require("./tasks-making-shop.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.ROUND = 'custom_kettle_rounds';
exports.CHECK = 'custom_kettle_checks';
const may = (type, ...what) => what.map((one) => `${proof_names_js_1.N}permission.${type}_${one}`);
const withLines = (label, linesLabel, valueLabel) => ({
    name: label,
    draft: (authored) => (0, linked_document_draft_js_1.draftLinkedDocument)(authored, (0, three_in_one_setup_js_1.entity)('location'), label, 'exactDecimal', {
        linesLabel,
        valueLabel,
        columns: [],
        reference: { target: (0, three_in_one_setup_js_1.entity)('item'), label: 'Kettle' },
    }),
});
exports.KETTLE_HAND = {
    name: 'Kettle hand',
    // The box for items, which shows their names and none of the stock.
    ticks: ['items'],
    permissions: [
        ...may('legal_entity', 'read'),
        ...may('location', 'read'),
        // The whole item, and none of the orders that a list of stock adds up.
        ...may('item', 'read'),
        ...may('posted_stock_balance', 'read'),
        ...may(exports.ROUND, 'read', 'create', 'update'),
        ...may(`${exports.ROUND}_lines`, 'read', 'create', 'update'),
    ],
};
/** The two types and the person, on any company. */
exports.KETTLES = [
    withLines('Kettle rounds', 'Kettles', 'Litres'),
    {
        name: 'The day of a round, and its stages',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, three_in_one_setup_js_1.entity)(exports.ROUND),
                field: { type: 'date', label: 'Round day' },
            },
            {
                kind: 'declareLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(exports.ROUND),
                initial: 'Planned',
                states: [
                    { label: 'Planned', role: 'inProgress' },
                    { label: 'Walked', role: 'success' },
                ],
                transitions: [{ label: 'Walk', from: 'Planned', to: 'Walked' }],
            },
        ]),
    },
    withLines('Kettle checks', 'Findings', 'Grade'),
    {
        name: 'A check names its round, and each finding a kettle of a round',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.CHECK), 'Round', (0, three_in_one_setup_js_1.entity)(exports.ROUND), false),
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(`${exports.CHECK}_lines`), 'Seen on', (0, three_in_one_setup_js_1.entity)(`${exports.ROUND}_lines`), false),
        ]),
    },
    {
        // Each line says its kind, its account, or both.
        name: 'Bills for mending kettles',
        draft: (authored) => {
            const made = (0, linked_document_draft_js_1.draftSupplierSettlement)(authored, 'Kettle mending', {
                target: (0, three_in_one_setup_js_1.entity)('party'),
                prefix: 'KM',
                paymentLabel: 'Mending paid',
                paymentPrefix: 'KP',
                applicationLabel: 'Mending uses',
            });
            strict_1.default.ok(made);
            const kind = (name) => `northstar.ledger:role.${name}`;
            return (0, three_in_one_setup_js_1.set)(made.patches.map((one) => {
                const posting = one;
                return posting.kind === 'declareOpenItemPosting' &&
                    posting.lineChoosesAccount !== true &&
                    String(posting.entity).endsWith('custom_kettle_mending')
                    ? {
                        ...posting,
                        allowedRoleIds: [kind('expense'), kind('fixed_asset')],
                        lineChoosesAccount: true,
                        lineAccounts: true,
                    }
                    : posting;
            }));
        },
    },
    (0, three_in_one_setup_js_1.role)(exports.KETTLE_HAND),
];
const KETTLE_STEPS = () => [...(0, tasks_making_shop_js_1.shopSteps)(), ...exports.KETTLES];
exports.KETTLE_STEPS = KETTLE_STEPS;
