/**
 * FACTS-OF-DATES-1: the designs of the date half. A generator on hire with an
 * allowance of hours worked out of the time it was really out; and a workshop
 * that services machines under a contract, whose visits count from dates of
 * the visit, of its contract and, on its lines, of the visit itself. Drafts
 * only, by the functions of Customize's forms; test cases only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  bookedTimeOffers,
  draftBookedTime,
} from '../../packages/customization/src/booked-time-draft.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import { formulaFields } from '../../apps/web/src/customize-formula.js';
import {
  customizationTargets,
  parseFormula,
} from '../../packages/customization/src/index.js';
import { hireSteps, hireType } from './proof-hire-designs.js';
import { N, entity, field, relation } from './proof-names.js';
import {
  link,
  normalized,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

export const HIRE = hireType('Hires');
export const HIRE_SLOT = `${N}slot.${HIRE.local}_pumps`;
export const VISIT = 'custom_visits';
export const CONTRACT = 'custom_contracts';
export const VISIT_LINES = `${VISIT}_lines`;

/** A number field, added and then worked out by a formula typed as an owner
 * types it, over the names the formula form offers. */
const worked = (
  local: string,
  label: string,
  text: string,
): readonly Step[] => [
  {
    name: `${label}: the field`,
    draft: () => ({
      kind: 'addField',
      entity: entity(local),
      field: { label, type: 'decimal', scale: 0 },
    }),
  },
  {
    name: `${label} = ${text}`,
    draft: (authored) => {
      const target = customizationTargets(
        normalized(authored) as never,
      ).validationTargets!.find(({ entityId }) => entityId === entity(local))!;
      const { picker, fillable } = formulaFields(target);
      const parsed = parseFormula(text, picker);
      assert.ok(
        parsed.status === 'parsed',
        `${text}: ${JSON.stringify(parsed)}`,
      );
      return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(local),
        value: {
          kind: 'derived',
          fieldId: fillable.find((one) => one.label === label)!.fieldId,
          expression: parsed.term,
        },
      };
    },
  },
];

export const ALLOWANCE =
  'months([Out], [Back]) * 160 + then_weeks([Out], [Back]) * 40 + then_days([Out], [Back]) * 8';

export const DATE_STEPS: readonly Step[] = [
  ...hireSteps([HIRE]),
  {
    name: 'A hand-over or a return can be corrected',
    draft: (authored) =>
      draftSlotCorrections(slotCorrectionsTargets(authored), {
        action: 'allowCorrections',
        slotId: HIRE_SLOT,
      }),
  },
  {
    name: 'Hours used',
    draft: () => ({
      kind: 'addField',
      entity: entity(HIRE.local),
      field: { label: 'Hours used', type: 'decimal', scale: 1 },
    }),
  },
  {
    name: 'The time it was out, and what that allows',
    draft: (authored) => {
      const change = draftBookedTime(bookedTimeOffers(authored), {
        entityId: entity(HIRE.local),
        slotId: HIRE_SLOT,
        labels: { months: 'Months out', weeks: 'Weeks out', days: 'Days out' },
        allowance: {
          label: 'Hours allowed',
          months: '160',
          weeks: '40',
          days: '8',
        },
      });
      assert.ok(change, 'the form refused these choices');
      return change;
    },
  },
  {
    name: 'Hours over',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(HIRE.local),
      value: {
        kind: 'derivedTotal',
        label: 'Hours over',
        scale: 1,
        expression: {
          kind: 'greatest',
          left: {
            kind: 'arithmetic',
            operator: 'subtract',
            left: { kind: 'field', fieldId: field(`${HIRE.local}_hours_used`) },
            right: { kind: 'value', label: 'Hours allowed' },
          },
          right: { kind: 'decimalLiteral', value: '0' },
        },
        showOn: ['page', 'list'],
      },
    }),
  },
  {
    name: 'Contracts and visits',
    draft: () =>
      set([
        recordType('Contracts', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Began', type: 'date' },
        ]),
        recordType('Visits', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Out', type: 'date' },
          { label: 'Back', type: 'date' },
        ]),
        link(entity(VISIT), 'Contract', entity(CONTRACT), false),
        {
          kind: 'addLineTable',
          entity: entity(VISIT),
          label: 'Machines',
          fields: [
            { label: 'Machine', type: 'text', required: true },
            { label: 'Checked', type: 'date' },
          ],
        },
      ]),
  },
  ...worked(VISIT, 'Hours allowed', ALLOWANCE),
  ...worked(VISIT, 'Contract months', 'months([Contract].[Began], [Back])'),
  ...worked(
    VISIT_LINES,
    'Weeks before the check',
    'then_weeks(header[Out], [Checked])',
  ),
];
export const VISIT_CONTRACT = relation(`${VISIT}_contract`);
