/**
 * SETS-1, BATCH-290: a workshop with stock in its books whose prices can stand
 * for a set. Its own record types, made as Customize makes them; no code names
 * any of them.
 */
import { draftDocumentTemplate } from '../../packages/customization/src/index.js';
import { declareCostPlanChoice } from './parts-by-section-choice.js';
import { paperTargets } from './paper-names-design.js';
import { BUILD_STEPS, JOB, PART } from './proof2-make-build.js';
import { entity, field, relation } from './proof-names.js';
import { listChange, structureMember } from './structure-fixture.js';
import { link, set, type Step } from './three-in-one-setup.js';

export const PRICE = `${JOB}_prices`;
export const QUIB = 'custom_quib';
/** The charge of a part may stay empty: nobody types the parts of a set. */
const mayStayEmpty = (draft: unknown) =>
  JSON.parse(
    JSON.stringify(draft, (_, value: Record<string, unknown> | null) =>
      value?.label === 'Charge' ? { ...value, required: false } : value,
    ),
  ) as ReturnType<Step['draft']>;
export const S = 'northstar.stock:';
/** What sold sets cost, as a report over the company's own columns. */
export const REPORT = `${S}source.set_costs`;
export const SETS_STEPS: readonly Step[] = [
  ...BUILD_STEPS.map((step) =>
    step.name === 'Work orders'
      ? {
          ...step,
          draft: (authored: Parameters<Step['draft']>[0]) =>
            mayStayEmpty(step.draft(authored)),
        }
      : step,
  ),
  {
    name: 'Parts lists, and a price that names one',
    draft: () =>
      set([
        ...listChange({ label: 'Quib' }).patches,
        structureMember({}, { label: 'Quib' }),
        link(entity(PRICE), 'Quib', entity(QUIB), false),
        ...(['Each time', 'Sets'] as const).map((label) => ({
          kind: 'addField',
          entity: entity(PRICE),
          field: { label, type: 'decimal', scale: 2 },
        })),
        {
          kind: 'addField',
          entity: entity(JOB),
          field: { label: 'Times', type: 'decimal', scale: 2 },
        },
      ]),
  },
  {
    name: 'How many sets a price stands for, from the order',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(PRICE),
      value: {
        kind: 'derived',
        fieldId: field(`${PRICE}_sets`),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: field(`${PRICE}_each_time`) },
          right: {
            kind: 'path',
            relationIds: [relation(`${PRICE}_parent`)],
            fieldId: field(`${JOB}_times`),
          },
        },
      },
    }),
  },
  {
    name: 'A price can stand for a set',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [],
      stock: {
        lines: relation(`${PART}_parent`),
        sets: {
          thing: relation(`${PRICE}_quib`),
          quantity: field(`${PRICE}_sets`),
          amount: field(`${PRICE}_agreed`),
        },
      },
    }),
  },
  {
    name: 'The parts of a line count for the price they are a part of',
    draft: (authored) => declareCostPlanChoice(authored, entity(JOB)),
  },
  // The bill keeps the one line; the paper that goes with the goods is the
  // company's own, and lists the parts.
  {
    name: 'A packing paper that shows the parts',
    draft: (authored) =>
      draftDocumentTemplate(paperTargets(authored), {
        kind: 'addDocumentTemplateRevision',
        entity: entity(JOB),
        templateEdit: {
          label: 'Packing paper',
          documentKind: 'workOrder',
          identityField: field(`${JOB}_name`),
          heading: 'What is in the box',
          fields: [field(`${JOB}_name`)],
          table: {
            relation: relation(`${PART}_parent`),
            columns: [field(`${PART}_description`), field(`${PART}_needed`)],
          },
        },
      }),
  },
  {
    name: 'A list of the margin',
    draft: () => ({
      kind: 'saveListView',
      surface: REPORT,
      listLabel: 'Margin of sets',
      label: 'All',
      columns: [
        'line_name',
        'for_name',
        'currency',
        'sold_for',
        'sold_in',
        'parts_cost',
        'sold_margin',
      ].map((column) => `${S}column.${column}`),
      sort: [],
      filters: [],
    }),
  },
];
