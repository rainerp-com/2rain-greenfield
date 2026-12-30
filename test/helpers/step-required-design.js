"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LATER_STEPS = exports.LOADER_RULE = exports.RULED_HIRES = exports.REPAIRER = exports.HIRER = exports.JOB = exports.REPORT = exports.VISIT = exports.LOAN = exports.LATER = exports.COLLECTION = exports.DELIVERY = exports.YARD = exports.HIRE = void 0;
/**
 * STEP-REQUIRED-1: two trades whose action does a step on a record that must
 * be named. A hirer's delivery and collection hand a machine over and take it
 * back; a repair shop's visit finishes the job, writes a report about it, or
 * bills it. Drafts only, by the functions of Customize's own forms; the words
 * are of the tests only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const company_rule_fixture_js_1 = require("./company-rule-fixture.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.HIRE = 'custom_hires';
exports.YARD = 'custom_yards';
exports.DELIVERY = 'custom_deliveries';
exports.COLLECTION = 'custom_collections';
exports.LATER = 'custom_late_deliveries';
exports.LOAN = 'custom_loans';
exports.VISIT = 'custom_repair_visits';
exports.REPORT = 'custom_job_reports';
exports.JOB = 'custom_work_order';
const NAME = { label: 'Name', type: 'text', required: true };
const stages = (type, actions) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: 'To do',
    states: [{ label: 'To do' }, { label: 'Done' }],
    transitions: actions.map((label) => ({ label, from: 'To do', to: 'Done' })),
});
/** A step as the form lists it: by its words and the link it follows. */
const does = (type, action, linkLabel, words) => ({
    name: `${action} on ${type}`,
    draft: (authored) => {
        const targets = (0, index_js_1.linkedStepTargets)(authored);
        const offered = targets.find((one) => one.entityId === (0, proof_names_js_1.entity)(type))?.steps;
        const step = offered?.find((one) => one.linkLabel === linkLabel && one.operationLabel === words);
        strict_1.default.ok(step, `${words} is not offered: ${JSON.stringify(offered?.map((one) => [one.linkLabel, one.operationLabel]))}`);
        return (0, index_js_1.draftLinkedStep)(targets, {
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(type),
            action,
            operation: step.operation,
            ...(step.link ? { link: step.link } : {}),
        });
    },
});
/** A type whose link has to be filled, and its action. */
const run = (label, type, action, linkLabel = 'Hire', target = (0, proof_names_js_1.entity)(exports.HIRE)) => ({
    name: label,
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)(label, [NAME]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(type), linkLabel, target),
        stages(type, [action]),
    ]),
});
/** Every type is new. A hire needs a customer and a yard, the yard a figure
 * and a number of its own. */
exports.HIRER = [
    {
        name: 'Yards',
        draft: () => (0, three_in_one_setup_js_1.recordType)('Yards', [
            NAME,
            { label: 'Places', type: 'decimal', scale: 0, required: true },
        ]),
    },
    {
        name: 'Yards are numbered',
        draft: () => ({
            kind: 'declareNumbering',
            entity: (0, proof_names_js_1.entity)(exports.YARD),
            label: 'Yard number',
            prefix: 'Y',
            start: '001',
        }),
    },
    {
        name: 'Hires',
        draft: (authored) => {
            const made = (0, index_js_1.draftBookedRecord)(authored, {
                label: 'Hires',
                customer: { target: (0, proof_names_js_1.entity)('party'), label: 'Customer' },
                booked: { newLabel: 'Machines' },
                stages: false,
            }, 1);
            // A hire leaves from a yard: asked in the change that makes the type.
            return (0, three_in_one_setup_js_1.set)([...made.patches, (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.HIRE), 'Yard', (0, proof_names_js_1.entity)(exports.YARD))]);
        },
    },
    run('Deliveries', exports.DELIVERY, 'Delivered'),
    run('Collections', exports.COLLECTION, 'Collected'),
    does(exports.DELIVERY, 'Delivered', 'Hire', 'Hand over Machines'),
    does(exports.COLLECTION, 'Collected', 'Hire', 'Return Machines'),
];
exports.REPAIRER = [
    { name: 'Jobs and invoices', draft: () => (0, docgen_fixture_js_1.docgenBillTypes)() },
    {
        name: 'Repair visits',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Repair visits', [NAME]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.VISIT), 'Job', docgen_fixture_js_1.DOCGEN_BILL.order),
            stages(exports.VISIT, ['Finish visit', 'Write up', 'Bill']),
            (0, three_in_one_setup_js_1.recordType)('Job reports', [NAME]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.REPORT), 'Job', docgen_fixture_js_1.DOCGEN_BILL.order),
        ]),
    },
    {
        name: 'A report about a job',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make report',
            source: docgen_fixture_js_1.DOCGEN_BILL.order,
            target: {
                kind: 'create',
                entity: (0, proof_names_js_1.entity)(exports.REPORT),
                backLink: (0, proof_names_js_1.relation)(`${exports.REPORT}_job`),
                header: [{ from: (0, proof_names_js_1.field)(`${exports.JOB}_name`), to: (0, proof_names_js_1.field)(`${exports.REPORT}_name`) }],
                repeat: 'eachPress',
            },
        }),
    },
    {
        name: 'Jobs are billed',
        draft: () => {
            const bill = (0, docgen_fixture_js_1.billWorkOrder)();
            const target = bill.target;
            const { role, taxCode, ...lines } = target.lines;
            void role;
            void taxCode;
            return { ...bill, target: { ...target, lines } };
        },
    },
    does(exports.VISIT, 'Finish visit', 'Job', 'Finish'),
    does(exports.VISIT, 'Write up', 'Job', 'Make report'),
    does(exports.VISIT, 'Bill', 'Job', 'Bill work order'),
];
/** A company rule moves a loader its record must name: the check asks no rule. */
exports.RULED_HIRES = {
    name: 'Hires of a loader',
    draft: () => (0, three_in_one_setup_js_1.set)((0, company_rule_fixture_js_1.hireDesign)().map((patch) => patch.kind === 'addLink' && patch.entity === company_rule_fixture_js_1.HIRE
        ? { ...patch, required: true }
        : patch)),
};
exports.LOADER_RULE = {
    name: 'A loader with many hours goes to service',
    draft: () => (0, company_rule_fixture_js_1.cleaningRule)({ steps: [(0, company_rule_fixture_js_1.serviceStep)()] }),
};
/** A second change: hires are live by now, and may be read. */
exports.LATER_STEPS = [
    run('Late deliveries', exports.LATER, 'Delivered late'),
    does(exports.LATER, 'Delivered late', 'Hire', 'Hand over Machines'),
    // Jobs are live too, and lend a machine from now on: the right to hand it
    // over is new, the right to read jobs is not.
    {
        name: 'A job lends a machine',
        draft: (authored) => (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(authored), (0, index_js_1.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: docgen_fixture_js_1.DOCGEN_BILL.order,
                resourceEntityId: (0, proof_names_js_1.entity)('custom_machines'),
                role: 'loan',
                roleLabel: 'Lent machine',
                fulfilment: 'tracked',
                maxBackdateDays: 1,
            },
        }, []),
    },
    run('Loans', exports.LOAN, 'Lent', 'Job', docgen_fixture_js_1.DOCGEN_BILL.order),
    does(exports.LOAN, 'Lent', 'Job', 'Hand over Lent machine'),
];
