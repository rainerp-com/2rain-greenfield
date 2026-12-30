/**
 * CLOSE-LIST-1: the one place where a press is asked what it waits for.
 *
 * It is called from two points and from no other: the state writer, for every
 * move by any road (`readyBeforeMove`), and the one door of accepted writes, for
 * every other press (`readyBeforePress`). Both ask inside the transaction of the
 * press, after it took its locks, so what is read is what stands when it counts;
 * a refusal rolls all of it back. Closing the books is such a press: the ledger
 * holds the company's row by then, and this file does not know it.
 *
 * A list is read by the reader that shows it, with this person's rights, on the
 * connection of the press. Whatever cannot be known refuses: a list this person
 * may not see whole, one too large, one that is gone, a server without a reader.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { escapeIdentifier as quoted, type Pool, type PoolClient } from 'pg';

import { engineReadsOf } from '../../canonical-model/src/list-conditions.js';
import { VALIDATION_NODE_VERSION } from '../../canonical-model/src/formula-validation.js';
import {
  conditionReads,
  type Condition,
} from '../../canonical-model/src/condition.js';
import {
  wholeLists,
  type EngineRests,
} from '../../canonical-model/src/engine-sources.js';
import {
  MOST_GONE_PAST,
  READY_SENTENCES,
  sourceRefusal,
  standingWords,
  untilCondition,
  type BoundReadyBefore,
  type CompiledListEmpty,
  type ListStanding,
  type OpenRow,
  type ReadyColumn,
} from '../../canonical-model/src/ready-before.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { restsAsker, type RestsAsker } from '../../runtime/src/engine-rests.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import {
  pressUnderWay,
  readyBeforePress as waitsFor,
} from '../../runtime/src/ready-before-press.js';
import type { ReadyBeforeGateway } from '../../runtime/src/ready-before-press.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { companyDays } from './condition-sql.js';
import { withRecordCompanyPolicyClient } from './current-policy.js';
import { SourceListRefusal } from './engine-read-common.js';
import type { Asked, FactAnswer } from './record-facts.js';
import { insideRecordWrite } from './record-writer-transaction.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  readsOnHeldConnection,
  withoutReadSnapshot,
  withTrustedRequestTransaction,
  wrapsConnection,
} from './request-context.js';

/** What one server reads lists with, found by its pool. */
export interface ReadyReader {
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: (view: RequestRuntimeView) => Promise<CurrentPolicyGateway>;
  readonly mayDo?: RestsAsker['mayDo'];
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}
const readers = new WeakMap<Pool, ReadyReader>();
export const readListsWith = (pool: Pool, reader: ReadyReader): void => {
  readers.set(pool, reader);
};

/** The longest all lists of one press may take together: whoever posts meanwhile
 * waits for the press. */
export const READY_MILLISECONDS = 5_000;

interface Asking {
  readonly pool: Pool;
  readonly client: PoolClient;
  readonly context: TrustedRequestContext;
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly recordId: string;
  /** When all the lists of the press have to have answered, by a clock that
   * only goes forward. */
  readonly until: number;
  /** The day of the press, `YYYY-MM-DD`. */
  readonly day: string;
}

const valueText = (value: unknown): string | null =>
  value === null || value === undefined || value === ''
    ? null
    : typeof value === 'string'
      ? value
      : JSON.stringify(value);
function told(
  record: SemanticRecordDto,
  column: ReadyColumn | undefined,
): string | null {
  if (!column) return null;
  if (column.names)
    return record.relationLabels?.[column.fieldId]?.label ?? null;
  return (
    record.displayValues?.[column.fieldId] ??
    valueText(record.values[column.fieldId])
  );
}
const inOrder = (values: Readonly<Record<string, unknown>>) =>
  Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1));

/** The operand of the column that is cut by the day of the press. */
const untilOperand = (check: CompiledListEmpty) =>
  ({
    schemaVersion: VALIDATION_NODE_VERSION,
    ...(check.sourceId
      ? { kind: 'engine', valueId: check.until }
      : { kind: 'field', fieldId: check.until, select: 'value' }),
  }) as unknown as Extract<Condition, { kind: 'required' }>['operand'];

/** Everything a list and its tab go by, asked as "all of it". */
function restsOf(
  view: RequestRuntimeView,
  check: CompiledListEmpty,
): readonly EngineRests[] | null {
  const where = check.conditions;
  const reads = where ? conditionReads(where.where) : [];
  if (check.sourceId) {
    const source = view.engines?.sources.find(
      ({ sourceId }) => sourceId === check.sourceId,
    );
    // Asked again of what the engine declares today.
    if (!source || sourceRefusal(source)) return null;
    const by = new Set([
      ...(where ? engineReadsOf(where) : []),
      ...check.filters.map(({ fieldId }) => fieldId),
      ...(check.until ? [check.until] : []),
    ]);
    return [
      ...source.parts.map(({ rests }) => rests),
      ...source.columns.flatMap(({ columnId, rests }) =>
        rests && by.has(columnId) ? [rests] : [],
      ),
    ];
  }
  const figures = check.engine.map((id) =>
    view.engines?.figures.find(
      ({ figureId, beside }) =>
        figureId === id || beside?.some(({ columnId }) => columnId === id),
    ),
  );
  if (figures.some((one) => !one)) return null;
  const linked = [
    ...new Set([
      ...check.linked.map(({ queryId }) => queryId),
      ...(where?.links ?? []).map(({ queryId }) => queryId),
    ]),
  ];
  return [
    {
      ...wholeLists([...new Set([check.queryId, ...linked])]),
      fieldIds: [
        ...new Set([
          ...reads.flatMap((one) =>
            one.kind === 'field' || one.kind === 'path' ? [one.fieldId] : [],
          ),
          ...(where?.currencies ?? []).map(({ by }) => by),
          ...check.filters.map(({ fieldId }) => fieldId),
          ...check.linked.map(({ fieldId }) => fieldId),
          ...(check.until ? [check.until] : []),
        ]),
      ].filter((id) => !check.engine.includes(id)),
    },
    ...figures.map((one) => one!.rests),
  ];
}

/** Does this list have no rows, for this company and up to this day? */
async function standingOf(
  reader: ReadyReader,
  asking: Asking,
  check: CompiledListEmpty,
): Promise<ListStanding> {
  const { view, company, day } = asking;
  const rests = restsOf(view, check);
  if (!rests) return { state: 'gone' };
  const { queryGateway, mayDo } = reader;
  const ask = restsAsker(
    {
      gateway: queryGateway,
      policy: await reader.policy(view),
      ...(mayDo && { mayDo }),
    },
    view,
    company,
  );
  for (const one of rests) {
    const may = await ask(one);
    // Whoever is kept to their own cannot say that there is no other.
    if (!may || [...may.own.values()].some((plans) => plans.length))
      return { state: 'notAll' };
  }
  // A name that is not theirs to see is left out, never a reason to look away.
  const names: ReadyColumn[] = [];
  for (const column of [check.title, check.who])
    if (
      column?.names?.relation &&
      !names.some(({ fieldId }) => fieldId === column.fieldId) &&
      (await ask({
        queryIds: [],
        fieldIds: [],
        names: [
          { queryId: column.names.queryId, fieldIds: [column.names.fieldId] },
        ],
      }))
    )
      names.push(column);
  const conditions = check.until
    ? untilCondition(check.conditions, untilOperand(check), day)
    : check.conditions;
  const result = await queryGateway.invoke(view as never, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: check.queryId,
    arguments: {
      includeArchived: false,
      ...(check.company && {
        [check.company.parameterId]: check.company.many ? [company] : company,
      }),
      list: {
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        cursor: null,
        matchMode: 'substring',
        pageSize: MOST_GONE_PAST,
        relationLabels: names.map(({ fieldId, names: of }) => ({
          fieldId: of!.fieldId,
          queryId: of!.queryId,
          relationId: fieldId,
        })),
        search: '',
        sort: [],
        ...(check.filters.length && { fieldFilters: check.filters }),
        ...(check.linked.length && { linkedFilters: check.linked }),
        ...(conditions && { conditions }),
        ...(check.sourceId && { source: check.sourceId }),
        ...(check.engine.length && { engine: check.engine }),
        ...(check.link && {
          [check.link.parent ? 'parentScope' : 'referenceScope']: {
            recordId: asking.recordId,
            relationId: check.link.id,
          },
        }),
      },
    },
  });
  const coverage = result.listCoverage;
  if (result.outcome !== 'exact' || !coverage) return { state: 'gone' };
  if (
    coverage.partly ||
    coverage.untold ||
    coverage.unread?.length ||
    coverage.more ||
    coverage.reaches ||
    result.companyScopeRestricted
  )
    return { state: 'notAll' };
  // A tab that compares an amount leaves out one in another currency.
  if (coverage.notCompared) return { state: 'notCompared' };
  const count = coverage.totalCount;
  if (count === 0) return { state: 'empty' };
  const rows = result.records.map((record): OpenRow => {
    const named = (column: ReadyColumn | undefined) =>
      column?.names && !names.some(({ fieldId }) => fieldId === column.fieldId)
        ? null
        : told(record, column);
    return {
      name: named(check.title),
      who: named(check.who),
      due: named(check.due),
    };
  });
  return {
    state: 'open',
    count,
    rows,
    // The same rows with the same content have the same name, in any order.
    seen:
      result.records.length === count
        ? createHash('sha256')
            .update(
              JSON.stringify([
                check.key,
                company,
                day,
                result.records
                  .map((one) => [
                    one.recordId,
                    one.revision,
                    one.rowVersion ?? null,
                    inOrder(one.values),
                  ])
                  .sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
              ]),
            )
            .digest('hex')
        : null,
  };
}

/** What the database says itself when a statement ran out of its time. */
const outOfTime = () =>
  Object.assign(new Error('the lists of a press ran out of their time'), {
    code: '57014',
  });

/**
 * The connection of the press while a list is read on it. One list takes several
 * statements, and each gets only what is left for all the lists together: a
 * reader's own shorter limit stays, a longer one does not count. What only undoes
 * is always let through.
 */
function untilTimeIsUp(client: PoolClient, until: number): PoolClient {
  const query = client.query.bind(client) as (
    ...asked: unknown[]
  ) => Promise<unknown>;
  const limited = new Proxy(client, {
    get(target, property) {
      if (property === 'query')
        return async (...asked: unknown[]) => {
          if (
            typeof asked[0] === 'string' &&
            asked[0].startsWith('ROLLBACK TO SAVEPOINT ')
          )
            return query(...asked);
          const left = Math.floor(until - performance.now());
          if (left <= 0) throw outOfTime();
          await query(
            `SELECT set_config('statement_timeout', least($1::integer, nullif(setting::integer, 0))::text, true)
               FROM pg_catalog.pg_settings WHERE name = 'statement_timeout'`,
            [left],
          );
          return query(...asked);
        };
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return wrapsConnection(limited, client);
}

/** The same, on the connection of the press, and with an end to its time. */
async function onThePress(
  asking: Asking,
  check: CompiledListEmpty,
): Promise<ListStanding> {
  const { pool, client, context } = asking;
  const reader = readers.get(pool);
  // No reader here: nobody can say that the list is empty.
  if (!reader) return { state: 'gone' };
  if (asking.until <= performance.now()) return { state: 'tooMany' };
  await client.query('SAVEPOINT ready_list; SET LOCAL ROLE NONE');
  const limited = untilTimeIsUp(client, asking.until);
  try {
    return await withoutReadSnapshot(() =>
      readsOnHeldConnection(pool, context, limited, () =>
        withRecordCompanyPolicyClient(pool, limited, context, () =>
          standingOf(reader, asking, check),
        ),
      ),
    );
  } catch (error) {
    const { code, providerMetadata } = (error ?? {}) as {
      readonly code?: unknown;
      readonly providerMetadata?: { readonly sqlstate?: unknown } | null;
    };
    // The reader of records hands the database's refusal on in its own words.
    if (code === '57014' || providerMetadata?.sqlstate === '57014')
      return { state: 'tooMany' };
    if (error instanceof SourceListRefusal)
      return {
        state: error.code === 'SOURCE_LIST_TOO_MANY' ? 'tooMany' : 'gone',
      };
    // Which list may not be read is known; why, is not this person's.
    if (code === 'SEMANTIC_QUERY_POLICY_DENIED') return { state: 'notAll' };
    throw error;
  } finally {
    // Its role and its limit of time end with it. A broken connection says so
    // at the next statement of the press.
    await client
      .query('ROLLBACK TO SAVEPOINT ready_list; RELEASE SAVEPOINT ready_list')
      .catch(() => undefined);
  }
}

/** The fact itself, as the table of facts answers it (`record-facts.ts`). */
export async function listEmptyFact({
  client,
  given,
  condition,
}: Asked<CompiledListEmpty>): Promise<FactAnswer | null> {
  const here = writing.getStore();
  if (!here || given.company === null)
    return { sentence: READY_SENTENCES.gone(condition.label), value: null };
  const standing = await onThePress(
    {
      ...here,
      client,
      view: given.view,
      company: given.company,
      recordId: given.recordId,
      until: performance.now() + READY_MILLISECONDS,
      day: await todayOf(client, given.company),
    },
    condition,
  );
  return standing.state === 'empty'
    ? null
    : {
        sentence: standingWords(condition.label, standing),
        value:
          standing.state === 'open'
            ? { entityId: null, count: standing.count, records: [] }
            : null,
      };
}

/** What was asked at a press, as it is kept with it. */
interface Answer {
  readonly operation: string;
  readonly record: string;
  readonly company: string;
  readonly key: string;
  readonly label: string;
  readonly day: string;
  readonly open: number;
  readonly seen: string | null;
  readonly reason: string | null;
}
interface Writing {
  readonly pool: Pool;
  readonly context: TrustedRequestContext;
  readonly answers: Answer[];
}
const writing = new AsyncLocalStorage<Writing>();

const waitingSaid = new WeakSet<object>();
const refused = (message: string, operationId: string) => {
  const error = new ModuleRuntimeInterpreterError(
    'MODULE_TRANSITION_GUARD_REFUSED',
    message,
    operationId,
  );
  waitingSaid.add(error);
  return error;
};
/** Whether this is what a press says while it waits. An engine that puts refusals
 * into words of its own hands this one on as it is. */
export const saysItWaits = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && waitingSaid.has(error);

/** The company's own today, by its calendar. */
const todayOf = async (client: PoolClient, company: string): Promise<string> =>
  (await companyDays(client, [company]))[0]!.day;

function dayOf(waits: BoundReadyBefore, input: unknown): string | null {
  if (!waits.dayArgument) return null;
  const args = (input as { arguments?: Record<string, unknown> } | null)
    ?.arguments;
  const day = args?.[waits.dayArgument];
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(day)
    ? day
    : null;
}

/**
 * CLOSE-LIST-1: ask everything one press waits for. This is the place a later
 * rule about a press belongs (LOCK-PARTS-1): it has the press, its record, its
 * company and its day, and the locks the press took are held.
 */
async function askReadyBefore(
  client: PoolClient,
  view: RequestRuntimeView,
  waits: BoundReadyBefore,
  record: { readonly recordId: string; readonly company: string | null },
  /** Before the press takes its locks: what would refuse, refuses without
   * holding anybody up. Nothing is kept, for it is asked again. */
  ahead = false,
): Promise<void> {
  const here = writing.getStore();
  if (!here || record.company === null)
    throw refused(
      READY_SENTENCES.waits(
        waits.label,
        waits.checks.map(({ label }) => READY_SENTENCES.gone(label)),
      ),
      waits.operationId,
    );
  const press = pressUnderWay();
  // Only the press a person made themselves goes past anything: not a step of
  // it, and not what an automation or the assistant does.
  const own =
    press?.operationId === waits.operationId && press.view === view
      ? press
      : undefined;
  const { company } = record;
  const day = dayOf(waits, own?.input) ?? (await todayOf(client, company));
  const until = performance.now() + READY_MILLISECONDS;
  // A page shows the person which rows; anybody else's log keeps none.
  const words = (
    label: string,
    standing: Parameters<typeof standingWords>[1],
  ) =>
    standing.state === 'open' && !own?.byPerson
      ? READY_SENTENCES.held(label)
      : standingWords(label, standing);
  const said: string[] = [];
  for (const check of waits.checks) {
    const standing = await onThePress(
      {
        ...here,
        client,
        view,
        company,
        recordId: record.recordId,
        day,
        until,
      },
      check,
    );
    const past = own?.past.find(({ key }) => key === check.key);
    if (standing.state !== 'empty') {
      if (standing.state !== 'open' || !past) {
        said.push(words(check.label, standing));
        continue;
      }
      if (!check.mayPass || standing.seen === null) {
        said.push(
          words(check.label, standing),
          READY_SENTENCES.notPassable(check.label),
        );
        continue;
      }
      if (past.seen !== standing.seen) {
        said.push(READY_SENTENCES.changed(check.label));
        continue;
      }
    }
    if (ahead) continue;
    here.answers.push({
      operation: waits.operationId,
      record: record.recordId,
      company,
      key: check.key,
      label: check.label,
      day,
      open: standing.state === 'open' ? standing.count : 0,
      seen: standing.state === 'open' ? standing.seen : null,
      reason: standing.state === 'open' ? past!.reason : null,
    });
  }
  if (said.length)
    throw refused(READY_SENTENCES.waits(waits.label, said), waits.operationId);
}

/** The company a record belongs to; a company's own record is that company. */
async function companyOf(
  pool: Pool,
  client: PoolClient,
  view: RequestRuntimeView,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<string | null> {
  if (record.entityId.endsWith(':entity.legal_entity')) return record.recordId;
  const storage = await readers.get(pool)?.storage(view.release.releaseId);
  const entity = storage?.entities.find(
    ({ entityId }) => entityId === record.entityId,
  );
  if (!entity?.legalEntity) return null;
  const { column } = entity.legalEntity;
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ company: string }>(
      `SELECT ${quoted(column)}::text AS company FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${quoted(entity.recordIdentity.column)} = $1`,
      [record.recordId],
    ),
  );
  return rows[0]?.company ?? null;
}

/** Every move, by whatever road, from the one state writer. */
export async function readyBeforeMove(
  client: PoolClient,
  view: RequestRuntimeView,
  operationId: string,
  recordId: string,
  company: string | null,
): Promise<void> {
  const waits = waitsFor(view, operationId);
  if (waits) await askReadyBefore(client, view, waits, { recordId, company });
}

/** Everything rests on a fresh look once the locks are held. */
async function readsWhatIsCommitted(client: PoolClient): Promise<void> {
  const { rows } = await client.query<{ level: string }>(
    "SELECT current_setting('transaction_isolation') AS level",
  );
  if (rows[0]?.level !== 'read committed')
    throw new Error('a press that waits for lists reads what is committed');
}

/** Around one accepted write: what is asked inside it is kept with it. */
export interface AskedPress {
  readonly during: <T>(
    client: PoolClient,
    actionId: string,
    work: () => Promise<T>,
  ) => Promise<T>;
  /** After the press did its work: asks it, unless it was a move that was asked
   * already, and keeps every answer beside the invocation. */
  readonly settle: (
    client: PoolClient,
    command: {
      readonly actionId: string;
      readonly invocationId: string;
      readonly recordId: string;
    },
  ) => Promise<void>;
}
export function asksOfPress(
  pool: Pool,
  context: TrustedRequestContext,
): AskedPress {
  const here: Writing = { pool, context, answers: [] };
  return {
    during: (client, actionId, work) =>
      writing.run(here, async () => {
        const press = pressUnderWay();
        const recordId = (press?.input as { recordId?: unknown } | null)
          ?.recordId;
        const waits =
          press?.operationId === actionId
            ? waitsFor(press.view, actionId)
            : undefined;
        if (press && waits) {
          await readsWhatIsCommitted(client);
          if (typeof recordId === 'string')
            await askReadyBefore(
              client,
              press.view,
              waits,
              {
                recordId,
                company: await companyOf(pool, client, press.view, {
                  entityId: waits.entityId,
                  recordId,
                }),
              },
              true,
            );
        }
        return work();
      }),
    settle: (client, { actionId, invocationId, recordId }) =>
      writing.run(here, async () => {
        const press = pressUnderWay();
        // A part of another press waits for its own lists as well.
        const waits = press && waitsFor(press.view, actionId);
        if (
          press &&
          waits &&
          !here.answers.some(({ operation }) => operation === waits.operationId)
        ) {
          await readsWhatIsCommitted(client);
          await askReadyBefore(client, press.view, waits, {
            recordId,
            company: await companyOf(pool, client, press.view, {
              entityId: waits.entityId,
              recordId,
            }),
          });
        }
        if (here.answers.length)
          await client.query('SELECT platform.ready_before_keep($1,$2)', [
            invocationId,
            JSON.stringify(here.answers),
          ]);
      }),
  };
}

/** What an engine wrote for one press, whose evidence it keeps itself. */
export interface WrittenPress {
  /** None, where the evidence names only the engine: the one that was pressed. */
  readonly operationId?: string | undefined;
  /** None: the one the person pressed it on. */
  readonly recordId?: string | undefined;
  /** Of the evidence; none where the engine refused. */
  readonly invocationId?: string | undefined;
}
/**
 * For an engine that keeps its evidence itself: the last thing before its
 * transaction ends, with its locks held. A press that was made before and only
 * tells its first answer again is not asked a second time.
 */
export async function settlePress(
  pool: Pool,
  context: TrustedRequestContext,
  client: PoolClient,
  { operationId: named, recordId, invocationId }: WrittenPress,
): Promise<void> {
  const press = pressUnderWay();
  const operationId = named ?? press?.operationId;
  const record =
    recordId ?? (press?.input as { recordId?: unknown } | null)?.recordId;
  if (
    !press ||
    !operationId ||
    !invocationId ||
    typeof record !== 'string' ||
    !waitsFor(press.view, operationId)
  )
    return;
  const { rows } = await client.query<{ now: boolean }>(
    `SELECT pg_xact_status(((pg_current_xact_id()::text::numeric - mod(pg_current_xact_id()::text::numeric, 4294967296)
              + xmin::text::numeric)::text)::xid8) = 'in progress' AS now
       FROM platform.trust_action_invocations WHERE tenant_id = $1 AND environment_id = $2 AND invocation_id = $3`,
    [context.tenantId, context.environmentId, invocationId],
  );
  if (rows[0]?.now)
    await asksOfPress(pool, context).settle(client, {
      actionId: operationId,
      invocationId,
      recordId: record,
    });
}
/** The same for a part of a press that is written on the press's own connection. */
export async function settlePart(
  client: PoolClient,
  written: WrittenPress,
): Promise<void> {
  const here = writing.getStore();
  const press = pressUnderWay();
  if (here) return settlePress(here.pool, here.context, client, written);
  const waits =
    press && waitsFor(press.view, written.operationId ?? press.operationId);
  // Nobody here can ask, so nobody can say that its lists are empty.
  if (waits)
    throw refused(
      READY_SENTENCES.waits(
        waits.label,
        waits.checks.map(({ label }) => READY_SENTENCES.gone(label)),
      ),
      waits.operationId,
    );
}
/**
 * The same press before its engine takes a lock: what would refuse, refuses
 * without holding anybody up. Not for a press that was made already, which
 * answers as it did, nor inside another write, which holds its locks by now.
 */
export async function askAhead(
  pool: Pool,
  context: TrustedRequestContext,
  view: RequestRuntimeView,
  operationId: string,
  recordId: unknown,
  key: string,
): Promise<void> {
  const waits = waitsFor(view, operationId);
  if (!waits || typeof recordId !== 'string' || insideRecordWrite()) return;
  await withoutReadSnapshot(() =>
    withTrustedRequestTransaction(pool, context, (client) =>
      writing.run({ pool, context, answers: [] }, async () => {
        const { rowCount } = await client.query(
          `SELECT FROM platform.semantic_operation_receipts
            WHERE tenant_id = $1 AND environment_id = $2 AND action_id = $3 AND idempotency_key = $4`,
          [context.tenantId, context.environmentId, operationId, key],
        );
        if (rowCount) return;
        const company = await companyOf(pool, client, view, {
          entityId: waits.entityId,
          recordId,
        });
        await askReadyBefore(client, view, waits, { recordId, company }, true);
      }),
    ),
  );
}

/** What a person reads before a press that waits: the same question on the same
 * lists, asked without holding anything. The press asks again. */
export const createReadyBeforeGateway = (pool: Pool): ReadyBeforeGateway => ({
  standing: async (view, { operationId, recordId, company, input }) => {
    const waits = waitsFor(view, operationId);
    if (!waits) return null;
    const context = trustedContextForRequestRuntimeView(view);
    return withoutReadSnapshot(() =>
      withTrustedRequestTransaction(pool, context, async (client) => {
        const day = dayOf(waits, input) ?? (await todayOf(client, company));
        const until = performance.now() + READY_MILLISECONDS;
        const checks = [];
        for (const check of waits.checks) {
          const standing = await onThePress(
            { pool, client, context, view, company, recordId, day, until },
            check,
          );
          checks.push({
            key: check.key,
            label: check.label,
            surfaceId: check.surfaceId,
            ...(check.viewId && { viewId: check.viewId }),
            standing,
            mayPass:
              check.mayPass === true &&
              standing.state === 'open' &&
              standing.seen !== null,
          });
        }
        return { label: waits.label, day, checks };
      }),
    );
  },
});
