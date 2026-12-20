/**
 * UNIVERSAL-CALCULATIONS-2 fix (S4): the open-item fixture (a fee note with
 * lines, its role declared by the Customize members) plus stored formulas on
 * the fee note and on its lines, drafted as the editor drafts them. Test
 * cases only; every block is general (rule 17).
 */
import assert from 'node:assert/strict';

import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  applicationFromFixture,
  line,
  note,
  NOTE,
  NOTE_LINES,
  openItemApplication,
  openItemCustomized,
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

/** CALCULATIONS-JOINT-1 (M4a): Hour rate 10, or 8 from three visits. */
const VISIT_RATE = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'visit-hour-rate',
  label: 'Visit hour rate',
  description: 'The hour rate is 8 from three visits, otherwise 10.',
  inputs: [{ key: 'visits', label: 'Visits', type: 'integer' }],
  outputs: [{ key: 'rate', label: 'Hour rate', type: 'integer' }],
  body: 'return { rate: input.visits >= 3 ? 8 : 10 };',
  examples: [
    { label: 'One visit', input: { visits: 1 }, output: { rate: 10 } },
    { label: 'Three visits', input: { visits: 3 }, output: { rate: 8 } },
  ],
  uses: [
    {
      entityId: NOTE,
      inputs: [{ port: 'visits', fieldId: note('visits') }],
      sets: [{ port: 'rate', fieldId: note('hour_rate'), when: 'always' }],
      guards: [],
    },
  ],
});

/** The same release with an approved calculation setting the Hour rate. */
export function postedBlockApplication() {
  const { authored, bindings } = openItemCustomized([
    ...POSTED_FORMULAS,
    {
      kind: 'addField',
      entity: NOTE,
      field: { label: 'Visits', type: 'decimal', scale: 0 },
    },
  ]);
  authored.logicBlocks = [
    { ...VISIT_RATE, compiled: compileLogicBlock(VISIT_RATE) },
  ];
  return applicationFromFixture({ authored, bindings });
}
