/**
 * UNIVERSAL-CALCULATIONS-2 fix (S4): the open-item fixture (a fee note with
 * lines, its role declared by the Customize members) plus stored formulas on
 * the fee note and on its lines, drafted as the editor drafts them. Test
 * cases only; every block is general (rule 17).
 */
import assert from 'node:assert/strict';

import * as customization from '../../packages/customization/src/index.js';
import {
  line,
  note,
  NOTE,
  NOTE_LINES,
  openItemApplication,
} from './open-item-fixture.js';

const formula = (
  entity: string,
  fieldId: string,
  text: string,
  picker: readonly customization.FormulaField[],
) => {
  const parsed = customization.parseFormula(text, picker);
  assert.equal(parsed.status, 'parsed', `${text}: ${JSON.stringify(parsed)}`);
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: {
      kind: 'derived',
      fieldId,
      expression: (parsed as { term: unknown }).term,
    },
  };
};

export const POSTED_FORMULAS = [
  {
    kind: 'addField',
    entity: NOTE,
    field: { label: 'Hours', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addField',
    entity: NOTE,
    field: { label: 'Hour rate', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addField',
    entity: NOTE,
    field: { label: 'Labour', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addField',
    entity: NOTE_LINES,
    field: { label: 'Units', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addField',
    entity: NOTE_LINES,
    field: { label: 'Double units', type: 'decimal', scale: 2 },
  },
  formula(NOTE, note('labour'), '[Hours] * [Hour rate]', [
    { label: 'Hours', fieldId: note('hours') },
    { label: 'Hour rate', fieldId: note('hour_rate') },
  ]),
  formula(NOTE_LINES, line('double_units'), '[Units] * 2', [
    { label: 'Units', fieldId: line('units') },
  ]),
];

/** The installable release: open items with stored formulas. */
export const postedFormulasApplication = () =>
  openItemApplication({ customize: POSTED_FORMULAS });
