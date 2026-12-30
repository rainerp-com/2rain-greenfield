"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X30-APPROVAL-BLOCK, rulings X15-X18 (LEAD-C2 amendment): coverage of an
 * approved lifecycle by EDGE. A capability operation declares the transitions
 * it performs and the gated fields it writes; the compiler admits an approval
 * on a lifecycle every transition of which is a generic move or a declared
 * capability move, and refuses, as an early error, a capability-declared
 * transition (or an unapproved sibling) on the approved edge. The catalog
 * parser refuses a malformed declaration; presence is decided from the
 * declaration and floors the operation catalog at its own rung.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const capability_moves_js_1 = require("../../packages/canonical-model/src/capability-moves.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const NS = 'northstar.app';
const order = `${NS}:entity.purchase_order`;
const id = (kind, local) => `${NS}:${kind}.${local}`;
const ref = (kind, targetId) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
});
const authored = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
function operation(definition, local) {
    return definition.operations.find((candidate) => candidate.operationId === id('operation', local));
}
/**
 * The purchase order as Stage 2 declares it: Release order a GENERIC move
 * (the purchasing module's own form), approval on it; close, reopen and the
 * committed cancel stay receiving moves, each declaring its transition.
 */
function genericRelease(definition) {
    const release = operation(definition, 'purchase_order_release');
    release.confirmation = 'none';
    release.effect = {
        kind: 'transitionStateEffect',
        schemaVersion: 'v6',
        transition: ref('transitionReference', id('transition', 'purchase_order_release')),
    };
    release.tier = 'o0';
    delete release.label;
    // A generic move takes no capability arguments: the supplier reference the
    // surface passes on placement is Stage 2's to carry (X10).
    const strip = (value) => {
        if (Array.isArray(value)) {
            value.forEach(strip);
            return;
        }
        if (!value || typeof value !== 'object')
            return;
        const node = value;
        if (node.operationId === release.operationId)
            delete node.arguments;
        if (node.operation?.targetId === release.operationId && node.bindings)
            node.bindings = node.bindings.filter((binding) => binding.path[0] !== 'arguments');
        Object.values(node).forEach(strip);
    };
    strip(definition.surfaces);
    return definition;
}
function approved(definition) {
    const outcome = (0, index_js_1.applyCustomizationPatches)(definition, [
        {
            kind: 'changeSet',
            patches: [
                { kind: 'requireApproval', entity: order, action: 'Release order' },
            ],
        },
    ]);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome.authored;
}
const problem = (definition) => (0, move_approvals_js_1.moveApprovalProblem)((0, index_js_2.normalizeApplicationPackage)(definition));
(0, node_test_1.default)('the first-party PO declares each receiving move, and its approval on Release order is admitted by edge (X15, X16)', () => {
    const app = authored();
    strict_1.default.ok((0, capability_moves_js_1.declaresCapabilityMoves)(app), 'presence from the declaration');
    const declared = (0, capability_moves_js_1.compiledCapabilityDeclarations)((0, index_js_2.normalizeApplicationPackage)(app));
    strict_1.default.equal(declared.problem, null);
    const edges = Object.fromEntries(['close', 'reopen', 'cancel'].map((action) => {
        const moves = declared.operations.get(id('operation', `purchase_order_${action}`)).moves;
        return [
            action,
            moves.map((move) => `${move.fromStateId.split('.').at(-1)}>${move.toStateId.split('.').at(-1)}`),
        ];
    }));
    // X16: each is a different edge from Release order (draft -> released).
    strict_1.default.deepEqual(edges, {
        close: ['purchase_order_released>purchase_order_closed'],
        reopen: ['purchase_order_closed>purchase_order_released'],
        cancel: ['purchase_order_released>purchase_order_cancelled'],
    });
    strict_1.default.equal(problem(approved(genericRelease(authored()))), null);
});
(0, node_test_1.default)('a capability declaring the approved edge is refused at compile time (X15 early error)', () => {
    const definition = genericRelease(authored());
    // Close also claims to release a draft: the approved edge.
    operation(definition, 'purchase_order_close').effect.transitions.push(ref('transitionReference', id('transition', 'purchase_order_release')));
    strict_1.default.deepEqual(problem(approved(definition)), {
        subject: id('operation', 'purchase_order_release'),
        rule: "A capability declares no transition on an approved transition's edge (from-state to to-state).",
    });
});
(0, node_test_1.default)('an undeclared capability move leaves the lifecycle uncovered, and the approval is refused (X15)', () => {
    const definition = genericRelease(authored());
    delete operation(definition, 'purchase_order_reopen').effect.transitions;
    strict_1.default.match(problem(approved(definition))?.rule ?? '', /no other writer moves undeclared/u);
});
(0, node_test_1.default)('another unapproved transition on the approved edge is refused (X15, X16)', () => {
    const definition = genericRelease(authored());
    const machine = definition.stateMachines.find((candidate) => candidate.entity.targetId === order);
    const release = machine.transitions.find((transition) => transition.transitionId === id('transition', 'purchase_order_release'));
    machine.transitions.push({
        ...structuredClone(release),
        label: 'Release quietly',
        orderKey: 60,
        transitionId: id('transition', 'purchase_order_quiet_release'),
    });
    definition.operations.push({
        ...structuredClone(operation(definition, 'purchase_order_release')),
        effect: {
            kind: 'transitionStateEffect',
            schemaVersion: 'v6',
            transition: ref('transitionReference', id('transition', 'purchase_order_quiet_release')),
        },
        operationId: id('operation', 'purchase_order_quiet_release'),
    });
    strict_1.default.deepEqual(problem(approved(definition)), {
        subject: id('operation', 'purchase_order_release'),
        rule: "Every transition on an approved transition's edge declares an approval too.",
    });
});
(0, node_test_1.default)('a declaration that does not resolve is reported, never left out', () => {
    const unknownTransition = authored();
    operation(unknownTransition, 'purchase_order_close').effect.transitions = [
        ref('transitionReference', id('transition', 'purchase_order_release')),
        ref('transitionReference', id('transition', 'purchase_order_release')),
    ];
    strict_1.default.match((0, capability_moves_js_1.compiledCapabilityDeclarations)((0, index_js_2.normalizeApplicationPackage)(unknownTransition)).problem?.rule ?? '', /each transition and gated field once/u);
    const unboundField = authored();
    operation(unboundField, 'purchase_order_line_amend').effect.gatedWrites = [
        {
            bound: 'lowerToFact',
            field: ref('fieldReference', id('field', 'purchase_order_line_ordered_quantity')),
            kind: 'gatedWrite',
            schemaVersion: 'v6',
        },
        {
            bound: 'lowerToFact',
            field: ref('fieldReference', id('field', 'purchase_order_line_ordered_quantity')),
            kind: 'gatedWrite',
            schemaVersion: 'v6',
        },
    ];
    strict_1.default.notEqual((0, capability_moves_js_1.compiledCapabilityDeclarations)((0, index_js_2.normalizeApplicationPackage)(unboundField)).problem, null);
});
(0, node_test_1.default)('the declaration takes its own operation rung above the move approval (X17)', () => {
    strict_1.default.equal(reader_rungs_js_1.OPERATION_READER_RUNGS.CAPABILITY_MOVE_OPERATION_READER, capability_moves_js_1.CAPABILITY_MOVE_OPERATION_READER);
    strict_1.default.ok(capability_moves_js_1.CAPABILITY_MOVE_OPERATION_READER > move_approval_js_1.MOVE_APPROVAL_OPERATION_READER);
    strict_1.default.equal((0, capability_moves_js_1.declaresCapabilityMoves)({ operations: [] }), false);
    strict_1.default.equal((0, capability_moves_js_1.declaresCapabilityMoves)({
        operations: [{ effect: { kind: 'registeredCapabilityEffect' } }],
    }), false);
});
(0, node_test_1.default)('the catalog parser refuses a malformed capability declaration', () => {
    const base = {
        confirmation: 'humanRequired',
        effect: {
            capability: ref('capabilityReference', 'northstar.purchasing:capability.receiving'),
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v6',
        },
        lifecycle: 'active',
        operationId: id('operation', 'purchase_order_close'),
        permissionId: id('permission', 'purchase_order_close'),
        precondition: { kind: 'literalBoolean', value: true },
        readBackQueryId: id('query', 'purchase_order_get'),
        tier: 'o1',
    };
    const move = {
        entityId: order,
        fromStateId: id('state', 'purchase_order_released'),
        stateFieldId: id('derived_state_field', 'machine.purchase_order_lifecycle'),
        toStateId: id('state', 'purchase_order_closed'),
        transitionId: id('transition', 'purchase_order_close'),
    };
    const write = {
        bound: 'lowerToFact',
        entityId: id('entity', 'purchase_order_line'),
        fieldId: id('field', 'purchase_order_line_ordered_quantity'),
    };
    const parse = (effect) => {
        try {
            (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({
                ...base,
                effect: { ...base.effect, ...effect },
            });
            return 'parsed';
        }
        catch (error) {
            return error.name;
        }
    };
    strict_1.default.equal(parse({ moves: [move], gatedWrites: [write] }), 'parsed');
    for (const malformed of [
        { moves: [] },
        { moves: [{ ...move, extra: true }] },
        { moves: [{ ...move, toStateId: 7 }] },
        { gatedWrites: [{ ...write, bound: 'any' }] },
        { gatedWrites: [{ ...write, fieldId: undefined }] },
        { transitions: [] },
    ])
        strict_1.default.notEqual(parse(malformed), 'parsed', JSON.stringify(malformed));
});
