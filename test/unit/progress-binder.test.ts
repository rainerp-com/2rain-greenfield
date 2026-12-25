import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindProgress,
  PROGRESS_OPERATION_READER,
  normalizeApplicationPackage,
  progressCatalogMatches,
  progressReaderCatalogMatches,
  progressReaderProblem,
  PROGRESS_QUERY_READER,
} from '../../packages/canonical-model/src/index.js';
import { withoutStatedTotal } from '../helpers/without-stated-total.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import { progressFixture } from '../fixtures/progress-quantity.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import {
  compileRental,
  type Authored,
} from '../helpers/line-totals-fixture.js';

function normalized(authored: Authored) {
  return normalizeApplicationPackage(authored);
}
test('progress binds two leaf documents to a single source measure and fences all source edits', () => {
  for (const authored of [
    progressFixture(),
    progressFixture('Production order', ['Inspection log', 'Transfer log']),
  ]) {
    const revision = normalized(authored);
    const bound = bindProgress(revision);
    assert.ok(bound.status === 'bound', JSON.stringify(bound));
    const blocks = [...bound.operations.values()];
    assert.deepEqual(blocks.map((b) => b.action).sort(), [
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
        assert.equal(
          block.links[0]!.measure.id,
          authored.progressMeasures[0].id,
        );
        assert.equal(
          block.links[0]!.link.measureId,
          authored.progressMeasures[0].id,
        );
      }
    const operations = [...bound.operations].map(([operationId, progress]) => {
      const authoredEffect = revision.operations.find(
        (op) => op.operationId === operationId,
      )!.effect;
      if (authoredEffect.kind !== 'transitionStateEffect')
        return { operationId, progress, effect: authoredEffect };
      const machine = revision.stateMachines.find((m) =>
        m.transitions.some(
          (t) => t.transitionId === authoredEffect.transition.targetId,
        ),
      )!;
      const transition = machine.transitions.find(
        (t) => t.transitionId === authoredEffect.transition.targetId,
      )!;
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
    assert.equal(
      progressCatalogMatches(revision, {
        operations: operations.map((op) =>
          op.progress.action === 'apply'
            ? { ...op, effect: { ...op.effect, toStateId: 'elsewhere' } }
            : op,
        ),
      }),
      false,
    );
    assert.ok(progressCatalogMatches(revision, { operations }));
    assert.equal(
      progressCatalogMatches(revision, { operations: operations.slice(1) }),
      false,
    );
  }
});

test('progress refuses unguarded generic writers, counted transitions, non-leaf targets and unsafe roles by name', () => {
  const original = progressFixture();
  const cases: [string, (a: Authored) => void, RegExp][] = [
    [
      'no header guard',
      (a) => {
        a.operations = a.operations.filter(
          (op: Authored) =>
            op.operationId !==
            'northstar.app:operation.custom_work_ticket_update',
        );
      },
      /line writers/u,
    ],
    ...['update', 'archive', 'restore'].map(
      (kind): [string, (a: Authored) => void, RegExp] => [
        kind,
        (a) => {
          const op = a.operations.find((o: Authored) =>
            o.operationId.endsWith('custom_work_ticket_' + kind),
          );
          delete op.precondition;
        },
        /draft-only/u,
      ],
    ),
    [
      'extra counted transition',
      (a) => {
        const m = a.stateMachines.find(
          (m: Authored) =>
            m.entity.targetId === a.progressLinks[0].targetHeaderType,
        );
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
        a.operations = a.operations.filter(
          (op: Authored) =>
            op.effect.transition?.targetId !==
            a.progressLinks[0].undoTransition,
        );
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
        a.entities.find(
          (e: Authored) => e.entityId === a.progressMeasures[0].sourceLineType,
        ).companyOwnership = 'tenantShared';
      },
      /company-scoped/u,
    ],
    [
      'shared target',
      (a) => {
        a.entities.find(
          (e: Authored) => e.entityId === a.progressLinks[0].targetLineType,
        ).companyOwnership = 'tenantShared';
      },
      /company-scoped/u,
    ],
    [
      'optional link',
      (a) => {
        a.relations.find(
          (r: Authored) => r.relationId === a.progressLinks[0].sourceRelation,
        ).required = false;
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
    const result = bindProgress(normalized(a));
    assert.ok(result.status === 'refused', name);
    assert.match(result.message, reason, name);
    assert.ok(result.subjectId, name);
  }
  const capability = normalized(original);
  const executor = capability.operations.find(
    (op) => op.effect.kind === 'registeredCapabilityEffect',
  )!;
  const targetRead = capability.queries.find(
    (q) =>
      q.sourceEntity.targetId === original.progressLinks[0].targetHeaderType,
  )!;
  const alternate = {
    ...capability,
    operations: capability.operations.map((op) =>
      op === executor
        ? { ...op, readBack: { ...op.readBack, targetId: targetRead.queryId } }
        : op,
    ),
  } as typeof capability;
  const refused = bindProgress(alternate);
  assert.ok(
    refused.status === 'refused' &&
      refused.subjectId === executor.operationId &&
      /cannot stand on .*, because quantities are counted there/u.test(
        refused.message,
      ),
  );
  for (const id of [
    original.progressMeasures[0].sourceParentRelation,
    original.progressLinks[0].lineParentRelation,
    original.progressLinks[0].sourceRelation,
  ])
    assert.equal(
      bindProgress(normalized(original), (r) => r !== id).status,
      'refused',
      id,
    );
});

test('a tenant progress declaration compiles the transition seats and scoped reader', () => {
  // X30: measured without the purchase order's declared capability moves,
  // whose reader tops the ladder (withoutCapabilityMoves).
  const authored = withoutCapabilityMoves(
    withoutStatedTotal(progressFixture()),
  );
  const result = compileRental(authored, customPermissionBindings(authored));
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'failed' && result),
  );
  const catalog = result.bundle.releaseManifest.projections.find((p) =>
    p.familyId.endsWith('.operation-catalog'),
  );
  assert.equal(
    catalog?.requiredRuntimeCapability.minimumVersion,
    PROGRESS_OPERATION_READER,
  );
  const query = result.bundle.releaseManifest.projections.find((p) =>
    p.familyId.endsWith('.query-catalog'),
  );
  assert.equal(
    query?.requiredRuntimeCapability.minimumVersion,
    PROGRESS_QUERY_READER,
  );
});

test('the progress reader requires a scoped read for every declared contributor', () => {
  const authored = progressFixture('Production order', [
    'Inspection log',
    'Transfer log',
  ]);
  const revision = normalized(authored);
  assert.equal(progressReaderProblem(revision), undefined);
  assert.ok(progressReaderCatalogMatches(revision, revision));
  const reader = authored.queries.find(
    (q: Authored) =>
      q.readModel?.capability.targetId ===
      'northstar.progress:capability.remaining',
  );
  const type = authored.progressLinks[1].targetLineType;
  delete reader.readModel.queries[type];
  assert.equal(progressReaderProblem(normalized(authored)), reader.queryId);
  assert.equal(
    progressReaderCatalogMatches(revision, normalized(authored)),
    false,
  );
});
