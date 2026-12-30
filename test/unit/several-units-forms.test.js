"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SEVERAL-UNITS-1, slice 1: a price on a line, by the functions behind the
 * forms. One Generate on the record drafts it, who pays is the record's, and
 * the same thing is never charged twice, whichever of the two is added last.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const billing_family_js_1 = require("../../packages/canonical-model/src/billing-family.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const booked_record_draft_js_1 = require("../../packages/customization/src/booked-record-draft.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const app = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const made = (steps) => {
    const done = (0, three_in_one_setup_js_1.tryStepsOn)(app(), steps);
    strict_1.default.deepEqual(done.failed, []);
    return done.authored;
};
const refused = (steps) => JSON.stringify((0, three_in_one_setup_js_1.tryStepsOn)(app(), steps).failed.at(-1) ?? null);
const drafted = (choice, name = choice.name) => ({
    name,
    draft: (authored) => (0, index_js_2.draftPriceRule)(authored, choice),
});
/** A price of the order itself. */
const OWN = {
    record: (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER),
    name: 'Deposit',
    unit: 'atStart',
    schedule: 'end',
    currency: 'CAD',
    customer: (0, proof_names_js_1.relation)(`${several_units_steps_js_1.ORDER}_customer`),
    currencyField: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_currency`),
    start: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_from`),
    end: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_until`),
    zone: 'America/Edmonton',
    invoice: { target: (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE) },
};
const orderDates = {
    name: 'The order has dates of its own',
    draft: () => ({
        kind: 'changeSet',
        patches: ['From', 'Until'].map((label) => ({
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER) },
            fieldId: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_${label.toLowerCase()}`),
            label,
            required: true,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        })),
    }),
};
const everyType = (authored) => new Set(authored.entities.map((e) => String(e.entityId)));
(0, node_test_1.default)('the one Generate stands on the record, never on its line', () => {
    const authored = made([...several_units_steps_js_1.UNIT_STEPS, several_units_steps_js_1.price]);
    const generates = authored.operations.filter((o) => JSON.stringify(o.effect).includes('billing:capability.generate'));
    strict_1.default.deepEqual(generates.map((o) => [o.operationId, o.readBack.targetId]), [
        [
            `northstar.app:operation.${several_units_steps_js_1.ORDER}_billing_generate`,
            `northstar.app:query.${several_units_steps_js_1.ORDER}_get`,
        ],
    ]);
    const buttons = authored.surfaces.filter((s) => JSON.stringify(s).includes('_billing_generate"'));
    strict_1.default.deepEqual(buttons.map((s) => s.surfaceId), [`northstar.app:surface.${several_units_steps_js_1.ORDER}_detail`]);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)(authored.billingPlans).floor, billing_js_1.BILLING_WITHIN_SURFACE_READER);
    (0, three_in_one_setup_js_1.threeInOneInitial)([...several_units_steps_js_1.UNIT_STEPS, several_units_steps_js_1.price]);
});
(0, node_test_1.default)('who pays and in what currency is offered of the record, by its name', () => {
    const authored = made(several_units_steps_js_1.UNIT_STEPS);
    const offer = (0, index_js_2.priceRuleTargets)(authored, everyType(authored)).find((t) => t.record === (0, proof_names_js_1.entity)(several_units_steps_js_1.UNIT));
    strict_1.default.deepEqual([offer.within, offer.customers, offer.currencies], [
        'Orders',
        [{ id: (0, proof_names_js_1.relation)(`${several_units_steps_js_1.ORDER}_customer`), label: 'Customer (of Orders)' }],
        [{ id: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_currency`), label: 'Currency (of Orders)' }],
    ]);
    // The lines of a built-in record have no page of the owner's to bill from.
    strict_1.default.ok((0, index_js_2.priceRuleTargets)(authored, everyType(authored)).every(({ record }) => record.includes(':entity.custom_')));
});
(0, node_test_1.default)('the change is rebuilt from the choices it states', () => {
    const before = made(several_units_steps_js_1.UNIT_STEPS);
    // As Customize saves it: IDs assigned, its posting pinned.
    const saved = (0, index_js_2.preparePatchForRecording)(several_units_steps_js_1.price.draft(before));
    const after = (0, index_js_2.applyCustomizationPatches)(before, [saved], undefined, true);
    strict_1.default.ok(after.status === 'applied', JSON.stringify(after).slice(0, 400));
    const pinned = (0, index_js_2.pinCompiledPostings)(saved, (0, index_js_1.normalizeApplicationPackage)(after.authored));
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(before, pinned));
    // A stage or a record another hand wrote in is no change of the form's.
    const forged = structuredClone(pinned);
    delete forged.patches.at(-1).within.stages;
    delete forged.patches.at(-1).stages;
    strict_1.default.equal((0, index_js_2.matchesPriceRule)(before, forged), false);
    const said = (0, booked_record_draft_js_1.priceRuleSentences)(before, (0, several_units_steps_js_1.priceOf)()).join(' ');
    for (const words of [
        'A person presses Generate charges on one of the Orders.',
        'Each line of the invoice says which of the Units it is for.',
        'is left out and named; the others are billed.',
        'Of the Units, those that are “Agreed” or “Closed” are billed',
        'sees the sum of all Units on it',
    ])
        strict_1.default.ok(said.includes(words), `${words}\n${said}`);
});
(0, node_test_1.default)('a price of the record joins the Generate of its lines, and the other way', () => {
    for (const steps of [
        [several_units_steps_js_1.price, drafted(OWN)],
        [
            drafted({ ...OWN, invoice: { newLabel: 'Order invoice', prefix: 'OI' } }),
            drafted({ ...(0, several_units_steps_js_1.priceOf)(), invoice: { target: (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE) } }),
        ],
    ]) {
        const all = [...several_units_steps_js_1.UNIT_STEPS, orderDates, ...steps];
        const plans = made(all).billingPlans;
        strict_1.default.equal(new Set(plans.map((p) => p.bindings.drafts.generateOperationId))
            .size, 1);
        (0, three_in_one_setup_js_1.threeInOneInitial)(all);
    }
});
(0, node_test_1.default)('the record and its lines go onto one invoice, in one currency', () => {
    const other = drafted({
        ...OWN,
        invoice: { newLabel: 'Deposit invoice', prefix: 'DI' },
    });
    strict_1.default.match(refused([...several_units_steps_js_1.UNIT_STEPS, orderDates, several_units_steps_js_1.price, other]), /drafts onto one invoice type/u);
    strict_1.default.match(refused([
        ...several_units_steps_js_1.UNIT_STEPS,
        orderDates,
        several_units_steps_js_1.price,
        drafted({ ...OWN, currency: 'USD' }),
    ]), /one currency; its other binding charges in CAD/u);
});
(0, node_test_1.default)('agreed days of the record beside the time of its lines are refused', () => {
    const days = drafted({ ...OWN, name: 'Order days', unit: 'day' });
    strict_1.default.match(refused([...several_units_steps_js_1.UNIT_STEPS, orderDates, several_units_steps_js_1.price, days]), /price rule “Order days” bills the time of the Orders itself/u);
    strict_1.default.match(refused([
        ...several_units_steps_js_1.UNIT_STEPS,
        orderDates,
        drafted({
            ...OWN,
            name: 'Order days',
            unit: 'day',
            invoice: { newLabel: 'Order invoice', prefix: 'OI' },
        }),
        drafted({ ...(0, several_units_steps_js_1.priceOf)(), invoice: { target: (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE) } }),
    ]), /price rule “Order days” bills the time of the Orders itself/u);
});
(0, node_test_1.default)('a fee of the record is no time: it stands beside the time of its lines', () => {
    const authored = made([...several_units_steps_js_1.UNIT_STEPS, orderDates, several_units_steps_js_1.price, drafted(OWN)]);
    strict_1.default.equal((0, billing_family_js_1.chargedTwiceProblem)(authored), null);
    strict_1.default.equal(authored.billingPlans.length, 2);
    strict_1.default.ok(authored.billingPlans.some((p) => p.id === several_units_steps_js_1.RULE));
});
(0, node_test_1.default)('a stage of a line means only what the design says of it', () => {
    const billedIn = (steps) => {
        const plans = made([...steps, several_units_steps_js_1.price]).billingPlans;
        const within = plans
            .map((p) => p.bindings?.drafts
            ?.within)
            .find((one) => one !== undefined);
        return within.stages?.states;
    };
    const state = (label) => `northstar.app:state.${several_units_steps_js_1.UNIT}_${label}`;
    // Stages nobody tied anything to: a line is billed in each of them.
    const unmarked = several_units_steps_js_1.UNIT_STEPS.filter((s) => !/agreed unit books/u.test(s.name));
    strict_1.default.equal(unmarked.length, several_units_steps_js_1.UNIT_STEPS.length - 1);
    strict_1.default.equal(billedIn(unmarked), undefined);
    strict_1.default.deepEqual(billedIn(several_units_steps_js_1.UNIT_STEPS), [state('agreed'), state('closed')]);
    // A shortcut past the agreed stage changes nothing of that.
    const shortcut = several_units_steps_js_1.UNIT_STEPS.map((step) => step.name !== `Stages of ${several_units_steps_js_1.UNIT}`
        ? step
        : {
            ...step,
            draft: (authored) => {
                const lifecycle = step.draft(authored);
                return {
                    ...lifecycle,
                    transitions: [
                        ...lifecycle.transitions,
                        { label: 'Close at once', from: 'Draft', to: 'Closed' },
                    ],
                };
            },
        });
    strict_1.default.deepEqual(billedIn(shortcut), [state('agreed'), state('closed')]);
});
