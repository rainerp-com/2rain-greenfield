"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECTION_BILL_STEPS = exports.SECTION_PRICE = exports.NAMED_AND_NAMING_STEPS = exports.OWN_AND_BELOW_STEPS = exports.PLACE = exports.ZONE = exports.SITE = exports.SECTION_STEPS = exports.PROJECT = void 0;
/**
 * PARTS-BY-SECTION-1: the workshop of PROOF-2 whose work orders and sections
 * belong to a project, and whose part lines name a section, as changes of
 * Customize. Apart from the world they run in, so that a unit test reads the
 * design without a database.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const parts_by_section_choice_js_1 = require("./parts-by-section-choice.js");
const proof2_make_build_js_1 = require("./proof2-make-build.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.PROJECT = 'custom_projects';
exports.SECTION_STEPS = [
    ...proof2_make_build_js_1.BUILD_STEPS,
    {
        name: 'A project holds work orders and sections',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Projects', [
                { label: 'Name', type: 'text', required: true },
            ]),
            { kind: 'declareJournalCostObject', entityId: (0, proof_names_js_1.entity)(exports.PROJECT) },
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB), 'Project', (0, proof_names_js_1.entity)(exports.PROJECT), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION), 'Project', (0, proof_names_js_1.entity)(exports.PROJECT), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.PART), 'For section', (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB), 'Main section', (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION), false),
        ]),
    },
    {
        name: 'The parts of a line count for its section',
        draft: (authored) => (0, parts_by_section_choice_js_1.declareCostPlanChoice)(authored, (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB)),
    },
];
exports.SITE = 'custom_sites';
exports.ZONE = 'custom_zones';
exports.PLACE = 'custom_places';
const takesParts = (label) => ({
    name: label,
    draft: (authored) => {
        const change = (0, index_js_1.draftLinkedDocument)(authored, (0, proof_names_js_1.entity)('location'), label, 'exactDecimal', {
            linesLabel: 'Parts',
            valueLabel: 'Needed',
            headerReference: { target: (0, proof_names_js_1.entity)('party'), label: 'Customer' },
            reference: { target: (0, proof_names_js_1.entity)('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            recordCost: true,
        });
        strict_1.default.ok(change, label);
        return change;
    },
});
const named = (label) => (0, three_in_one_setup_js_1.recordType)(label, [{ label: 'Name', type: 'text', required: true }]);
const countsFor = (type) => ({
    name: `The parts of ${type} count for what a line names`,
    draft: (authored) => (0, parts_by_section_choice_js_1.declareCostPlanChoice)(authored, (0, proof_names_js_1.entity)(type)),
});
/** C2 (a): a site takes parts on lines of its own and on its work orders, both
 * for its zones. */
exports.OWN_AND_BELOW_STEPS = [
    ...proof2_make_build_js_1.BUILD_STEPS,
    takesParts('Sites'),
    {
        name: 'Zones of a site, and what each line is for',
        draft: () => (0, three_in_one_setup_js_1.set)([
            named('Zones'),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ZONE), 'Site', (0, proof_names_js_1.entity)(exports.SITE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB), 'Site', (0, proof_names_js_1.entity)(exports.SITE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.PART), 'For zone', (0, proof_names_js_1.entity)(exports.ZONE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.SITE}_lines`), 'For zone', (0, proof_names_js_1.entity)(exports.ZONE), false),
        ]),
    },
    countsFor(proof2_make_build_js_1.JOB),
    countsFor(exports.SITE),
];
/** C2 (b): a zone is named by the lines of work orders, and takes parts on
 * lines of its own for its places. */
exports.NAMED_AND_NAMING_STEPS = [
    ...proof2_make_build_js_1.BUILD_STEPS,
    takesParts('Zones'),
    {
        name: 'Places of a zone, and what each line is for',
        draft: () => (0, three_in_one_setup_js_1.set)([
            named('Sites'),
            named('Places'),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ZONE), 'Site', (0, proof_names_js_1.entity)(exports.SITE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB), 'Site', (0, proof_names_js_1.entity)(exports.SITE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PLACE), 'Zone', (0, proof_names_js_1.entity)(exports.ZONE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.PART), 'For zone', (0, proof_names_js_1.entity)(exports.ZONE), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.ZONE}_lines`), 'For place', (0, proof_names_js_1.entity)(exports.PLACE), false),
        ]),
    },
    countsFor(proof2_make_build_js_1.JOB),
    countsFor(exports.ZONE),
];
exports.SECTION_PRICE = `${proof2_make_build_js_1.SECTION}_lines`;
/** B2: a section has stages and a price of its own, and starts when a work
 * order with a line for it is open, whether or not it has one to itself. */
exports.SECTION_BILL_STEPS = [
    ...exports.SECTION_STEPS,
    {
        name: 'A section has a customer and a price',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION), 'Customer', (0, proof_names_js_1.entity)('party'), false),
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION),
                field: { label: 'Currency', type: 'currency' },
            },
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION),
                label: 'Prices',
                fields: [
                    { label: 'What', type: 'text', required: true },
                    {
                        label: 'Agreed',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                    },
                ],
            },
        ]),
    },
    {
        name: 'The stages of a section',
        draft: () => ({
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION),
            initial: 'New',
            states: [{ label: 'New' }, { label: 'In work' }, { label: 'Done' }],
            transitions: [
                { label: 'Start work', from: 'New', to: 'In work' },
                { label: 'Finish', from: 'In work', to: 'Done' },
            ],
        }),
    },
    {
        name: 'It starts when a line for it stands on an open work order',
        draft: () => ({
            kind: 'guardMove',
            entity: (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION),
            action: 'Start work',
            requires: {
                kind: 'linkedHereIn',
                link: (0, proof_names_js_1.relation)(`${proof2_make_build_js_1.PART}_for_section`),
                throughLines: true,
                states: ['Open', 'Closed'],
            },
        }),
    },
    {
        name: 'A section is billed up to a percent',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(proof2_make_build_js_1.SECTION) &&
                one.document === (0, proof_names_js_1.entity)(proof2_make_build_js_1.TYPES.invoice) &&
                !one.share?.deposit);
            strict_1.default.equal(offers.length, 1, JSON.stringify(offers));
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill section').member;
        },
    },
];
