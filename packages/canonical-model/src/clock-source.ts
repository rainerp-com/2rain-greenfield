/**
 * START-1: what there is to look after, as rows any list can show: every
 * workflow of the live design, whose it is, its clock if it has one, when that
 * comes next and what became of the last time. An ordinary source of
 * `engine-sources.ts`; its buttons are acts on a row (`step-catalog.ts`). It
 * names no workflow. A time that did not start is told to the person whose clock
 * or workflow it is by a view that `tells`, like anything else.
 */
import type { Condition } from './condition.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';

const P = 'northstar.clocks';
export const CLOCK_PROVIDER = P;
export const CLOCK_SOURCE = `${P}:source.clocks`;
export const CLOCK_COLUMN = {
  workflow: `${P}:column.workflow`,
  when: `${P}:column.when`,
  next: `${P}:column.next`,
  last: `${P}:column.last`,
  went: `${P}:column.went`,
  lastAt: `${P}:column.last_at`,
  state: `${P}:column.state`,
  clockOf: `${P}:column.clock_of`,
  owner: `${P}:column.owner`,
  yours: `${P}:column.yours`,
  role: `${P}:column.role`,
  hasRole: `${P}:column.has_role`,
} as const;
export const CLOCK_STATE = {
  runs: `${P}:state.runs`,
  paused: `${P}:state.paused`,
  stopped: `${P}:state.stopped`,
  none: `${P}:state.none`,
  other: `${P}:state.other`,
} as const;
export const CLOCK_WENT = {
  well: `${P}:went.well`,
  missed: `${P}:went.missed`,
} as const;
/** PROGRAMS-ROLE-1: of a workflow that a record starts, whether the role an owner
 * gave it lets it do what it was approved for. */
export const CLOCK_ROLE = {
  enough: `${P}:role.enough`,
  waits: `${P}:role.waits`,
  none: `${P}:role.none`,
  /** ROLE-OUTLIVES-1: it has one, and is not there or takes none any more. */
  left: `${P}:role.left`,
} as const;
/** Said of the person looking: a view that asks for it says whom it tells. */
export const CLOCK_YOURS = {
  yours: `${P}:yours.yours`,
  others: `${P}:yours.others`,
} as const;

const text = (
  columnId: string,
  label: string,
  empty = true,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  ...(empty && { empty: true as const }),
});
const choice = (
  columnId: string,
  label: string,
  options: readonly (readonly [optionId: string, label: string])[],
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: {
    kind: 'choice',
    options: options.map(([optionId, name]) => ({
      optionId,
      label: name,
      ...(optionId === CLOCK_YOURS.yours && { ofViewer: true as const }),
    })),
  },
});
/** That an engine gives this answer for a row. */
export const columnIs = (columnId: string, value: string): Condition =>
  ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: { kind: 'engine', schemaVersion: 'v6', valueId: columnId },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value },
    },
  }) as Condition;
export const allOf = (...terms: readonly Condition[]): Condition =>
  ({ kind: 'all', schemaVersion: 'v6', terms }) as unknown as Condition;

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const { workflows, surfaces } = revision as {
      readonly workflows?: unknown;
      readonly surfaces?: readonly {
        readonly list?: { readonly source?: { readonly sourceId?: string } };
      }[];
    };
    // ROLE-OUTLIVES-1: a list over it that a company has goes on after the last
    // workflow is taken off: what that one left behind is seen there.
    if (
      (!Array.isArray(workflows) || !workflows.length) &&
      !surfaces?.some(({ list }) => list?.source?.sourceId === CLOCK_SOURCE)
    )
      return [];
    return [
      {
        sourceId: CLOCK_SOURCE,
        label: 'Clocks',
        row: 'One workflow of your own, with its clock if it has one, or the mailbox it begins at.',
        explains:
          'Whoever may stop a run sees all of them; anybody else sees the ones that are theirs.',
        columns: [
          text(CLOCK_COLUMN.workflow, 'Workflow', false),
          text(CLOCK_COLUMN.when, 'When', false),
          {
            columnId: CLOCK_COLUMN.next,
            label: 'Next time',
            value: { kind: 'instant' },
            empty: true,
          },
          text(CLOCK_COLUMN.last, 'The last time'),
          choice(CLOCK_COLUMN.went, 'How the last time went', [
            [CLOCK_WENT.well, 'As it should'],
            [CLOCK_WENT.missed, 'Not all of it started'],
          ]),
          {
            columnId: CLOCK_COLUMN.lastAt,
            label: 'The last time was',
            value: { kind: 'instant' },
            empty: true,
          },
          choice(CLOCK_COLUMN.state, 'The clock', [
            [CLOCK_STATE.runs, 'Runs'],
            [CLOCK_STATE.paused, 'Paused'],
            [CLOCK_STATE.stopped, 'Stopped by itself'],
            [CLOCK_STATE.none, 'Not set'],
            [CLOCK_STATE.other, 'Starts by something else'],
          ]),
          text(CLOCK_COLUMN.clockOf, 'Whose clock'),
          text(CLOCK_COLUMN.owner, 'Who looks after it'),
          choice(CLOCK_COLUMN.yours, 'Is it yours', [
            [CLOCK_YOURS.yours, 'Yours'],
            [CLOCK_YOURS.others, 'Somebody else’s'],
          ]),
          text(CLOCK_COLUMN.role, 'Its role'),
          choice(CLOCK_COLUMN.hasRole, 'Does it have the role it needs', [
            [CLOCK_ROLE.enough, 'It has'],
            [CLOCK_ROLE.waits, 'It waits'],
            [CLOCK_ROLE.none, 'It needs none'],
            [CLOCK_ROLE.left, 'It has one that nothing uses'],
          ]),
        ],
        parts: [
          {
            partId: `${P}:part.all`,
            label: 'Workflows',
            rests: { queryIds: [], fieldIds: [] },
          },
        ],
        speaksOf: 'now',
        companies: 'one',
        // The engine asks who may be told of each row.
        judged: true,
        ownStep: true,
        order: [{ columnId: CLOCK_COLUMN.workflow, direction: 'ascending' }],
        limits: { rows: 500 },
        ready: [
          {
            label: 'Clocks',
            views: [
              {
                label: 'All',
                columns: [
                  CLOCK_COLUMN.workflow,
                  CLOCK_COLUMN.when,
                  CLOCK_COLUMN.role,
                  CLOCK_COLUMN.next,
                  CLOCK_COLUMN.last,
                  CLOCK_COLUMN.state,
                  CLOCK_COLUMN.clockOf,
                  CLOCK_COLUMN.owner,
                ],
              },
              {
                label: 'It waits for a role',
                columns: [CLOCK_COLUMN.workflow, CLOCK_COLUMN.role],
                conditions: allOf(
                  columnIs(CLOCK_COLUMN.yours, CLOCK_YOURS.yours),
                  columnIs(CLOCK_COLUMN.hasRole, CLOCK_ROLE.waits),
                ),
                tells:
                  'A workflow of yours waits for a role, or for somebody who may approve it.',
              },
              {
                label: 'It did not start',
                columns: [
                  CLOCK_COLUMN.workflow,
                  CLOCK_COLUMN.last,
                  CLOCK_COLUMN.lastAt,
                ],
                conditions: allOf(
                  columnIs(CLOCK_COLUMN.yours, CLOCK_YOURS.yours),
                  columnIs(CLOCK_COLUMN.went, CLOCK_WENT.missed),
                ),
                tells: 'A clock of yours did not start all it should.',
              },
            ],
            buttons: [
              { label: 'Set the clock', does: 'setClock' },
              { label: 'Let it begin', does: 'startAtMailbox' },
              { label: 'Start now', does: 'startNow' },
              { label: 'Pause, go on or end', does: 'holdClock' },
              { label: 'Give it to somebody', does: 'giveWorkflow' },
              { label: 'Give it a role', does: 'giveWorkflowRole' },
            ],
          },
        ],
      },
    ];
  },
});
