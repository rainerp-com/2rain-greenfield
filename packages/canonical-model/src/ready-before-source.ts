/**
 * CLOSE-LIST-1: "Gone past": every time a person went past an open list before a
 * press, with the reason. It is offered to a company that has "ready before", and
 * stays readable for a list of it after the last check was taken off: what was
 * said is kept for good.
 */
import {
  listedTypes,
  typeParts,
  recordColumns,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { declaresReadyBefore } from './ready-before.js';
import { active, rows, target, type Json } from './record-fact.js';

export const GONE_PAST_PROVIDER = 'northstar.readiness';
export const GONE_PAST_SOURCE = `${GONE_PAST_PROVIDER}:source.gone_past`;
const column = (local: string) => `${GONE_PAST_PROVIDER}:column.${local}`;
export const GONE_PAST = {
  record: column('record'),
  title: column('name'),
  type: column('kind'),
  when: column('when'),
  who: column('who'),
  press: column('step'),
  list: column('list'),
  day: column('up_to'),
  reason: column('reason'),
} as const;

/** The type of our own companies, on which a step of a whole company stands. */
const companyTypes = (revision: unknown) =>
  rows(revision, 'entities').flatMap((one) => {
    const entityId = String(one.entityId);
    const list = rows(revision, 'queries').find(
      (q) =>
        active(q) &&
        q.queryType === 'list' &&
        q.readModel === undefined &&
        target(q.sourceEntity) === entityId,
    );
    return active(one) && entityId.endsWith(':entity.legal_entity') && list
      ? [
          {
            entityId,
            label: String(one.label ?? entityId),
            queryId: String(list.queryId),
            titleFieldIds: [entityId.replace(':entity.', ':field.') + '_name'],
          },
        ]
      : [];
  });
const listsIt = (revision: unknown) =>
  rows(revision, 'surfaces').some(
    (one) =>
      active(one) &&
      ((one.list as Json | undefined)?.source as Json | undefined)?.sourceId ===
        GONE_PAST_SOURCE,
  );

registerEngineSourceProvider({
  provider: GONE_PAST_PROVIDER,
  sources: (revision): readonly EngineSourceDeclaration[] => {
    if (!declaresReadyBefore(revision) && !listsIt(revision)) return [];
    const types = [
      ...listedTypes(
        revision,
        rows(revision, 'entities').flatMap((one) =>
          active(one) && one.companyOwnership === 'entityOwned'
            ? [String(one.entityId)]
            : [],
        ),
      ),
      ...companyTypes(revision),
    ];
    const text = (columnId: string, label: string) => ({
      columnId,
      label,
      value: { kind: 'text' as const },
    });
    return [
      {
        sourceId: GONE_PAST_SOURCE,
        label: 'Open lists somebody went past',
        row: 'One list that was not empty when somebody took a step that waits for it, and the reason they gave.',
        columns: [
          ...recordColumns(types, GONE_PAST),
          {
            columnId: GONE_PAST.when,
            label: 'When',
            value: { kind: 'instant' },
          },
          text(GONE_PAST.who, 'Who'),
          text(GONE_PAST.press, 'Step'),
          text(GONE_PAST.list, 'List'),
          { columnId: GONE_PAST.day, label: 'Up to', value: { kind: 'date' } },
          text(GONE_PAST.reason, 'Reason'),
        ],
        standsFor: { columnId: GONE_PAST.record },
        parts: typeParts(GONE_PAST_PROVIDER, types),
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [GONE_PAST.record],
        order: [{ columnId: GONE_PAST.when, direction: 'descending' }],
        limits: { rows: 20_000 },
        ready: [
          {
            label: 'Went past',
            views: [
              {
                label: 'All',
                columns: [
                  GONE_PAST.press,
                  GONE_PAST.title,
                  GONE_PAST.list,
                  GONE_PAST.day,
                  GONE_PAST.reason,
                  GONE_PAST.who,
                  GONE_PAST.when,
                ],
              },
            ],
          },
        ],
      },
    ];
  },
});
