/**
 * CLOCK-FIX-1, behind the catalogue since BUTTON-ACTS-1: a person named for it
 * corrects or removes one time entry. The entry is read as this person's own
 * Time list shows it, and `platform.time_apply` decides again under its locks,
 * the right and the version of the entry with it.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  correctedRecordWords,
  correctionWords,
  correctTimeOperation,
  entityWords,
  readTimeCorrection,
  timeClockSentence,
  timeEntriesQuery,
  timeSpanWords,
  wallMinute,
  type TimeEntryRowView,
} from '../../runtime/src/time-words.js';
import type {
  EngineActionEngine,
  EngineActionRefused,
  EngineActionThing,
} from './engine-actions.js';

const NOT_HERE: EngineActionRefused = { kind: 'refused', reason: 'notFound' };

export function timeCorrectionEngine(
  act: 'correct' | 'remove',
  options: {
    readonly operationGateway: Pick<SemanticOperationGateway, 'invoke'>;
    readonly mediation: SemanticOperationMediationAuthority;
    readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  },
): EngineActionEngine {
  /** The entry and its record, as this person may read them. */
  const entryOf = async (
    view: RequestRuntimeView,
    thing: EngineActionThing,
  ) => {
    const query = timeEntriesQuery(view, thing.entityId);
    const metric = query?.readModel?.resultFields.entries;
    const scope = query?.legalEntityScope;
    if (!query || !metric || (scope && !thing.company)) return null;
    const read = await options.queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: thing.recordId,
          ...(scope &&
            thing.company && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne'
                  ? thing.company
                  : [thing.company],
            }),
        },
      } as never)
      .catch((error: unknown) => {
        if (error instanceof SemanticQueryPolicyDeniedError) return null;
        throw error;
      });
    const values = read?.records[0]?.values;
    const rows = values?.[metric];
    const row = Array.isArray(rows)
      ? (rows as unknown as readonly TimeEntryRowView[]).find(
          ({ entryId }) => entryId === thing.on,
        )
      : undefined;
    return row && values ? { row, values } : null;
  };

  return Object.freeze({
    kind:
      act === 'correct' ? ('correctTime' as const) : ('removeTime' as const),
    async read(
      view: RequestRuntimeView,
      thing: EngineActionThing,
      values: Readonly<Record<string, string>>,
      filled: boolean,
    ): ReturnType<EngineActionEngine['read']> {
      const operation = correctTimeOperation(view, thing.entityId);
      const found = operation ? await entryOf(view, thing) : null;
      if (!operation || !found) return NOT_HERE;
      const { row } = found;
      if (act === 'remove' && row.state === 'open')
        return { kind: 'refused', reason: 'running' };
      const starts = {
        startedAt: wallMinute(row.startedAt, row.zone),
        endedAt: row.endedAt ? wallMinute(row.endedAt, row.zone) : '',
      };
      const { form, problem } = readTimeCorrection(row, { ...values, act });
      if (!filled || problem)
        return {
          kind: 'ask',
          about: [
            { label: 'Who', value: row.personName },
            {
              label: 'Recorded',
              value: timeSpanWords(
                row.startedAt,
                row.endedAt,
                row.zone,
                row.seconds,
              ),
            },
          ],
          starts,
          hints:
            act === 'correct' && row.zone
              ? [`Times are in ${row.zone}, the business calendar.`]
              : [],
          problem: filled ? problem : null,
        };
      const about = correctedRecordWords(view, thing.entityId, found.values);
      const { was, now, notes } = correctionWords(row, form, about);
      return {
        kind: 'review',
        about: [
          { label: 'Who', value: row.personName },
          { label: 'Reason', value: form.reason },
        ],
        changes: [{ label: 'Time', now: was, becomes: now }],
        follows: notes,
        agreed: {
          entry: [row.entryId, String(row.revision)],
          was,
          now,
          notes: [...notes],
        },
        run: async ({ requestKey }) => {
          try {
            const done = await options.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: operation.operationId,
                input: {
                  recordId: thing.recordId,
                  arguments: {
                    act: form.act,
                    entryId: row.entryId,
                    entryRevision: row.revision,
                    reason: form.reason,
                    ...(act === 'correct' && {
                      startedAt: form.startedAt,
                      endedAt: form.endedAt,
                    }),
                  },
                } as never,
                idempotencyKey: requestKey,
                confirmationGrant: null,
              },
              options.mediation.issueInvocation(
                view,
                'UI',
                thing.company ?? undefined,
              ),
            );
            return done.outcome === 'succeeded'
              ? {
                  kind: 'done',
                  says: [
                    act === 'correct'
                      ? `The time of ${row.personName} is ${now} now.`
                      : `The time of ${row.personName}, ${was}, counts nowhere any more.`,
                  ],
                }
              : NOT_HERE;
          } catch (error) {
            // The writer's own reason, in words.
            if (
              error instanceof Error &&
              /^(?:timeClock|worker)\.[A-Za-z]+$/u.test(error.message)
            )
              return {
                kind: 'refused',
                reason:
                  error.message === 'timeClock.entryChanged'
                    ? 'changed'
                    : 'refused',
                sentence: timeClockSentence(error.message, {
                  name: null,
                  typeLabel: entityWords(thing.entityId),
                }),
              };
            throw error;
          }
        },
      };
    },
  });
}
