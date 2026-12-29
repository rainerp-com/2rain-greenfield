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
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import {
  CAPABILITY_MOVE_OPERATION_READER,
  compiledCapabilityDeclarations,
  declaresCapabilityMoves,
} from '../../packages/canonical-model/src/capability-moves.js';
import { MOVE_APPROVAL_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import { OPERATION_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { moveApprovalProblem } from '../../packages/compiler/src/move-approvals.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';

const NS = 'northstar.app';
const order = `${NS}:entity.purchase_order`;
const id = (kind: string, local: string) => `${NS}:${kind}.${local}`;
const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- authored JSON read by shape
type Json = Record<string, any>;

const authored = (): Json =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;

function operation(definition: Json, local: string): Json {
  return (definition.operations as Json[]).find(
    (candidate) => candidate.operationId === id('operation', local),
  )!;
}

/**
 * The purchase order as Stage 2 declares it: Release order a GENERIC move
 * (the purchasing module's own form), approval on it; close, reopen and the
 * committed cancel stay receiving moves, each declaring its transition.
 */
function genericRelease(definition: Json): Json {
  const release = operation(definition, 'purchase_order_release');
  release.confirmation = 'none';
  release.effect = {
    kind: 'transitionStateEffect',
    schemaVersion: 'v6',
    transition: ref(
      'transitionReference',
      id('transition', 'purchase_order_release'),
    ),
  };
  release.tier = 'o0';
  delete release.label;
  // A generic move takes no capability arguments: the supplier reference the
  // surface passes on placement is Stage 2's to carry (X10).
  const strip = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(strip);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const node = value as Json;
    if (node.operationId === release.operationId) delete node.arguments;
    if (node.operation?.targetId === release.operationId && node.bindings)
      node.bindings = node.bindings.filter(
        (binding: Json) => binding.path[0] !== 'arguments',
      );
    Object.values(node).forEach(strip);
  };
  strip(definition.surfaces);
  return definition;
}

function approved(definition: Json): Json {
  const outcome = applyCustomizationPatches(definition, [
    {
      kind: 'changeSet',
      patches: [
        { kind: 'requireApproval', entity: order, action: 'Release order' },
      ],
    } as never,
  ]);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return (outcome as unknown as { authored: Json }).authored;
}

const problem = (definition: Json) =>
  moveApprovalProblem(normalizeApplicationPackage(definition) as never);

test('the first-party PO declares each receiving move, and its approval on Release order is admitted by edge (X15, X16)', () => {
  const app = authored();
  assert.ok(declaresCapabilityMoves(app), 'presence from the declaration');
  const declared = compiledCapabilityDeclarations(
    normalizeApplicationPackage(app) as never,
  );
  assert.equal(declared.problem, null);
  const edges = Object.fromEntries(
    ['close', 'reopen', 'cancel'].map((action) => {
      const moves = declared.operations.get(
        id('operation', `purchase_order_${action}`),
      )!.moves;
      return [
        action,
        moves.map(
          (move) =>
            `${move.fromStateId.split('.').at(-1)}>${move.toStateId.split('.').at(-1)}`,
        ),
      ];
    }),
  );
  // X16: each is a different edge from Release order (draft -> released).
  assert.deepEqual(edges, {
    close: ['purchase_order_released>purchase_order_closed'],
    reopen: ['purchase_order_closed>purchase_order_released'],
    cancel: ['purchase_order_released>purchase_order_cancelled'],
  });
  assert.equal(problem(approved(genericRelease(authored()))), null);
});

test('a capability declaring the approved edge is refused at compile time (X15 early error)', () => {
  const definition = genericRelease(authored());
  // Close also claims to release a draft: the approved edge.
  operation(definition, 'purchase_order_close').effect.transitions.push(
    ref('transitionReference', id('transition', 'purchase_order_release')),
  );
  assert.deepEqual(problem(approved(definition)), {
    subject: id('operation', 'purchase_order_release'),
    rule: "A capability declares no transition on an approved transition's edge (from-state to to-state).",
  });
});

test('an undeclared capability move leaves the lifecycle uncovered, and the approval is refused (X15)', () => {
  const definition = genericRelease(authored());
  delete operation(definition, 'purchase_order_reopen').effect.transitions;
  assert.match(
    problem(approved(definition))?.rule ?? '',
    /no other writer moves undeclared/u,
  );
});

test('another unapproved transition on the approved edge is refused (X15, X16)', () => {
  const definition = genericRelease(authored());
  const machine = (definition.stateMachines as Json[]).find(
    (candidate) => candidate.entity.targetId === order,
  )!;
  const release = machine.transitions.find(
    (transition: Json) =>
      transition.transitionId === id('transition', 'purchase_order_release'),
  );
  machine.transitions.push({
    ...structuredClone(release),
    label: 'Release quietly',
    orderKey: 60,
    transitionId: id('transition', 'purchase_order_quiet_release'),
  });
  (definition.operations as Json[]).push({
    ...structuredClone(operation(definition, 'purchase_order_release')),
    effect: {
      kind: 'transitionStateEffect',
      schemaVersion: 'v6',
      transition: ref(
        'transitionReference',
        id('transition', 'purchase_order_quiet_release'),
      ),
    },
    operationId: id('operation', 'purchase_order_quiet_release'),
  });
  assert.deepEqual(problem(approved(definition)), {
    subject: id('operation', 'purchase_order_release'),
    rule: "Every transition on an approved transition's edge declares an approval too.",
  });
});

test('a declaration that does not resolve is reported, never left out', () => {
  const unknownTransition = authored();
  operation(unknownTransition, 'purchase_order_close').effect.transitions = [
    ref('transitionReference', id('transition', 'purchase_order_release')),
    ref('transitionReference', id('transition', 'purchase_order_release')),
  ];
  assert.match(
    compiledCapabilityDeclarations(
      normalizeApplicationPackage(unknownTransition) as never,
    ).problem?.rule ?? '',
    /each transition and gated field once/u,
  );
  const unboundField = authored();
  operation(unboundField, 'purchase_order_line_amend').effect.gatedWrites = [
    {
      bound: 'lowerToFact',
      field: ref(
        'fieldReference',
        id('field', 'purchase_order_line_ordered_quantity'),
      ),
      kind: 'gatedWrite',
      schemaVersion: 'v6',
    },
    {
      bound: 'lowerToFact',
      field: ref(
        'fieldReference',
        id('field', 'purchase_order_line_ordered_quantity'),
      ),
      kind: 'gatedWrite',
      schemaVersion: 'v6',
    },
  ];
  assert.notEqual(
    compiledCapabilityDeclarations(
      normalizeApplicationPackage(unboundField) as never,
    ).problem,
    null,
  );
});

test('the declaration takes its own operation rung above the move approval (X17)', () => {
  assert.equal(
    OPERATION_READER_RUNGS.CAPABILITY_MOVE_OPERATION_READER,
    CAPABILITY_MOVE_OPERATION_READER,
  );
  assert.ok(CAPABILITY_MOVE_OPERATION_READER > MOVE_APPROVAL_OPERATION_READER);
  assert.equal(declaresCapabilityMoves({ operations: [] }), false);
  assert.equal(
    declaresCapabilityMoves({
      operations: [{ effect: { kind: 'registeredCapabilityEffect' } }],
    }),
    false,
  );
});

test('the catalog parser refuses a malformed capability declaration', () => {
  const base = {
    confirmation: 'humanRequired',
    effect: {
      capability: ref(
        'capabilityReference',
        'northstar.purchasing:capability.receiving',
      ),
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
  const parse = (effect: Json) => {
    try {
      assertPinnedOperationDefinition({
        ...base,
        effect: { ...base.effect, ...effect },
      } as never);
      return 'parsed';
    } catch (error) {
      return (error as Error).name;
    }
  };
  assert.equal(parse({ moves: [move], gatedWrites: [write] }), 'parsed');
  for (const malformed of [
    { moves: [] },
    { moves: [{ ...move, extra: true }] },
    { moves: [{ ...move, toStateId: 7 }] },
    { gatedWrites: [{ ...write, bound: 'any' }] },
    { gatedWrites: [{ ...write, fieldId: undefined }] },
    { transitions: [] },
  ])
    assert.notEqual(parse(malformed), 'parsed', JSON.stringify(malformed));
});
