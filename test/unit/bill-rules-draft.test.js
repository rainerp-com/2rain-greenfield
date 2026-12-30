"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STAGE-BILLS-1: the forms “What the lines of a bill are” and “When this stage
 * is reached, prepare the bill”, over the repair shop of the PostgreSQL test:
 * what they offer, what they write, what the approver reads, and what is
 * refused in words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const bill_rules_draft_js_1 = require("../../packages/customization/src/bill-rules-draft.js");
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const stage_bills_sections_js_1 = require("../helpers/stage-bills-sections.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_stock_steps_js_1 = require("../helpers/proof2-repair-stock-steps.js");
const stage_bills_steps_js_1 = require("../helpers/stage-bills-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const bought_cost_steps_js_1 = require("../helpers/bought-cost-steps.js");
const bought_cost_read_js_1 = require("../../packages/postgres-provider/src/bought-cost-read.js");
const authored = (0, three_in_one_setup_js_1.composeSteps)(stage_bills_steps_js_1.SHOP_BEFORE).authored;
const buttons = (0, bill_rules_draft_js_1.billRuleButtons)(authored);
const costs = buttons.find(({ label }) => label === 'Bill costs');
(0, node_test_1.default)('it offers listed values, and an agreed total only for amounts', () => {
    strict_1.default.deepEqual(buttons.map(({ label, mayTotal }) => [label, mayTotal]).sort(), [
        ['Bill costs', true],
        ['Bill what was taken', false],
    ]);
    strict_1.default.deepEqual(costs.choices.map(({ id, options }) => [id, options.length]), [[stage_bills_steps_js_1.KIND, 4]]);
    strict_1.default.equal(costs.books, false, 'a job of this shop books nothing');
    strict_1.default.deepEqual(costs.costs
        .map(({ label }) => label)
        .filter((one) => /xpected|Came/u.test(one)), ['Expected', 'Came in at']);
    strict_1.default.equal(costs.now, null);
});
(0, node_test_1.default)('the form sends back exactly the rules it shows', () => {
    const sent = (0, customize_screen_js_1.billRulesSubmission)(buttons, {
        billRules: costs.button,
        billChoice: stage_bills_steps_js_1.KIND,
        [`is:${(0, stage_bills_steps_js_1.kind)('agreed_total')}`]: 'agreed',
        [`is:${(0, stage_bills_steps_js_1.kind)('extra')}`]: 'extra',
        [`is:${(0, stage_bills_steps_js_1.kind)('ours')}`]: 'never',
        [`is:${(0, stage_bills_steps_js_1.kind)('ordinary')}`]: '',
        differenceExpected: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_expected`),
        differenceActual: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_came_in_at`),
        differencePercent: '20',
    });
    strict_1.default.deepEqual(sent, { button: costs.button, rules: stage_bills_steps_js_1.SHOP_RULES });
    strict_1.default.deepEqual((0, bill_rules_draft_js_1.draftBillRules)(buttons, sent).target, {
        kind: 'rules',
        button: costs.button,
        rules: stage_bills_steps_js_1.SHOP_RULES,
    });
    // Nothing said takes all of it off.
    strict_1.default.equal((0, customize_screen_js_1.billRulesSubmission)(buttons, { billRules: costs.button }).rules, null);
    strict_1.default.throws(() => (0, customize_screen_js_1.billRulesSubmission)(buttons, {
        billRules: costs.button,
        differenceExpected: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_expected`),
    }), /needs both amounts/u);
    strict_1.default.throws(() => (0, bill_rules_draft_js_1.draftBillRules)(buttons, { button: 'another', rules: null }), /Choose a listed button/u);
});
const refusalOf = (rules) => {
    const design = authored;
    const button = authored.documentGenerations.find((one) => one.label === 'Bill costs');
    return (0, document_generation_js_1.billRulesProblem)(design, { ...button, rules });
};
(0, node_test_1.default)('what cannot be meant is refused in words', () => {
    const marks = { fieldId: stage_bills_steps_js_1.KIND };
    strict_1.default.equal(refusalOf(stage_bills_steps_js_1.SHOP_RULES), null);
    for (const [rules, words] of [
        [
            { marks: { ...marks, agreed: [(0, stage_bills_steps_js_1.kind)('extra')], extra: [(0, stage_bills_steps_js_1.kind)('extra')] } },
            /one meaning/u,
        ],
        [
            {
                marks: {
                    ...marks,
                    agreed: [(0, stage_bills_steps_js_1.kind)('extra')],
                    waits: [{ optionId: (0, stage_bills_steps_js_1.kind)('extra'), until: { kind: 'back' } }],
                },
            },
            /Only an ordinary line or an extra can wait/u,
        ],
        [
            {
                marks: {
                    ...marks,
                    waits: [{ optionId: (0, stage_bills_steps_js_1.kind)('extra'), until: { kind: 'back' } }],
                },
            },
            /books nothing, so nothing of it comes back/u,
        ],
        [{ marks: { ...marks, agreed: ['nowhere'] } }, /one meaning/u],
        [
            {
                difference: {
                    expectedFieldId: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_expected`),
                    actualFieldId: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_expected`),
                    percent: '20',
                },
            },
            /two amounts/u,
        ],
        [{ deposit: { fieldId: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_expected`) } }, /billed in shares/u],
        [
            { upTo: [{ stateId: `${proof_names_js_1.N}state.${proof_jobs_js_1.JOB}_completed`, percent: '40' }] },
            /does not bill in shares/u,
        ],
    ])
        strict_1.default.match(String(refusalOf(rules)), words);
});
(0, node_test_1.default)('the approver reads what each mark does, and how far it reaches', () => {
    const button = authored.documentGenerations.find((one) => one.label === 'Bill costs');
    const said = (0, bill_rules_draft_js_1.billRulesSentences)(authored, {
        ...button,
        rules: stage_bills_steps_js_1.SHOP_RULES,
    }).join('\n');
    strict_1.default.match(said, /“Kind” is “Agreed total” is the agreed total/u);
    strict_1.default.match(said, /by no button and no action/u);
    strict_1.default.match(said, /linked to it come beside it/u);
    strict_1.default.match(said, /also “Ordinary”, is an ordinary line/u);
    strict_1.default.match(said, /The bill never shows a cost or the percentage/u);
    strict_1.default.match((0, bill_rules_draft_js_1.billRulesSentences)(authored, button).join('\n'), /bills every line again/u);
});
(0, node_test_1.default)('a stage writes one ordinary step for each button, and the way back', () => {
    const targets = (0, bill_rules_draft_js_1.stageBillTargets)(authored);
    const jobs = targets.find((one) => one.entity === (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB));
    const complete = jobs.actions.find((one) => one.action === 'Complete');
    strict_1.default.deepEqual(complete.bills, [
        'Bill what was taken',
        'Bill costs',
        'Bill time',
    ]);
    strict_1.default.deepEqual(complete.backs.map(({ action }) => action), ['Reopen', 'Undo complete']);
    const { member, sentences } = (0, bill_rules_draft_js_1.draftStageBill)(targets, {
        entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
        action: 'Complete',
        back: 'Undo complete',
    });
    const { patches } = member;
    strict_1.default.deepEqual(patches.map(({ kind: of, action, whenNothing, undoes }) => [
        of,
        action,
        whenNothing ?? undoes,
    ]), [
        ['addLinkedStep', 'Complete', 'goOn'],
        ['addLinkedStep', 'Complete', 'goOn'],
        ['addLinkedStep', 'Complete', 'goOn'],
        ['addLinkedStep', 'Undo complete', `${proof_names_js_1.N}transition.${proof_jobs_js_1.JOB}_complete`],
    ]);
    strict_1.default.match(sentences.join('\n'), /Nothing is issued and nothing is sent/u);
    strict_1.default.match(sentences.join('\n'), /an automation, an import or the assistant/u);
    strict_1.default.throws(() => (0, bill_rules_draft_js_1.draftStageBill)(targets, {
        entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
        action: 'Complete',
        back: 'Cancel',
    }), /leads straight back/u);
});
(0, node_test_1.default)('a deposit follows only lines whose button names its stages', () => {
    const deal = (0, three_in_one_setup_js_1.composeSteps)(stage_bills_sections_js_1.SECTION_STEPS).authored;
    const button = deal.documentGenerations.find(({ label }) => label === 'Bill up to');
    strict_1.default.ok(button.gateStateIds?.length);
    strict_1.default.equal((0, document_generation_js_1.billRulesProblem)(deal, button), null);
    // 1,000.00 would come off the first of two sections whole.
    const anywhere = { ...button };
    delete anywhere.gateStateIds;
    strict_1.default.match(String((0, document_generation_js_1.billRulesProblem)(deal, anywhere)), /Say first in which stages “Bill up to” bills/u);
});
(0, node_test_1.default)('LAST-RULES-1: the supplier’s bill as what a line did cost', () => {
    const trips = (0, three_in_one_setup_js_1.composeSteps)(bought_cost_steps_js_1.TRIP_BEFORE).authored;
    const [charge] = (0, bill_rules_draft_js_1.billRuleButtons)(trips);
    // Both ways round, and never a link that leads to no ordered line.
    strict_1.default.deepEqual(charge.bought, [
        { id: (0, proof_names_js_1.relation)(bought_cost_steps_js_1.BY_ERRAND), label: 'Asked for as (Wishes)' },
        { id: (0, proof_names_js_1.relation)(bought_cost_steps_js_1.BY_WISH), label: 'Wishes by “For the errand”' },
    ]);
    strict_1.default.deepEqual(costs.bought, [], 'the shop orders nothing for a line');
    const rules = (0, bought_cost_steps_js_1.tripRules)(bought_cost_steps_js_1.BY_ERRAND);
    const sent = (0, customize_screen_js_1.billRulesSubmission)([charge], {
        billRules: charge.button,
        billChoice: rules.marks.fieldId,
        [`is:${bought_cost_steps_js_1.FIXED}`]: 'agreed',
        differenceExpected: rules.difference.expectedFieldId,
        differenceActual: rules.difference.actualFieldId,
        differenceBought: (0, proof_names_js_1.relation)(bought_cost_steps_js_1.BY_ERRAND),
        differencePercent: '20',
    });
    strict_1.default.deepEqual(sent.rules, rules);
    const design = trips;
    const button = trips.documentGenerations.find((one) => one.operationId === charge.button);
    strict_1.default.equal((0, document_generation_js_1.billRulesProblem)(design, { ...button, rules }), null);
    strict_1.default.match(String((0, document_generation_js_1.billRulesProblem)(design, {
        ...button,
        rules: (0, bought_cost_steps_js_1.tripRules)(`${bought_cost_steps_js_1.WISH}_for_the_trip`),
    })), /lines of an order whose cost counts/u);
    // Without “Ordered cost” nothing says what an ordered line is.
    const bare = structuredClone(trips);
    delete bare.orderedCosts;
    strict_1.default.match(String((0, document_generation_js_1.billRulesProblem)(bare, { ...button, rules })), /Say that first: “Ordered cost”/u);
    const words = (0, bill_rules_draft_js_1.billRulesSentences)(trips, { ...button, rules }).join('\n');
    strict_1.default.match(words, /Where “Turned out” is empty, it is what suppliers billed for what is linked to the line by “Asked for as”/u);
    strict_1.default.match(words, /A figure a person typed counts instead/u);
    strict_1.default.doesNotMatch((0, bill_rules_draft_js_1.billRulesSentences)(trips, { ...button, rules: (0, bought_cost_steps_js_1.tripRules)() }).join('\n'), /suppliers/u);
});
(0, node_test_1.default)('LAST-RULES-1: only a release that reads suppliers’ bills needs it', () => {
    // BUTTON-ACTS-2: the buttons that come with invoices need a later reader of
    // their own, which would hide this one.
    const withoutButtons = (design) => {
        for (const surface of design.surfaces)
            delete surface.popupActions;
    };
    const needsIt = (by) => JSON.stringify((0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)((0, bought_cost_steps_js_1.tripSteps)(by)), withoutButtons).compiled).includes(`"minimumVersion":${String(document_generation_js_1.DOCGEN_BOUGHT_SURFACE_READER)}`);
    strict_1.default.equal(needsIt(), false);
    strict_1.default.equal(needsIt(bought_cost_steps_js_1.BY_ERRAND), true);
});
(0, node_test_1.default)('LAST-RULES-1: whose figure counts, and what is owed by it', () => {
    const line = {
        price: 14400n,
        expected: 12000n,
        typed: null,
        bought: {
            cents: 13500n,
            currency: 'CAD',
            toCome: 0n,
            mayCome: false,
            passedOver: false,
        },
        agreed: false,
        currency: 'CAD',
    };
    const rule = (0, bought_cost_steps_js_1.tripRules)(bought_cost_steps_js_1.BY_ERRAND).difference;
    const of = (more) => {
        const { owed, why } = (0, bought_cost_read_js_1.differenceOf)(rule, { ...line, ...more });
        return [owed, why ?? null];
    };
    strict_1.default.deepEqual(of({}), [1800n, null]);
    strict_1.default.deepEqual(of({ typed: 13000n }), [1200n, 'typed']);
    // The same figure typed: nothing to say. 0.00 is a figure too.
    strict_1.default.deepEqual(of({ typed: 13500n }), [1800n, null]);
    strict_1.default.deepEqual(of({ typed: 0n }), [-14400n, 'typed']);
    strict_1.default.deepEqual(of({ bought: undefined }), [null, null]);
    strict_1.default.deepEqual(of({ bought: { byHand: 'shared', passedOver: false } }), [
        null,
        'shared',
    ]);
    strict_1.default.deepEqual(of({ currency: 'USD' }), [null, 'currency']);
    strict_1.default.deepEqual(of({ bought: { byHand: 'unit', passedOver: false } }), [
        null,
        'unit',
    ]);
    strict_1.default.deepEqual(of({ bought: { nothing: true, passedOver: true } }), [
        null,
        null,
    ]);
    strict_1.default.deepEqual(of({ agreed: true }), [null, null]);
    strict_1.default.deepEqual(of({ price: 15000n }), [null, null]);
});
(0, node_test_1.default)('LAST-RULES-1: a list one sees only one’s own records of is not read', async () => {
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)((0, bought_cost_steps_js_1.tripSteps)(bought_cost_steps_js_1.BY_ERRAND))).compiled).application;
    const of = (family) => (0, serving_gateways_js_1.projectionBinding)(compiled, family);
    const view = {
        projections: {
            operation: of(index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
            query: {
                ...of(index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
                familyId: request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
                payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
            },
        },
    };
    const types = [bought_cost_steps_js_1.NOTE, `${bought_cost_steps_js_1.NOTE}_lines`, bought_cost_steps_js_1.WISH].map((one) => (0, proof_names_js_1.entity)(one));
    const get = (type) => `${type.replace(':entity.', ':query.')}_get`;
    const unread = (own, denied) => (0, bought_cost_read_js_1.boughtUnread)(view, {
        previewEligibility: (_, queryId) => Promise.resolve(queryId === denied ? 'ineligible' : 'eligible'),
        previewOwnRecordsOnly: (_, queryId) => Promise.resolve(queryId === own),
    }, 'a company', types);
    strict_1.default.deepEqual(await unread(null, null), []);
    strict_1.default.deepEqual(await unread(get(types[0]), null), [types[0]]);
    strict_1.default.deepEqual(await unread(null, get(types[2])), [types[2]]);
});
