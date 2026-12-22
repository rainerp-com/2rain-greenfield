import assert from 'node:assert/strict';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  deriveLineStockIds,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;

/**
 * RETURN-PART-1, TEST FIXTURE ONLY: the design "Lines take stock" makes, with
 * its return given lines of its own (documentStock/v7). Customize does not
 * write this yet. The line table and its link are ordinary Customize changes;
 * only the return's binding is set by hand.
 */
export function withPartReturns(
  authored: Json,
  hostLineEntityId: string,
  scale: number,
): Json {
  const ids = deriveLineStockIds(hostLineEntityId);
  const entity = ids.returnEntityId + '_lines';
  const before = new Set(
    (authored.relations as Json[]).map((r) => r.relationId),
  );
  const applied = applyCustomizationPatches(
    authored,
    [
      preparePatchForRecording(
        CustomizationPatchSchema.parse({
          kind: 'changeSet',
          patches: [
            {
              kind: 'addLineTable',
              entity: ids.returnEntityId,
              label: 'Lines',
              fields: [
                { label: 'Quantity', type: 'decimal', scale, required: true },
                // A line table names its lines with a text field.
                { label: 'Note', type: 'text' },
              ],
            },
            {
              kind: 'addLink',
              entity,
              label: 'Slip line',
              target: ids.slipLineEntityId,
              required: true,
            },
          ],
        }),
      ),
    ],
    undefined,
    true,
  );
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied),
  );
  const next = applied.authored as Json;
  const added = (next.relations as Json[]).filter(
    (r) => !before.has(r.relationId),
  );
  const to = (target: string) => {
    const found = added.filter(
      (r) => (r.targetEntity as Json).targetId === target,
    );
    assert.equal(found.length, 1, target);
    return String(found[0]!.relationId);
  };
  // The return's pages belong to the record's workspace, its lines' too.
  const hostList = `${hostLineEntityId
    .replace(':entity.', ':surface.')
    .replace(/_lines$/u, '')}_list`;
  const returnLocal = ids.returnEntityId.split(':entity.')[1]!;
  for (const surface of next.surfaces as Json[]) {
    const workspace = surface.workspace as Json | undefined;
    if (String(workspace?.ownerSurfaceId).includes(`.${returnLocal}_`))
      workspace!.ownerSurfaceId = hostList;
  }
  const back = (next.operations as Json[]).find(
    (o) => o.operationId === ids.returnOperationId,
  )!;
  back.documentPosting = {
    ...(back.documentPosting as Json),
    bindingVersion: 'documentStock/v7',
    lines: {
      entity,
      relation: to(ids.returnEntityId),
      originalLine: to(ids.slipLineEntityId),
      quantity: entity.replace(':entity.', ':field.') + '_quantity',
    },
  };
  return next;
}
