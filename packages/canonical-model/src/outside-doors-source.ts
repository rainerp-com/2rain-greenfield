/**
 * OUTSIDE-1-B1: which pages of a company stand open to people outside, as rows
 * any list, report or view can show: for whom, since when, by whom, and what is
 * left out. It reads what the preview of those pages says; it opens nothing.
 */
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import { rows } from './record-fact.js';

const P = 'northstar.outsidepages';
export const DOORS_PROVIDER = P;
export const DOORS_SOURCE = `${P}:source.doors`;
export const DOORS = {
  people: `${P}:column.people`,
  state: `${P}:column.state`,
  since: `${P}:column.since`,
  by: `${P}:column.opened_by`,
  ended: `${P}:column.ended`,
  why: `${P}:column.why`,
  leftOut: `${P}:column.left_out`,
} as const;
export const DOOR_PEOPLE = {
  everyone: `${P}:people.p1_everyone`,
  customer: `${P}:people.p2_customer`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const DOOR_STATES = {
  open: `${P}:state.s1_open`,
  dark: `${P}:state.s2_dark`,
  closed: `${P}:state.s3_closed`,
  never: `${P}:state.s4_never`,
} as const;

const columns: readonly EngineColumnDeclaration[] = [
  {
    columnId: DOORS.people,
    label: 'Pages for',
    value: {
      kind: 'choice',
      options: [
        { optionId: DOOR_PEOPLE.everyone, label: 'Everyone' },
        { optionId: DOOR_PEOPLE.customer, label: 'Customers' },
      ],
    },
  },
  {
    columnId: DOORS.state,
    label: 'Now',
    value: {
      kind: 'choice',
      options: [
        { optionId: DOOR_STATES.open, label: 'Open' },
        { optionId: DOOR_STATES.dark, label: 'Opened, and dark now' },
        { optionId: DOOR_STATES.closed, label: 'Closed' },
        { optionId: DOOR_STATES.never, label: 'Never opened' },
      ],
    },
  },
  {
    columnId: DOORS.since,
    label: 'Opened',
    value: { kind: 'instant' },
    empty: true,
  },
  {
    columnId: DOORS.by,
    label: 'Opened by',
    value: { kind: 'text' },
    empty: true,
  },
  {
    columnId: DOORS.ended,
    label: 'Closed since',
    value: { kind: 'instant' },
    empty: true,
  },
  {
    columnId: DOORS.why,
    label: 'Why not open',
    value: { kind: 'text' },
    empty: true,
  },
  {
    columnId: DOORS.leftOut,
    label: 'Left out',
    value: { kind: 'text' },
    empty: true,
  },
];

registerEngineSourceProvider({
  provider: P,
  sources: (revision) =>
    rows(revision, 'outsidePages').length ||
    rows(revision, 'outsideViews').length
      ? [
          {
            sourceId: DOORS_SOURCE,
            label: 'Pages open to people outside',
            row: 'The pages for one group of people outside, and whether they are open.',
            columns,
            parts: [
              {
                partId: `${P}:part.doors`,
                label: 'Pages for people outside',
                // Whoever works in the company sees them, as in the preview: the
                // database asks it.
                rests: { queryIds: [], fieldIds: [] },
              },
            ],
            speaksOf: 'now',
            companies: 'one',
            judged: true,
            ownStep: true,
            order: [{ columnId: DOORS.people, direction: 'ascending' }],
            limits: { rows: 10 },
            ready: [
              {
                label: 'Pages open to people outside',
                views: [
                  {
                    label: 'All',
                    columns: columns.map(({ columnId }) => columnId),
                  },
                ],
              },
            ],
          },
        ]
      : [],
});
