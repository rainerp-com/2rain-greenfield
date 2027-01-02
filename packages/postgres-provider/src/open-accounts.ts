import { escapeIdentifier, type Pool, type PoolClient } from 'pg';
import {
  ageingBands,
  ageOpenItems,
  bindOpenItemLedger,
  openOf,
  openPapersOf,
  paidAheadAt,
  compareWithLedger,
  DEFAULT_AGEING_DAYS,
  stateOpenItems,
  type DatedApplication,
  type DatedOpenItem,
  type OpenAccountsAnswer,
  type OpenItemDirection,
  type OpenItemHistory,
  type OpenItemLedgerBinding,
} from '../../canonical-model/src/open-item-history.js';
import { openItemUnits } from '../../canonical-model/src/open-item-detail.js';
import type { V6NormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type {
  StorageEntityTarget,
  StorageTargetPayloadV1,
} from '../../compiler/src/storage.js';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  legalEntityIdsFromIssuedReadScope,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { calendarOfMoment, daySpans, type DaySpans } from './day-spans.js';
import { currentPolicyVersionOf } from './current-policy.js';
import { firstDayOf } from './first-day.js';
import { activeReportCompany } from './grouped-report.js';
import {
  auditFieldId,
  verifyReportAuthority,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * AGEING-STATEMENTS-1: who owes what, and since when, and one counterparty's
 * statement. Reads only, in one READ ONLY snapshot, so the open items and the
 * ledger they are compared with are the same moment.
 */
export interface OpenAccountsRelease {
  readonly definition: unknown;
  readonly storage: StorageTargetPayloadV1;
}
export interface OpenAccountsRequest {
  readonly direction: OpenItemDirection;
  readonly company: string;
  /** The day to look at; the company's today when absent. */
  readonly day?: string | undefined;
  /** Where each band ends, in days late. */
  readonly ends?: readonly number[] | undefined;
  readonly partyId?: string | undefined;
  /** INTERCO-BILL-1: also what these papers alone still had open that day. */
  readonly itemsOf?: readonly string[] | undefined;
  /** The statement's first day; the first of `day`'s month when absent. */
  readonly since?: string | undefined;
}
export interface OpenAccountsGateway {
  read(
    view: RequestRuntimeView,
    request: OpenAccountsRequest,
  ): Promise<OpenAccountsAnswer>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const CONTROL_ROLE: Record<OpenItemDirection, string> = {
  receivable: 'northstar.ledger:role.receivable',
  payable: 'northstar.ledger:role.payable',
};

class TooMany extends Error {}
/** A stored fact and its dated history disagree: no figure is shown. */
class Unproven extends Error {}
/** A list the person may open leaves out a record this answer needs. */
class Withheld extends Error {}

const table = (entity: StorageEntityTarget) =>
  'north_star_module.' + escapeIdentifier(entity.physicalTableName);

function storageOf(storage: StorageTargetPayloadV1, entityId: string) {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity) throw new Error('Open-item storage unavailable');
  const column = (id: string) => {
    const name =
      entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
      entity.derivedStateFields.find((c) => c.fieldId === id)?.physicalName ??
      storage.relations.find(
        (r) => r.relationId === id && r.sourceEntityId === entityId,
      )?.relationColumn.physicalName;
    if (!name) throw new Error('Open-item column unavailable');
    return escapeIdentifier(name);
  };
  return { entity, table: table(entity), column };
}

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly company: string;
  readonly partyId: string | null;
  readonly zone: string;
  readonly boundary: string;
  readonly spans: DaySpans;
}

/** The company day of an instant, as the journal reads it (0073). */
const companyDay = (
  instant: string,
  { spans }: Scope,
  zone: string,
  boundary: string,
) => {
  const its = calendarOfMoment(
    instant,
    spans,
    `${zone}::text`,
    `${boundary}::text`,
  );
  return `to_char(((${instant}) AT TIME ZONE ${its.zone} - ${its.boundary}::time::interval)::date,'YYYY-MM-DD')`;
};

interface StoredItem {
  key: string;
  entityId: string;
  recordId: string;
  partyId: string;
  partyTitle: string;
  label: string;
  number: string;
  side: 'debit' | 'credit';
  currency: string | null;
  documentDate: string | null;
  dueDate: string | null;
  total: string;
  applied: string;
  balance: string;
  state: string;
  voidState: string;
  scale: number;
}

interface StoredApplication {
  id: string;
  ends: readonly [string, string];
  amount: string;
  withdrawn: string | null;
}

async function readItems(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  binding: OpenItemLedgerBinding,
  scope: Scope,
  visible: readonly (readonly string[] | null)[],
  budget: { left: number },
) {
  const items: StoredItem[] = [];
  for (const [i, population] of binding.populations.entries()) {
    const party = storageOf(
      storage,
      population.population.counterpartyEntityId,
    );
    for (const { item, stateFieldId, scale, label } of population.sources) {
      const source = storageOf(storage, item.entityId);
      if (!source.entity.legalEntity)
        throw new Error('Open-item owner unavailable');
      const day = (id: string | undefined) =>
        id ? `to_char(i.${source.column(id)},'YYYY-MM-DD')` : 'NULL::text';
      const link = source.column(item.counterpartyRelationId);
      const { rows } = await client.query<{
        recordId: string;
        partyId: string;
        partyTitle: string | null;
        number: string | null;
        currency: string | null;
        documentDate: string | null;
        dueDate: string | null;
        total: string;
        applied: string;
        balance: string;
        state: string;
      }>(
        `SELECT i.${escapeIdentifier(source.entity.recordIdentity.column)}::text AS "recordId",
           i.${link}::text AS "partyId", p.${party.column(population.population.titleFieldId)} AS "partyTitle",
           i.${source.column(item.numberFieldId)} AS number, i.${source.column(item.currencyFieldId)} AS currency,
           ${day(item.documentDateFieldId)} AS "documentDate", ${day(item.dueDateFieldId)} AS "dueDate",
           i.${source.column(item.totalFieldId)}::text AS total, i.${source.column(item.appliedFieldId)}::text AS applied,
           i.${source.column(item.balanceFieldId)}::text AS balance, i.${source.column(stateFieldId)} AS state
         FROM ${source.table} i LEFT JOIN ${party.table} p
           ON p.tenant_id=i.tenant_id AND p.environment_id=i.environment_id
          ${party.entity.legalEntity ? 'AND p.legal_entity_id=i.legal_entity_id' : ''}
          AND p.${escapeIdentifier(party.entity.recordIdentity.column)}=i.${link}
          AND ($7::uuid[] IS NULL OR p.${escapeIdentifier(party.entity.recordIdentity.column)}=ANY($7::uuid[]))
         WHERE i.tenant_id=$1 AND i.environment_id=$2 AND i.legal_entity_id=$3::uuid
           AND i.archived_at IS NULL AND i.${source.column(stateFieldId)}<>$4
           AND ($5::uuid IS NULL OR i.${link}=$5::uuid)
         LIMIT $6`,
        [
          scope.tenantId,
          scope.environmentId,
          scope.company,
          item.states.draft,
          scope.partyId,
          budget.left + 1,
          visible[i],
        ],
      );
      budget.left -= rows.length;
      if (budget.left < 0) throw new TooMany();
      for (const row of rows) {
        if (row.partyTitle === null && visible[i])
          throw new Withheld('A counterparty is not visible');
        if (row.partyTitle === null || !row.number)
          throw new Unproven('An open item has no name or number');
        items.push({
          ...row,
          partyTitle: row.partyTitle,
          number: row.number,
          key: item.entityId + '/' + row.recordId,
          entityId: item.entityId,
          side: item.side,
          label,
          scale,
          voidState: item.states.void,
        });
      }
    }
  }
  return items;
}

async function readApplications(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  binding: OpenItemLedgerBinding,
  scope: Scope,
  items: readonly StoredItem[],
  budget: { left: number },
) {
  const applications: StoredApplication[] = [];
  const ids = items.map((item) => item.recordId);
  for (const { entityId, amountFieldId, ends } of binding.applications) {
    const { entity, table: from, column } = storageOf(storage, entityId);
    if (!entity.legalEntity) throw new Error('Open-item owner unavailable');
    const { rows } = await client.query<{
      id: string;
      first: string;
      second: string;
      amount: string;
      withdrawn: string | null;
    }>(
      `SELECT ${escapeIdentifier(entity.recordIdentity.column)}::text AS id,
         ${column(ends[0].relationId)}::text AS first, ${column(ends[1].relationId)}::text AS second,
         ${column(amountFieldId)}::text AS amount, ${companyDay('archived_at', scope, '$6', '$7')} AS withdrawn
       FROM ${from}
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3::uuid
         AND (${column(ends[0].relationId)}=ANY($4::uuid[]) OR ${column(ends[1].relationId)}=ANY($4::uuid[]))
       LIMIT $5`,
      [
        scope.tenantId,
        scope.environmentId,
        scope.company,
        ids,
        budget.left + 1,
        scope.zone,
        scope.boundary,
      ],
    );
    budget.left -= rows.length;
    if (budget.left < 0) throw new TooMany();
    for (const row of rows)
      applications.push({
        id: row.id,
        ends: [
          ends[0].entityId + '/' + row.first,
          ends[1].entityId + '/' + row.second,
        ],
        amount: row.amount,
        withdrawn: row.withdrawn,
      });
  }
  return applications;
}

/**
 * The days a person issued, withdrew or applied, from the change documents and
 * events the core wrote in the same transaction as the change itself. Two
 * companies may hold one record ID, so the event's own company decides.
 */
async function readDays(
  client: PoolClient,
  binding: OpenItemLedgerBinding,
  scope: Scope,
  items: readonly StoredItem[],
) {
  const issued = new Map<string, string>();
  const voided = new Map<string, string>();
  const applied = new Map<string, string>();
  for (const { item, stateFieldId } of binding.populations.flatMap(
    (p) => p.sources,
  )) {
    const ids = items
      .filter((row) => row.entityId === item.entityId)
      .map((row) => row.recordId);
    if (!ids.length) continue;
    const { rows } = await client.query<{
      id: string;
      day: string;
      state: string | null;
      applications: string[] | null;
    }>(
      `SELECT d.record_id AS id, ${companyDay('d.recorded_at', scope, '$6', '$7')} AS day,
         (SELECT c#>>'{newState,value}' FROM jsonb_array_elements(d.changes) c
           WHERE c->>'fieldId'=$5 LIMIT 1) AS state,
         e.payload#>'{applications,value}' AS applications
       FROM platform.trust_business_change_documents d
       JOIN platform.trust_domain_events e
         ON (e.tenant_id,e.environment_id,e.domain_event_id)=(d.tenant_id,d.environment_id,d.domain_event_id)
       WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=ANY($4::text[])
         AND d.invocation_outcome='SUCCEEDED' AND e.payload#>>'{legalEntityId,value}'=$8
       ORDER BY d.record_id, d.revision`,
      [
        scope.tenantId,
        scope.environmentId,
        item.entityId,
        ids,
        auditFieldId(stateFieldId),
        scope.zone,
        scope.boundary,
        scope.company,
      ],
    );
    for (const row of rows) {
      const key = item.entityId + '/' + row.id;
      if (row.state === item.states.void) voided.set(key, row.day);
      else if (
        row.state !== null &&
        row.state !== item.states.draft &&
        !issued.has(key)
      )
        issued.set(key, row.day);
      for (const id of row.applications ?? []) applied.set(id, row.day);
    }
  }
  // MOVE-IN-1: an open bill of the old system that was taken back never stood
  // in the books: its mirror is of the day it came in on, whenever Void was
  // pressed.
  if (voided.size) {
    const { rows } = await client.query<{
      entity: string;
      record: string;
      day: string;
    }>(
      'SELECT entity, record::text AS record, day FROM platform.opening_bills_taken_back($1,$2::uuid[])',
      [scope.company, [...voided.keys()].map((key) => key.split('/')[1]!)],
    );
    for (const row of rows) voided.set(row.entity + '/' + row.record, row.day);
  }
  return { issued, voided, applied };
}

/** Dated facts, each proved against what is stored now. */
function historyOf(
  stored: readonly StoredItem[],
  applications: readonly StoredApplication[],
  days: Awaited<ReturnType<typeof readDays>>,
): OpenItemHistory {
  const scale = stored.reduce((max, item) => Math.max(max, item.scale), 0);
  const live = new Map<string, bigint>();
  const dated: DatedApplication[] = applications.map((row) => {
    const from = days.applied.get(row.id);
    if (!from) throw new Unproven('An application has no recorded day');
    const amount = openItemUnits(row.amount, scale);
    if (row.withdrawn === null)
      for (const end of row.ends) live.set(end, (live.get(end) ?? 0n) + amount);
    return { ends: row.ends, amount, from, withdrawn: row.withdrawn };
  });
  const items: DatedOpenItem[] = stored.map((row) => {
    const total = openItemUnits(row.total, scale);
    const applied = openItemUnits(row.applied, scale);
    const isVoid = row.state === row.voidState;
    if (
      applied !== (live.get(row.key) ?? 0n) ||
      openItemUnits(row.balance, scale) !== (isVoid ? 0n : total - applied)
    )
      throw new Unproven('An open item does not match its applications');
    const from = row.documentDate ?? days.issued.get(row.key);
    if (!from) throw new Unproven('An open item has no recorded day');
    const voidDay = days.voided.get(row.key);
    if (isVoid && !voidDay)
      throw new Unproven('A withdrawn item has no recorded day');
    return {
      key: row.key,
      entityId: row.entityId,
      recordId: row.recordId,
      partyId: row.partyId,
      partyTitle: row.partyTitle,
      label: row.label,
      number: row.number,
      side: row.side,
      currency: row.currency || null,
      dueDate: row.dueDate,
      total,
      from,
      // The journal dates a withdrawal no earlier than what it withdraws.
      withdrawn: !isVoid ? null : voidDay! > from ? voidDay! : from,
    };
  });
  return { scale, items, applications: dated };
}

/** The control accounts as the balance sheet reads them, under its own gate. */
async function readControl(
  client: PoolClient,
  view: RequestRuntimeView,
  request: OpenAccountsRequest,
  day: string,
) {
  // BOOKS-WORDS-1: a company without books is told nothing about a ledger. On the
  // day before the first day old bills stand in it, and are held against it.
  const books = await firstDayOf(client, request.company);
  if (!books.begun && !books.eve) return null;
  const access = [
    request.company,
    view.release.releaseId,
    view.pointer.fence,
    view.entryPolicyVersion,
  ];
  const { rows: gate } = await client.query<{ ok: boolean | null }>(
    'SELECT platform.ledger_report_access($1,$2,$3,$4) AS ok',
    access,
  );
  if (gate[0]?.ok !== true) return { kind: 'notReadable' } as const;
  // Each currency by itself, as the papers are listed: the statements add up in
  // the currency of the books (CURRENCY-1).
  const found = await withModuleRuntimeRole(client, async () => {
    const [started] = (
      await client.query<{ books: string }>(
        'SELECT books_start::text AS books FROM north_star_internal.ledger_source_days($1,$2,$3,$4)',
        access,
      )
    ).rows;
    if (!started) return null;
    // BOOKS-IN-1: old books by month have what was owed as a sum, and no papers.
    if (day < dayBefore(started.books)) return 'beforeBooks' as const;
    return (
      await client.query<{ currency: string; net: string }>(
        `SELECT b.currency, sum(b.net)::text AS net FROM north_star_internal.ledger_source_balances($1,$2,$3,$4,$5::date) b
          WHERE 'northstar.ledger:role.' || b.kind = $6 GROUP BY 1 HAVING sum(b.net) <> 0`,
        [...access, day, CONTROL_ROLE[request.direction]],
      )
    ).rows;
  });
  if (found === null) return null;
  if (typeof found === 'string') return { kind: found } as const;
  const rows = found;
  return {
    kind: 'read',
    totals: rows.map(({ currency, net }) => {
      const [whole = '0', part = ''] = net.split('.');
      const minor = BigInt(whole + part);
      return {
        currency,
        // What is owed by us stands on the other side.
        minor: request.direction === 'payable' ? -minor : minor,
        minorUnit: part.length,
      };
    }),
  } as const;
}

const dayBefore = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
const late = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === '57014';
/** An authority check that throws is a refusal, except when time ran out. */
const withheldUnlessLate = (error: unknown): never => {
  if (late(error)) throw error;
  throw new Withheld('Not authorized');
};

const civil = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) === value;

export function createOpenAccountsGateway(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly release: (releaseId: string) => Promise<OpenAccountsRelease>;
}): OpenAccountsGateway {
  const { pool, queryGateway, release } = options;
  // A release never changes, so each side of it is bound once.
  const bound = new WeakMap<
    object,
    Partial<Record<OpenItemDirection, OpenItemLedgerBinding | null>>
  >();
  const ledgerOf = (
    def: V6NormalizedApplicationPackage,
    direction: OpenItemDirection,
  ) => {
    const sides = bound.get(def) ?? {};
    bound.set(def, sides);
    return (sides[direction] ??= bindOpenItemLedger(def, direction));
  };
  const read = async (
    view: RequestRuntimeView,
    request: OpenAccountsRequest,
  ): Promise<OpenAccountsAnswer> => {
    if (
      !UUID.test(request.company) ||
      (request.partyId !== undefined && !UUID.test(request.partyId))
    )
      return { kind: 'unavailable' };
    if (
      [request.day, request.since].some(
        (day) => day !== undefined && !civil(day),
      )
    )
      return { kind: 'badDate' };
    const { definition, storage } = await release(view.release.releaseId);
    const def = definition as V6NormalizedApplicationPackage;
    if (def.languageVersion !== 'v6') return { kind: 'undeclared' };
    let binding: OpenItemLedgerBinding | null;
    try {
      binding = ledgerOf(def, request.direction);
    } catch {
      // The release itself has no whole list of some type: not the person's access.
      return { kind: 'unlisted' };
    }
    if (!binding) return { kind: 'undeclared' };
    const allowed = await queryGateway
      .authorizeOpenItemLedger(view, binding, request.company)
      .catch(withheldUnlessLate);
    if (
      !allowed ||
      allowed.scope.policyVersion !== view.entryPolicyVersion ||
      legalEntityIdsFromIssuedReadScope(allowed.scope, view)[0] !==
        request.company
    )
      return { kind: 'unavailable' };
    const context = trustedContextForRequestRuntimeView(view);
    const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
    const remaining = () => Math.max(1, Math.floor(end - performance.now()));
    const answer = await withReportReadSnapshot(
      pool,
      context,
      async (client, held): Promise<OpenAccountsAnswer> => {
        if (
          currentPolicyVersionOf(held.policyVersion) !== view.entryPolicyVersion
        )
          return { kind: 'unavailable' };
        await client.query("SELECT set_config('statement_timeout',$1,true)", [
          String(REPORT_READER_POLICY.statementMs),
        ]);
        const horizon = await companyAccountHorizon(client, request.company);
        const today = horizon.businessDate;
        const day = request.day ?? today;
        if (day > today) return { kind: 'futureDay' };
        const since = request.since ?? day.slice(0, 8) + '01';
        if (since > day) return { kind: 'wrongDays' };
        const scope: Scope = {
          tenantId: view.tenantId,
          environmentId: view.environmentId,
          company: request.company,
          partyId: request.partyId ?? null,
          zone: horizon.zone,
          boundary: horizon.boundary,
          spans: await daySpans(client, request.company),
        };
        const budget = { left: REPORT_READER_POLICY.facts };
        const facts = await withModuleRuntimeRole(client, async () => {
          if (
            !(await activeReportCompany(
              client,
              storage.entities,
              view.tenantId,
              view.environmentId,
              request.company,
            ))
          )
            return null;
          const items = await readItems(
            client,
            storage,
            binding,
            scope,
            allowed.visible,
            budget,
          );
          return {
            items,
            applications: await readApplications(
              client,
              storage,
              binding,
              scope,
              items,
              budget,
            ),
          };
        });
        if (!facts) return { kind: 'unavailable' };
        const history = historyOf(
          facts.items,
          facts.applications,
          await readDays(client, binding, scope, facts.items),
        );
        const bands = ageingBands(request.ends ?? DEFAULT_AGEING_DAYS);
        const ageing = ageOpenItems(history, day, bands);
        const party = history.items[0];
        let ledger: Extract<
          OpenAccountsAnswer,
          { kind: 'accounts' }
        >['ledger'] = null;
        if (request.partyId === undefined) {
          const control = await readControl(client, view, request, day);
          ledger =
            control?.kind === 'read'
              ? {
                  kind: 'compared',
                  rows: compareWithLedger(
                    ageing,
                    history.scale,
                    control.totals,
                  ),
                }
              : control;
        }
        return {
          kind: 'accounts',
          direction: request.direction,
          company: request.company,
          day,
          today,
          zone: horizon.zone,
          bands: bands.map(({ bandId, label }) => ({ bandId, label })),
          ageing: ageing.map(({ currency, rows, total }) => ({
            currency,
            rows,
            total,
          })),
          ledger,
          unposted: binding.unposted,
          ...(binding.ahead.length && {
            paidAhead: paidAheadAt(history, day, binding.ahead),
          }),
          ...(request.itemsOf && {
            open: openOf(history, day, new Set(request.itemsOf)),
            openPapers: openPapersOf(history, day, new Set(request.itemsOf)),
          }),
          statement:
            request.partyId === undefined || !party
              ? null
              : {
                  partyId: request.partyId,
                  partyTitle: party.partyTitle,
                  since,
                  accounts: stateOpenItems(
                    history,
                    request.partyId,
                    since,
                    day,
                  ),
                },
        };
      },
    );
    // Nothing is shown to a person whose right ended while it was read.
    if (answer.kind === 'accounts')
      await withTrustedRequestTransaction(
        pool,
        context,
        (client) => verifyReportAuthority(client, view as never, remaining),
        remaining,
      ).catch(withheldUnlessLate);
    return answer;
  };
  return {
    async read(view, request) {
      try {
        return await read(view, request);
      } catch (error) {
        if (error instanceof TooMany || late(error)) return { kind: 'narrow' };
        if (error instanceof Withheld) return { kind: 'unavailable' };
        if (error instanceof Unproven || error instanceof RangeError)
          return { kind: 'unproven' };
        return { kind: 'failed' };
      }
    },
  };
}
