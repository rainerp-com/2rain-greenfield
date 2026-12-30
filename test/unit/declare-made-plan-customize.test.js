"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MADE-PLAN-1: the declaration "the plan for made parts makes these", its
 * refusals, its sentences, and the form and the drafter.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const made_plan_read_js_1 = require("../../packages/postgres-provider/src/made-plan-read.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const declare_made_plan_js_1 = require("../../packages/customization/src/apply/declare-made-plan.js");
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const buying_orders_js_1 = require("../helpers/buying-orders.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const plain = (0, made_plan_js_1.withoutPlan)();
const planned = (0, part_for_record_designs_js_1.changed)(plain, made_plan_js_1.PLANNING_DAYS);
const listOf = (authored) => authored.surfaces.find((s) => String(s.surfaceId).endsWith(':surface.item_buying_list')).list;
const refused = (authored, patch, expected = 'CUSTOMIZE_MADE_PLAN_INVALID') => {
    const applied = customization.applyCustomizationPatches(authored, [customization.CustomizationPatchSchema.parse(patch)], undefined, true);
    strict_1.default.equal(applied.status, 'refused');
    strict_1.default.equal(applied.code, expected);
    return applied.message;
};
(0, node_test_1.default)('one key on the Buying worklist, and nothing without it', () => {
    strict_1.default.equal((0, index_js_1.madePlanOf)(plain), null);
    const plan = (0, index_js_1.madePlanOf)((0, index_js_1.normalizeApplicationPackage)(planned));
    strict_1.default.equal(plan.flow.direction, 'demand');
    strict_1.default.deepEqual(listOf(planned).madePlan, {
        figure: (0, index_js_1.itemFlowsOf)(plain).find((f) => f.recordQueryId.includes(part_for_record_designs_js_1.JOB))
            .figureId,
        makes: made_plan_js_1.PLANNING.makes,
        quantity: made_plan_js_1.PLANNING.quantity,
        name: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_name`),
        due: made_plan_js_1.DUE,
        place: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_location`),
        partsList: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_list`),
        lineNumber: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_line_number`),
        description: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_description`),
        draft: `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_draft`,
        neededOn: made_plan_js_1.NEEDED_ON,
    });
    // Nothing else moves, and it goes away without a trace.
    const { madePlan, ...rest } = listOf(planned);
    strict_1.default.ok(madePlan);
    strict_1.default.deepEqual(rest, listOf(plain));
    strict_1.default.deepEqual((0, part_for_record_designs_js_1.changed)(planned, {
        kind: made_plan_js_1.PLANNING.kind,
        entity: made_plan_js_1.PLANNING.entity,
        planning: 'no',
    }), plain);
});
(0, node_test_1.default)('what it refuses, each in words', () => {
    strict_1.default.match(refused((0, buying_orders_js_1.withBuying)(), made_plan_js_1.PLANNING), /First make a parts list that links to the item it makes/u);
    strict_1.default.match(refused((0, part_for_record_designs_js_1.changed)(plain, {
        kind: buying_orders_js_1.BUYING.kind,
        entity: buying_orders_js_1.BUYING.entity,
        ordering: 'no',
    }), made_plan_js_1.PLANNING), /First choose which orders the Buying worklist makes/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.PLANNING, entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER) }), /whose lines count as promised/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.PLANNING, makes: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_location`) }), /to the item it makes/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.PLANNING, quantity: made_plan_js_1.DUE }), /says how many/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.PLANNING, due: made_plan_js_1.NEEDED_ON }), /to be ready/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.PLANNING, neededOn: made_plan_js_1.DUE }), /for when they are needed/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.PLANNING, planning: 'no' }), /nothing to take off/u);
    strict_1.default.match(refused(planned, made_plan_js_1.PLANNING_DAYS), /in this way already/u);
    // A second kind would not see what the first one makes.
    const both = [
        {
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(made_plan_js_1.SALE),
            label: 'Makes',
            target: (0, part_for_record_designs_js_1.entity)('item'),
        },
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(made_plan_js_1.SALE),
            field: { label: 'How many', type: 'decimal', scale: 2 },
        },
    ].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), planned);
    strict_1.default.match(refused(both, {
        ...made_plan_js_1.PLANNING,
        entity: (0, part_for_record_designs_js_1.entity)(made_plan_js_1.SALE),
        makes: (0, part_for_record_designs_js_1.relation)(`${made_plan_js_1.SALE}_makes`),
        quantity: (0, part_for_record_designs_js_1.field)(`${made_plan_js_1.SALE}_how_many`),
    }), /The plan makes Jobs already\. Take that off first/u);
    // The orders it drafts cannot go from under it.
    strict_1.default.match(refused(planned, { kind: buying_orders_js_1.BUYING.kind, entity: buying_orders_js_1.BUYING.entity, ordering: 'no' }, 'CUSTOMIZE_BUYING_ORDERS_INVALID'), /Take that plan off first/u);
});
(0, node_test_1.default)('the approver reads what it does, and that it adds no permission', () => {
    const said = (0, declare_made_plan_js_1.madePlanSentences)(plain, planned);
    strict_1.default.equal(said.length, 4);
    strict_1.default.match(said[0], /“Jobs”, “Client orders” and on open sales orders/u);
    strict_1.default.match(said[1], /nothing is started, sent, received or posted/u);
    strict_1.default.match(said[2], /is “Needed on”; the latest day/u);
    strict_1.default.match((0, declare_made_plan_js_1.madePlanSentences)(plain, (0, part_for_record_designs_js_1.changed)(plain, made_plan_js_1.PLANNING))[2], /says no latest day/u);
    strict_1.default.match(said[3], /No permission is added/u);
    strict_1.default.deepEqual((0, declare_made_plan_js_1.madePlanSentences)(planned, planned), []);
    strict_1.default.match((0, declare_made_plan_js_1.madePlanSentences)(planned, plain)[0], /no longer has/u);
    for (const key of ['permissions', 'operations'])
        strict_1.default.deepEqual(planned[key], plain[key]);
});
(0, node_test_1.default)('the form and the drafter propose the same change', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(plain);
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.madePlanKind, targets);
    strict_1.default.deepEqual(offers.map((o) => o.label), ['Jobs']);
    const { kind, entity: type, ...choices } = made_plan_js_1.PLANNING_DAYS;
    strict_1.default.ok(kind && type && made_plan_js_1.LIST);
    const input = customization.changeKindFormInput(index_js_2.madePlanKind, offers[0], choices);
    strict_1.default.deepEqual(input, made_plan_js_1.PLANNING_DAYS);
    const [built] = customization.changeKindMembers(index_js_2.madePlanKind, input, targets);
    const scored = build_eval_cases_js_1.BUILD_CASES.find((c) => c.id === 'MP01');
    let step = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareMadePlan'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'scripted',
        next() {
            const answer = answers[step++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, scored.request, targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
    strict_1.default.ok(scored.expect.outcome === 'madePlan');
    strict_1.default.equal((0, build_eval_cases_js_1.dueDraftProblem)(scored.expect, result.patch), null);
});
(0, node_test_1.default)('which stages count is what the design names, whatever the lifecycle looks like', () => {
    // A stage nobody gave a meaning between Draft and Open, one with a meaning,
    // a shortcut past both and a way back.
    const stages = (0, part_for_record_designs_js_1.changed)(planned, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [{ label: 'Checked' }, { label: 'Waiting', role: 'inProgress' }],
        transitions: [
            { label: 'Check', from: 'Draft', to: 'Checked' },
            { label: 'Park', from: 'Checked', to: 'Waiting' },
            { label: 'Go on', from: 'Waiting', to: 'Open' },
            { label: 'Start', from: 'Checked', to: 'Open' },
            { label: 'Send back', from: 'Open', to: 'Checked' },
        ],
    });
    const plan = (0, index_js_1.madePlanOf)((0, index_js_1.normalizeApplicationPackage)(stages));
    strict_1.default.equal(plan.draft, `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_draft`);
    // Customize names a stage it adds as one whose lines count; the owner can
    // take it off that list, and then nothing counts there.
    strict_1.default.deepEqual([...plan.flow.states].sort(), ['checked', 'open', 'waiting'].map((s) => `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_${s}`));
    const open = (0, part_for_record_designs_js_1.changed)(stages, {
        kind: 'declareItemFlow',
        schemaVersion: 'v6',
        label: 'Jobs',
        direction: 'demand',
        recordType: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        lines: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_parent`),
        item: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_lines_product`),
        quantity: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_needed`),
        settled: { kind: 'lineStock' },
        states: [`${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_open`],
    });
    const narrowed = (0, index_js_1.madePlanOf)((0, index_js_1.normalizeApplicationPackage)(open));
    strict_1.default.deepEqual(narrowed.flow.states, [`${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_open`]);
    strict_1.default.equal(narrowed.draft, `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_draft`);
});
(0, node_test_1.default)('who sees only their own parts lists, or orders, gets no plan', async () => {
    const design = planned;
    const plan = (0, index_js_1.madePlanOf)(planned);
    const asked = async (own) => (0, made_plan_read_js_1.readMadePlan)({
        connect: () => Promise.reject(new Error('it reads the plan')),
    }, {
        previewEligibility: () => Promise.resolve('eligible'),
        previewOwnRecordsOnly: (_, queryId) => Promise.resolve(own !== null && queryId.includes(own)),
    }, {
        tenantId: '00000000-0000-4000-8000-000000000001',
        environmentId: '00000000-0000-4000-8000-000000000002',
        projections: {
            surface: { payload: planned },
            operation: { payload: planned },
        },
    }, {
        relations: design.relations.map((r) => ({
            relationId: r.relationId,
            sourceEntityId: r.sourceEntity.targetId,
            targetEntityId: r.targetEntity.targetId,
        })),
    }, {
        flow: plan.flow,
        entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        lineEntityId: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`),
    }, '00000000-0000-4000-8000-000000000003', new Map());
    for (const own of [made_plan_js_1.LIST, made_plan_js_1.SALE, part_for_record_designs_js_1.JOB])
        strict_1.default.equal(await asked(own), 'withheld', `${own}: a plan of a part`);
    await strict_1.default.rejects(asked(null));
});
