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
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const board_admission_js_1 = require("../../packages/postgres-provider/src/board-admission.js");
const helpers_js_1 = require("../compiler/helpers.js");
// Isolate the Board floor from the later first-party Invoice source binding.
const { authored, release } = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
const acknowledgement = (0, reports_preceding_release_js_1.acknowledgementForBase)(authored);
const id = (s) => 'northstar.app:' + s;
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
const opportunity = id('entity.custom_opportunity');
const tenant = patch({
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Opportunity',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'declareLifecycle',
            entity: opportunity,
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Won', role: 'success' }],
            transitions: [{ from: 'Open', to: 'Won', label: 'Mark won' }],
        },
    ],
});
const addAmount = patch({
    kind: 'addField',
    entity: opportunity,
    field: { label: 'Amount', type: 'text' },
    screens: 'record',
});
const poList = id('surface.purchase_order_list');
const cancel = id('operation.purchase_order_draft_cancel');
const place = id('operation.purchase_order_release');
const orderDate = id('field.purchase_order_order_date');
const expected = id('field.purchase_order_expected_date');
function applied(base, chain) {
    const result = customization.applyCustomizationPatches(base, chain.map(patch));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
function target(base, chain, listOrEntity) {
    const found = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied(base, chain)))
        .boards.find((t) => t.frame.listSurfaceId === listOrEntity ||
        t.frame.entityId === listOrEntity);
    strict_1.default.ok(found, 'the List offers a Board');
    return found;
}
/** Compile the whole chain's final step in the tenant sandbox. */
async function compiles(chain) {
    const result = await customization.compileInSandbox({
        acknowledgement,
        base: authored,
        chain: chain.map(patch),
        tip: customization.serializeRelease(tip),
        startAt: chain.length - 1,
    });
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    return result;
}
function retire(offer, board) {
    return customization.draftBoardRevision(offer, board.label, customization.choicesOf(board.body), {
        surfaceId: board.surfaceId,
        label: board.label,
        revisionId: board.revisionId,
        lifecycle: 'active',
        body: board.body,
    }, 'retired');
}
function rebind(offer, board, choices) {
    return customization.draftBoardRevision(offer, board.label, choices, {
        surfaceId: board.surfaceId,
        label: board.label,
        revisionId: board.revisionId,
        lifecycle: 'active',
        body: board.body,
    });
}
const origins = (source, length) => Array.from({ length }, (_, index) => ({
    patchId: 'p' + index,
    differentBase: true,
    ...(index === 0 && { parent: source }),
}));
/** Replay a chain recorded on `source` onto a changed first-party base. */
function replay(source, base, chain) {
    const parsed = chain.map(patch);
    return customization.compileCustomizationCandidate({
        acknowledgement,
        base,
        chain: parsed,
        parent: tip,
        upgradeReplay: true,
        origins: origins(source, parsed.length),
    });
}
/** The serving admission of a compiled step, as the loader and verifier run it. */
function admission(result) {
    const release = customization.parseSerializedRelease(result.steps.at(-1).release);
    const payload = (family) => (0, helpers_js_1.projectionPayload)(release.compiled, family);
    const surface = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    const manifest = payload(index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    const floor = surface.requiredRuntimeCapability.minimumVersion;
    const operations = payload(index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = payload(index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const definition = JSON.parse(new TextDecoder().decode(release.normalizedDefinitionBytes));
    return {
        manifest,
        floor,
        problem: (m = manifest, f = floor) => (0, board_admission_js_1.boardBindingsProblem)(m, f, operations, queries) ??
            (0, board_admission_js_1.boardDeclarationProblem)(definition, m, f),
    };
}
const findings = (result) => result.status === 'replayConflict'
    ? result.findings.map((f) => [f.code, f.subject])
    : result.status;
/** Replay onto a changed base and compile it in the sandbox, as an upgrade does. */
async function replaysClean(source, base, chain) {
    const parsed = chain.map(patch);
    const result = await customization.compileInSandbox({
        acknowledgement,
        base,
        chain: parsed,
        origins: origins(source, parsed.length),
        tip: customization.serializeRelease(tip),
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    return result;
}
const changed = (mutate) => {
    const base = structuredClone(authored);
    mutate(base);
    return base;
};
const rows = (base, table) => base[table];
const byId = (base, table, key, value) => rows(base, table).find((row) => row[key] === value);
const refusedWith = (reason) => (error) => JSON.stringify(error.diagnostics).includes(reason);
const poMachine = (base) => byId(base, 'stateMachines', 'machineId', id('machine.purchase_order_lifecycle'));
const poOffer = target(authored, [], poList);
const poBoard = customization.draftBoardRevision(poOffer, 'Purchase order board', customization.defaultBoardChoices(poOffer));
(0, node_test_1.default)('Board v2 records explicit choices by stable ID, with the version literal 2 and no labels', () => {
    strict_1.default.equal(poBoard.version, 2);
    strict_1.default.equal(poBoard.body.version, 2);
    strict_1.default.equal(poBoard.body.grouping.version, 2);
    strict_1.default.deepEqual(poBoard.body.facts, [
        { fieldId: orderDate, fieldType: 'dateTimeFieldType' },
        { fieldId: expected, fieldType: 'dateTimeFieldType' },
        {
            fieldId: id('field.purchase_order_currency'),
            fieldType: 'textFieldType',
        },
    ]);
    strict_1.default.deepEqual(poBoard.body.grouping.moves.map((m) => [m.operationId, m.tier]), [
        [cancel, 'o0'],
        [place, 'o0'],
    ]);
    strict_1.default.doesNotMatch(JSON.stringify(poBoard), /"label":"(?!Purchase order board)/u);
    strict_1.default.equal(poBoard.resultDigest, (0, index_js_1.boardDigest)(poBoard.body));
    // Reader: a v1-shaped patch (the withdrawn shape) is refused by the parser.
    const v1 = {
        kind: 'addBoardViewRevision',
        schemaVersion: 'v6',
        surfaceId: poBoard.surfaceId,
        listSurfaceId: poList,
        label: 'Purchase order board',
        lifecycle: 'active',
        revisionId: poBoard.revisionId,
        predecessor: null,
        grouping: {
            kind: 'lifecycleState',
            version: 1,
            machineId: id('machine.purchase_order_lifecycle'),
            states: poBoard.body.grouping.stages.map((s) => s.stateId),
        },
        resultDigest: poBoard.resultDigest,
    };
    strict_1.default.equal(customization.CustomizationPatchSchema.safeParse(v1).success, false);
    const issues = customization.BoardViewRevisionSchema.safeParse(v1).error.issues;
    strict_1.default.ok(issues.some((i) => i.path.join('.') === 'version'), JSON.stringify(issues));
    strict_1.default.equal(index_js_1.BOARD_READER, 37);
});
(0, node_test_1.default)('proof: from a Board with zero facts, and again after retiring it, adding a field still compiles', async () => {
    const offer = target(authored, [tenant], opportunity);
    strict_1.default.deepEqual(offer.defaultFacts, []);
    const board = customization.draftBoardRevision(offer, 'Pipeline', {
        stateIds: offer.stages.map((s) => s.stateId),
        operationIds: offer.moves.map((m) => m.operationId),
        factFieldIds: [],
    });
    strict_1.default.deepEqual(board.body.facts, []);
    await compiles([tenant, board, addAmount]);
    await compiles([tenant, board, retire(offer, board), addAmount]);
});
const poArrangements = [
    {
        kind: 'arrangeLayout',
        surface: poList,
        relabel: [{ field: orderDate, label: 'Ordered on' }],
    },
    { kind: 'arrangeLayout', surface: poList, hide: [orderDate] },
    {
        kind: 'arrangeLayout',
        surface: poList,
        order: [expected, id('field.purchase_order_number')],
    },
    {
        kind: 'arrangeLayout',
        surface: poList,
        hide: [id('field.purchase_order_number')],
    },
    {
        kind: 'narrowPermission',
        target: { kind: 'operation', id: cancel },
        roleKey: 'viewer',
    },
];
// Not expressible today: a validation rule binds only create and update
// operations, never a lifecycle transition. Pinned so the day it becomes
// expressible this proof is owed (CALENDAR-1 Board v2 fix, E15).
const transitionValidation = {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
        ruleId: id('rule.custom_cancel_needs_notes'),
        targetId: id('entity.purchase_order'),
        boundOperationIds: [cancel],
        trigger: {
            schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
            kind: 'afterDefaultsOrChangedFields',
        },
        absence: {
            schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
            kind: 'validationThreeValued',
        },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'Explain the cancellation in the notes.',
        fieldAnchors: [id('field.purchase_order_notes')],
        predicate: {
            schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
            kind: 'comparison',
            operator: 'notEqual',
            left: {
                schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
                kind: 'field',
                fieldId: id('field.purchase_order_notes'),
                select: 'value',
            },
            right: {
                schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
                kind: 'literal',
                scalar: { kind: 'text', value: 'none' },
            },
        },
    },
};
(0, node_test_1.default)('proof: from a Board with chosen facts, and again after retiring it, relabelling, hiding and reordering a fact column, hiding the title column and narrowing its operation still compile', async () => {
    // Normalization is where v1 refused; check each change alone, then compile
    // the whole chain once with the Board active and once after retiring it.
    const retired = retire(poOffer, poBoard);
    for (const change of poArrangements) {
        (0, index_js_1.normalizeApplicationPackage)(applied(authored, [poBoard, change]));
        (0, index_js_1.normalizeApplicationPackage)(applied(authored, [poBoard, retired, change]));
    }
    await compiles([poBoard, ...poArrangements]);
    await compiles([poBoard, retired, ...poArrangements]);
    // X3-GUARDED-MOVES A1: a rule bound to a move is a transition guard, so the
    // Board's move admits it; a rule that binds a move AND a write still refuses
    // (each rule keeps one meaning).
    (0, index_js_1.normalizeApplicationPackage)(applied(authored, [poBoard, transitionValidation]));
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(applied(authored, [
        poBoard,
        {
            ...transitionValidation,
            rule: {
                ...transitionValidation.rule,
                boundOperationIds: [
                    cancel,
                    id('operation.purchase_order_create'),
                ],
            },
        },
    ])), refusedWith('Bind a transition guard to active moves of this record type only'));
});
(0, node_test_1.default)('proof: a label-only base change to a stage, a fact column or an operation replays clean', async () => {
    const relabel = (stage) => changed((base) => {
        const machine = poMachine(base);
        if (stage) {
            machine.states[0].label = 'Being drafted';
            return;
        }
        machine.transitions.find((t) => t.transitionId === id('transition.purchase_order_draft_cancel')).label = 'Withdraw order';
        const list = byId(base, 'surfaces', 'surfaceId', poList).list;
        list.columns.find((c) => c.field === orderDate).label = 'Placed on';
        byId(base, 'fields', 'fieldId', expected).label = 'Due';
    });
    const retired = retire(poOffer, poBoard);
    for (const chain of [[poBoard], [poBoard, retired]]) {
        await replaysClean(authored, relabel(true), chain);
        await replaysClean(authored, relabel(false), chain);
    }
});
const removed = [
    [
        'operation',
        (base) => {
            base.operations = rows(base, 'operations').filter((o) => o.operationId !== cancel);
        },
        [['RETIRED_TARGET', cancel]],
    ],
    [
        'field',
        (base) => {
            byId(base, 'fields', 'fieldId', expected).lifecycle = 'retired';
        },
        [['RETIRED_TARGET', expected]],
    ],
    [
        'stage',
        (base) => {
            const machine = poMachine(base);
            machine.states = machine.states.filter((s) => s.stateId !== id('state.purchase_order_closed'));
        },
        [['RETIRED_TARGET', id('state.purchase_order_closed')]],
    ],
    [
        'transition',
        (base) => {
            const machine = poMachine(base);
            machine.transitions = machine.transitions.filter((t) => t.transitionId !== id('transition.purchase_order_draft_cancel'));
        },
        [['RETIRED_TARGET', id('transition.purchase_order_draft_cancel')]],
    ],
    [
        'retargeted edge',
        (base) => {
            poMachine(base).transitions.find((t) => t.transitionId === id('transition.purchase_order_draft_cancel')).toState.targetId = id('state.purchase_order_closed');
        },
        [['INCOMPATIBLE_TYPE', cancel]],
    ],
    [
        'field type',
        (base) => {
            byId(base, 'fields', 'fieldId', expected).fieldType = {
                kind: 'dateFieldType',
                calendar: 'iso8601',
                schemaVersion: 'v6',
                timezoneSemantics: 'calendarDate',
            };
        },
        [['INCOMPATIBLE_TYPE', expected]],
    ],
    [
        'tier o0 to o1',
        (base) => {
            byId(base, 'operations', 'operationId', cancel).tier = 'o1';
        },
        [['INCOMPATIBLE_TYPE', cancel]],
    ],
];
for (const [what, mutate, codes] of removed)
    (0, node_test_1.default)(`proof: a base change to a bound ${what} yields its exact typed conflict naming its ID`, () => {
        const result = replay(authored, changed(mutate), [poBoard]);
        strict_1.default.deepEqual(findings(result), codes);
    });
(0, node_test_1.default)('proof: a base change of a bound operation confirmation from none to humanRequired replays clean', async () => {
    const source = changed((base) => {
        byId(base, 'operations', 'operationId', cancel).confirmation = 'none';
    });
    const offer = target(source, [], poList);
    const board = customization.draftBoardRevision(offer, 'Purchase order board', customization.defaultBoardChoices(offer));
    // The pinned contract is identical: confirmation is read live by the Task.
    strict_1.default.equal(board.resultDigest, poBoard.resultDigest);
    await replaysClean(source, authored, [board]);
});
(0, node_test_1.default)('proof: active then retired, and active then rebound, replay clean on a base that removed an operation only the first revision bound', async () => {
    const withoutCancel = changed((base) => {
        base.operations = rows(base, 'operations').filter((o) => o.operationId !== cancel);
    });
    const rebound = rebind(poOffer, poBoard, {
        ...customization.defaultBoardChoices(poOffer),
        operationIds: [],
    });
    for (const chain of [
        [poBoard, retire(poOffer, poBoard)],
        [poBoard, rebound],
    ]) {
        // The serving reader admits the compiled release too: a retired Board's
        // bindings are not checked, and the rebound Board binds nothing removed.
        const served = admission(await replaysClean(authored, withoutCancel, chain));
        strict_1.default.equal(served.floor, index_js_1.BOARD_READER);
        strict_1.default.equal(served.problem(), null);
    }
});
(0, node_test_1.default)('proof: a new base operation between two chosen stages is not offered until a new revision chooses it', () => {
    const close = id('operation.purchase_order_close_board');
    const withClose = changed((base) => {
        const copy = structuredClone(byId(base, 'operations', 'operationId', cancel));
        copy.operationId = close;
        copy.effect.transition.targetId = id('transition.purchase_order_close');
        copy.precondition = {
            ...copy.precondition,
            value: {
                kind: 'textValue',
                schemaVersion: 'v6',
                value: id('state.purchase_order_released'),
            },
        };
        rows(base, 'operations').push(copy);
    });
    const offered = target(withClose, [], poList);
    strict_1.default.ok(offered.moves.some((m) => m.operationId === close));
    const result = (0, upgrade_replay_js_1.replayCustomizationPatches)(withClose, [patch(poBoard)], origins(authored, 1));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const board = (0, index_js_1.normalizeApplicationPackage)(result.authored).surfaces.find((s) => s.surfaceId === poBoard.surfaceId);
    strict_1.default.deepEqual(board.board.body.grouping.moves.map((m) => m.operationId), [cancel, place]);
    const chosen = rebind(offered, poBoard, {
        ...customization.choicesOf(poBoard.body),
        operationIds: [cancel, close, place],
    });
    strict_1.default.deepEqual(chosen.body.grouping.moves.map((m) => m.operationId), [cancel, close, place]);
});
(0, node_test_1.default)('proof: on the authoring base a patch whose digest does not match its recorded IDs and contracts is refused', () => {
    const refused = (change, message) => {
        const result = customization.applyCustomizationPatches(authored, [
            patch(change),
        ]);
        strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
        strict_1.default.match(result.message, message);
    };
    // The body was edited after the digest was taken.
    const tampered = structuredClone(poBoard);
    tampered.body.facts.pop();
    refused(tampered, /digest does not match its recorded bindings/u);
    // A self-consistent body whose choices this base never offered: the
    // supplier is selected by the list query but is not the List's title.
    const forged = structuredClone(poBoard);
    forged.body.title = {
        fieldId: id('field.purchase_order_supplier_party_id'),
        fieldType: 'textFieldType',
    };
    forged.resultDigest = (0, index_js_1.boardDigest)(forged.body);
    refused(forged, /recorded IDs and contracts on this base/u);
});
(0, node_test_1.default)('proof: normalization checks the recorded digest and each binding by ID, never re-deriving, and skips a retired Board', () => {
    const built = applied(authored, [poBoard]);
    const board = (base) => rows(base, 'surfaces').find((s) => s.surfaceId === poBoard.surfaceId);
    const tampered = structuredClone(built);
    board(tampered).board.body.facts.pop();
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(tampered), refusedWith('digest does not match its recorded bindings'));
    // A self-consistent member whose operation this package does not declare.
    const gone = id('operation.custom_gone');
    const dangling = structuredClone(built);
    const member = board(dangling).board;
    const move = member.body.grouping.moves[0];
    move.operationId = gone;
    move.contractDigest = (0, index_js_1.moveContractDigest)(move);
    member.resultDigest = (0, index_js_1.boardDigest)(member.body);
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(dangling), refusedWith(`Board binding ${gone} is absent or retired`));
    board(dangling).lifecycle = 'retired';
    (0, index_js_1.normalizeApplicationPackage)(dangling);
});
(0, node_test_1.default)('proof: the serving reader refuses an understated surface floor, a stated floor without a Board, and a forged move', async () => {
    const served = admission(await compiles([poBoard]));
    strict_1.default.equal(served.floor, index_js_1.BOARD_READER);
    strict_1.default.equal(served.problem(), null);
    // Finding 6: a manifest carrying a Board under the preceding rung.
    strict_1.default.equal(served.problem(served.manifest, index_js_1.BOARD_READER - 1), 'Board bindings and the surface reader floor disagree.');
    const boardless = structuredClone(served.manifest);
    boardless.surfaces = boardless.surfaces.filter((s) => s.archetype !== 'board');
    strict_1.default.equal(served.problem(boardless, index_js_1.BOARD_READER), 'Board bindings and the surface reader floor disagree.');
    // A self-consistent move whose operation the catalog binds differently.
    const forged = structuredClone(served.manifest);
    const member = forged.surfaces.find((s) => s.archetype === 'board').board;
    const move = member.body.grouping.moves[0];
    move.toStateId = id('state.purchase_order_closed');
    member.body.grouping.stages = [
        ...member.body.grouping.stages.filter((s) => s.stateId !== move.toStateId),
        { stateId: move.toStateId },
    ];
    move.contractDigest = (0, index_js_1.moveContractDigest)(move);
    member.resultDigest = (0, index_js_1.boardDigest)(member.body);
    strict_1.default.equal(served.problem(forged, index_js_1.BOARD_READER), 'The Board move must bind the declared lifecycle transition.');
});
(0, node_test_1.default)('a Board on a List that no longer qualifies can still be retired', () => {
    const built = applied(authored, [poBoard]);
    // A second Record surface for purchase orders that names no owner makes the
    // authoring gates refuse the List; the recorded Board stays valid.
    const record = structuredClone(rows(built, 'surfaces').find((s) => s.surfaceId === poBoard.body.recordSurfaceId));
    const twin = id('surface.purchase_order_detail_twin');
    record.surfaceId = twin;
    delete record.workspace;
    for (const slot of record.slots)
        slot.slotId = String(slot.slotId) + '_twin';
    rows(built, 'surfaces').push(record);
    const owner = rows(built, 'surfaces').find((s) => s.surfaceId === poBoard.body.recordSurfaceId);
    delete owner.workspace;
    const def = (0, index_js_1.normalizeApplicationPackage)(built);
    const found = customization
        .customizationTargets(def)
        .boards.find((t) => t.frame.listSurfaceId === poList);
    strict_1.default.equal(found.retireOnly, true);
    const retired = customization.draftBoardRevision(found, 'Purchase order board', customization.choicesOf(poBoard.body), found.views[0], 'retired');
    const result = customization.applyCustomizationPatches(built, [
        patch(retired),
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
});
