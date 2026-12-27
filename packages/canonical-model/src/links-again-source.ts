/**
 * SMART-LIST-1: the links to customers that a published change ended before the
 * customer answered, or while the customer could still read (LINK-DAYS-1,
 * READ-LINK-90-1). Nothing is sent by itself: the page a row opens is where the
 * sender confirms the one new link.
 */
import type { Condition } from './condition.js';
import { staysOpenForDays, staysReadableForDays } from './documents.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import { companyListOf } from './step-deadline.js';

const P = 'northstar.links';
export const LINKS_PROVIDER = P;
export const LINKS_SOURCE = `${P}:source.send_again`;
/** Each is judged as the sender may send it, so more than this are not told. */
export const LINKS_LIMIT = 2_000;
export const LINKS = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  recipient: `${P}:column.recipient`,
  paper: `${P}:column.paper`,
  state: `${P}:column.state`,
  lapsed: `${P}:column.answer_was_until`,
  again: `${P}:column.answer_would_be_until`,
  send: `${P}:column.send`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const LINK_STATES = {
  send: `${P}:state.s1_send`,
  changed: `${P}:state.s2_changed`,
} as const;

type Row = Readonly<Record<string, unknown>>;
export const linksPartId = (entityId: string) =>
  `${P}:part.${entityId.split(':entity.')[1] ?? 'type'}`;

/** The record types with a link that lasts for days, and their own list. */
function typesWithLinks(revision: unknown) {
  const def = (revision ?? {}) as Row;
  const rows = (key: string) =>
    Array.isArray(def[key]) ? (def[key] as Row[]) : [];
  const ids = new Set(
    rows('customerLinks').flatMap((link) =>
      staysOpenForDays(link as never) || staysReadableForDays(link as never)
        ? [String(link.entityId)]
        : [],
    ),
  );
  return [...ids].sort().flatMap((entityId) => {
    const queryId = companyListOf(def, entityId);
    const entity = rows('entities').find((one) => one.entityId === entityId);
    return queryId
      ? [{ entityId, queryId, label: String(entity?.label ?? entityId) }]
      : [];
  });
}

const columnsOf = (typeIds: readonly string[]): EngineColumnDeclaration[] => [
  {
    columnId: LINKS.record,
    label: 'Opens',
    value: { kind: 'record', typeIds, title: { columnId: LINKS.title } },
  },
  { columnId: LINKS.title, label: 'Record', value: { kind: 'text' } },
  { columnId: LINKS.recipient, label: 'Sent to', value: { kind: 'text' } },
  { columnId: LINKS.paper, label: 'What it asked', value: { kind: 'text' } },
  {
    columnId: LINKS.state,
    label: 'Now',
    value: {
      kind: 'choice',
      options: [
        { optionId: LINK_STATES.send, label: 'Can be sent again' },
        {
          optionId: LINK_STATES.changed,
          label:
            'It has changed since. Open it, make the document again, then send that.',
        },
      ],
    },
  },
  {
    columnId: LINKS.lapsed,
    label: 'The time to answer was over on',
    value: { kind: 'date' },
    empty: true,
  },
  {
    columnId: LINKS.again,
    label: 'Sent again, it can be answered until',
    value: { kind: 'date' },
    empty: true,
  },
  {
    columnId: LINKS.send,
    label: 'New link',
    value: { kind: 'page', label: 'Send a new link' },
    empty: true,
  },
];

const inState = (optionId: string): Condition => ({
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId: LINKS.state },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'text', value: optionId },
  },
});

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const types = typesWithLinks(revision);
    if (types.length === 0) return [];
    const columns = columnsOf(types.map(({ entityId }) => entityId));
    const view = (label: string, conditions?: Condition) => ({
      label,
      columns: columns.flatMap(({ columnId }) =>
        columnId === LINKS.record ? [] : [columnId],
      ),
      sort: [
        { column: LINKS.state, direction: 'ascending' as const },
        { column: LINKS.title, direction: 'ascending' as const },
      ],
      ...(conditions && { conditions }),
    });
    return [
      {
        sourceId: LINKS_SOURCE,
        label: 'Links to send again',
        row: 'One link that a change of the design ended before the customer answered, or while the customer could still read. The customer gets nothing until you hand over the new link.',
        columns,
        standsFor: { columnId: LINKS.record },
        parts: types.map(({ entityId, queryId, label }) => ({
          partId: linksPartId(entityId),
          label,
          rests: {
            queryIds: [queryId],
            // The database judges who may send, not whose record it is.
            wholeQueryIds: [queryId],
            fieldIds: [],
            permissionIds: [
              'northstar.documents:permission.view',
              'northstar.contacts:permission.issue',
            ],
          },
        })),
        speaksOf: 'now',
        companies: 'one',
        judged: true,
        order: [
          { columnId: LINKS.state, direction: 'ascending' },
          { columnId: LINKS.title, direction: 'ascending' },
        ],
        limits: { rows: LINKS_LIMIT },
        ready: [
          {
            label: 'Links to send again',
            views: [
              view('To send', inState(LINK_STATES.send)),
              view('Changed since', inState(LINK_STATES.changed)),
              view('All'),
            ],
          },
        ],
      },
    ];
  },
});
