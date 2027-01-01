/**
 * STAR-1: ten forms of a company that keeps lighthouses, all through the changes
 * an owner sends. No code names them. Each has one reason why a box has to be
 * filled in, or none. Test cases only.
 */
import {
  check,
  code,
  compare,
  entity,
  field,
  link,
  own,
  type,
  V,
  wickPrice,
} from './config-made-up.js';
import { draftLinkedDocument } from '../../packages/customization/src/linked-document-draft.js';
import { composeSteps, set, type Step } from './three-in-one-setup.js';
import { rule } from './when-then-steps.js';

const filled = (operand: unknown) => ({ ...V, kind: 'required', operand });
const not = (term: unknown) => ({ ...V, kind: 'not', term });
const any = (...terms: unknown[]) => ({ ...V, kind: 'any', terms });
const says = (rule: ReturnType<typeof check>, message: string) => ({
  ...rule,
  rule: { ...rule.rule, message },
});

export const WORDS = {
  keeper: 'A visit for a keeper names the keeper.',
  nobody: 'A visit for nobody names no keeper.',
  reason: 'Above 100 barrels somebody says why.',
  either: 'Leave a phone number or a mail address.',
  harbour: 'A call at a closed harbour needs a permit number.',
} as const;
export const CALENDAR_FIELD = {
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity('tide') },
  fieldId: field('tide_high_at'),
  label: 'High at',
  required: true,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
} as const;

const CHANGES: readonly (object | Step)[] = [
  // 1. A link by an answer, and the same link that another answer refuses.
  type('Keeper'),
  type('Visit', [
    { label: 'For', type: 'choice', options: ['Keeper', 'Nobody', 'Press'] },
  ]),
  link('visit', 'Keeper', 'keeper'),
  rule(
    'custom_visit',
    ['“Keeper” is filled in'],
    ['“For” is “Keeper”'],
    WORDS.keeper,
  ),
  rule(
    'custom_visit',
    ['“Keeper” is empty'],
    ['“For” is “Nobody”'],
    WORDS.nobody,
  ),
  // 2. A reason above a number.
  type('Oil order', [
    { label: 'Barrels', type: 'number' },
    { label: 'Reason', type: 'text' },
  ]),
  says(
    check(
      'oil_order',
      'reason',
      any(
        not(
          compare(own('oil_order_barrels'), 'greaterThan', {
            ...V,
            kind: 'literal',
            scalar: { kind: 'integer', value: '100' },
          }),
        ),
        filled(own('oil_order_reason')),
      ),
    ),
    WORDS.reason,
  ),
  // 3. One of two.
  type('Contact', [
    { label: 'Phone', type: 'text' },
    { label: 'Mail', type: 'text' },
  ]),
  says(
    check(
      'contact',
      'either',
      any(filled(own('contact_phone')), filled(own('contact_mail'))),
    ),
    WORDS.either,
  ),
  // 4. A choice and a yes or no that are musts of their own.
  type('Lamp', [
    {
      label: 'Glass',
      type: 'choice',
      options: ['Clear', 'Red'],
      required: true,
    },
    { label: 'Lit', type: 'yesNo' },
  ]),
  // 5. A link that is a must, and nothing to choose yet.
  type('Permit'),
  set([type('Voyage'), link('voyage', 'Permit', 'permit', true)] as never),
  // 6. A program of the company reads a box that may stay empty.
  type('Wick', [
    { label: 'Hours', type: 'number' },
    { label: 'Length', type: 'number' },
  ]),
  code(wickPrice()),
  // 7. One that only fills in what was left empty.
  type('Rope', [
    { label: 'Hours', type: 'number' },
    { label: 'Length', type: 'number' },
  ]),
  code(
    wickPrice(
      { logicBlockId: 'rope-length', label: 'Rope length' },
      {
        entityId: entity('rope'),
        inputs: [{ port: 'hours', fieldId: field('rope_hours') }],
        sets: [
          { port: 'length', fieldId: field('rope_length'), when: 'whenEmpty' },
        ],
      },
    ),
  ),
  // 8. What hangs on a value of another record is not known here.
  type('Harbour', [{ label: 'Closed', type: 'yesNo' }]),
  type('Call', [{ label: 'Number', type: 'text' }]),
  link('call', 'Harbour', 'harbour'),
  rule(
    'custom_call',
    ['“Number” is filled in'],
    ['“Closed” is yes on the record behind “Harbour”'],
    WORDS.harbour,
  ),
  // 9. A moment in the time of the company.
  set([type('Tide'), CALENDAR_FIELD] as never),
  // 10. Nothing is missing.
  type('Bell', [{ label: 'Weight', type: 'number' }]),
];
/** The ten, by their local names. */
export const FORMS = [
  ...['visit', 'oil_order', 'contact', 'lamp', 'voyage', 'wick', 'rope'],
  ...['call', 'tide', 'bell'],
] as const;
export const FORM_STEPS: readonly Step[] = CHANGES.map((one, at) =>
  'draft' in one
    ? one
    : { name: `change ${String(at)}`, draft: () => one as never },
);
export const formDesign = () => composeSteps(FORM_STEPS).authored;

export const LINE_WORDS = {
  why: 'More than 100 on one line says why.',
  reason: 'What is urgent says its reason.',
} as const;
/** A form with lines: a must on the header and one on the line, each by an
 * answer beside it. */
export const LINE_STEPS: readonly Step[] = [
  {
    name: 'Mendings with their parts',
    draft: (authored) => {
      const change = draftLinkedDocument(
        authored,
        'northstar.app:entity.location',
        'Mendings',
        'exactDecimal',
        {
          linesLabel: 'Parts',
          valueLabel: 'Quantity',
          columns: [{ label: 'Price', format: 'exactDecimal' }],
          headerReference: {
            target: 'northstar.app:entity.party',
            label: 'Customer',
          },
          reference: { target: 'northstar.app:entity.item', label: 'Product' },
        },
      ) as { patches: { kind: string; fields?: object[] }[] };
      change.patches[0]!.fields!.push(
        { label: 'Urgent', type: 'yesNo' },
        { label: 'Reason', type: 'text' },
      );
      change.patches
        .find(({ kind }) => kind === 'addLineTable')!
        .fields!.push({ label: 'Why', type: 'text' });
      return change as never;
    },
  },
  {
    name: 'a part above 100 says why',
    draft: () =>
      says(
        check(
          'mendings_lines',
          'why',
          any(
            not(
              compare(own('mendings_lines_quantity'), 'greaterThan', {
                ...V,
                kind: 'literal',
                scalar: {
                  ...{ kind: 'decimal', value: '100' },
                  ...{ precision: 18, scale: 6, currency: null, unit: null },
                },
              }),
            ),
            filled(own('mendings_lines_why')),
          ),
        ),
        LINE_WORDS.why,
      ) as never,
  },
  rule(
    'custom_mendings',
    ['“Reason” is filled in'],
    ['“Urgent” is yes'],
    LINE_WORDS.reason,
  ),
];
