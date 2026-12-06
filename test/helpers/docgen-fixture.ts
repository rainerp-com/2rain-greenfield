/**
 * X5-DOCGEN slice 1 test fixture: an inspection with findings raises a repair
 * order with lines (rule 17: a test case only, no business word in code). The
 * repair order's line Amount is a calculated value (Hours x Rate), and the
 * repair order has NO record template binding (N1: lines run through the
 * shared line-insert function, not templateLines).
 */
const NS = 'northstar.app:';
export const DOCGEN = {
  inspection: `${NS}entity.custom_inspection`,
  findings: `${NS}entity.custom_inspection_lines`,
  findingsParent: `${NS}relation.custom_inspection_lines_parent`,
  repair: `${NS}entity.custom_repair_order`,
  repairLines: `${NS}entity.custom_repair_order_lines`,
  repairLinesParent: `${NS}relation.custom_repair_order_lines_parent`,
  backLink: `${NS}relation.custom_repair_order_inspection`,
  field: (local: string) => `${NS}field.custom_${local}`,
  operation: `${NS}operation.custom_inspection_repair_order_generate`,
  permission: `${NS}permission.custom_inspection_repair_order_generate`,
  action: `${NS}action.custom_inspection_repair_order_generate`,
} as const;

/** The two record types, their line tables, the back link and Amount. */
export function docgenTypes() {
  const f = DOCGEN.field;
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Inspection',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Notes', type: 'text' },
        ],
      },
      {
        kind: 'addLineTable',
        entity: DOCGEN.inspection,
        label: 'Findings',
        fields: [
          { label: 'Part', type: 'text' },
          { label: 'Hours', type: 'decimal', scale: 2 },
          { label: 'Rate', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Repair order',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Notes', type: 'text' },
        ],
      },
      {
        kind: 'addLink',
        entity: DOCGEN.repair,
        label: 'Inspection',
        target: DOCGEN.inspection,
        required: false,
      },
      {
        kind: 'addLineTable',
        entity: DOCGEN.repair,
        label: 'Lines',
        fields: [
          { label: 'Part', type: 'text' },
          { label: 'Hours', type: 'decimal', scale: 2 },
          { label: 'Rate', type: 'decimal', scale: 2 },
          { label: 'Amount', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: DOCGEN.repairLines,
        value: {
          kind: 'derived',
          fieldId: f('repair_order_lines_amount'),
          expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: f('repair_order_lines_hours') },
            right: { kind: 'field', fieldId: f('repair_order_lines_rate') },
          },
        },
      },
    ],
  };
}

/** "Raise repair order" on an inspection, copying its name and findings. */
export function raiseRepairOrder(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const f = DOCGEN.field;
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise repair order',
    source: DOCGEN.inspection,
    target: {
      kind: 'create',
      entity: DOCGEN.repair,
      backLink: DOCGEN.backLink,
      header: [{ from: f('inspection_name'), to: f('repair_order_name') }],
      lines: {
        from: DOCGEN.findingsParent,
        to: DOCGEN.repairLinesParent,
        map: [
          {
            from: f('inspection_lines_part'),
            to: f('repair_order_lines_part'),
          },
          {
            from: f('inspection_lines_hours'),
            to: f('repair_order_lines_hours'),
          },
          {
            from: f('inspection_lines_rate'),
            to: f('repair_order_lines_rate'),
          },
        ],
      },
      repeat: 'once',
    },
    ...overrides,
  };
}
