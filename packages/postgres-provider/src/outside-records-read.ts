/**
 * OUTSIDE-1: which records a view of “Show outside” shows, for staff who look
 * at it as an outsider would. Reads only. It answers with IDs: every value is
 * then read by the ordinary read of the record, which decides again.
 *
 * It opens nothing. The person asks with their own rights: whoever may not open
 * the list of the type gets nothing, a role kept to its own records gets those
 * alone, and a view narrowed by a field this person does not see is not
 * answered, for its answer would tell that field.
 */
import type { Pool } from 'pg';

import { outsideSeekSql, type PreviewAsked } from './outside-seek-sql.js';
import {
  boundOutsideViews,
  type BoundOutsideLinks,
  type BoundOutsideView,
} from '../../canonical-model/src/outside-binding.js';
import type { FormerCosts } from '../../canonical-model/src/outside-costs.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { fieldsWithheldFrom } from '../../runtime/src/agreed-prices.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  legalEntityIdsFromIssuedReadScope,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  ownRecordsFor,
  readsOthersRecords,
} from '../../runtime/src/role-reads.js';
import {
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { currentPolicyVersionOf } from './current-policy.js';
import {
  linkAskedBy,
  linkedRecordId,
  linkedRecordReads,
} from './document-linked-names.js';
import { formerCostsOf } from './former-starting-values.js';
import { activeReportCompany } from './grouped-report.js';
import { dueStorage } from './meter-readings.js';
import {
  ownRecordsCondition,
  verifyReportAuthority,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import {
  withTrustedRequestTransaction,
  withoutReadSnapshot,
} from './request-context.js';

/** Records on one part of a page, and customers to choose from. */
const SHOWN = 24;
const CUSTOMERS = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export type OutsideRecords =
  | {
      readonly kind: 'records';
      readonly recordIds: readonly string[];
      readonly more: boolean;
      /** Of one record alone: the person sees only their own of its kind of
       * lines, and the record by another right. Part of its lines would look
       * like all of them, so none is read. */
      readonly linesKept?: true;
      /** The record it should have gone on from is not shown any more, so
       * these are from the beginning. */
      readonly changed?: true;
      /** Fields of its order, its choices and its search that this person does
       * not see, so nothing went by them. */
      readonly hidden: ReadonlySet<string>;
    }
  /** The view is for a customer and none is chosen: whose records there are. */
  | {
      readonly kind: 'customers';
      readonly customerIds: readonly string[];
      readonly more: boolean;
    }
  | { readonly kind: 'unavailable' | 'failed' };

/** By link, then by the record it stands on: the record that is named, null
 * where the link is empty, `kept` where it is not this person's to see, and
 * `gone` where people outside get nothing of it, though staff still open it: it
 * was archived, as the one that goes is by a merge too, or it names another
 * customer than the one whose page this is. */
export type OutsideLinked = ReadonlyMap<
  string,
  ReadonlyMap<string, SemanticRecordDto | 'gone' | 'kept' | null>
>;

export interface OutsideRecordsGateway {
  /** What held an item's cost in any release that was live, this one too. */
  formerCosts(view: RequestRuntimeView): Promise<FormerCosts>;
  /** The records that the links of these records name, read as for a paper: by
   * the person's own rights and a hundred at once. One that names another
   * customer than this one, or should name one and does not, is `gone`. Whatever goes wrong, or
   * takes longer than `withinMs`, is thrown. */
  linked(
    view: RequestRuntimeView,
    request: {
      readonly company: string;
      readonly links: BoundOutsideLinks;
      readonly recordIds: readonly string[];
      /** Whose page it is; null for one that everyone sees. */
      readonly customer: string | null;
      readonly withinMs: number;
    },
  ): Promise<OutsideLinked>;
  read(
    view: RequestRuntimeView,
    request: {
      readonly company: string;
      readonly viewId: string;
      readonly customer: string | null;
      /** This one record alone, when the view shows it: else none. */
      readonly record?: string | null;
      /** What somebody asks of the view, and where they go on. */
      readonly asked?: Omit<PreviewAsked, 'hidden'>;
    },
  ): Promise<OutsideRecords>;
}

class Withheld extends Error {}

export function createOutsideRecordsGateway(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: (view: RequestRuntimeView) => Promise<CurrentPolicyGateway>;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): OutsideRecordsGateway {
  const { pool, queryGateway } = options;

  /** The companies a read is about, as the read itself is asked: a type of all
   * companies names none, so a role in one company alone opens nothing of it
   * and lifts nothing that another role hides. */
  const about = (scoped: unknown, company: string): readonly string[] =>
    scoped ? [company] : [];

  /** What keeps the person to their own records; null: not theirs to open. */
  const ownOf = async (
    view: RequestRuntimeView,
    one: BoundOutsideView,
    company: string,
  ): Promise<readonly OwnRecordsPlan[] | null> => {
    const { listQueryId, queryId, entityId } = one;
    // Asked first without recording a denial.
    if (
      (await queryGateway.previewEligibility(
        view as never,
        listQueryId ?? queryId,
        listQueryId ? company : null,
      )) !== 'eligible'
    )
      return null;
    // A type of all companies has no list of one company.
    if (!listQueryId) {
      // Whoever sees it only by a tick of their role sees some of its fields.
      // Which records say yes, or whose they are, would tell the others.
      if (
        (await queryGateway.previewSharedRecord(view as never, queryId)) !==
        null
      )
        return null;
      const own = await ownRecordsFor(
        await options.policy(view),
        view,
        about(listQueryId, company),
      );
      return own.get(entityId) ?? [];
    }
    const allowed = await queryGateway.authorizeOwnOrWholeType(
      view as never,
      { queryId: listQueryId, entityId },
      company,
    );
    return allowed &&
      allowed.scope.policyVersion === view.entryPolicyVersion &&
      legalEntityIdsFromIssuedReadScope(allowed.scope, view)[0] === company
      ? allowed.own
      : null;
  };

  /** Whether the lines beside a record are not all the person's to see. */
  const cutLines = async (
    view: RequestRuntimeView,
    one: BoundOutsideView,
    company: string,
  ): Promise<boolean> => {
    const lines =
      one.lines && registeredQueryFromPinnedView(view, one.lines.queryId);
    return (
      lines !== undefined &&
      readsOthersRecords(
        await ownRecordsFor(
          await options.policy(view),
          view,
          about(lines.legalEntityScope, company),
        ),
        one.entityId,
        lines.sourceEntityId,
      )
    );
  };

  const linked: OutsideRecordsGateway['linked'] = async (
    view,
    { company, links, recordIds, customer, withinMs },
  ) => {
    const scoped = registeredQueryFromPinnedView(
      view,
      links.queryId,
    )?.legalEntityScope;
    const reads = linkedRecordReads(
      view,
      { companyId: scoped ? company : null },
      queryGateway,
      AbortSignal.timeout(Math.max(1, Math.floor(withinMs))),
    );
    const own = await reads.access(links.queryId);
    const seen = [];
    for (const [relationId, queryId] of Object.entries(links.lists)) {
      const list = own?.link(relationId) ? await reads.access(queryId) : null;
      const fieldId = list ? linkAskedBy(list) : undefined;
      if (list && fieldId)
        seen.push({ list, link: { relationId, queryId, fieldId } });
    }
    const rows =
      own && seen.length > 0
        ? await reads.records(
            own,
            recordIds,
            seen.map(({ link }) => link),
          )
        : new Map<string, SemanticRecordDto>();
    const answer = new Map<
      string,
      ReadonlyMap<string, SemanticRecordDto | 'gone' | 'kept' | null>
    >();
    for (const relationId of Object.keys(links.lists)) {
      const list = seen.find((one) => one.link.relationId === relationId)?.list;
      // A record that is not in its own list says nothing of its links.
      const named = new Map(
        recordIds.map((id) => [
          id,
          list && rows.has(id)
            ? linkedRecordId(rows.get(id), relationId)
            : 'hidden',
        ]),
      );
      const ids = [...new Set(named.values())].filter(
        (id): id is string => id !== null && id !== 'hidden',
      );
      const whose = links.whose?.[relationId];
      const naming = [];
      for (const [by, queryId] of Object.entries(
        list && typeof whose === 'object' ? whose : {},
      )) {
        const to =
          queryId !== null && list!.link(by)
            ? await reads.access(queryId)
            : null;
        const fieldId = to ? linkAskedBy(to) : undefined;
        naming.push(
          queryId !== null && fieldId
            ? { relationId: by, queryId, fieldId }
            : null,
        );
      }
      const askable = naming.filter((one) => one !== null);
      // A link that cannot be asked could name another customer. Where no list
      // of this design can say it, it is nobody's, whoever looks.
      const nobodys =
        typeof whose === 'object' && Object.values(whose).includes(null);
      const found =
        list && ids.length > 0 && askable.length === naming.length
          ? await reads.records(list, ids, askable)
          : new Map<string, SemanticRecordDto>();
      /** Every link to a customer that is filled names this one, and one is. */
      const theirs = (row: SemanticRecordDto): boolean => {
        if (whose === undefined) return true;
        if (whose === 'itself') return row.recordId === customer;
        const named = askable
          .map((one) => linkedRecordId(row, one.relationId))
          .filter((id) => id !== null);
        return named.length > 0 && named.every((id) => id === customer);
      };
      answer.set(
        relationId,
        new Map<string, SemanticRecordDto | 'gone' | 'kept' | null>(
          [...named].map(([id, to]) => {
            const row = to === null ? undefined : found.get(to);
            if (to === null) return [id, null];
            if (nobodys) return [id, 'gone'];
            if (!row) return [id, 'kept'];
            return [id, row.archived || !theirs(row) ? 'gone' : row];
          }),
        ),
      );
    }
    return answer;
  };

  const read: OutsideRecordsGateway['read'] = async (
    view,
    { company, viewId, customer, record = null, asked = {} },
  ) => {
    const one = boundOutsideViews(view.projections.surface.payload).find(
      (candidate) => candidate.viewId === viewId,
    );
    if (
      !one ||
      !UUID.test(company) ||
      (customer && !UUID.test(customer)) ||
      (asked.after && !UUID.test(asked.after))
    )
      return { kind: 'unavailable' };
    // Whose a record is would be told by asking about it without a customer.
    if (
      record !== null &&
      (!UUID.test(record) || (one.audience.kind === 'customer' && !customer))
    )
      return { kind: 'unavailable' };
    const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
    const remaining = () => Math.max(1, Math.floor(end - performance.now()));
    const own = await ownOf(view, one, company);
    if (!own) return { kind: 'unavailable' };
    // The values are cut by the read of each record; the yes decides here.
    const { seek } = one;
    const told = [
      ...(one.only ? [one.only.fieldId] : []),
      ...(seek?.order ? [seek.order] : []).map(({ fieldId }) => fieldId),
      ...[...(seek?.narrow ?? []), ...(seek?.search ?? [])].map(
        ({ fieldId }) => fieldId,
      ),
    ];
    const hidden = told.length
      ? await fieldsWithheldFrom(
          await options.policy(view),
          view,
          [...new Set(told)],
          undefined,
          about(one.listQueryId, company),
        )
      : new Set<string>();
    if (one.only && hidden.has(one.only.fieldId))
      return { kind: 'unavailable' };
    const storage = await options.storage(view.release.releaseId);
    if (!storage) return { kind: 'failed' };
    const context = trustedContextForRequestRuntimeView(view);
    const at = dueStorage(storage, one.entityId, 'shared');
    const values: unknown[] = [company];
    const bound = (value: unknown) => `$${String(values.push(value))}`;
    const conditions = own.map((plan) =>
      ownRecordsCondition(storage, plan, values, 'r'),
    );
    if (one.stateFieldId && one.stateIds)
      conditions.push(
        `r.${at.column(one.stateFieldId)} = ANY(${bound(one.stateIds)}::text[])`,
      );
    // Empty counts as no.
    if (one.only) conditions.push(`r.${at.column(one.only.fieldId)} IS TRUE`);
    const link =
      one.audience.kind === 'customer'
        ? `r.${at.column(one.audience.relationId)}`
        : null;
    if (link && customer) conditions.push(`${link} = ${bound(customer)}::uuid`);
    if (record !== null) conditions.push(`r.${at.id} = ${bound(record)}::uuid`);
    const where = [at.live('r'), ...conditions].join(' AND ');
    const answer = await withReportReadSnapshot(
      pool,
      context,
      async (client, held): Promise<OutsideRecords> => {
        if (
          currentPolicyVersionOf(held.policyVersion) !== view.entryPolicyVersion
        )
          return { kind: 'unavailable' };
        await client.query("SELECT set_config('statement_timeout',$1,true)", [
          String(Math.min(REPORT_READER_POLICY.statementMs, remaining())),
        ]);
        return withModuleRuntimeRole(client, async () => {
          if (
            !(await activeReportCompany(
              client,
              storage.entities,
              view.tenantId,
              view.environmentId,
              company,
            ))
          )
            return { kind: 'unavailable' } as const;
          if (link && !customer) {
            const { rows } = await client.query<{ id: string }>(
              `SELECT DISTINCT ${link}::text AS id FROM ${at.table} r
                WHERE ${where} AND ${link} IS NOT NULL
                ORDER BY 1 LIMIT ${String(CUSTOMERS + 1)}`,
              values,
            );
            return {
              kind: 'customers' as const,
              customerIds: rows.slice(0, CUSTOMERS).map(({ id }) => id),
              more: rows.length > CUSTOMERS,
            };
          }
          const shown = `FROM ${at.table} r WHERE ${where}`;
          let { after = null } = asked;
          if (after) {
            const { rowCount } = await client.query(
              `SELECT ${shown} AND r.${at.id} = $${String(values.length + 1)}::uuid`,
              [...values, after],
            );
            // On from a record means on from its place of now.
            if (!rowCount) after = null;
          }
          const further = outsideSeekSql(
            seek,
            { ...asked, after, hidden },
            { id: at.id, column: at.column, bound, shown },
          );
          const { rows } = await client.query<{ id: string }>(
            `SELECT r.${at.id}::text AS id ${[shown, ...further.conditions].join(' AND ')}
              ORDER BY ${further.order} LIMIT ${String(SHOWN + 1)}`,
            values,
          );
          return {
            kind: 'records' as const,
            recordIds: rows.slice(0, SHOWN).map(({ id }) => id),
            more: rows.length > SHOWN,
            hidden,
            ...(asked.after && !after && { changed: true as const }),
          };
        });
      },
    );
    // Nothing is shown to a person whose right ended while it was read.
    if (answer.kind === 'records' || answer.kind === 'customers')
      await withTrustedRequestTransaction(
        pool,
        context,
        (client) => verifyReportAuthority(client, view as never, remaining),
        remaining,
      ).catch(() => {
        throw new Withheld('Not authorized');
      });
    return answer.kind === 'records' &&
      answer.recordIds.length > 0 &&
      record !== null &&
      (await cutLines(view, one, company))
      ? { ...answer, linesKept: true }
      : answer;
  };
  return {
    linked,
    formerCosts: (view) =>
      withoutReadSnapshot(() => {
        const context = trustedContextForRequestRuntimeView(view);
        return withTrustedRequestTransaction(pool, context, (client) =>
          formerCostsOf(client, context),
        );
      }),
    // The page gives its own connection back first, as Late does.
    read: (view, request) =>
      withoutReadSnapshot(async (): Promise<OutsideRecords> => {
        try {
          return await read(view, request);
        } catch (error) {
          return { kind: error instanceof Withheld ? 'unavailable' : 'failed' };
        }
      }),
  };
}
