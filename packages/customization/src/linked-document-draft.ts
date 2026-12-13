import { isDeepStrictEqual } from 'node:util';
import {
  type V6AuthoredApplicationPackage,
  COMPANY_ACCESS_INDEX,
} from '@north-star/canonical-model';
import {
  isStaffFieldType,
  type StaffFieldType,
  isStaffLineFormat,
  STAFF_LINE_FORMATS,
  type StaffLineColumn,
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

// Only these three scalar formats are exposed by the signed-in editor.
// The saved definition uses the ordinary line-field schema.
const lineFormats = {
  shortCode: { type: 'code', maximumLength: 32 },
  code: { type: 'code', maximumLength: 80 },
  exactDecimal: { type: 'exactDecimal', precision: 38, scale: 18 },
} as const satisfies Record<StaffLineColumn['format'], object>;

function requiredColumn({ label, format }: StaffLineColumn) {
  return { label: label.trim(), ...lineFormats[format], required: true };
}

/** Build the entire change from owner-facing choices. No ids come from form fields. */
export function draftLinkedDocument(
  authored: unknown,
  target: string,
  label: string,
  fieldType: StaffFieldType,
  document: {
    readonly linesLabel: string;
    readonly valueLabel: string;
    readonly columns?: readonly StaffLineColumn[];
  },
): unknown {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.package?.namespace ||
    !Array.isArray(base.entities) ||
    !isStaffFieldType(fieldType) ||
    !hasBuilder(base, target)
  )
    return null;
  const columns = document.columns === undefined ? [] : document.columns;
  if (!Array.isArray(columns) || columns.length > 3) return null;
  for (const column of columns) {
    if (
      !column ||
      typeof column.label !== 'string' ||
      !isStaffLineFormat(column.format) ||
      Object.keys(column).some((key) => key !== 'label' && key !== 'format')
    )
      return null;
  }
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
          ...columns.map(requiredColumn),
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
  const columns: StaffLineColumn[] = [];
  for (const field of lines.fields.slice(2)) {
    const format = STAFF_LINE_FORMATS.find((candidate) =>
      isDeepStrictEqual(
        field,
        requiredColumn({ label: field.label, format: candidate }),
      ),
    );
    if (!format) return false;
    columns.push({ label: field.label, format });
  }
  const expected = draftLinkedDocument(
    authored,
    link.target,
    header.label,
    value.type,
    {
      linesLabel: lines.label,
      valueLabel: value.label,
      columns,
    },
  );
  return expected !== null && isDeepStrictEqual(expected, patch);
}
