/** PROVE-1 item 2: the changes a company saves. Names made up. */
import { N, entity, field, relation, type Json } from './proof-names.js';

export const GLASS = 'custom_pane_glasses';
export const OPTION = 'custom_pane_options';
export const QUOTE = 'custom_pane_quotes';
export const LINES = `${QUOTE}_lines`;
export const ORDER = 'custom_pane_orders';
export const TOO_WIDE = 'Glass over 2.00 m needs the strong frame';
export const NO_BRACE =
  'Glass over 2.50 m high needs braces on a line of their own';

const V = 'v6';
const name = { label: 'Name', type: 'text', required: true };
const decimal = (label: string) => ({ label, type: 'decimal', scale: 2 });
const yesNo = (label: string) => ({ label, type: 'yesNo' });
const type = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(to),
  label,
});
const set = (patches: readonly object[]) => ({ kind: 'changeSet', patches });
const f = (local: string) => ({ kind: 'field', fieldId: field(local) });
const times = (left: object, right: object) => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left,
  right,
});
const value = (entityId: string, member: object) => ({
  kind: 'addDerivedValue',
  schemaVersion: V,
  entity: entity(entityId),
  value: member,
});
const starts = (on: string, fieldName: string, from: string, of: string) => ({
  kind: 'declareStartingValue',
  entity: entity(on),
  fieldId: field(`${on}_${fieldName}`),
  from: `${relation(`${on}_${from}`)} ${field(`${of}`)}`,
});
export const TYPES: Json = set([
  type('Pane glasses', [name, decimal('Price per square metre')]),
  type('Pane options', [
    name,
    decimal('Price'),
    yesNo('Strong frame'),
    yesNo('Braces'),
  ]),
  type('Pane quotes', [
    name,
    decimal('Width'),
    decimal('Height'),
    decimal('Rate'),
    decimal('Glass price'),
    decimal('Frame price'),
  ]),
  link(QUOTE, 'Glass', GLASS),
  link(QUOTE, 'Frame', OPTION),
  {
    kind: 'addLineTable',
    entity: entity(QUOTE),
    label: 'Extras',
    fields: [
      { label: 'Extra', type: 'text' },
      { ...decimal('Price'), required: true },
      yesNo('Braces'),
    ],
  },
  link(LINES, 'Option', OPTION),
  {
    kind: 'declareLifecycle',
    entity: entity(QUOTE),
    initial: 'Draft',
    states: [
      { label: 'Draft' },
      { label: 'Accepted', role: 'success', locked: true },
    ],
    transitions: [{ label: 'Accept', from: 'Draft', to: 'Accepted' }],
  },
  type('Pane orders', [
    name,
    decimal('Width'),
    decimal('Height'),
    decimal('Glass price'),
    decimal('Frame price'),
  ]),
  link(ORDER, 'Quote', QUOTE),
  {
    kind: 'addLineTable',
    entity: entity(ORDER),
    label: 'Items',
    fields: [{ label: 'Extra', type: 'text' }, decimal('Price')],
  },
]);

/** What fills itself from the price lists, and what it comes to. */
export const PRICES: Json = set([
  starts(QUOTE, 'rate', 'glass', `${GLASS}_price_per_square_metre`),
  starts(LINES, 'extra', 'option', `${OPTION}_name`),
  starts(LINES, 'price', 'option', `${OPTION}_price`),
  starts(LINES, 'braces', 'option', `${OPTION}_braces`),
  starts(QUOTE, 'frame_price', 'frame', `${OPTION}_price`),
  value(QUOTE, {
    kind: 'derived',
    fieldId: field(`${QUOTE}_glass_price`),
    expression: {
      kind: 'round',
      operand: times(
        times(f(`${QUOTE}_width`), f(`${QUOTE}_height`)),
        f(`${QUOTE}_rate`),
      ),
      scale: 2,
      rounding: 'halfAwayFromZero',
    },
  }),
  value(QUOTE, {
    kind: 'total',
    label: 'Extras total',
    relationId: relation(`${LINES}_parent`),
    operator: 'sum',
    aggregandFieldId: field(`${LINES}_price`),
  }),
  value(QUOTE, {
    kind: 'derivedTotal',
    label: 'Price',
    expression: {
      kind: 'arithmetic',
      operator: 'add',
      left: {
        kind: 'arithmetic',
        operator: 'add',
        left: f(`${QUOTE}_glass_price`),
        right: f(`${QUOTE}_frame_price`),
      },
      right: { kind: 'value', label: 'Extras total' },
    },
    scale: 2,
  }),
  value(QUOTE, {
    kind: 'total',
    label: 'Braces',
    relationId: relation(`${LINES}_parent`),
    operator: 'count',
    where: [
      { fieldId: field(`${LINES}_braces`), operator: 'equal', value: 'true' },
    ],
  }),
]);

const literal = (scalar: object) => ({
  kind: 'literal',
  schemaVersion: V,
  scalar,
});
const compare = (operator: string, left: object, scalar: object) => ({
  kind: 'comparison',
  schemaVersion: V,
  operator,
  left,
  right: literal(scalar),
});
const read = (fieldId: string) => ({
  kind: 'field',
  schemaVersion: V,
  fieldId,
  select: 'value',
});
const not = (term: object) => ({ kind: 'not', schemaVersion: V, term });
const all = (...terms: object[]) => ({ kind: 'all', schemaVersion: V, terms });
const rule = (
  local: string,
  message: string,
  anchor: string,
  operations: readonly string[],
  predicate: object,
): Json => ({
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: V,
    ruleId: `${N}rule.custom_${local}`,
    targetId: entity(QUOTE),
    boundOperationIds: operations.map((one) => `${N}operation.${QUOTE}_${one}`),
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
    absence: { kind: 'validationThreeValued', schemaVersion: V },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message,
    fieldAnchors: [field(`${QUOTE}_${anchor}`)],
    predicate,
  },
});
const wide = () =>
  compare('greaterThan', read(field(`${QUOTE}_width`)), {
    kind: 'decimal',
    value: '2',
    precision: 18,
    scale: 2,
    currency: null,
    unit: null,
  });
/** Asked when the quote is saved: the frame chosen from the list. A rule that
 * reads the record behind a link says so (`whenThen`), and none of Customize's
 * ready forms says "when a number is over …": it is sent as written here. */
export const FRAME_RULE: Json = {
  whenThen: true,
  ...rule(
    'wide_pane_frame',
    TOO_WIDE,
    'width',
    ['create', 'update'],
    not(
      all(
        wide(),
        compare(
          'equal',
          {
            kind: 'path',
            schemaVersion: V,
            fieldId: field(`${OPTION}_strong_frame`),
            relationIds: [relation(`${QUOTE}_frame`)],
          },
          { kind: 'boolean', value: false },
        ),
      ),
    ),
  ),
};

/** Over the options on the quote's lines. A rule is bound to saves or to a
 * move, not to both, so the company writes it twice. It asks about the height:
 * a second check on the width, beside the frame's, is not taken. */
const braced = (local: string, operations: readonly string[]) =>
  rule(local, NO_BRACE, 'height', operations, {
    kind: 'any',
    schemaVersion: V,
    terms: [
      compare('lessThanOrEqual', read(field(`${QUOTE}_height`)), {
        kind: 'decimal',
        value: '2.5',
        precision: 18,
        scale: 2,
        currency: null,
        unit: null,
      }),
      compare('greaterThan', read(field(`${QUOTE}_braces`)), {
        kind: 'integer',
        value: '0',
      }),
    ],
  });
export const BRACE_AT_SAVE = braced('wide_pane_braces', ['update']);
export const BRACE_AT_ACCEPT = braced('wide_pane_braces_accept', [
  'action_accept',
]);

export const MAKE_ORDER: Json = {
  kind: 'declareDocumentGeneration',
  schemaVersion: V,
  label: 'Make order',
  source: entity(QUOTE),
  gate: { states: [`${N}state.${QUOTE}_accepted`] },
  target: {
    kind: 'create',
    entity: entity(ORDER),
    backLink: relation(`${ORDER}_quote`),
    header: ['name', 'width', 'height', 'glass_price', 'frame_price'].map(
      (one) => ({
        from: field(`${QUOTE}_${one}`),
        to: field(`${ORDER}_${one}`),
      }),
    ),
    lines: {
      from: relation(`${LINES}_parent`),
      to: relation(`${ORDER}_lines_parent`),
      map: ['extra', 'price'].map((one) => ({
        from: field(`${LINES}_${one}`),
        to: field(`${ORDER}_lines_${one}`),
      })),
    },
    repeat: 'once',
  },
};
