import { isDeepStrictEqual } from 'node:util';
import {
  type V6AuthoredApplicationPackage,
  COMPANY_ACCESS_INDEX,
} from '@north-star/canonical-model';
import {
  isStaffFieldType,
  type StaffFieldType,
} from '../../canonical-model/src/record-members.js';
import { recordTypeEntityId, tierBoundary } from './apply/shared.js';
import { parseCustomizationPatch } from './patch.js';

// Authored definitions can omit the default active lifecycle. Require a unique
// record and contextual Builder on the same get query and in the same module.
function hasBuilder(
  base: V6AuthoredApplicationPackage,
  target: string,
): boolean {
  if (
    !Array.isArray(base.queries) ||
    !Array.isArray(base.surfaces) ||
    tierBoundary(target)
  )
    return false;
  return base.queries.some((query) => {
    if (
      !query?.queryId ||
      query.queryType !== 'get' ||
      query.sourceEntity?.targetId !== target ||
      (query.lifecycle ?? 'active') !== 'active'
    )
      return false;
    const paired = base.surfaces.filter(
      (surface) =>
        surface?.dataSource?.targetId === query.queryId &&
        (surface.lifecycle ?? 'active') === 'active',
    );
    const records = paired.filter(
      (surface) =>
        surface.archetype === 'record' && surface.surfaceRole === 'record',
    );
    const builders = paired.filter(
      (surface) => surface.archetype === 'builder',
    );
    const builder = builders[0];
    return (
      builders.length === 1 &&
      records.length === 1 &&
      builder?.workspace?.membership === 'contextual' &&
      !!builder.module?.targetId &&
      builder.module.targetId === records[0]?.module?.targetId
    );
  });
}

/** Build the entire change from owner-facing choices. No ids come from form fields. */
export function draftLinkedDocument(
  authored: unknown,
  target: string,
  label: string,
  fieldType: StaffFieldType,
  document: { readonly linesLabel: string; readonly valueLabel: string },
): unknown {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.package?.namespace ||
    !Array.isArray(base.entities) ||
    !isStaffFieldType(fieldType) ||
    !hasBuilder(base, target)
  )
    return null;
  const parent = base.entities.find((entity) => entity?.entityId === target);
  if (!parent?.label || (parent.lifecycle ?? 'active') !== 'active')
    return null;
  const entity = recordTypeEntityId(base.package.namespace, label.trim());
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: label.trim(),
        companyOwnership: 'entityOwned',
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity,
        target,
        label: parent.label,
        required: true,
      },
      {
        kind: 'addLineTable',
        entity,
        label: document.linesLabel.trim(),
        fields: [
          { label: 'Description', type: 'text', required: true },
          { label: document.valueLabel.trim(), type: fieldType },
        ],
      },
    ],
  };
}

/** Reconstruct from the few choices the signed-in Builder allows and compare
 * the whole persisted change, including the generated ids and fixed fields. */
export function matchesLinkedDocument(
  authored: unknown,
  patch: unknown,
): boolean {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return false;
  const [header, link, lines] = parsed.patch.patches;
  if (
    header?.kind !== 'addRecordType' ||
    link?.kind !== 'addLink' ||
    lines?.kind !== 'addLineTable'
  )
    return false;
  const value = lines.fields[1];
  if (!value || !isStaffFieldType(value.type)) return false;
  const expected = draftLinkedDocument(
    authored,
    link.target,
    header.label,
    value.type,
    {
      linesLabel: lines.label,
      valueLabel: value.label,
    },
  );
  return expected !== null && isDeepStrictEqual(expected, patch);
}
