/**
 * SHOP-PLAN-2: "Use these dates". The plan is worked out at each reading and
 * stored nowhere; here a person has its start and end written onto the work
 * they ticked, all of it or none, by the ordinary Edit of each record.
 *
 * A date somebody typed stays. Nothing stores who wrote a value, but every
 * accepted change is kept, and the request key of a write from here is made of
 * the record and the revision it changed. So a date is the plan's own only
 * where the last change of that field has that very key; it needs no mark that
 * could be wrong.
 */
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type {
  PlanDate,
  PlanDatesAnswer,
  PlanDatesAsk,
  PlanDatesRow,
  SurfaceTimeline,
  WorkPlanLine,
  WorkPlanPage,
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

  /** Of these records and fields, those whose value the plan wrote last. */
  const ownDates = async (
    view: RequestRuntimeView,
    into: Into,
    recordIds: readonly string[],
  ): Promise<ReadonlySet<string>> => {
    const fields = [into.source.startFieldId, into.source.endFieldId].filter(
      (fieldId) => fieldId !== undefined,
    );
    const audits = new Map(fields.map((id) => [auditFieldId(id), id]));
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { rows } = await client.query<{
          record: string;
          field: string;
          revision: string;
          value: string | null;
          document: string;
        }>(
          `SELECT DISTINCT ON (d.record_id, c.change->>'fieldId')
                  d.record_id::text AS record, c.change->>'fieldId' AS field,
                  d.revision::text AS revision,
                  c.change->'newState'->>'value' AS value,
                  d.change_document_id::text AS document
             FROM platform.trust_business_change_documents d
             CROSS JOIN LATERAL jsonb_array_elements(d.changes) AS c(change)
            WHERE d.tenant_id = $1 AND d.environment_id = $2
              AND d.record_type = $3 AND d.record_id = ANY($4)
              AND c.change->>'fieldId' = ANY($5::text[])
              AND c.change->'oldState' IS DISTINCT FROM c.change->'newState'
            ORDER BY d.record_id, c.change->>'fieldId', d.revision DESC`,
          [
            view.tenantId,
            view.environmentId,
            into.entityId,
            [...recordIds],
            [...audits.keys()],
          ],
        );
        const keys = new Map(
          rows.map((row) => [
            row.document,
            planDatesKey(row.record, Number(row.revision) - 1),
          ]),
        );
        if (!keys.size) return new Set();
        const mine = await client.query<{ document: string; key: string }>(
          `SELECT change_document_id::text AS document, idempotency_key::text AS key
             FROM platform.semantic_operation_receipts
            WHERE (tenant_id, environment_id, action_id) = ($1, $2, $3)
              AND idempotency_key = ANY($4::uuid[])`,
          [view.tenantId, view.environmentId, into.editId, [...keys.values()]],
        );
        const written = new Set(
          mine.rows.flatMap(({ document, key }) =>
            keys.get(document) === key ? [document] : [],
          ),
        );
        return new Set(
          rows.flatMap((row) =>
            written.has(row.document)
              ? [`${row.record} ${audits.get(row.field)!} ${row.value ?? ''}`]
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
    const own = await ownDates(view, into, ask.recordIds);
    const date = (
      line: WorkPlanLine,
      fieldId: string | undefined,
      from: string | null | undefined,
      to: string | null,
    ): PlanDate | null =>
      fieldId === undefined || from === undefined || to === null
        ? null
        : {
            from,
            to,
            stays:
              from === to
                ? 'same'
                : line.written!.closed
                  ? 'closed'
                  : from === null ||
                      own.has(`${line.recordId} ${fieldId} ${from}`)
                    ? null
                    : 'typed',
          };
    const { startFieldId, endFieldId } = into.source;
    const rows = lines.map((line): PlanDatesRow => {
      const planned = line.notPlanned === null;
      return {
        recordId: line.recordId,
        label: line.label,
        start: planned
          ? date(line, startFieldId, line.written?.start, line.start)
          : null,
        end: planned
          ? date(line, endFieldId, line.written?.end, line.end)
          : null,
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
      let at = 0;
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
        if (error instanceof RecordFollowsReview) return show('changed');
        // Somebody else changed or wrote one of them in between: all of this
        // press went back, and the person reads what stands now.
        if (yes && meanwhile(error)) {
          const now = await this.use(view, ask, null);
          return now.status === 'review' ? { ...now, status: 'changed' } : now;
        }
        if (!requests.length) throw error;
        return {
          status: 'refused',
          label: requests[at]!.label,
          error,
          review,
        };
      }
    },
  };
}
export type WorkPlanDates = ReturnType<typeof workPlanDates>;
