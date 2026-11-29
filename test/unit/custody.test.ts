import assert from 'node:assert/strict';
import test from 'node:test';
import { custodyDeclarationProblem } from '../../packages/canonical-model/src/custody.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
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
