/**
 * The frozen design's purchase order asks for approval, set up as an owner
 * does it: two requirements drafted, approved and activated in Customize.
 */
import assert from 'node:assert/strict';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';

export async function requireOrderApproval(
  options: Parameters<typeof openCustomizeService>[0],
): Promise<void> {
  const opened = await openCustomizeService(options);
  try {
    const draft = await opened.service.draft(
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'requireApproval',
            entity: 'northstar.app:entity.purchase_order',
            action: 'Release order',
            requesterMayDecide: true,
          },
          {
            kind: 'requireApproval',
            entity: 'northstar.app:entity.purchase_order_line',
            changes: true,
            whileIn: ['Released'],
            requesterMayDecide: true,
          },
        ],
      },
      'declarativeEditor',
    );
    assert.equal(draft.status, 'drafted', JSON.stringify(draft));
    assert.ok('patchId' in draft);
    await opened.service.approve(draft.patchId);
    await opened.service.activate(draft.patchId);
  } finally {
    await opened.close();
  }
}
