import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { directlyWrittenEntityIds } from '../../packages/canonical-model/src/filtered-aggregates.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { custodyDeclarationProblem } from '../../packages/canonical-model/src/custody.js';
import {
  normalizeApplicationPackage,
  type V6AuthoredApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  custodyApplication,
  custodyFixture,
} from '../helpers/custody-fixture.js';

test('a dispatch and a waybill detail compile with distinct fields and opposite custody directions', () => {
  assert.ok(custodyApplication().application);
});
test('a generic writer on the declared history is refused', () => {
  const { authored } = custodyFixture();
  const op = structuredClone(
    authored.operations.find((o: { operationId: string }) =>
      o.operationId.endsWith('dispatch_update'),
    ),
  );
  op.operationId = 'northstar.app:operation.custom_edit_history';
  op.effect.entity.targetId = 'northstar.app:entity.custom_handback';
  authored.operations.push(op);
  assert.ok(custodyDeclarationProblem(normalizeApplicationPackage(authored)));
});

test('a second source cannot redirect attribution in a shared custody history', () => {
  const { authored } = custodyFixture();
  const op = authored.operations.find((o: { operationId: string }) =>
    o.operationId.endsWith('intake_detail_return'),
  );
  const event = op.custody.event;
  [event.sourceFieldId, event.actorFieldId] = [
    event.actorFieldId,
    event.sourceFieldId,
  ];
  assert.ok(custodyDeclarationProblem(normalizeApplicationPackage(authored)));
});

test('the aggregate admits only the declared bounded writer on its own relation and cap', () => {
  const { authored } = custodyFixture();
  const normalized = normalizeApplicationPackage(
    authored as V6AuthoredApplicationPackage,
  );
  assert.equal(normalized.languageVersion, 'v6');
  if (normalized.languageVersion !== 'v6') throw new Error('expected v6');
  const bound = normalized.rollups!.find((r) =>
    r.fieldId.endsWith('_holding_balance'),
  )!;
  const event = 'northstar.app:entity.custom_handback';
  assert.ok(directlyWrittenEntityIds(normalized).has(event));
  assert.ok(!directlyWrittenEntityIds(normalized, bound).has(event));
  assert.ok(
    directlyWrittenEntityIds(normalized, {
      ...bound,
      maximumLines: bound.maximumLines + 1,
    }).has(event),
  );
  const other = structuredClone(
    authored.operations.find(
      (operation: { effect: { kind: string }; custody?: unknown }) =>
        operation.effect.kind === 'registeredCapabilityEffect' &&
        !operation.custody,
    ),
  );
  other.operationId = 'northstar.app:operation.custom_other_writer';
  other.readBack.targetId = 'northstar.app:query.custom_handback_get';
  authored.operations.push(other);
  const revision = normalizeApplicationPackage(
    authored as V6AuthoredApplicationPackage,
  );
  if (revision.languageVersion !== 'v6') throw new Error('expected v6');
  assert.ok(directlyWrittenEntityIds(revision, bound).has(event));
  assert.equal(bindLineTotals(revision).status, 'refused');
});
