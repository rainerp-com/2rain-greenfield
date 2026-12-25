// The platform owns these retained record and field roles. An authored DOCS
// revision selects the account List, its certified companies and its layout.
export const STATEMENT_SURFACE_READER = 83;
export const STATEMENT_ENTITY = 'northstar.documents:entity.customer_statement';
/** An issued edition stands until a corrected one replaces it. */
export const STATEMENT_ISSUED = 'northstar.documents:state.statement_issued';
export const STATEMENT_HEADER = 'northstar.documents:query.statement_get';
export const STATEMENT_CHILDREN = 'northstar.documents:query.statement_lines';
export const STATEMENT_PARENT = 'northstar.documents:relation.statement_parent';

export const STATEMENT_HEADER_FIELDS = {
  identity: 'textFieldType',
  customer: 'textFieldType',
  date: 'dateFieldType',
  currency: 'textFieldType',
  charges: 'moneyFieldType',
  credit: 'moneyFieldType',
  net: 'moneyFieldType',
  overdue: 'moneyFieldType',
} as const;

export const STATEMENT_LINE_FIELDS = {
  number: 'textFieldType',
  document_date: 'dateFieldType',
  due_date: 'dateFieldType',
  original: 'moneyFieldType',
  applied: 'moneyFieldType',
  open: 'textFieldType',
} as const;

export function statementField(role: string): string {
  return 'northstar.documents:field.statement_' + role;
}

export function statementIssuePermission(surfaceId: string): string {
  return surfaceId.replace(':surface.', ':permission.issue_statement_');
}

// The legacy receivables adapter stores its Party reference as text. Its
// declared coverage dependency lets the compiler refuse that population until
// the adapter is cut over to declared open items.
export const LEGACY_RECEIVABLES_SOURCE = {
  capabilityId: 'northstar.sales:capability.receivables',
  counterpartyEntityId: 'northstar.app:entity.party',
} as const;
