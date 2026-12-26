/**
 * SHOP-PLAN-2: "Use these dates". The plan is worked out at each reading and
 * stored nowhere; here a person has its start and end written onto the work
 * they ticked, all of it or none, by the ordinary Edit of each record.
 *
 * A date somebody typed stays. Nothing stores who wrote a value, but every
 * accepted change is kept, and the request key of a write from here is made of
 * the record and the revision it changed. So a date is the plan's own only
 * where the last change of that field has that very key; it needs no mark that
 * could be wrong. A date that decides an amount, a booking or another rule is
 * never written here (`datesHeldElsewhere`), whenever that rule was added.
 */
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  datesHeldElsewhere,
  type PlanDate,
  type PlanDatesAnswer,
  type PlanDatesAsk,
  type PlanDatesRow,
  type PlanDateStays,
  type SurfaceTimeline,
  type WorkPlanLine,
  type WorkPlanPage,
} from '@north-star/canonical-model';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { RecordFollowsReview } from '../../runtime/src/record-follows.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { PROJECTION_FAMILY_IDS } from '@north-star/compiler';
import { payloadOf } from './charge-so-far.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/** Pieces of work one press writes, at most. */
export const DATES_AT_ONCE = 50;

/** The request key of the one write that puts the plan's dates onto a record
 * at this revision. Exported for its test. */
export function planDatesKey(recordId: string, revision: number): string {
  const hex = createHash('sha256')
    .update(`northstar.work-plan-dates/v1\u0000${recordId}\u0000${revision}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

type Work = NonNullable<
  Extract<SurfaceTimeline['body']['sources'][0], { kind: 'plannedWork' }>
>;
/** The plan's page and what it writes; null where it writes nothing. */
function writes(view: RequestRuntimeView, surfaceId: string) {
  const surface = (
    view.projections.surface.payload as {
      readonly surfaces?: readonly {
        readonly surfaceId: string;
        readonly lifecycle: string;
        readonly calendarResourceRows?: SurfaceTimeline;
      }[];
    }
  ).surfaces?.find((s) => s.surfaceId === surfaceId);
  const rows = surface?.calendarResourceRows;
  const source = rows?.body.sources[0];
  if (
    surface?.lifecycle !== 'active' ||
    !rows ||
    source?.kind !== 'plannedWork' ||
    !(source.startFieldId ?? source.endFieldId)
  )
    return null;
  return {
    entityId: rows.body.entityId,
    listQueryId: rows.body.listQuery.queryId,
    revisionId: rows.revisionId,
    source: source satisfies Work as Work,
    editId: `${rows.body.entityId.replace(':entity.', ':operation.')}_update`,
  };
}

const MEANWHILE = [
  'MODULE_REVISION_CONFLICT',
  'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT',
];
const meanwhile = (error: unknown): boolean => {
  for (let cause = error, n = 0; cause && n < 5; n += 1) {
    const one = cause as { readonly code?: unknown; readonly cause?: unknown };
    if (MEANWHILE.includes(String(one.code))) return true;
    cause = one.cause;
  }
  return false;
};

export function workPlanDates(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  operations: Pick<
    SemanticOperationGateway,
    'invokeAll' | 'previewTaskEligibility'
  >,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
) {
  type Into = NonNullable<ReturnType<typeof writes>>;
  const planNow = async (
    view: RequestRuntimeView,
    into: Into,
    ask: PlanDatesAsk,
  ): Promise<WorkPlanPage> => {
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      into.listQueryId,
    )?.legalEntityScope;
    const result = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: into.listQueryId,
      arguments: {
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? ask.company : [ask.company],
        }),
        timelinePage: {
          surfaceId: ask.surfaceId,
          revisionId: into.revisionId,
          company: ask.company,
          days: 1,
          filters: {},
          ...(ask.withoutQuoted ? { withoutQuoted: true } : {}),
        },
      },
    });
    const plan = result.timelinePage?.plan;
    if (!plan || result.outcome !== 'exact')
      throw new Error('Work plan unavailable.');
    return plan;
  };

  /** Of these dates, those the plan wrote last, as `record field`. The
   * history is asked whether its last change of the field left this very date;
   * no value of a change leaves it. */
  const ownDates = async (
    view: RequestRuntimeView,
    into: Into,
    dates: readonly (readonly [
      recordId: string,
      fieldId: string,
      date: string,
    ])[],
  ): Promise<ReadonlySet<string>> => {
    if (!dates.length) return new Set();
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { rows } = await client.query<{
          at: string;
          revision: string;
          document: string;
        }>(
          `SELECT asked.at::text AS at, d.revision::text AS revision,
                  d.change_document_id::text AS document
             FROM unnest($4::text[], $5::text[], $6::text[])
                  WITH ORDINALITY AS asked(record, field, date, at)
             CROSS JOIN LATERAL (
               SELECT t.revision, t.change_document_id,
                      c->'newState'->>'value' = asked.date AS stands
                 FROM platform.trust_business_change_documents t,
                      jsonb_array_elements(t.changes) c
                WHERE t.tenant_id = $1 AND t.environment_id = $2
                  AND t.record_type = $3 AND t.record_id = asked.record
                  AND c->>'fieldId' = asked.field
                  AND c->'oldState' IS DISTINCT FROM c->'newState'
                ORDER BY t.revision DESC LIMIT 1) d
            WHERE d.stands`,
          [
            view.tenantId,
            view.environmentId,
            into.entityId,
            dates.map(([recordId]) => recordId),
            dates.map(([, fieldId]) => auditFieldId(fieldId)),
            dates.map(([, , date]) => date),
          ],
        );
        const found = rows.map((row) => {
          const [recordId, fieldId] = dates[Number(row.at) - 1]!;
          return {
            name: `${recordId} ${fieldId}`,
            document: row.document,
            key: planDatesKey(recordId, Number(row.revision) - 1),
          };
        });
        if (!found.length) return new Set();
        const mine = await client.query<{ document: string; key: string }>(
          `SELECT change_document_id::text AS document, idempotency_key::text AS key
             FROM platform.semantic_operation_receipts
            WHERE (tenant_id, environment_id, action_id) = ($1, $2, $3)
              AND idempotency_key = ANY($4::uuid[])`,
          [
            view.tenantId,
            view.environmentId,
            into.editId,
            found.map(({ key }) => key),
          ],
        );
        return new Set(
          found.flatMap((one) =>
            mine.rows.some(
              (row) => row.document === one.document && row.key === one.key,
            )
              ? [one.name]
              : [],
          ),
        );
      },
    );
  };

  const reviewed = async (
    view: RequestRuntimeView,
    into: Into,
    ask: PlanDatesAsk,
    lines: readonly WorkPlanLine[],
  ) => {
    const { startFieldId, endFieldId } = into.source;
    const own = await ownDates(
      view,
      into,
      lines.flatMap((line) =>
        [
          [startFieldId, line.written?.start] as const,
          [endFieldId, line.written?.end] as const,
        ].flatMap(([fieldId, date]) =>
          fieldId && date ? [[line.recordId, fieldId, date] as const] : [],
        ),
      ),
    );
    const { projections } = view;
    const held = datesHeldElsewhere(
      projections.surface.payload,
      projections.operation.payload,
      projections.query.payload,
      // An automation is served by itself; the request does not carry it.
      await payloadOf(pool, view, PROJECTION_FAMILY_IDS.workflow),
    );
    /** Why a date stays; null: it is written. */
    const why = (
      line: WorkPlanLine,
      which: 'start' | 'end',
      fieldId: string,
      from: string | null,
      to: string,
    ): PlanDateStays | null => {
      const { begun, closed, used } = line.written!;
      if (which === 'start' && line.phase === 'started') return 'begun';
      if (begun === 'unseen') return 'timeUnseen';
      if (which === 'start' && begun)
        return begun === 'yes' ? 'begun' : 'maybeBegun';
      if (used) return 'hoursUsed';
      if (from === to) return 'same';
      if (held.has(fieldId)) return 'held';
      if (closed) return 'closed';
      return from === null || own.has(`${line.recordId} ${fieldId}`)
        ? null
        : 'typed';
    };
    const date = (
      line: WorkPlanLine,
      which: 'start' | 'end',
      fieldId: string | undefined,
    ): PlanDate | null => {
      const from = line.written?.[which];
      const to = line[which];
      return fieldId === undefined || from === undefined || to === null
        ? null
        : { from, to, stays: why(line, which, fieldId, from, to) };
    };
    const rows = lines.map((line): PlanDatesRow => {
      const planned = line.notPlanned === null;
      return {
        recordId: line.recordId,
        label: line.label,
        start: planned ? date(line, 'start', startFieldId) : null,
        end: planned ? date(line, 'end', endFieldId) : null,
        planned: planned ? { start: line.start!, end: line.end! } : null,
        due: line.due,
        spare: line.spare,
      };
    });
    const requests = rows.flatMap((row, n) => {
      const patch = Object.fromEntries(
        [
          [startFieldId, row.start] as const,
          [endFieldId, row.end] as const,
        ].flatMap(([fieldId, one]) =>
          fieldId && one?.stays === null ? [[fieldId, one.to]] : [],
        ),
      );
      const revision = lines[n]!.written!.revision;
      return Object.keys(patch).length
        ? [
            {
              label: row.label,
              operationId: into.editId,
              idempotencyKey: planDatesKey(row.recordId, revision),
              input: {
                recordId: row.recordId,
                expectedRevision: revision,
                patch,
              },
            },
          ]
        : [];
    });
    const digest = createHash('sha256')
      .update(
        JSON.stringify([
          ask.surfaceId,
          ask.company,
          rows,
          requests.map((r) => r.input),
        ]),
      )
      .digest('hex');
    return { review: { rows, digest, changes: requests.length }, requests };
  };

  return {
    /** Whether the plan of this page writes dates, and this person may. */
    async offered(
      view: RequestRuntimeView,
      surfaceId: string,
      company: string,
    ): Promise<boolean> {
      const into = writes(view, surfaceId);
      return (
        into !== null &&
        (await operations.previewTaskEligibility(
          view,
          [into.editId],
          company,
        )) === 'eligible'
      );
    },

    /** Without `yes` it is shown; with it the very dates shown are written. */
    async use(
      view: RequestRuntimeView,
      ask: PlanDatesAsk,
      yes: { readonly digest: string; readonly follows: string } | null,
    ): Promise<PlanDatesAnswer> {
      const into = writes(view, ask.surfaceId);
      if (!into || !(await this.offered(view, ask.surfaceId, ask.company)))
        return { status: 'notAllowed' };
      if (new Set(ask.recordIds).size > DATES_AT_ONCE)
        return { status: 'tooMany' };
      const plan = await planNow(view, into, ask);
      if (plan.noPlan) return { status: 'noPlan', plan };
      // Only what this person has a line for; anything else is as if not sent.
      const lines = plan.lines.filter(
        (line) => ask.recordIds.includes(line.recordId) && line.written,
      );
      const { review, requests } = await reviewed(view, into, ask, lines);
      let at = -1;
      const press = async (read: string | null) => {
        if (!requests.length) return { sentences: [], digest: '' };
        return operations.invokeAll(
          view as Parameters<typeof operations.invokeAll>[0],
          {
            company: ask.company,
            requests: requests.map(
              ({ operationId, idempotencyKey, input }) => ({
                operationId,
                idempotencyKey,
                input,
              }),
            ),
            ...(read === null ? { ask: true as const } : read ? { read } : {}),
            begins: (n) => {
              at = n;
            },
          },
          mediation.issueInvocation(
            view as Parameters<typeof mediation.issueInvocation>[0],
            'UI',
            ask.company,
          ),
        );
      };
      const show = async (
        status: 'review' | 'changed',
      ): Promise<PlanDatesAnswer> => {
        const { sentences, digest } = await press(null);
        return {
          status,
          review: { ...review, follows: { sentences, read: digest } },
        };
      };
      try {
        if (!yes) return await show('review');
        if (yes.digest !== review.digest) return await show('changed');
        const { sentences } = await press(yes.follows);
        return { status: 'written', review, told: sentences };
      } catch (error) {
        const refused: PlanDatesAnswer = {
          status: 'refused',
          label: requests[at]?.label ?? null,
          error,
          review,
        };
        // Somebody else changed or wrote one of them in between: all of this
        // press went back, and the person reads what stands now.
        if (yes && (error instanceof RecordFollowsReview || meanwhile(error))) {
          const now = await this.use(view, ask, null);
          return now.status === 'review' ? { ...now, status: 'changed' } : now;
        }
        return refused;
      }
    },
  };
}
export type WorkPlanDates = ReturnType<typeof workPlanDates>;
