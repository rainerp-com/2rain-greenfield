import type { SurfaceDocumentEditor } from '@north-star/canonical-model';
import type { CompiledResolvedValue } from '../../canonical-model/src/line-totals.js';

/** Only the owner-generated price capability. A missing editor or role
 * must stop the write rather than falling back to an unrestricted picker. */
export const customCatalogOverride = (permissionId: string) =>
  /:permission\.custom_[a-z0-9_]+_lines_catalog_override$/u.test(permissionId);

export function pricedCustomer(
  rule: CompiledResolvedValue,
  pinnedSurface: unknown,
) {
  if (!customCatalogOverride(rule.selectionPolicy?.overridePermissionId ?? ''))
    return null;
  const manifest = pinnedSurface as {
    surfaces?: { documentEditor?: SurfaceDocumentEditor }[];
  };
  const fieldId = rule.tables.assignment.headerFieldId;
  const matches = manifest?.surfaces?.flatMap(({ documentEditor: editor }) =>
    editor?.parentRelationId === rule.parentRelationId
      ? editor.headerFields.filter((f) => f.fieldId === fieldId)
      : [],
  );
  const reference = matches?.[0]?.reference;
  const role = reference?.eligibility;
  if (matches?.length !== 1 || !reference?.getQueryId || !role?.filters.length)
    throw new Error('A required catalog customer binding is unavailable.');
  return { fieldId, getQueryId: reference.getQueryId, role };
}
