/**
 * FIRST-PAGE-1: what is late, worked out when somebody looks. Reads only, in
 * one READ ONLY snapshot; no job, no stored date and no message, so a
 * corrected date, a closed day entered later or a changed stage corrects the
 * answer at once.
 *
 * - Who sees what: the right to the list of the type, and to the list of the
 *   closed days a rule counts with. A role kept to its own records gets those
 *   alone, in the statement. A rule by a date hidden from the person is left
 *   out. What is left out is counted, never named.
 * - When a stage began: the latest accepted change that brought the record
 *   into the stage it is in. A record no change ever moved began when it was
 *   made, but only in the stage the design names for a new record; in any
 *   other one it is not known, and said so.
 */
import type { Pool, PoolClient } from 'pg';

import {
  LATE_PAGE,
  boundStepDeadlines,
  daysBetween,
  lateParts,
  stepDueDay,
  type BoundStepDeadline,
  type ClosedDays,
  type LateAnswer,
  type LateRow,
} from '../../canonical-model/src/step-deadline.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  legalEntityIdsFromIssuedReadScope,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type LegalEntityReadScope,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { activeReportCompany } from './grouped-report.js';
import { bookingPlacesRead, placedRoles } from './booking-places.js';
import { dueStorage } from './meter-readings.js';
import {
  auditFieldId,
  ownRecordsCondition,
  verifyReportAuthority,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import {
  withTrustedRequestTransaction,
  withoutReadSnapshot,
} from './request-context.js';

export interface StepLateGateway {
  read(
    view: RequestRuntimeView,
    request: { readonly company: string },
  ): Promise<LateAnswer>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
/** Records looked at in one read, over all stages together, and closed days:
 * with more nothing is told, never a part shown as the whole. */
const RECORDS = 20_000;
const CLOSED_DAYS = 5_000;

const tooLate = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === '57014';
interface ListOf {
  readonly queryId: string;
  readonly entityId: string;
}
class Withheld extends Error {}
class TooMany extends Error {}

interface Waiting {
  readonly id: string;
  readonly title: string | null;
  readonly day: string | null;
}

/** The records of one stage; by a date only those that day has come for, and
 * those without one. */
async function waitingIn(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  rule: BoundStepDeadline,
  own: readonly OwnRecordsPlan[],
  /** What the person may see of the record's names. */
  titles: readonly string[],
  company: string,
  today: string,
  /** How many more records may be looked at. */
  room: number,
): Promise<readonly Waiting[]> {
  const at = dueStorage(storage, rule.entityId);
  const day =
    rule.by.kind === 'field'
      ? `r.${at.column(rule.by.fieldId)}::date`
      : 'NULL::date';
  const title = titles.length
    ? `COALESCE(${titles.map((id) => `nullif(r.${at.column(id)}::text, '')`).join(', ')})`
    : 'NULL::text';
  const values: unknown[] = [company, rule.stateId];
  const conditions = own.map(
    (plan) => ` AND ${ownRecordsCondition(storage, plan, values, 'r')}`,
  );
  if (rule.by.kind === 'field') {
    values.push(today);
    conditions.push(
      ` AND (${day} IS NULL OR ${day} <= $${String(values.length)}::date)`,
    );
  }
  const { rows } = await client.query<Waiting>(
    `SELECT r.${at.id}::text AS id, ${title} AS title,
            to_char(${day}, 'YYYY-MM-DD') AS day
       FROM ${at.table} r
      WHERE ${at.live('r')} AND r.${at.column(rule.stateFieldId)} = $2${conditions.join('')}
      LIMIT ${String(room + 1)}`,
    values,
  );
  if (rows.length > room) throw new TooMany();
  return rows;
}

async function closedDays(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  closed: {
    entityId: string;
    fromFieldId: string;
    toFieldId?: string | undefined;
  },
  company: string,
): Promise<readonly ClosedDays[]> {
  const at = dueStorage(storage, closed.entityId);
  const text = (id: string) =>
    `to_char(r.${at.column(id)}::date, 'YYYY-MM-DD')`;
  const { rows } = await client.query<ClosedDays>(
    `SELECT ${text(closed.fromFieldId)} AS "from", ${closed.toFieldId === undefined ? 'NULL' : text(closed.toFieldId)} AS "to"
       FROM ${at.table} r
      WHERE ${at.live('r')} AND r.${at.column(closed.fromFieldId)} IS NOT NULL
      LIMIT ${String(CLOSED_DAYS + 1)}`,
    [company],
  );
  if (rows.length > CLOSED_DAYS) throw new TooMany();
  return rows;
}

/** The company's day on which each record came into the stage it is in. */
async function beganOn(
  client: PoolClient,
  view: RequestRuntimeView,
  rule: BoundStepDeadline,
  recordIds: readonly string[],
  calendar: { readonly zone: string; readonly boundary: string },
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await client.query<{ id: string; day: string | null }>(
    `SELECT asked.id,
            to_char(((CASE WHEN moved.state = $5 THEN moved.at
                           WHEN moved.at IS NULL AND $9 THEN made.at END)
                     AT TIME ZONE $6 - $7::time)::date, 'YYYY-MM-DD') AS day
       FROM unnest($4::text[]) asked(id)
       LEFT JOIN LATERAL (
         SELECT d.recorded_at AS at, c#>>'{newState,value}' AS state
           FROM platform.trust_business_change_documents d
          CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
          WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
            AND d.record_id = asked.id AND d.invocation_outcome = 'SUCCEEDED'
            AND c->>'fieldId' = $8
            AND c#>>'{newState,value}' IS DISTINCT FROM c#>>'{oldState,value}'
          ORDER BY d.revision DESC LIMIT 1) moved ON true
       LEFT JOIN LATERAL (
         SELECT d.recorded_at AS at
           FROM platform.trust_business_change_documents d
          WHERE d.tenant_id = $1 AND d.environment_id = $2 AND d.record_type = $3
            AND d.record_id = asked.id AND d.invocation_outcome = 'SUCCEEDED'
            AND d.revision = 1
          LIMIT 1) made ON true`,
    [
      view.tenantId,
      view.environmentId,
      rule.entityId,
      recordIds,
      rule.stateId,
      calendar.zone,
      calendar.boundary,
      auditFieldId(rule.stateFieldId),
      rule.startsHere,
    ],
  );
  return new Map(
    rows.flatMap(({ id, day }) => (day === null ? [] : [[id, day] as const])),
  );
}

export function createStepLateGateway(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: (view: RequestRuntimeView) => Promise<CurrentPolicyGateway>;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
  /** The monotonic clock the read is held to. */
  readonly now?: () => number;
}): StepLateGateway {
  const { pool, queryGateway, now = () => performance.now() } = options;
  const read = async (
    view: RequestRuntimeView,
    { company }: { readonly company: string },
  ): Promise<LateAnswer> => {
    const declared = boundStepDeadlines(view.projections.surface.payload);
    if (declared.length === 0) return { kind: 'undeclared' };
    if (!UUID.test(company)) return { kind: 'unavailable' };
    const end = now() + REPORT_READER_POLICY.deadlineMs;
    const remaining = () => Math.max(1, Math.floor(end - now()));
    /** One bound for the whole read, the questions about rights as well. */
    const stillTime = () => {
      if (now() >= end) throw new TooMany();
    };
    /** Asked before each statement. */
    const inTime = async (client: PoolClient) => {
      stillTime();
      await client.query("SELECT set_config('statement_timeout',$1,true)", [
        String(Math.min(REPORT_READER_POLICY.statementMs, remaining())),
      ]);
    };
    const policy = await options.policy(view);
    const inCompany = (scope: LegalEntityReadScope) =>
      scope.policyVersion === view.entryPolicyVersion &&
      legalEntityIdsFromIssuedReadScope(scope, view)[0] === company;
    /** The conditions that keep the person to their own records of a type, none
     * for the whole list, or null when they may not open the list at all. */
    const askOwn = async (list: ListOf) => {
      stillTime();
      // Asked first without recording a denial.
      if (
        (await queryGateway.previewEligibility(
          view as never,
          list.queryId,
          company,
        )) !== 'eligible'
      )
        return null;
      const allowed = await queryGateway.authorizeOwnOrWholeType(
        view as never,
        list,
        company,
      );
      return allowed && inCompany(allowed.scope) ? allowed.own : null;
    };
    // Many stages of one type: its list, and its fields, are asked once.
    const lists = new Map<string, readonly OwnRecordsPlan[] | null>();
    const ownOf = async (list: ListOf) => {
      const known = lists.get(list.queryId);
      if (known !== undefined) return known;
      const own = await askOwn(list);
      lists.set(list.queryId, own);
      return own;
    };
    const fields = new Map<string, ReadonlySet<string>>();
    const hiddenOf = async (entityId: string) => {
      const known = fields.get(entityId);
      if (known) return known;
      stillTime();
      const asked = declared
        .filter((one) => one.entityId === entityId)
        .flatMap(({ by, titleFieldIds }) => [
          ...titleFieldIds,
          ...(by.kind === 'field' ? [by.fieldId] : []),
        ]);
      const hidden = await fieldsWithheldFrom(policy, view, asked, undefined, [
        company,
      ]);
      fields.set(entityId, hidden);
      return hidden;
    };
    const rules: {
      readonly rule: BoundStepDeadline;
      readonly own: readonly OwnRecordsPlan[];
      readonly titles: readonly string[];
    }[] = [];
    for (const rule of declared) {
      const { by, closedListQueryId } = rule;
      const own = await ownOf({
        queryId: rule.listQueryId,
        entityId: rule.entityId,
      });
      if (!own) continue;
      const hidden = await hiddenOf(rule.entityId);
      if (by.kind === 'field' && hidden.has(by.fieldId)) continue;
      if (by.kind === 'workingDays' && by.closed && closedListQueryId) {
        // Closed days of which the person sees none, or only their own, would
        // give another day than the company's.
        const days = await ownOf({
          queryId: closedListQueryId,
          entityId: by.closed.entityId,
        });
        if (days?.length !== 0) continue;
      }
      rules.push({
        rule,
        own,
        titles: rule.titleFieldIds.filter((id) => !hidden.has(id)),
      });
    }
    const withheld = declared.length - rules.length;
    if (rules.length === 0) return { kind: 'unavailable' };
    const storage = await options.storage(view.release.releaseId);
    if (!storage) return { kind: 'failed' };
    const context = trustedContextForRequestRuntimeView(view);
    const answer = await withReportReadSnapshot(
      pool,
      context,
      async (client, held): Promise<LateAnswer> => {
        if (
          currentPolicyVersionOf(held.policyVersion) !== view.entryPolicyVersion
        )
          return { kind: 'unavailable' };
        await inTime(client);
        const calendar = await companyAccountHorizon(client, company);
        const today = calendar.businessDate;
        const stored = await withModuleRuntimeRole(client, async () => {
          if (
            !(await activeReportCompany(
              client,
              storage.entities,
              view.tenantId,
              view.environmentId,
              company,
            ))
          )
            return null;
          const found = [];
          let room = RECORDS;
          for (const { rule, own, titles } of rules) {
            await inTime(client);
            const waiting = await waitingIn(
              client,
              storage,
              rule,
              own,
              titles,
              company,
              today,
              room,
            );
            room -= waiting.length;
            const { by } = rule;
            if (by.kind === 'workingDays' && by.closed) await inTime(client);
            found.push({
              rule,
              waiting,
              closed:
                by.kind === 'workingDays' && by.closed
                  ? await closedDays(client, storage, by.closed, company)
                  : [],
            });
          }
          return found;
        });
        if (!stored) return { kind: 'unavailable' };
        const all: LateRow[] = [];
        for (const { rule, waiting, closed } of stored) {
          const { by } = rule;
          if (by.kind !== 'field') await inTime(client);
          const began =
            by.kind === 'field' || waiting.length === 0
              ? new Map<string, string>()
              : await beganOn(
                  client,
                  view,
                  rule,
                  waiting.map(({ id }) => id),
                  calendar,
                );
          // Records that began on one day are due on one day.
          const due = new Map<string, string | null>();
          for (const { id, title, day } of waiting) {
            const start = began.get(id) ?? null;
            if (by.kind !== 'field' && start !== null && !due.has(start))
              due.set(start, stepDueDay(start, by, closed));
            const dueOn =
              by.kind === 'field'
                ? day
                : start === null
                  ? null
                  : due.get(start)!;
            const daysLate = dueOn === null ? null : daysBetween(dueOn, today);
            if (daysLate !== null && daysLate < 0) continue;
            all.push({
              entityId: rule.entityId,
              entityLabel: rule.entityLabel,
              recordId: id,
              title: title ?? '',
              stage: rule.stateLabel,
              dueOn,
              daysLate,
              began: start,
              gap:
                dueOn !== null
                  ? null
                  : by.kind === 'field'
                    ? 'noDate'
                    : start === null
                      ? 'noBegin'
                      : 'noDay',
              ...(rule.fieldLabel !== undefined && {
                fieldLabel: rule.fieldLabel,
              }),
            });
          }
        }
        const { late, dueToday, unknown } = lateParts(all);
        return {
          kind: 'late',
          today,
          company,
          counts: {
            late: late.length,
            today: dueToday.length,
            unknown: unknown.length,
          },
          late: late.slice(0, LATE_PAGE),
          dueToday: dueToday.slice(0, LATE_PAGE),
          unknown: unknown.slice(0, LATE_PAGE),
          withheld,
        };
      },
    );
    // Nothing is shown to a person whose right ended while it was read.
    if (answer.kind === 'late')
      await withTrustedRequestTransaction(
        pool,
        context,
        (client) => verifyReportAuthority(client, view as never, remaining),
        remaining,
      ).catch((error: unknown) => {
        if (tooLate(error)) throw error;
        throw new Withheld('Not authorized');
      });
    return answer;
  };
  /** RENT-STOPS-1: where what a late record booked is, for the rows shown. */
  const places = bookingPlacesRead(pool, queryGateway);
  const placed = async (
    view: RequestRuntimeView,
    company: string,
    answer: LateAnswer,
  ): Promise<LateAnswer> => {
    if (answer.kind !== 'late') return answer;
    const parts = ['late', 'dueToday', 'unknown'] as const;
    const said = new Map<string, string>();
    for (const entityId of new Set(
      placedRoles(view).map(({ ownerEntity }) => ownerEntity),
    )) {
      const ids = parts.flatMap((part) =>
        answer[part].flatMap((row) =>
          row.entityId === entityId ? [row.recordId] : [],
        ),
      );
      if (ids.length)
        for (const [id, words] of (await places(
          view,
          company,
          entityId,
          ids,
        )) ?? [])
          said.set(id, words);
    }
    const rows = (of: readonly LateRow[]) =>
      of.map((row) => {
        const place = said.get(row.recordId);
        return place ? { ...row, place } : row;
      });
    return said.size
      ? {
          ...answer,
          late: rows(answer.late),
          dueToday: rows(answer.dueToday),
          unknown: rows(answer.unknown),
        }
      : answer;
  };
  return {
    // The page that shows this holds a connection of its own (its snapshot). It
    // is given back first: whoever waits for a second one while holding the
    // first stops everybody, once all are held.
    read: (view, request) =>
      withoutReadSnapshot(async (): Promise<LateAnswer> => {
        try {
          return await placed(
            view,
            request.company,
            await read(view, request),
          );
        } catch (error) {
          if (tooLate(error) || error instanceof TooMany)
            return { kind: 'narrow' };
          if (error instanceof Withheld) return { kind: 'unavailable' };
          return { kind: 'failed' };
        }
      }),
  };
}
