/**
 * PROOF-1, SCENARIOS-MAKE.md: jobs made of sections, each with tasks,
 * materials and outside work, and a library a section is filled from. Prices
 * are formulas of Customize; nothing here is known to the program.
 *
 * Jobs and sections are a test case only (rule 17).
 */
import { COMPANY } from '../agent/agent-world.js';
import {
  N,
  entity,
  field,
  relation,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const JOB = 'custom_jobs';
export const SECTION = 'custom_sections';
export const TASK = `${SECTION}_lines`;
export const MATERIAL = `${SECTION}_materials`;
export const OUTSIDE = `${SECTION}_outside_work`;
export const LABOUR = 'custom_labour_types';
export const LIBRARY = 'custom_library_sections';
export const STOCK_LIST = 'custom_library_materials';

const named = { label: 'Name', type: 'text', required: true };
const number = (label: string, scale: number) => ({
  label,
  type: 'exactDecimal',
  precision: 20,
  scale,
});
const decimal = (label: string, scale: number) => ({
  label,
  type: 'decimal',
  scale,
});

type Term = Json;
const f = (fieldId: string): Term => ({
  kind: 'field',
  fieldId: field(fieldId),
});
const of = (label: string): Term => ({ kind: 'value', label });
const literal = (value: string): Term => ({ kind: 'decimalLiteral', value });
const math =
  (operator: 'add' | 'subtract' | 'multiply') =>
  (...terms: readonly Term[]): Term =>
    terms.reduce((left, right) => ({
      kind: 'arithmetic',
      operator,
      left,
      right,
    }));
const plus = math('add');
const times = math('multiply');
const cents = (operand: Term, scale = 2): Term => ({
  kind: 'round',
  operand,
  scale,
  rounding: 'halfAwayFromZero',
});
/** A number of the line's own record. */
const above = (line: string, fieldId: string): Term => ({
  kind: 'path',
  relationIds: [relation(`${line}_parent`)],
  fieldId: field(fieldId),
});
const derived = (
  type: string,
  fieldId: string,
  expression: Term,
  absent: readonly string[] = [],
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'derived',
    fieldId: field(fieldId),
    expression,
    ...(absent.length && {
      absentAs: absent.map((one) => ({ fieldId: field(one), value: '0' })),
    }),
  },
});
const total = (
  type: string,
  label: string,
  through: string,
  aggregand: string,
  more: Json = {},
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'total',
    label,
    relationId: relation(through),
    operator: 'sum',
    aggregandFieldId: field(aggregand),
    ...more,
  },
});

export const PRICE_STEPS: readonly Step[] = [
  {
    name: 'Labour types and the library',
    draft: () =>
      set([
        recordType('Labour types', [named, decimal('Rate', 2)]),
        recordType('Library sections', [named]),
        {
          kind: 'addLineTable',
          entity: entity(LIBRARY),
          label: 'Tasks',
          fields: [
            { label: 'Task', type: 'text', required: true },
            number('Per metre', 4),
            number('Per cap', 4),
            number('Fixed hours', 4),
          ],
        },
        link(entity(`${LIBRARY}_lines`), 'Labour type', entity(LABOUR), false),
        recordType('Library materials', [named]),
        {
          kind: 'addLineTable',
          entity: entity(STOCK_LIST),
          label: 'Materials',
          fields: [
            { label: 'Material', type: 'text', required: true },
            number('Per metre', 4),
            number('Fixed quantity', 4),
            number('Price each', 2),
          ],
        },
      ]),
  },
  {
    name: 'Jobs',
    draft: () =>
      set([
        recordType('Jobs', [named]),
        link(entity(JOB), 'Customer', entity('party')),
        {
          kind: 'declareLifecycle',
          entity: entity(JOB),
          initial: 'Quote',
          states: [
            { label: 'Quote' },
            { label: 'Agreed', role: 'inProgress' },
            { label: 'Closed', role: 'success' },
            { label: 'Cancelled', role: 'blocked' },
          ],
          transitions: [
            { label: 'Agree', from: 'Quote', to: 'Agreed' },
            { label: 'Back to quote', from: 'Agreed', to: 'Quote' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
            { label: 'Reopen', from: 'Closed', to: 'Agreed' },
            { label: 'Cancel', from: 'Quote', to: 'Cancelled', cancels: true },
          ],
        },
      ]),
  },
  {
    name: 'Sections with their tasks, materials and outside work',
    draft: () =>
      set([
        recordType('Sections', [
          named,
          decimal('Metres', 2),
          decimal('Caps', 0),
          decimal('Times', 0),
          decimal('Typed price', 2),
          decimal('People', 0),
          decimal('Hours a day', 2),
          decimal('Typed days', 0),
        ]),
        link(entity(SECTION), 'Job', entity(JOB)),
        link(entity(SECTION), 'From the library', entity(LIBRARY), false),
        link(entity(SECTION), 'Materials from', entity(STOCK_LIST), false),
        {
          kind: 'declareLifecycle',
          entity: entity(SECTION),
          initial: 'New',
          states: [
            { label: 'New' },
            { label: 'Part of the job', role: 'success' },
            { label: 'Waiting', role: 'attention' },
            { label: 'Approved', role: 'success' },
            { label: 'Declined', role: 'blocked' },
          ],
          transitions: [
            { label: 'Include', from: 'New', to: 'Part of the job' },
            { label: 'Ask', from: 'New', to: 'Waiting' },
            { label: 'Approve', from: 'Waiting', to: 'Approved' },
            { label: 'Back to waiting', from: 'Approved', to: 'Waiting' },
            { label: 'Decline', from: 'Waiting', to: 'Declined' },
            { label: 'Ask again', from: 'Declined', to: 'Waiting' },
          ],
        },
        {
          kind: 'addLineTable',
          entity: entity(SECTION),
          label: 'Tasks',
          fields: [
            { label: 'Task', type: 'text', required: true },
            number('Per metre', 4),
            number('Per cap', 4),
            number('Fixed hours', 4),
            number('Rate', 2),
            number('Metre hours', 6),
            number('Cap hours', 6),
            number('Hours', 2),
            number('Price', 2),
            { label: 'Note', type: 'text' },
          ],
        },
        link(entity(TASK), 'Labour type', entity(LABOUR), false),
        {
          kind: 'addLineTable',
          entity: entity(SECTION),
          label: 'Materials',
          fields: [
            { label: 'Material', type: 'text', required: true },
            number('Per metre', 4),
            number('Fixed quantity', 4),
            number('Price each', 2),
            number('Metre quantity', 6),
            number('Quantity', 4),
            number('Price', 2),
          ],
        },
        {
          kind: 'addLineTable',
          entity: entity(SECTION),
          label: 'Outside work',
          fields: [
            { label: 'Work', type: 'text', required: true },
            number('Cost', 2),
            number('Price', 2),
          ],
        },
      ]),
  },
  {
    name: 'What a task, a material, a section and a job come to',
    draft: () =>
      set([
        derived(
          TASK,
          `${TASK}_metre_hours`,
          times(f(`${TASK}_per_metre`), above(TASK, `${SECTION}_metres`)),
          [`${TASK}_per_metre`],
        ),
        derived(
          TASK,
          `${TASK}_cap_hours`,
          times(f(`${TASK}_per_cap`), above(TASK, `${SECTION}_caps`)),
          [`${TASK}_per_cap`],
        ),
        derived(
          TASK,
          `${TASK}_hours`,
          cents(
            plus(
              f(`${TASK}_metre_hours`),
              f(`${TASK}_cap_hours`),
              f(`${TASK}_fixed_hours`),
            ),
          ),
          [`${TASK}_metre_hours`, `${TASK}_cap_hours`, `${TASK}_fixed_hours`],
        ),
        derived(
          TASK,
          `${TASK}_price`,
          cents(times(f(`${TASK}_hours`), f(`${TASK}_rate`))),
          [`${TASK}_rate`],
        ),
        derived(
          MATERIAL,
          `${MATERIAL}_metre_quantity`,
          times(
            f(`${MATERIAL}_per_metre`),
            above(MATERIAL, `${SECTION}_metres`),
          ),
          [`${MATERIAL}_per_metre`],
        ),
        derived(
          MATERIAL,
          `${MATERIAL}_quantity`,
          cents(
            plus(
              f(`${MATERIAL}_metre_quantity`),
              f(`${MATERIAL}_fixed_quantity`),
            ),
            4,
          ),
          [`${MATERIAL}_metre_quantity`, `${MATERIAL}_fixed_quantity`],
        ),
        derived(
          MATERIAL,
          `${MATERIAL}_price`,
          cents(times(f(`${MATERIAL}_quantity`), f(`${MATERIAL}_price_each`))),
          [`${MATERIAL}_price_each`],
        ),
        total(SECTION, 'Hours', `${TASK}_parent`, `${TASK}_hours`),
        total(SECTION, 'Labour', `${TASK}_parent`, `${TASK}_price`),
        total(
          SECTION,
          'Material price',
          `${MATERIAL}_parent`,
          `${MATERIAL}_price`,
        ),
        total(
          SECTION,
          'Outside price',
          `${OUTSIDE}_parent`,
          `${OUTSIDE}_price`,
        ),
        total(SECTION, 'Outside cost', `${OUTSIDE}_parent`, `${OUTSIDE}_cost`),
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: entity(SECTION),
          value: {
            kind: 'derivedTotal',
            label: 'Worked out price',
            expression: plus(
              of('Labour'),
              of('Material price'),
              of('Outside price'),
            ),
            scale: 2,
          },
        },
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: entity(SECTION),
          value: {
            kind: 'derivedTotal',
            label: 'Section price',
            // Typed when something is typed, also 0; else worked out.
            expression: {
              kind: 'conditional',
              when: {
                kind: 'compare',
                operator: 'greaterThanOrEqual',
                left: f(`${SECTION}_typed_price`),
                right: literal('0'),
              },
              then: f(`${SECTION}_typed_price`),
              else: of('Worked out price'),
            },
            absentAs: [
              { fieldId: field(`${SECTION}_typed_price`), value: '-1' },
            ],
            scale: 2,
          },
        },
        total(JOB, 'Job price', `${SECTION}_job`, `${SECTION}_section_price`, {
          stages: ['Part of the job', 'Approved'],
        }),
        total(JOB, 'Waiting', `${SECTION}_job`, `${SECTION}_section_price`, {
          stages: ['Waiting'],
        }),
      ]),
  },
];

/** The value a page shows under a label's own field. */
export function reads(w: ProofWorld) {
  const values = async (type: string, id: string) =>
    (await w.world.read(type, id)).values;
  const shown = async (type: string, id: string, name: string) => {
    const all = await values(type, id);
    const key = Object.keys(all).find(
      (one) => one.endsWith(`.${type}_${name}`) || one.endsWith(`.${name}`),
    );
    const value = key === undefined ? undefined : all[key];
    return value === null || value === undefined
      ? undefined
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  };
  const lines = (type: string, parent: string) =>
    w.world.list(`${N}query.${type}_list`, {
      parentScope: { recordId: parent, relationId: relation(`${type}_parent`) },
    });
  return { values, shown, lines, COMPANY };
}
