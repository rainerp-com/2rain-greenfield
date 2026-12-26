/**
 * APP-SIZE-1: one company grown by script, with the functions of Customize's
 * own changes. Every word is a test case only.
 */
import {
  composeSteps,
  entity,
  link,
  recordType,
  set,
} from './three-in-one-setup.js';

type Field = Readonly<Record<string, unknown>>;
const NAME = { label: 'Name', type: 'text', required: true };
interface Shape {
  /** Beside the name. */
  readonly fields: readonly Field[];
  readonly stages: readonly string[];
  /** One type in so many has a table of lines, which is a type of its own. */
  readonly linesEvery?: number;
}

/** The mix of the largest company tried by hand: about 38 KB a type. */
export const EVERYDAY: Shape = {
  fields: [
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Notes', type: 'text' },
    { label: 'Hours', type: 'decimal', scale: 2 },
    { label: 'Due on', type: 'date' },
    { label: 'Urgent', type: 'yesNo' },
    {
      label: 'Amount',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  ],
  stages: ['New', 'Working', 'Waiting', 'Done'],
  linesEvery: 3,
};

/** What compiles to the most for its size: as many small fields as one new
 * record type takes. */
export const DENSE: Shape = {
  fields: Array.from({ length: 23 }, (_, n) => ({
    label: `Check ${String(n)}`,
    type: 'yesNo',
  })),
  stages: ['New', 'Done'],
};

/** The company with this many record types of its own, and what made it. */
export function largeCompany(types: number, shape: Shape) {
  const members: unknown[][] = [];
  let made = 0;
  for (let n = 0; made < types; n += 1) {
    const own = entity(`custom_kind_${String(n)}`);
    const lines =
      shape.linesEvery && n % shape.linesEvery === 0 && made + 2 <= types;
    made += lines ? 2 : 1;
    members.push([
      recordType(`Kind ${String(n)}`, [NAME, ...shape.fields]),
      link(own, 'Customer', entity('party')),
      {
        kind: 'declareLifecycle',
        entity: own,
        initial: shape.stages[0],
        states: shape.stages.map((label) => ({ label })),
        transitions: shape.stages.slice(1).map((to, at) => ({
          label: `Set ${to}`,
          from: shape.stages[at],
          to,
        })),
      },
      ...(lines
        ? [
            {
              kind: 'addLineTable',
              entity: own,
              label: 'Lines',
              fields: [
                { label: 'What', type: 'text', required: true },
                { label: 'Quantity', type: 'decimal', scale: 2 },
              ],
            },
          ]
        : []),
    ]);
  }
  // A change takes at most 100 members.
  const changes: unknown[][] = [];
  for (const one of members) {
    const last = changes.at(-1);
    if (last && last.length + one.length <= 100) last.push(...one);
    else changes.push([...one]);
  }
  return composeSteps(
    changes.map((patches, n) => ({
      name: `Change ${String(n)}`,
      draft: () => set(patches),
    })),
  );
}
