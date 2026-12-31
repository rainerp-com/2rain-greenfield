/**
 * OUTSIDE-1-A1: a company of its own making; no code names any of it. A Zibbet
 * links a Plonk (with stages), has a day, an amount, a note and lines, each of
 * which names a Gadget with a worth. A Quillon has stages and no lines.
 */
export const NS = 'northstar.app';
export const ZIBBET = `${NS}:entity.custom_zibbet`;
export const ZIBBET_LINES = `${NS}:entity.custom_zibbet_lines`;
export const PLONK = `${NS}:entity.custom_plonk`;
export const GADGET = `${NS}:entity.custom_gadget`;
export const QUILLON = `${NS}:entity.custom_quillon`;
export const field = (local: string) => `${NS}:field.${local}`;
export const relation = (local: string) => `${NS}:relation.${local}`;
export const option = (local: string) => `${NS}:option.${local}`;
export const operation = (local: string) => `${NS}:operation.${local}`;
const v6 = { schemaVersion: 'v6' } as const;
const CAD = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };

export const LINES = relation('custom_zibbet_lines_parent');
export const ZIBBET_DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Plonk',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Kind', type: 'choice', options: ['Known', 'New'] },
      { label: 'Trust', ...CAD },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: PLONK,
    initial: 'Asked',
    states: [{ label: 'Asked' }, { label: 'Agreed' }],
    transitions: [{ label: 'Agree', from: 'Asked', to: 'Agreed' }],
  },
  {
    kind: 'addRecordType',
    label: 'Gadget',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Worth', ...CAD },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Zibbet',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Fee', ...CAD },
      { label: 'Back on', type: 'date' },
      { label: 'Note', type: 'text' },
      { label: 'Reason', type: 'text' },
    ],
  },
  { kind: 'addLink', entity: ZIBBET, label: 'Plonk', target: PLONK },
  {
    kind: 'declareLifecycle',
    entity: ZIBBET,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Sent' }, { label: 'Done' }],
    transitions: [
      { label: 'Send', from: 'Draft', to: 'Sent' },
      { label: 'Finish', from: 'Sent', to: 'Done' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: ZIBBET,
    label: 'Zibbet lines',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Way', type: 'choice', options: ['Hired', 'Sold'] },
      { label: 'Amount', ...CAD, required: true },
    ],
  },
  { kind: 'addLink', entity: ZIBBET_LINES, label: 'Gadget', target: GADGET },
  {
    kind: 'addDerivedValue',
    ...v6,
    entity: ZIBBET,
    value: {
      kind: 'total',
      label: 'Total',
      relationId: LINES,
      operator: 'sum',
      aggregandFieldId: field('custom_zibbet_lines_amount'),
    },
  },
  {
    kind: 'addRecordType',
    label: 'Quillon',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Fee', ...CAD },
      { label: 'Note', type: 'text' },
    ],
  },
  { kind: 'addLink', entity: QUILLON, label: 'Plonk', target: PLONK },
  {
    kind: 'declareLifecycle',
    entity: QUILLON,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Open' }],
    transitions: [{ label: 'Open it', from: 'Draft', to: 'Open' }],
  },
] as const;

export const own = (local: string) =>
  ({
    kind: 'field',
    ...v6,
    fieldId: field(local),
    select: 'value',
  }) as const;
export const through = (link: string, local: string) =>
  ({
    kind: 'path',
    ...v6,
    relationIds: [relation(link)],
    fieldId: field(local),
  }) as const;
export const compares = (left: object, operator: string, right: object) => ({
  kind: 'comparison',
  ...v6,
  operator,
  left,
  right,
});
export const money = (value: string, currency = 'CAD') => ({
  kind: 'literal',
  ...v6,
  scalar: {
    kind: 'decimal',
    value,
    precision: 38,
    scale: 18,
    currency,
    unit: null,
  },
});
export const text = (value: string) => ({
  kind: 'literal',
  ...v6,
  scalar: { kind: 'text', value },
});
export const today = (add = 0) => ({ kind: 'today', ...v6, of: 'day', add });
export const allOf = (...terms: readonly object[]) => ({
  kind: 'all',
  ...v6,
  terms,
});
export const someLine = (term: object, relationId = LINES) => ({
  kind: 'someLine',
  ...v6,
  relationId,
  term,
});
/** A Gadget on a line is worth more than this. */
export const DEAR = (value = '50000') =>
  someLine(
    compares(
      through('custom_zibbet_lines_gadget', 'custom_gadget_worth'),
      'greaterThan',
      money(value),
    ),
  );
export const HIRED = compares(
  own('custom_zibbet_lines_way'),
  'equal',
  text(option('custom_zibbet_lines_way_hired')),
);
export const TOTAL_ABOVE = (value: string) =>
  compares(own('custom_zibbet_total'), 'greaterThan', money(value));

/** A thing an action asks, and of which records. */
export const asks = (
  requires: object,
  askedWhen?: object | null,
  over: object = {},
) => ({
  kind: 'guardMove',
  entity: ZIBBET,
  action: 'Send',
  requires,
  ...(askedWhen !== undefined && { askedWhen }),
  ...over,
});
export const NOTE = {
  kind: 'textGiven',
  field: field('custom_zibbet_note'),
};
/** Refused by the guard rule, not by a condition of the action. */
export const PLONK_NAMED = {
  kind: 'whenThen',
  then: { kind: 'link', link: relation('custom_zibbet_plonk'), is: 'filled' },
};
export const PLONK_AGREED = {
  kind: 'linkedIn',
  link: relation('custom_zibbet_plonk'),
  states: ['Agreed'],
};
/** A set of a ready form: a rule that waits for a signature, and what goes with
 * it. Its kinds are admitted, so of which records it is asked is looked at. */
export const SET = {
  signed: {
    kind: 'guardMove',
    entity: ZIBBET,
    action: 'Send',
    requires: { kind: 'signed', field: field('custom_zibbet_signature') },
  },
  beside: {
    kind: 'addField',
    entity: ZIBBET,
    field: { label: 'Handed over on', type: 'date' },
  },
} as const;
/** The stage of the linked record. */
export const PLONK_IS_AGREED = compares(
  {
    ...through('custom_zibbet_plonk', ''),
    fieldId: `${NS}:derived_state_field.machine.custom_plonk`,
  },
  'equal',
  text(`${NS}:state.custom_plonk_agreed`),
);
