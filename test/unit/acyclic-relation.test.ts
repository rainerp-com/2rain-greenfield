import assert from 'node:assert/strict';
import test from 'node:test';
import { type VersionedNormalizedApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  movableRecordTypes,
  movableRecordModel,
} from '../helpers/movable-record-types.js';
import { parseMutationInput } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  assertPinnedOperationDefinition,
  type RegisteredRecordOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { validateSubtreeFigures } from '../../packages/canonical-model/src/subtree-figures.js';
import { validateAcyclicRelations } from '../../packages/canonical-model/src/acyclic-relation.js';

for (const [name, edge, display] of movableRecordTypes) {
  const ns = 'tenant.demo';
  test(`${name} declares its own movable edge and dimensioned facts`, () => {
    const model = movableRecordModel(name, edge, display);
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
    // Materials by assembly and expenses by department have independent
    // dimension, fact and unit fields. Their compiled names need not match.
    const fact = name === 'assembly' ? 'material' : 'expense';
    const unit = name === 'assembly' ? 'weight_unit' : 'currency';
    const dimension = name === 'assembly' ? 'component' : 'cost_centre';
    const nodes = model.queries.find((q) => q.queryType === 'list')!;
    const base = model.fields.find(
      (f) => f.fieldId === ns + ':field.' + display,
    )!;
    const ref = (local: string) => ns + ':field.' + local;
    const factEntity = ns + ':entity.' + fact;
    const factQuery = ns + ':query.' + fact + '_lines';
    const rowsQuery = ns + ':query.' + fact + '_totals';
    const exact = { cardinality: 'exactlyOne' };
    const tree = {
      queryId: nodes.queryId,
      labelFieldId: base.fieldId,
      relationId,
      unitFieldId: ref(unit),
      label: name,
      sources: [
        {
          queryId: factQuery,
          nodeFieldId: ref(dimension),
          unitFieldId: ref(unit),
        },
      ],
    };
    const list = (queryId: string, source: string, ids: string[]) => ({
      ...nodes,
      queryId,
      legalEntityScope: exact,
      sourceEntity: { ...nodes.sourceEntity, targetId: source },
      selections: ids.map((id) => ({
        ...nodes.selections[0]!,
        field: { ...nodes.selections[0]!.field, targetId: id },
      })),
    });
    const projection = {
      ...model,
      fields: [
        ...model.fields,
        ...[unit, dimension].map((id) => ({
          ...base,
          fieldId: ref(id),
          entity: { ...base.entity, targetId: factEntity },
        })),
      ],
      queries: [
        { ...nodes, legalEntityScope: exact },
        list(factQuery, factEntity, [ref(dimension), ref(unit)]),
        { ...list(rowsQuery, factEntity, [ref(unit)]), subtreeFigures: tree },
      ],
    };
    validateSubtreeFigures(projection as VersionedNormalizedApplicationPackage);
    assert.throws(() =>
      validateSubtreeFigures({
        ...projection,
        queries: projection.queries.filter((q) => q.queryId !== factQuery),
      } as VersionedNormalizedApplicationPackage),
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
