/**
 * APPROVAL-STEPS-1: a company that burns pots. Everything here is of its own
 * making and named in no code: a grower with a country, and a kiln order that
 * links one, has two days, a kind, a fee and lines that add up.
 */
export const NS = 'northstar.app';
export const GROWER = `${NS}:entity.custom_grower`;
export const KILN = `${NS}:entity.custom_kiln_order`;
/** One without lines, whose own fields may be edited after its action. */
export const TRIAL = `${NS}:entity.custom_glaze_trial`;
export const field = (local: string) => `${NS}:field.${local}`;
export const relation = (local: string) => `${NS}:relation.${local}`;
const v6 = { schemaVersion: 'v6' } as const;
const CAD = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };

export const KILN_DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Grower',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Country', type: 'choice', options: ['Here', 'Abroad'] },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Kiln order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Kind', type: 'choice', options: ['Clay', 'Glaze'] },
      { label: 'Promised', type: 'date' },
      { label: 'Delivery', type: 'date' },
      { label: 'Remark', type: 'text' },
      { label: 'Fee', ...CAD },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: KILN,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Agreed' }],
    transitions: [
      { label: 'Agree', from: 'Draft', to: 'Agreed' },
      { label: 'Reopen', from: 'Agreed', to: 'Draft' },
    ],
  },
  { kind: 'addLink', entity: KILN, label: 'Grower', target: GROWER },
  {
    kind: 'declareLinkLater',
    entity: KILN,
    links: [relation('custom_kiln_order_grower')],
    change: 'yes',
  },
  {
    kind: 'addRecordType',
    label: 'Glaze trial',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Remark', type: 'text' },
      { label: 'Fee', ...CAD },
    ],
  },
  { kind: 'addLink', entity: TRIAL, label: 'Grower', target: GROWER },
  {
    kind: 'declareLinkLater',
    entity: TRIAL,
    links: [relation('custom_glaze_trial_grower')],
    change: 'yes',
  },
  {
    kind: 'declareLifecycle',
    entity: TRIAL,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Passed' }],
    transitions: [{ label: 'Pass', from: 'Draft', to: 'Passed' }],
  },
  {
    kind: 'addLineTable',
    entity: KILN,
    label: 'Lines',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Amount', ...CAD, required: true },
    ],
  },
  {
    kind: 'addDerivedValue',
    ...v6,
    entity: KILN,
    value: {
      kind: 'total',
      label: 'Total',
      relationId: relation('custom_kiln_order_lines_parent'),
      operator: 'sum',
      aggregandFieldId: field('custom_kiln_order_lines_amount'),
    },
  },
] as const;

const own = (local: string, of = 'custom_kiln_order') =>
  ({
    kind: 'field',
    ...v6,
    fieldId: field(`${of}_${local}`),
    select: 'value',
  }) as const;
const text = (value: string) =>
  ({ kind: 'literal', ...v6, scalar: { kind: 'text', value } }) as const;
export const isCondition = (
  left: object,
  operator: string,
  right: object,
): Record<string, unknown> => ({
  kind: 'comparison',
  ...v6,
  operator,
  left,
  right,
});
/** The linked grower's country is not ours. */
export const abroadOf = (of: string) =>
  isCondition(
    {
      kind: 'path',
      ...v6,
      relationIds: [relation(`${of}_grower`)],
      fieldId: field('custom_grower_country'),
    },
    'notEqual',
    text(`${NS}:option.custom_grower_country_here`),
  );
export const ABROAD = abroadOf('custom_kiln_order');
export const above = (
  amount: string,
  currency = 'CAD',
  name = 'total',
  of = 'custom_kiln_order',
) =>
  isCondition(own(name, of), 'greaterThan', {
    kind: 'literal',
    ...v6,
    scalar: {
      kind: 'decimal',
      value: amount,
      precision: 38,
      scale: 18,
      currency,
      unit: null,
    },
  });
/** The delivery is later than what was promised. */
export const LATE = isCondition(
  own('delivery'),
  'greaterThan',
  own('promised'),
);
export const REMARKED = {
  kind: 'required',
  ...v6,
  operand: own('remark'),
} as const;

export const OWNER = { kind: 'owner' } as const;
export const role = (roleKey: string) => ({ kind: 'role', roleKey }) as const;
export const inOrder = (
  steps: readonly Record<string, unknown>[],
  over: Record<string, unknown> = {},
) => ({
  kind: 'requireApproval',
  entity: KILN,
  action: 'Agree',
  inOrder: { steps, ...over },
});
/** The same two for the trial, then the owner. */
export const TRIAL_STEPS = {
  kind: 'requireApproval',
  entity: TRIAL,
  action: 'Pass',
  inOrder: {
    steps: [
      { approver: role('shop'), when: abroadOf('custom_glaze_trial') },
      {
        approver: role('books'),
        when: above('10000', 'CAD', 'fee', 'custom_glaze_trial'),
      },
      { approver: OWNER },
    ],
  },
} as const;
/** First the shop, then above 10,000 the books, then the owner. */
export const THREE = [
  { approver: role('shop'), when: ABROAD },
  { approver: role('books'), when: above('10000') },
  { approver: OWNER },
] as const;
