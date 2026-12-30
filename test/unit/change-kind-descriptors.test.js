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
 * CHANGE-KIND-SCAFFOLD-1: the descriptor parity rows. Every change kind in
 * CHANGE_KINDS gets its rows from its descriptor, so a new kind is checked
 * here without editing this file: the persisted member is registered, each
 * derived registry holds exactly the descriptor's entry, apply dispatches to
 * the descriptor's own apply, and the builder's declarative form proposes
 * the same patch the AI drafter does through draftPatchFromRequest (scripted
 * model: no key, no spend). The fix round adds the merge gate for a
 * scaffolded kind: a descriptor whose apply is still the scaffold's
 * do-nothing stub, or whose drafter text still says TODO, fails here, and
 * each kind's AI-COVERAGE row must state what the registries say.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const authoring_rules_js_1 = require("../../packages/customization/src/authoring-rules.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const upgrade_diagnostics_js_1 = require("../../packages/customization/src/upgrade-diagnostics.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const { authored } = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
const targets = customization.customizationTargets(definition);
const AUDIT_ROWS = new Map((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('docs/execution/audits/AI-COVERAGE.md'), 'utf8')
    .split('\n')
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .filter((cells) => cells.length === 6 && cells[1])
    .map((cells) => [cells[1], cells.slice(2, 5)]));
const outcome = (run) => {
    try {
        return { returned: run() };
    }
    catch (error) {
        return { threw: error.message };
    }
};
for (const descriptor of index_js_2.CHANGE_KINDS) {
    const { kind } = descriptor;
    (0, node_test_1.default)(`${kind}: the persisted member and patch kind are registered`, () => {
        strict_1.default.ok(patch_js_1.CUSTOMIZATION_PATCH_KINDS.includes(kind));
        strict_1.default.ok(patch_js_1.CUSTOMIZATION_MEMBER_SCHEMAS[kind], 'a change-set member schema');
        strict_1.default.equal((0, index_js_2.changeKindDescriptor)(kind), descriptor);
    });
    (0, node_test_1.default)(`${kind}: each derived registry holds the descriptor's entry`, () => {
        const drafted = ai_draft_kinds_js_1.DRAFTER_KINDS[kind];
        strict_1.default.equal(drafted.input, descriptor.drafter.input);
        strict_1.default.equal(drafted.guidance, descriptor.drafter.guidance);
        strict_1.default.deepEqual(drafted.hidden, descriptor.drafter.hidden);
        strict_1.default.equal(ai_draft_kinds_js_1.DRAFTER_SELECTION_SCHEMAS[kind], descriptor.drafter.selection ? descriptor.drafter.input : undefined);
        strict_1.default.deepEqual(authoring_rules_js_1.AUTHORING_RULES[descriptor.refusal.code], descriptor.refusal.rules);
        strict_1.default.equal(customization_service_js_1.REPAIRABLE_REFUSAL_CODES.has(descriptor.refusal.code), descriptor.refusal.repairable, 'the AI drafter repairs exactly what the descriptor allows');
        strict_1.default.equal(upgrade_diagnostics_js_1.UPGRADE_PATCH_KINDS.has(kind), descriptor.upgrade);
    });
    (0, node_test_1.default)(`${kind}: the descriptor is finished (no scaffold stub apply, no TODO in the drafter's text)`, () => {
        strict_1.default.deepEqual((0, index_js_2.unfinishedChangeKind)(descriptor), []);
    });
    (0, node_test_1.default)(`${kind}: its AI-COVERAGE row states what the registries say`, () => {
        strict_1.default.deepEqual(AUDIT_ROWS.get(kind), [
            ai_draft_kinds_js_1.DRAFTER_KIND_NAMES.includes(kind)
                ? `yes (${descriptor.drafter.selection ? 'choice' : 'schema'})`
                : 'no',
            patch_js_1.CUSTOMIZATION_MEMBER_SCHEMAS[kind] ? 'yes' : 'no',
            '-',
        ]);
    });
    (0, node_test_1.default)(`${kind}: the builder offers are the descriptor's offers`, () => {
        if (!descriptor.targets)
            return;
        strict_1.default.deepEqual(JSON.parse(JSON.stringify(targets[descriptor.targets.key] ?? null)), JSON.parse(JSON.stringify(descriptor.targets.offers(definition))));
    });
    (0, node_test_1.default)(`${kind}: apply dispatches to the descriptor's own apply`, () => {
        // Two probes: a member with only its kind, and one repeating a revision
        // ID already in the chain. The dispatched apply and the descriptor's own
        // apply must give the same refusal or the same failure on each.
        const probes = [
            { patch: { kind }, previous: [] },
            {
                patch: { kind, revisionId: 'probe' },
                previous: [{ kind, revisionId: 'probe' }],
            },
        ];
        const context = (previous) => ({
            previous: previous,
            board: { check: 'authoring' },
            identityOnly: false,
            changeSetBefore: [],
            addField: () => strict_1.default.fail('a refused member adds no field'),
            make: () => strict_1.default.fail('a refused member makes nothing'),
        });
        for (const { patch, previous } of probes) {
            const viaRegistry = outcome(() => (0, apply_js_1.applyOne)(structuredClone(authored), patch, previous, undefined, { check: 'authoring' }));
            const direct = outcome(() => descriptor.apply(structuredClone(authored), patch, context(previous)));
            strict_1.default.deepEqual(viaRegistry, direct, JSON.stringify(patch));
        }
    });
}
(0, node_test_1.default)('migrated kinds keep their historical place in every ordered registry', () => {
    const within = (names, kinds) => names.filter((name) => kinds.includes(name));
    const five = [
        'addBoardViewRevision',
        'addCalendarViewRevision',
        'addCalendarResourceRowsRevision',
        'addTimelineViewRevision',
        'declareBookingSet',
    ];
    // Kinds scaffolded after these five land after them; leave them out.
    const appended = index_js_2.CHANGE_KINDS.filter((d) => !five.includes(d.kind));
    const later = new Set(appended.flatMap((d) => [
        d.kind,
        d.refusal.code,
        ...(d.targets ? [d.targets.key] : []),
    ]));
    // The drafter prompt lists them after the record button kind, in this order.
    const drafter = ai_draft_kinds_js_1.DRAFTER_KIND_NAMES.filter((name) => !later.has(name));
    const start = drafter.indexOf('addCalendarViewRevision');
    strict_1.default.equal(drafter[start - 1], 'addPopupActionRevision');
    strict_1.default.deepEqual(drafter.slice(start, start + 6), [
        'addCalendarViewRevision',
        'addCalendarResourceRowsRevision',
        'addTimelineViewRevision',
        'declareBookingSet',
        'addBoardViewRevision',
        'addLayoutRevision',
    ]);
    strict_1.default.deepEqual(within(Object.keys(ai_draft_kinds_js_1.DRAFTER_SELECTION_SCHEMAS), five), [
        'addCalendarViewRevision',
        'addBoardViewRevision',
    ]);
    strict_1.default.deepEqual(within(patch_js_1.CUSTOMIZATION_PATCH_KINDS, five), five);
    strict_1.default.deepEqual(within(Object.keys(authoring_rules_js_1.AUTHORING_RULES), [
        'CUSTOMIZE_RESOURCE_ROWS_CONFLICT',
        'CUSTOMIZE_BOOKING_SET_CONFLICT',
        'CUSTOMIZE_TIMELINE_VIEW_CONFLICT',
        'CUSTOMIZE_CALENDAR_CONFLICT',
        'CUSTOMIZE_BOARD_CONFLICT',
    ]), [
        'CUSTOMIZE_RESOURCE_ROWS_CONFLICT',
        'CUSTOMIZE_BOOKING_SET_CONFLICT',
        'CUSTOMIZE_TIMELINE_VIEW_CONFLICT',
        'CUSTOMIZE_CALENDAR_CONFLICT',
        'CUSTOMIZE_BOARD_CONFLICT',
    ]);
    const keys = Object.keys(targets).filter((key) => !later.has(key));
    const at = keys.indexOf('boards');
    strict_1.default.deepEqual(keys.slice(at - 1, at + 6), [
        'popupActions',
        'boards',
        'calendars',
        'resourceRows',
        'timelines',
        'bookingSets',
        'reports',
    ]);
});
/**
 * The board kind, given a declarative form as a scaffolded kind starts
 * with. The form and the scripted AI drafter must propose the same member.
 */
const formBoard = {
    ...index_js_2.boardView,
    builder: {
        ...index_js_2.boardView.builder,
        fields: [
            { name: 'label', label: 'View name', control: 'text', required: true },
            {
                name: 'stageIds',
                label: 'Stages',
                control: 'checkboxes',
                options: (offer) => offer.stages.map((s) => ({
                    value: s.stateId,
                    label: s.label,
                })),
            },
        ],
        offerInput: (offer) => ({
            surface: offer.frame.listSurfaceId,
        }),
        offerLabel: (offer) => offer.frame.listSurfaceId,
    },
};
(0, node_test_1.default)('a declarative builder form proposes the member the AI drafter proposes', async () => {
    const offers = customization.changeKindOffers(formBoard, targets);
    const index = offers.findIndex((o) => !o.retireOnly);
    strict_1.default.ok(index >= 0, 'a board offer');
    const offer = offers[index];
    const chosen = offer.stages.slice(0, 2).map((s) => s.stateId);
    const html = (0, customize_screen_js_1.renderChangeKindForm)(formBoard, targets, index);
    for (const control of [
        'name="kind" value="addBoardViewRevision"',
        'name="label"',
        ...chosen.map((id) => `name="stageIds:${id}"`),
    ])
        strict_1.default.ok(html.includes(control), control);
    const source = /name="source" value="([^"]+)"/u.exec(html)[1];
    const form = {
        action: 'draft',
        kind: 'addBoardViewRevision',
        offer: String(index),
        source,
        label: 'Pipeline',
        ...Object.fromEntries(chosen.map((id) => [`stageIds:${id}`, 'yes'])),
    };
    const input = (0, customize_screen_js_1.changeKindSubmission)(formBoard, targets, form);
    strict_1.default.deepEqual(input, {
        kind: 'addBoardViewRevision',
        surface: offer.frame.listSurfaceId,
        label: 'Pipeline',
        stageIds: chosen,
    });
    const [built] = customization.changeKindMembers(formBoard, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addBoardViewRevision'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'change-kind-parity',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Show the counter sales as a board', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    const ai = result.patch;
    // Each draft mints its own surface and revision IDs; all else is the same.
    strict_1.default.deepEqual({ ...ai, surfaceId: '', revisionId: '' }, { ...built, surfaceId: '', revisionId: '' });
    strict_1.default.throws(() => (0, customize_screen_js_1.changeKindSubmission)(formBoard, targets, { ...form, source: 'x' }), /The record type changed/u);
});
(0, node_test_1.default)('an unfinished descriptor fails the gate: the scaffold stub apply, or TODO in what the drafter reads', () => {
    const board = index_js_2.boardView;
    strict_1.default.deepEqual((0, index_js_2.unfinishedChangeKind)(board), []);
    strict_1.default.deepEqual((0, index_js_2.unfinishedChangeKind)({
        ...board,
        apply: (0, index_js_2.unfinishedApply)((...args) => board.apply(...args)),
    }), ['apply is the scaffolded stub that changes nothing']);
    strict_1.default.deepEqual((0, index_js_2.unfinishedChangeKind)({
        ...board,
        drafter: { ...board.drafter, guidance: 'TODO: when to use it.' },
    }), ['drafter guidance contains a to-do marker']);
    strict_1.default.deepEqual((0, index_js_2.unfinishedChangeKind)({
        ...board,
        refusal: { ...board.refusal, rules: ['A rule. TODO: every refusal.'] },
    }), ['authoring rule 1 contains a to-do marker']);
});
(0, node_test_1.default)('no change-kind descriptor or apply source carries a TODO', () => {
    const root = (0, node_path_1.resolve)('packages/customization/src');
    const sources = ['change-kinds', 'apply'].flatMap((dir) => (0, node_fs_1.readdirSync)((0, node_path_1.resolve)(root, dir))
        .filter((file) => file.endsWith('.ts'))
        .map((file) => `${dir}/${file}`));
    strict_1.default.ok(sources.length > 10, 'the change-kind and apply sources are read');
    strict_1.default.deepEqual(sources.filter((file) => /\bTODO\b/u.test((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(root, file), 'utf8'))), [], 'finish the scaffolded kind before it merges');
});
