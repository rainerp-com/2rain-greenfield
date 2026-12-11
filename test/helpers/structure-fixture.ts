/**
 * BOM-3a: a parts list built through Customize, as an owner builds it, and
 * "Lines can contain another list" on its lines. A parts list is a test case
 * only (rule 17); a recipe or a job template is the same shape.
 */
export const NS = 'northstar.app';
export const ent = (local: string) => `${NS}:entity.custom_${local}`;
export const fld = (local: string) => `${NS}:field.custom_${local}`;
export const rel = (local: string) => `${NS}:relation.custom_${local}`;
export const op = (local: string) => `${NS}:operation.custom_${local}`;

export const LIST = ent('parts_list');
export const LINES = ent('parts_list_lines');
export const PARENT = rel('parts_list_lines_parent');
export const CHILD = rel('parts_list_lines_sub_list');
export const ITEM = rel('parts_list_lines_item');
export const MAKES_ITEM = rel('parts_list_makes_item');
export const QTY = fld('parts_list_lines_qty');
export const MAKES = fld('parts_list_makes');
export const NAME = fld('parts_list_name');
export const LINE_CREATE = op('parts_list_lines_create');

/** The record type with lines, an Item link and the Sub-list link (one change). */
export function listChange(options: { readonly label?: string } = {}) {
  const label = options.label ?? 'Parts list';
  const local = label.toLowerCase().replaceAll(' ', '_');
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Makes', type: 'decimal', scale: 3 },
        ],
      },
      {
        kind: 'addLineTable',
        entity: ent(local),
        label: 'Lines',
        fields: [
          { label: 'Description', type: 'text' },
          { label: 'Qty', type: 'decimal', scale: 3 },
        ],
      },
      {
        kind: 'addLink',
        entity: ent(`${local}_lines`),
        label: 'Item',
        target: `${NS}:entity.item`,
      },
      {
        kind: 'addLink',
        entity: ent(`${local}_lines`),
        label: 'Sub list',
        target: ent(local),
      },
      {
        kind: 'addLink',
        entity: ent(local),
        label: 'Makes item',
        target: `${NS}:entity.item`,
      },
    ],
  };
}

/** "Lines can contain another list" on that record type's lines. */
export function structureMember(
  overrides: Record<string, unknown> = {},
  options: { readonly label?: string } = {},
) {
  const local = (options.label ?? 'Parts list')
    .toLowerCase()
    .replaceAll(' ', '_');
  return {
    kind: 'declareStructure',
    schemaVersion: 'v6',
    recordType: ent(local),
    lines: rel(`${local}_lines_parent`),
    child: rel(`${local}_lines_sub_list`),
    quantity: fld(`${local}_lines_qty`),
    batch: fld(`${local}_makes`),
    item: rel(`${local}_lines_item`),
    makes: rel(`${local}_makes_item`),
    ...overrides,
  };
}
