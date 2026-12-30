"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.oneOfSeveral = oneOfSeveral;
exports.twoLinks = twoLinks;
exports.aDayAtMost = aDayAtMost;
exports.clockRules = clockRules;
exports.lineCredit = lineCredit;
exports.noStep = noStep;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: what no change of Customize sets up, each with
 * the words it is refused in. No database; the cure turns an answer over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const time_clock_js_1 = require("../../packages/customization/src/time-clock.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const proof2_repair_records_js_1 = require("./proof2-repair-records.js");
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const shipped = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const jobs = proof_jobs_js_1.JOB_STEPS.slice(0, proof_jobs_js_1.JOB_STEPS.findIndex(({ name }) => name === 'Pay rates'));
/** Why the last step is refused, after the others went through. */
function refusal(steps, last) {
    const { failed } = (0, three_in_one_setup_js_1.tryStepsOn)(shipped(), [...steps, last]);
    strict_1.default.deepEqual(failed.map(({ name }) => name), [last.name]);
    return failed[0].why;
}
const machines = {
    name: 'Machines',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Machines', ['Number', 'Serial', 'Second serial', 'Plate', 'Make and model'].map((label) => ({ label, type: 'text' }))),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_repair_records_js_1.MACHINE), 'Customer', (0, proof_names_js_1.entity)('party'), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_repair_records_js_1.MACHINE), 'Old customer', (0, proof_names_js_1.entity)('party'), false),
    ]),
};
/** The rule of the compiled application that a design breaks. */
const broken = (run) => {
    try {
        run();
    }
    catch (error) {
        const { diagnostics, message } = error;
        return JSON.stringify(diagnostics ?? message);
    }
    return 'accepted';
};
/** S3, cured by SMALL-GAPS-271: one of four texts that may be empty is asked;
 * with the Number, which is always filled in, the rule would refuse nothing,
 * and it is refused by that field's name. */
function oneOfSeveral() {
    strict_1.default.equal(broken(() => (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)([machines, (0, proof2_repair_records_js_1.oneThing)(5, 1)]))), 'accepted');
    strict_1.default.match(broken(() => (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)([machines, (0, proof2_repair_records_js_1.oneThing)(2)]))), /“Number” must always be filled in, so this rule would never refuse anything\. Leave it out of the rule\./u);
}
/** S5: a link is no value a condition compares. Two links are compared by a rule
 * on an action, also at every save (SMALL-GAPS-275, `links-agree`). */
function twoLinks() {
    const through = (one) => ({
        schemaVersion: 'v6',
        kind: 'path',
        relationIds: [(0, proof_names_js_1.relation)(`${proof2_repair_records_js_1.MACHINE}_${one}`)],
        fieldId: (0, proof_names_js_1.field)('party_number'),
    });
    const same = (0, proof_hire_stock_steps_js_1.rule)('same_customer', proof2_repair_records_js_1.MACHINE, ['create', 'update'], 'number', 'Not theirs.', {
        schemaVersion: 'v6',
        kind: 'comparison',
        operator: 'equal',
        left: through('customer'),
        right: through('old_customer'),
    });
    strict_1.default.match(broken(() => (0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)([machines, same]).authored)), /A rule about a choice, a link or the record behind one is written with “When …, then …”\./u);
}
/** S19: a link to a customer ends within a day. */
function aDayAtMost() {
    const parsed = (0, index_js_1.parseCustomizationPatch)({
        kind: 'declareCustomerLink',
        maximumLifetimeHours: 21 * 24,
    });
    strict_1.default.notEqual(parsed.status, 'parsed');
    strict_1.default.match(JSON.stringify(parsed), /maximumLifetimeHours/u);
}
/** S2 e, S22, S24: one clock a person, and nobody corrects it. */
function clockRules() {
    const days = {
        name: 'Working days',
        draft: () => (0, three_in_one_setup_js_1.recordType)('Working days', [
            { label: 'Name', type: 'text', required: true },
        ]),
    };
    const clocked = {
        name: 'Clocked',
        draft: (authored) => ({
            kind: 'changeSet',
            patches: [
                ...(0, time_clock_js_1.draftTimeEntries)(authored, {
                    entityId: (0, proof_names_js_1.entity)('custom_working_days'),
                }),
            ],
        }),
    };
    const says = (more) => broken(() => (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)([
        days,
        clocked,
        {
            name: 'Time rules',
            draft: () => (0, time_clock_js_1.draftTimeClockRules)('northstar.app', {
                ...time_clock_js_1.RECOMMENDED_TIME_CLOCK_RULES,
                ...more,
            }),
        },
    ])));
    strict_1.default.match(says({ overlap: 'allow' }), /Moving people between jobs is not available yet\./u);
    strict_1.default.match(says({ selfCorrect: 'ownUnapproved' }), /Correcting your own time is not available yet\./u);
}
/** S2 h, cured by CREDIT-LINE-ACCOUNT-1: a credit "line by line" also where
 * the lines choose between two accounts; where they name a job it is refused. */
function lineCredit() {
    const offer = (steps) => (0, index_js_1.draftSettlement)((0, three_in_one_setup_js_1.composeSteps)(steps).authored, 'Credit notes', {
        target: (0, proof_names_js_1.entity)(proof2_repair_stock_steps_js_1.TAXED),
        applicationLabel: 'Credit uses',
        prefix: 'CN',
        creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
    });
    const accounts = {
        name: 'A bill of two accounts',
        draft: () => {
            const patches = (0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(proof2_repair_stock_steps_js_1.TAXED), 'Taxed bill', (0, proof_names_js_1.entity)('party'), 'TB');
            return (0, three_in_one_setup_js_1.set)([
                ...patches.slice(0, -1),
                {
                    ...patches.at(-1),
                    allowedRoleIds: [
                        'northstar.ledger:role.other_income',
                        'northstar.ledger:role.revenue',
                    ],
                    lineChoosesAccount: true,
                },
            ]);
        },
    };
    strict_1.default.ok(offer([proof2_repair_stock_steps_js_1.taxed]), 'one account and no tax: it is offered');
    // S2 g is cured (`proof2-cured`): with tax it is offered as well.
    strict_1.default.ok(offer([proof2_repair_stock_steps_js_1.taxed, proof2_repair_stock_steps_js_1.withTax]), 'one account and tax: it is offered');
    strict_1.default.ok(offer([accounts]), 'two accounts: it is offered');
    strict_1.default.match(linked_document_draft_js_1.LINE_CREDIT_LEFT_OUT, /each lowers the account its own line was billed to\. It is not possible where lines name a job/u);
}
/** S37, S38: Complete takes the bill of what was used; Void does not wait. */
function noStep() {
    const done = proof_jobs_js_1.JOB_STEPS.find(({ name }) => /^A job is completed/u.test(name));
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([...jobs, done]);
    // STAGE-BILLS-1 cured the first half: the button is one of the steps.
    strict_1.default.ok(proof2_repair_stock_steps_js_1.billsOnComplete.draft(authored));
    strict_1.default.match(refusal(jobs, proof2_repair_stock_steps_js_1.voidReason), /\\?"Void\\?" on Job invoice is moved by the system, so it cannot wait for other records\./u);
}
