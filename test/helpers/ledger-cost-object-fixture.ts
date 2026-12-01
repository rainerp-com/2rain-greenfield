import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';

export const UNIT = 'northstar.app:entity.custom_unit';
export const UNIT_LINK = 'northstar.app:relation.custom_journal_unit';
export function manualRepairDefinition(scope: 'line' | 'header' = 'line') {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const change = CustomizationPatchSchema.parse({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'declareJournalCostObject',
        entityId: UNIT,
        scope,
        relationId: UNIT_LINK,
        operationId: 'northstar.app:operation.bookkeeping_draft_post',
      },
    ],
  });
  const result = applyCustomizationPatches(base, [change]);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status !== 'applied' && result),
  );
  return { authored: result.authored, bindings: result.permissionBindings };
}
