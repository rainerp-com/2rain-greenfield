/**
 * BILL-CONTROL-1: a company's own agreements, its own supplier bills
 * whose lines name one, and the approval of their Issue. Every record
 * type here is made in Customize and named nowhere in the code.
 */
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
  type Json,
} from './monthly-books-designs.js';

export const BILL = `${NS}:entity.custom_office_bill`;
export const BILL_LINES = `${BILL}_lines`;
export const LOOM = `${NS}:entity.custom_loom_agreement`;
export const field = (local: string) => `${NS}:field.${local}`;
export const relation = (local: string) => `${NS}:relation.${local}`;
export const right = (local: string) => `${NS}:permission.${local}`;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const quantity = { type: 'decimal', scale: 3 };

/** The agreements, and what a line of a bill says of them. */
export const agreements = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Loom agreement',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Agreed price', ...money },
      { label: 'Came', ...quantity },
    ],
  },
  {
    kind: 'addField',
    entity: BILL_LINES,
    field: { label: 'Unit price', ...money },
  },
  {
    kind: 'addField',
    entity: BILL_LINES,
    field: { label: 'Quantity', ...quantity },
  },
  {
    kind: 'addLink',
    entity: BILL_LINES,
    label: 'Agreement',
    target: LOOM,
    required: false,
  },
];

export const NAMES_AGREED = relation('custom_office_bill_lines_agreement');
/** A unit on each side, in a text the company made itself. */
export const units = (): Json[] =>
  [BILL_LINES, LOOM].map((entity) => ({
    kind: 'addField',
    entity,
    field: { label: 'Counted in', type: 'text' },
  }));
export const COUNTED_IN = {
  unitFieldId: field('custom_office_bill_lines_counted_in'),
  againstUnitFieldId: field('custom_loom_agreement_counted_in'),
};

/** Price at most 5 % or 0.50 above; quantity never above what came. */
export const checks = (): Json[] => [
  {
    fieldId: field('custom_office_bill_lines_unit_price'),
    through: [NAMES_AGREED],
    againstFieldId: field('custom_loom_agreement_agreed_price'),
    percent: '5',
    amount: '0.5',
  },
  {
    fieldId: field('custom_office_bill_lines_quantity'),
    through: [NAMES_AGREED],
    againstFieldId: field('custom_loom_agreement_came'),
    percent: '0',
    together: true,
  },
];
export const role = (
  roleKey: string,
  label: string,
  permissions: readonly string[],
): Json => ({
  kind: 'saveStaffRole',
  role: { roleKey, label, applicationPermissions: permissions.map(right) },
});
const reads = [
  'legal_entity_read',
  'party_read',
  'custom_office_bill_read',
  'custom_office_bill_lines_read',
  'custom_loom_agreement_read',
];
export const CHECKER = { kind: 'role', roleKey: 'checker' };
export const OWNER = { kind: 'owner' };
export const plainApproval = (): Json => ({
  kind: 'requireApproval',
  entity: BILL,
  action: 'Issue',
});
export const roles = (): Json[] => [
  role('checker', 'Checker', [...reads, 'custom_office_bill_approve_issue']),
  role('head', 'Head', [...reads, 'custom_office_bill_approve_issue']),
];
/** Lines by a checker; above 1,000.00 the head, above 5,000.00 the owner. */
export const limits = (more: Json = {}): Json => ({
  kind: 'requireApproval',
  entity: BILL,
  action: 'Issue',
  amount: {
    fieldId: field('custom_office_bill_subtotal'),
    currencyCode: 'CAD',
  },
  steps: [
    { above: '1000.00', approver: { kind: 'role', roleKey: 'head' } },
    { above: '5000.00', approver: OWNER },
  ],
  lines: {
    relationId: relation('custom_office_bill_lines_parent'),
    checks: checks(),
    approver: CHECKER,
  },
  ...more,
});
export const billControl = (): Json[] => [
  supplierTypes(),
  ...agreements(),
  plainApproval(),
  ...roles(),
  limits(),
];
export const controlled = (chain: readonly Json[] = billControl()): Json =>
  booksAuthored(chain);

/** One more change on a design, or why it cannot be. */
export function changed(authored: Json, patch: Json) {
  const parsed = parseCustomizationPatch(patch);
  return parsed.status === 'parsed'
    ? applyCustomizationPatches(authored, [parsed.patch])
    : parsed;
}
