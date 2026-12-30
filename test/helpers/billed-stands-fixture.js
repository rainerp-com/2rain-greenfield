"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STANDS_STEPS = exports.FREE_STEPS = exports.OUTSIDE = exports.PERMIT = exports.FITTED = exports.FITTING = exports.REPAIR_STEPS = exports.PHASE_PRICE = exports.PHASE = exports.CREDIT = exports.LOANER = exports.AGREED = exports.COSTS = exports.REPAIR = void 0;
/**
 * BILLED-STANDS-1: one company with two kinds of work, every change drafted by
 * a function Customize's own forms call. "Projects" are agreed in sections and
 * billed in shares (`proof2-make-contract.ts`). "Repairs" are billed by what
 * was done: other costs and clocked time, and, where a price was agreed, that
 * price up to a percent. Both are words of a test only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const document_generation_js_1 = require("../../packages/customization/src/document-generation.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.REPAIR = 'custom_repairs';
exports.COSTS = `${exports.REPAIR}_lines`;
exports.AGREED = `${exports.REPAIR}_agreed_price`;
exports.LOANER = 'custom_loaners';
exports.CREDIT = 'custom_credit_notes';
const stored = { kind: 'stored', fieldLabel: 'Currency' };
const list = (label, amount) => ({
    kind: 'addLineTable',
    entity: (0, proof_names_js_1.entity)(exports.REPAIR),
    label,
    fields: [
        { label: 'Work', type: 'text', required: true },
        { label: amount, type: 'money', currency: stored, required: true },
    ],
});
const billedIn = ['open', 'completed'].map((one) => `${proof_names_js_1.N}state.${exports.REPAIR}_${one}`);
/** Its IDs are given beside the buttons that are there, as Save gives them. */
const beside = (authored, member) => {
    const taken = new Set(authored.operations.map(({ operationId }) => operationId));
    return {
        ...member,
        ids: (0, document_generation_js_1.deriveGenerationIds)(member, (id) => taken.has(id)),
    };
};
exports.PHASE = 'custom_phases';
exports.PHASE_PRICE = `${exports.PHASE}_lines`;
/** Review round 2: a design whose owner marked no stage. Nothing says that
 * Closed ends the work, or that New takes it back: both are only told of. */
const UNMARKED_STEPS = [
    {
        name: 'Phases, without a mark',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Phases', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PHASE), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.PHASE),
                label: 'Prices',
                fields: [
                    { label: 'Work', type: 'text', required: true },
                    {
                        label: 'Agreed',
                        type: 'money',
                        currency: stored,
                        required: true,
                    },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.PHASE),
                initial: 'New',
                states: [{ label: 'New' }, { label: 'Work' }, { label: 'Closed' }],
                transitions: [
                    { label: 'Start', from: 'New', to: 'Work' },
                    { label: 'Close', from: 'Work', to: 'Closed' },
                    { label: 'Open again', from: 'Closed', to: 'Work' },
                    { label: 'Back to quote', from: 'Closed', to: 'New' },
                ],
            },
        ]),
    },
    {
        name: 'The price of a phase is billed up to a percent',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.PHASE) &&
                one.document === (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.PHASE_PRICE}_agreed`));
            strict_1.default.equal(offers.length, 1, 'one way to bill a phase');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill phase', {}, undefined, [`${proof_names_js_1.N}state.${exports.PHASE}_work`]).member;
        },
    },
];
exports.REPAIR_STEPS = [
    {
        name: 'Repairs',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Repairs', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Hour price', type: 'money', currency: stored },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.REPAIR), 'Customer', (0, proof_names_js_1.entity)('party')),
            (0, three_in_one_setup_js_1.recordType)('Loaners', [
                { label: 'Name', type: 'text', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.REPAIR), 'Loaner', (0, proof_names_js_1.entity)(exports.LOANER), false),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.LOANER),
                initial: 'Out',
                states: [
                    { label: 'Out' },
                    { label: 'Back', role: 'success' },
                    { label: 'Retired', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Give back', from: 'Out', to: 'Back' },
                    { label: 'Lend', from: 'Back', to: 'Out' },
                    { label: 'Retire', from: 'Back', to: 'Retired', cancels: true },
                ],
            },
            list('Costs', 'Sold at'),
            list('Agreed price', 'Agreed'),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.REPAIR),
                initial: 'Draft',
                states: [
                    { label: 'Draft' },
                    { label: 'Open', role: 'inProgress' },
                    { label: 'Completed', role: 'success' },
                    { label: 'Closed', role: 'success' },
                    { label: 'Cancelled', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Open', from: 'Draft', to: 'Open' },
                    { label: 'Back to draft', from: 'Open', to: 'Draft' },
                    { label: 'Complete', from: 'Open', to: 'Completed' },
                    { label: 'Reopen', from: 'Completed', to: 'Open' },
                    { label: 'Close', from: 'Completed', to: 'Closed' },
                    {
                        label: 'Close and take back',
                        from: 'Completed',
                        to: 'Closed',
                    },
                    { label: 'Open again', from: 'Closed', to: 'Completed' },
                    { label: 'Cancel', from: 'Open', to: 'Cancelled', cancels: true },
                ],
            },
            {
                kind: 'extendLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.REPAIR),
                states: [],
                transitions: [],
                editableIn: ['Draft', 'Open'],
            },
        ]),
    },
    {
        name: 'One way to close also takes the loaner back',
        draft: () => ({
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(exports.REPAIR),
            action: 'Close and take back',
            link: (0, proof_names_js_1.relation)(`${exports.REPAIR}_loaner`),
            operation: `${proof_names_js_1.N}operation.${exports.LOANER}_action_give_back`,
        }),
    },
    {
        name: 'People clock in on a repair',
        draft: (authored) => (0, index_js_1.timeEntriesChange)(authored, { entityId: (0, proof_names_js_1.entity)(exports.REPAIR) }),
    },
    {
        name: 'Costs are billed whole',
        draft: (authored) => {
            const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.REPAIR) &&
                one.document === (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.COSTS}_sold_at`));
            strict_1.default.equal(offers.length, 1, 'one way to bill the costs');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill costs', {}, undefined, billedIn).member;
        },
    },
    {
        name: 'An agreed price is billed up to a percent',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.REPAIR) &&
                one.document === (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.AGREED}_agreed`));
            strict_1.default.equal(offers.length, 1, 'one way to bill the agreed price');
            return beside(authored, (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill agreed price', {}, undefined, billedIn).member);
        },
    },
    {
        name: 'Time is billed at the price of the repair',
        draft: (authored) => {
            const offers = (0, index_js_1.timeBillingTargets)(authored);
            const offer = offers.find(({ mapping, rates }) => mapping.startsWith(`["${(0, proof_names_js_1.entity)(exports.REPAIR)}","${(0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL)}"`) &&
                rates.some(({ label }) => /Hour price/u.test(label)));
            strict_1.default.ok(offer, JSON.stringify(offers));
            return (0, index_js_1.draftTimeBilling)([offer], 'Bill time', {
                mapping: offer.mapping,
                rate: offer.rates.find(({ label }) => /Hour price/u.test(label)).id,
                rounding: 'exact',
                detail: 'entry',
            });
        },
    },
    {
        name: 'Credit notes, line by line',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Credit notes', {
            target: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL),
            applicationLabel: 'Credit uses',
            prefix: 'CN',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }),
    },
    ...UNMARKED_STEPS,
];
const guard = (type, action, requires) => ({
    name: `${type} ${action} waits`,
    draft: () => ({ kind: 'guardMove', entity: (0, proof_names_js_1.entity)(type), action, requires }),
});
exports.FITTING = 'custom_fittings';
exports.FITTED = `${exports.FITTING}_lines`;
exports.PERMIT = 'custom_permits';
exports.OUTSIDE = 'custom_outside_bill';
/**
 * Review round 1: what ordinary designs share. A loaner is lent again, or
 * retired, once every repair it was lent for is closed, or there is none. A
 * fitting begins once its permits are Released, the one stage its rule names;
 * its button names no stages.
 */
exports.FREE_STEPS = [
    ...proof2_make_contract_js_1.CONTRACT_STEPS.filter(({ name }) => name === 'Bills'),
    ...exports.REPAIR_STEPS,
    ...['Lend', 'Retire'].map((action) => guard(exports.LOANER, action, {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.REPAIR}_loaner`),
        states: ['Closed'],
        whenNone: 'allow',
    })),
    {
        name: 'Fittings and their permits',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Fittings', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.FITTING), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.FITTING),
                label: 'Parts',
                fields: [
                    { label: 'Work', type: 'text', required: true },
                    {
                        label: 'Sold at',
                        type: 'money',
                        currency: stored,
                        required: true,
                    },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.FITTING),
                initial: 'New',
                states: [
                    { label: 'New' },
                    { label: 'In work', role: 'inProgress' },
                    { label: 'Cancelled', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Begin', from: 'New', to: 'In work' },
                    {
                        label: 'Cancel',
                        from: 'In work',
                        to: 'Cancelled',
                        cancels: true,
                    },
                ],
            },
            (0, three_in_one_setup_js_1.recordType)('Permits', [
                { label: 'Name', type: 'text', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PERMIT), 'Fitting', (0, proof_names_js_1.entity)(exports.FITTING), false),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.PERMIT),
                initial: 'New',
                states: [
                    { label: 'New' },
                    { label: 'Released', role: 'inProgress' },
                    { label: 'Done', role: 'success' },
                    { label: 'Cancelled', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Release', from: 'New', to: 'Released' },
                    { label: 'Finish', from: 'Released', to: 'Done' },
                    {
                        label: 'Call off',
                        from: 'Released',
                        to: 'Cancelled',
                        cancels: true,
                    },
                    { label: 'Annul', from: 'Done', to: 'Cancelled', cancels: true },
                ],
            },
        ]),
    },
    guard(exports.FITTING, 'Begin', {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.PERMIT}_fitting`),
        states: ['Released'],
    }),
    {
        name: 'A fitting is billed by a button that names no stages',
        draft: (authored) => {
            const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.FITTING) && one.document === (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL));
            strict_1.default.equal(offers.length, 1, 'one way to bill a fitting');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill parts', {}).member;
        },
    },
    {
        name: 'Bills of suppliers',
        draft: () => (0, three_in_one_setup_js_1.set)((0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.OUTSIDE), 'Outside bill', (0, proof_names_js_1.entity)('party'), 'OB', 'debit', 'payable')),
    },
];
/** Without deposits, papers and tasks, which nothing here asks for. */
exports.STANDS_STEPS = [
    ...proof2_make_contract_js_1.CONTRACT_STEPS.filter(({ name }) => !/Deposits held|quote on paper|custom_deposits/u.test(name)),
    ...exports.REPAIR_STEPS,
];
