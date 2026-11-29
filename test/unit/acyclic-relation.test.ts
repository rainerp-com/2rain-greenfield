import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  parseAuthoredApplicationPackageJson,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { locationModuleDefinition } from '../../packages/domain/src/location/definition.js';
import { parseMutationInput } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  assertPinnedOperationDefinition,
  type RegisteredRecordOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { validateAcyclicRelations } from '../../packages/canonical-model/src/acyclic-relation.js';

for (const [name, edge, display] of [
  ['assembly', 'component_of', 'serial'],
  ['department', 'reports_to', 'designation'],
] as const) {
  const ns = 'tenant.demo';
  const authored = JSON.stringify(
    locationModuleDefinition(ns, { hierarchy: true, movable: true }),
  )
    .replaceAll('location_parent', edge)
    .replaceAll('location_name', display)
    .replaceAll('location', name);
  test(`a ${name} declares its own independent movable edge`, () => {
    const model = normalizeApplicationPackage(
      parseAuthoredApplicationPackageJson(authored),
    );
    const op = model.operations.find(
      (o) => o.effect.kind === 'moveRelationEffect',
    )!;
    const relationId = `${ns}:relation.${edge}`;
    assert.ok(
      op.effect.kind === 'moveRelationEffect' &&
        op.effect.relationId === relationId,
    );
    const contract = {
      schemaVersion: 'northstar.module-input-contract/v1',
      fields: [],
      writableFieldIds: [],
      relationInputs: [],
      closedArgumentKeys: ['expectedRevision', 'recordId', 'targetId'],
    };
    const pinned = {
      effect: op.effect,
      operationId: op.operationId,
      permissionId: op.permission.targetId,
      precondition: op.precondition,
      tier: op.tier,
      confirmation: op.confirmation,
      lifecycle: op.lifecycle,
      readBackQueryId: op.readBack.targetId,
      inputContract: contract,
    };
    assertPinnedOperationDefinition(pinned);
    const move = pinned as RegisteredRecordOperationDefinition;
    const input = {
      recordId: '70000000-0000-4000-8000-000000000001',
      expectedRevision: 1,
      targetId: '70000000-0000-4000-8000-000000000002',
    };
    assert.deepEqual(parseMutationInput(move, input).relations, {
      [relationId]: input.targetId,
    });
    assert.throws(() => parseMutationInput(move, { ...input, patch: {} }));
    assert.throws(() =>
      assertPinnedOperationDefinition({
        ...pinned,
        inputContract: {
          ...contract,
          closedArgumentKeys: ['recordId', 'targetId'],
        },
      }),
    );
    for (const override of [
      { relations: model.relations.map((r) => ({ ...r, required: true })) },
      {
        entities: model.entities.map((e) => ({
          ...e,
          companyOwnership: 'entityOwned',
        })),
      },
      {
        fields: model.fields.map((f) => ({
          ...f,
          businessKey: { scope: 'parent' },
        })),
      },
      { rollups: [{ relationId }] },
      { formulaRules: [{ via: [relationId] }] },
      { surfaces: [{ documentEditor: { parentRelationId: relationId } }] },
    ])
      assert.throws(() =>
        validateAcyclicRelations({
          ...model,
          ...override,
        } as VersionedNormalizedApplicationPackage),
      );
  });
}
