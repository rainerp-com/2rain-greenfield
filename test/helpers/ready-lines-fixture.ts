/**
 * SMALL-GAPS-275: what is done and not billed, in two trades. An installer
 * bills the lines of an Order whole; a fabricator bills the lines of a Section
 * in shares. And an Order says when its hours run ahead of its tasks: the
 * share is the company's own. Test words only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
  shareBillingTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  presentationMember,
  presentationTargets,
} from '../../packages/customization/src/presentation-revision.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  draftReadyStages,
  readyButtons,
} from '../../packages/customization/src/ready-to-bill-draft.js';
import { entity, field, N, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const ORDER = 'custom_orders';
export const SECTION = 'custom_sections';
export const BILL = 'custom_bill';
export const TASK = `${ORDER}_tasks`;
const name = { label: 'Name', type: 'text', required: true };
const stored = { kind: 'stored', fieldLabel: 'Currency' };
export const work = (label: string, type: string): Json[] => [
  recordType(label, [
    name,
    { label: 'Currency', type: 'currency', required: true },
  ]),
  link(entity(type), 'Customer', entity('party')),
  {
    kind: 'addLineTable',
    entity: entity(type),
    label: 'Work',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Agreed', type: 'money', currency: stored, required: true },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity(type),
    initial: 'Planned',
    // No stage carries a mark: which one is done, only its owner says.
    states: ['Planned', 'In work', 'Done', 'Closed'].map((one) => ({
      label: one,
    })),
    transitions: [
      ['Start', 'Planned', 'In work'],
      ['Finish', 'In work', 'Done'],
      ['Work again', 'Done', 'In work'],
      ['Close', 'Done', 'Closed'],
    ].map(([action, from, to]) => ({ label: action, from, to })),
  },
  {
    kind: 'extendLifecycle',
    entity: entity(type),
    states: [],
    transitions: [],
    editableIn: ['Planned', 'In work', 'Done'],
  },
];
export const TRADES: readonly Step[] = [
  {
    name: 'Orders and sections',
    draft: () => set([...work('Orders', ORDER), ...work('Sections', SECTION)]),
  },
  {
    name: 'Bills',
    draft: () =>
      set(
        openDocument(
          entity(BILL),
          'Bill',
          entity('party'),
          'B',
        ) as unknown as unknown[],
      ),
  },
  ...(
    [
      ['Bill the work', ORDER, lineBillingTargets],
      ['Bill up to', SECTION, shareBillingTargets],
    ] as const
  ).map(([label, type, targets]): Step => ({
    name: label,
    draft: (authored) => {
      const offers = targets(authored).filter(
        (one) => one.source === entity(type) && one.document === entity(BILL),
      );
      assert.equal(offers.length, 1, `one way to bill ${type}`);
      return draftLineBilling(offers, lineBillingKey(offers[0]!), label).member;
    },
  })),
];
/** As the form sends it: a button, and the ticked stages by their labels. */
export const readyWhen = (type: string, ...labels: string[]): Step => ({
  name: `${type} is ready to bill when it is ${labels.join(' or ')}`,
  draft: (authored) => {
    const buttons = readyButtons(authored);
    const button = buttons.find((one) => one.source === entity(type))!;
    return draftReadyStages(buttons, {
      button: button.button,
      states: labels.map(
        (label) => button.stages.find((one) => one.label === label)!.id,
      ),
    });
  },
});

const value = (label: string) => ({ kind: 'value', label });
const literal = (amount: string) => ({ kind: 'decimalLiteral', value: amount });
const math = (operator: string, left: Json, right: Json): Json => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const add = (type: string, one: Json): Json => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: one,
});
const total = (label: string, more: Json) =>
  add(ORDER, {
    kind: 'total',
    label,
    relationId: relation(`${TASK}_parent`),
    ...more,
  });
const share = (label: string, over: string, under: string) =>
  add(ORDER, {
    kind: 'derivedTotal',
    label,
    scale: 2,
    expression: math(
      'multiply',
      {
        kind: 'arithmetic',
        operator: 'divide',
        left: value(over),
        right: value(under),
        scale: 4,
      },
      literal('100'),
    ),
  });
/** Hours used of the hours planned, tasks done of all tasks, and by how much
 * the first runs ahead: worked out by the forms for totals. */
export const HOURS: readonly Step[] = [
  {
    name: 'Tasks of an order, with their planned hours',
    draft: () => ({
      kind: 'addLineTable',
      entity: entity(ORDER),
      label: 'Tasks',
      fields: [
        { label: 'Task', type: 'text', required: true },
        { label: 'Planned', type: 'decimal', scale: 2, required: true },
        { label: 'Finished', type: 'yesNo' },
      ],
    }),
  },
  {
    name: 'People clock in on an order',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: entity(ORDER) }),
  },
  {
    name: 'How far an order is',
    draft: () =>
      set([
        add(ORDER, {
          kind: 'total',
          label: 'Hours used',
          source: { kind: 'timeEntries' },
          operator: 'sum',
          scale: 2,
        }),
        total('Hours planned', {
          operator: 'sum',
          aggregandFieldId: field(`${TASK}_planned`),
        }),
        total('Tasks', { operator: 'count' }),
        total('Tasks done', {
          operator: 'count',
          where: [
            {
              fieldId: field(`${TASK}_finished`),
              operator: 'equal',
              value: 'true',
            },
          ],
        }),
        share('Percent of hours', 'Hours used', 'Hours planned'),
        share('Percent of tasks', 'Tasks done', 'Tasks'),
        add(ORDER, {
          kind: 'derivedTotal',
          label: 'Hours ahead',
          scale: 2,
          expression: math(
            'subtract',
            value('Percent of hours'),
            value('Percent of tasks'),
          ),
          showOn: ['page', 'list'],
        }),
      ]),
  },
];
export const AHEAD_FIELD = `${N}field.${ORDER}_hours_ahead`;
/** The form's rule: more than so many percent points ahead, the share this
 * company sets. */
export const aheadBy = (points: string): Step => ({
  name: `Hours run ahead by more than ${points} points`,
  draft: (authored) =>
    presentationMember(
      presentationTargets(
        normalizeApplicationPackage(authored) as unknown as Parameters<
          typeof presentationTargets
        >[0],
      ),
      {
        kind: 'addPresentationRevision',
        surface: `${N}surface.${ORDER}_list`,
        tones: [
          {
            target: 'row',
            fieldId: AHEAD_FIELD,
            operator: 'greaterThan',
            compareTo: { value: points },
            tone: 'attention',
            reason: 'Hours run ahead of the work',
          },
        ],
      },
    ),
});
