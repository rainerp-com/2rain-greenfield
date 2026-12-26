/**
 * PARTS-BY-SECTION-1, C1: a hire whose lines have stages of their own (Out,
 * Back), and a machine that is only retired once every such line is Back. The
 * change names no record above the line, as it was drafted before a condition
 * could look through one.
 */
import { entity, relation } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

const HIRE = 'custom_hires';
const LINE = `${HIRE}_lines`;
const MACHINE = 'custom_machines';
const name = [{ label: 'Name', type: 'text', required: true }];

export const RETIRE_WHEN_BACK = {
  kind: 'guardMove',
  entity: entity(MACHINE),
  action: 'Retire',
  requires: {
    kind: 'linkedHereIn',
    link: relation(`${LINE}_machine`),
    states: ['Back'],
    whenNone: 'allow',
  },
} as const;
const lifecycle = (of: string, states: readonly string[], action: string) => ({
  kind: 'declareLifecycle',
  entity: entity(of),
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: [{ label: action, from: states[0], to: states[1] }],
});
export const hireSteps = (hireHasStages: boolean): readonly Step[] => [
  {
    name: 'Machines',
    draft: () =>
      set([
        recordType('Machines', name),
        lifecycle(MACHINE, ['In use', 'Retired'], 'Retire'),
      ]),
  },
  {
    name: 'Hires with a line for each machine',
    draft: () =>
      set([
        recordType('Hires', name),
        {
          kind: 'addLineTable',
          entity: entity(HIRE),
          label: 'Machines',
          fields: [{ label: 'What', type: 'text', required: true }],
        },
        link(entity(LINE), 'Machine', entity(MACHINE), false),
        ...(hireHasStages
          ? [lifecycle(HIRE, ['Draft', 'Closed'], 'Close')]
          : []),
      ]),
  },
  {
    name: 'Each line is out, then back',
    draft: () => lifecycle(LINE, ['Out', 'Back'], 'Bring back'),
  },
  { name: 'Retired once every line is back', draft: () => RETIRE_WHEN_BACK },
];
