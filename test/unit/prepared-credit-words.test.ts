/** STANDING-YES-1, slice 1: the own page of a credit of invoice lines issues it and
 * lowers its invoice in one press. A prepared Issue only issues it, so whoever
 * says yes reads that the invoice is not lowered by it. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { ordinaryWords } from '../../apps/web/src/surface-runtime.js';
import { billInitial } from '../helpers/staff-credit-lines.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { flowView } from '../helpers/workflow-flow-world.js';

test('a credit that is only issued says that it lowers no invoice by itself', async () => {
  const view = await flowView(billInitial('lineCredit').compiled as never);
  const words = async (type: string) =>
    (
      await ordinaryWords(
        view,
        {
          operationGateway: {
            previewMoveWarnings: () => Promise.resolve([]),
            previewMoveStop: () => Promise.resolve(null),
          },
        } as never,
        readCompiledSurfaceManifest(view).surfaces,
        {
          operationId: `northstar.app:operation.${type}_action_issue`,
          entityId: `northstar.app:entity.${type}`,
          recordId: '71000000-0000-4000-8000-0000000000a1',
          company: '71000000-0000-4000-8000-0000000000c1',
          revision: 1,
        },
      )
    ).join(' ');
  assert.match(
    await words(CREDIT),
    /This does not lower an invoice by itself: use the credit from its page afterwards/u,
  );
  assert.doesNotMatch(await words(BILL), /does not lower/u);
});
