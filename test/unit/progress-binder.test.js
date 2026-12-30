"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const progress_quantity_js_1 = require("../fixtures/progress-quantity.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
function normalized(authored) {
    return (0, index_js_1.normalizeApplicationPackage)(authored);
}
(0, node_test_1.default)('progress binds two leaf documents to a single source measure and fences all source edits', () => {
    for (const authored of [
        (0, progress_quantity_js_1.progressFixture)(),
        (0, progress_quantity_js_1.progressFixture)('Production order', ['Inspection log', 'Transfer log']),
    ]) {
        const revision = normalized(authored);
        const bound = (0, index_js_1.bindProgress)(revision);
        strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
        const blocks = [...bound.operations.values()];
        strict_1.default.deepEqual(blocks.map((b) => b.action).sort(), [
            'apply',
            'apply',
            'floor',
            'floor',
            'floor',
            'undo',
            'undo',
        ]);
        for (const block of blocks)
            if (block.action !== 'floor') {
                strict_1.default.equal(block.links[0].measure.id, authored.progressMeasures[0].id);
                strict_1.default.equal(block.links[0].link.measureId, authored.progressMeasures[0].id);
            }
        const operations = [...bound.operations].map(([operationId, progress]) => {
            const authoredEffect = revision.operations.find((op) => op.operationId === operationId).effect;
            if (authoredEffect.kind !== 'transitionStateEffect')
                return { operationId, progress, effect: authoredEffect };
            const machine = revision.stateMachines.find((m) => m.transitions.some((t) => t.transitionId === authoredEffect.transition.targetId));
            const transition = machine.transitions.find((t) => t.transitionId === authoredEffect.transition.targetId);
            return {
                operationId,
                progress,
                effect: {
                    ...authoredEffect,
                    entity: machine.entity,
                    stateFieldId: machine.stateField.fieldId,
                    fromStateId: transition.fromState.targetId,
                    toStateId: transition.toState.targetId,
                },
            };
        });
        strict_1.default.equal((0, index_js_1.progressCatalogMatches)(revision, {
            operations: operations.map((op) => op.progress.action === 'apply'
                ? { ...op, effect: { ...op.effect, toStateId: 'elsewhere' } }
                : op),
        }), false);
        strict_1.default.ok((0, index_js_1.progressCatalogMatches)(revision, { operations }));
        strict_1.default.equal((0, index_js_1.progressCatalogMatches)(revision, { operations: operations.slice(1) }), false);
    }
});
(0, node_test_1.default)('progress refuses unguarded generic writers, counted transitions, non-leaf targets and unsafe roles by name', () => {
    const original = (0, progress_quantity_js_1.progressFixture)();
    const cases = [
        [
            'no header guard',
            (a) => {
                a.operations = a.operations.filter((op) => op.operationId !==
                    'northstar.app:operation.custom_work_ticket_update');
            },
            /line writers/u,
        ],
        ...['update', 'archive', 'restore'].map((kind) => [
            kind,
            (a) => {
                const op = a.operations.find((o) => o.operationId.endsWith('custom_work_ticket_' + kind));
                delete op.precondition;
            },
            /draft-only/u,
        ]),
        [
            'extra counted transition',
            (a) => {
                const m = a.stateMachines.find((m) => m.entity.targetId === a.progressLinks[0].targetHeaderType);
                m.transitions.push({
                    ...m.transitions[0],
                    orderKey: 999,
                    transitionId: 'northstar.app:transition.other',
                });
            },
            /Every transition/u,
        ],
        [
            'missing undo seat',
            (a) => {
                a.operations = a.operations.filter((op) => op.effect.transition?.targetId !==
                    a.progressLinks[0].undoTransition);
            },
            /Both progress transitions/u,
        ],
        [
            'source is a target',
            (a) => {
                a.progressLinks[0].targetLineType =
                    a.progressMeasures[0].sourceLineType;
            },
            /leaf/u,
        ],
        [
            'shared source',
            (a) => {
                a.entities.find((e) => e.entityId === a.progressMeasures[0].sourceLineType).companyOwnership = 'tenantShared';
            },
            /company-scoped/u,
        ],
        [
            'shared target',
            (a) => {
                a.entities.find((e) => e.entityId === a.progressLinks[0].targetLineType).companyOwnership = 'tenantShared';
            },
            /company-scoped/u,
        ],
        [
            'optional link',
            (a) => {
                a.relations.find((r) => r.relationId === a.progressLinks[0].sourceRelation).required = false;
            },
            /company-scoped/u,
        ],
        [
            'inexact cap',
            (a) => {
                a.progressMeasures[0].cap.fieldId = a.progressMeasures[0].unitField;
            },
            /exact quantity/u,
        ],
        [
            'inexact target',
            (a) => {
                a.progressLinks[0].quantityField = a.progressLinks[0].unitField;
            },
            /exact consumed/u,
        ],
    ];
    for (const [name, mutate, reason] of cases) {
        const a = structuredClone(original);
        mutate(a);
        const result = (0, index_js_1.bindProgress)(normalized(a));
        strict_1.default.ok(result.status === 'refused', name);
        strict_1.default.match(result.message, reason, name);
        strict_1.default.ok(result.subjectId, name);
    }
    const capability = normalized(original);
    const executor = capability.operations.find((op) => op.effect.kind === 'registeredCapabilityEffect');
    const targetRead = capability.queries.find((q) => q.sourceEntity.targetId === original.progressLinks[0].targetHeaderType);
    const alternate = {
        ...capability,
        operations: capability.operations.map((op) => op === executor
            ? { ...op, readBack: { ...op.readBack, targetId: targetRead.queryId } }
            : op),
    };
    const refused = (0, index_js_1.bindProgress)(alternate);
    strict_1.default.ok(refused.status === 'refused' &&
        refused.subjectId === executor.operationId &&
        /cannot stand on .*, because quantities are counted there/u.test(refused.message));
    for (const id of [
        original.progressMeasures[0].sourceParentRelation,
        original.progressLinks[0].lineParentRelation,
        original.progressLinks[0].sourceRelation,
    ])
        strict_1.default.equal((0, index_js_1.bindProgress)(normalized(original), (r) => r !== id).status, 'refused', id);
});
(0, node_test_1.default)('a tenant progress declaration compiles the transition seats and scoped reader', () => {
    // X30: measured without the purchase order's declared capability moves,
    // whose reader tops the ladder (withoutCapabilityMoves).
    const authored = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutStatedTotal)((0, progress_quantity_js_1.progressFixture)()));
    const result = (0, line_totals_fixture_js_1.compileRental)(authored, (0, index_js_2.customPermissionBindings)(authored));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'failed' && result));
    const catalog = result.bundle.releaseManifest.projections.find((p) => p.familyId.endsWith('.operation-catalog'));
    strict_1.default.equal(catalog?.requiredRuntimeCapability.minimumVersion, index_js_1.PROGRESS_OPERATION_READER);
    const query = result.bundle.releaseManifest.projections.find((p) => p.familyId.endsWith('.query-catalog'));
    strict_1.default.equal(query?.requiredRuntimeCapability.minimumVersion, index_js_1.PROGRESS_QUERY_READER);
});
(0, node_test_1.default)('the progress reader requires a scoped read for every declared contributor', () => {
    const authored = (0, progress_quantity_js_1.progressFixture)('Production order', [
        'Inspection log',
        'Transfer log',
    ]);
    const revision = normalized(authored);
    strict_1.default.equal((0, index_js_1.progressReaderProblem)(revision), undefined);
    strict_1.default.ok((0, index_js_1.progressReaderCatalogMatches)(revision, revision));
    const reader = authored.queries.find((q) => q.readModel?.capability.targetId ===
        'northstar.progress:capability.remaining');
    const type = authored.progressLinks[1].targetLineType;
    delete reader.readModel.queries[type];
    strict_1.default.equal((0, index_js_1.progressReaderProblem)(normalized(authored)), reader.queryId);
    strict_1.default.equal((0, index_js_1.progressReaderCatalogMatches)(revision, normalized(authored)), false);
});
