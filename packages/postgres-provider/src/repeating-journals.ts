/**
 * BOOKS-MONTH-1, part 1: a journal that repeats. What a person set up is kept
 * by `platform.ledger_repeat_put` (0310) in versions that are never changed.
 * What is due is worked out when somebody looks. A draft is made by a press, or,
 * for a journal a person asked it for, by the daily run (JOURNAL-READY-1,
 * repeating-journal-run.ts) through the same `make`.
 *
 * A press makes the draft through the journal draft's own create, line by line,
 * asked of the person's rights, in ONE transaction with the row that takes the
 * month (`ledger_repeat_take`). That row is what holds "never twice for one
 * month": the second of two people waits for it and is given the first one's
 * draft. The figures of a draft come from what is stored, never from the page.
 */
import type { Pool, PoolClient } from 'pg';
import {
  hasMonthlyBook,
  repeatMonths,
  type RepeatedJournal,
  type RepeatMonth,
  type RepeatVersion,
} from '../../canonical-model/src/monthly-books.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { CurrentPolicyGateway } from '../../runtime/src/request-runtime-view.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { fieldsHiddenFromRoles } from '../../runtime/src/role-reads.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import { standingAuthorityOf } from '../../runtime/src/request-context.js';
import { storageOf } from './charge-so-far.js';
import { CURRENT_POLICY_RUNTIME_BINDINGS } from './current-policy.js';
import {
  scheduleRuns,
  type ScheduleRow,
  type ScheduleRun,
} from './prepared-bills.js';
import type { StandingAuthorityEntry } from './standing-authority.js';
import { queryOf } from './line-stock-position-read.js';
import { LineStockStorage } from './line-stock-guard.js';
import {
  withRecordWrite,
  withRecordWriterChildRequest,
  writeTogether,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

const JOURNAL = 'northstar.ledger:capability.general_ledger';

export interface JournalShape {
  readonly entityId: string;
  readonly lineEntityId: string;
  readonly relationId: string;
  readonly stateFieldId: string;
  readonly posted: string;
  readonly roles: Readonly<
    Record<
      | 'kind'
      | 'currency'
      | 'date'
      | 'memo'
      | 'number'
      | 'account'
      | 'side'
      | 'amount',
      string
    > & { reverseOn?: string }
  >;
  readonly options: Readonly<
    Record<'manual' | 'opening' | 'debit' | 'credit', string>
  >;
  readonly create: string;
  readonly createLine: string;
}
type Shape = JournalShape;

/** The release's journal draft: how one is written, line by line. */
export function journalShapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
): JournalShape | null {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const posting = catalog
    .filter((op) => op.lifecycle === 'active')
    .map(
      (op) =>
        (op as { readonly documentPosting?: Record<string, unknown> })
          .documentPosting,
    )
    .find((binding) => binding?.engine === JOURNAL) as
    | {
        readonly header: { readonly entity: string };
        readonly lines: { readonly relation: string };
        readonly state: { readonly field: string; readonly to: string };
        readonly roles: Shape['roles'];
        readonly options: Shape['options'];
      }
    | undefined;
  const relation = target.relations.find(
    (r) => r.relationId === posting?.lines.relation,
  );
  if (!posting || !relation) return null;
  const { entity: entityId } = posting.header;
  const createOf = (id: string) =>
    catalog.find(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'createRecordEffect' &&
        op.effect.entity.targetId === id,
    )?.operationId;
  const create = createOf(entityId);
  const createLine = createOf(relation.sourceEntityId);
  return create && createLine
    ? {
        entityId,
        lineEntityId: relation.sourceEntityId,
        relationId: relation.relationId,
        stateFieldId: posting.state.field,
        posted: posting.state.to,
        roles: posting.roles,
        options: posting.options,
        create,
        createLine,
      }
    : null;
}
/** The same, when the company added the part to it. */
function shapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
): Shape | null {
  const shape = journalShapeOf(view, target);
  return shape &&
    hasMonthlyBook(
      view.projections.surface.payload,
      'repeatingJournal',
      shape.entityId,
    )
    ? shape
    : null;
}

/** One journal that repeats, as the pages show it. */
export interface RepeatingJournal {
  readonly repeatId: string;
  /** The journal it was first copied from. */
  readonly source: string;
  /** Drafts it made that were archived since. Their months stay made. */
  readonly removed: readonly string[];
  readonly versions: readonly RepeatVersion[];
  readonly months: readonly RepeatMonth[];
  /** The day of the next month after those, or null when it has ended. */
  readonly next: string | null;
  /** What was said last of preparing it by itself; null while nobody said. */
  readonly byRun: {
    /** `changed`: the figures are others since; `right`: whoever said yes may
     * not make the draft any more. Nothing is prepared in either. */
    readonly state: 'on' | 'off' | 'changed' | 'right';
    readonly by: string | null;
    readonly since: string;
    /** The month the word was given in. The run makes none before it. */
    readonly from: string;
  } | null;
  /** The drafts the daily run prepared, and who had asked for it. */
  readonly prepared: Readonly<Record<string, { readonly by: string | null }>>;
}
/** How the daily run stands, and the drafts it could not make. */
export interface RepeatRuns {
  readonly runs: readonly ScheduleRun[];
  readonly left: readonly {
    readonly repeatId: string;
    readonly month: string;
    readonly reason: string;
    readonly day: string;
  }[];
}
/** The record a month's draft is made as, whoever makes it. */
export const repeatDraftId = (repeatId: string, month: string) =>
  openedRecordKey(repeatId, `${month} record`);
export interface RepeatingJournals {
  readonly today: string;
  readonly closedThrough: string | null;
  readonly booksStart: string | null;
  /** All there are; at most 200 are listed, the newest first. */
  readonly total: number;
  readonly repeats: readonly RepeatingJournal[];
  readonly run: RepeatRuns;
}

/** A journal a person wants to repeat: what is copied, and what is not. */
export interface JournalToRepeat {
  readonly date: string;
  readonly journal: RepeatedJournal;
  readonly opening: boolean;
  readonly reverses: boolean;
  /** Other fields and links that hold something and are not copied, without
   * those this person may not see. */
  readonly leftOut: readonly string[];
}

export interface RepeatWords {
  readonly repeatId: string;
  /** The version the person read; 0 to set a new one up. */
  readonly expected: number;
  readonly source: string;
  /** A person said yes to one more set-up of the same journal. */
  readonly second?: boolean;
  readonly from: string;
  /** Null stops it from `from` on. */
  readonly until: string | null;
  readonly day: number;
  readonly journal: RepeatedJournal | null;
  /** Whether its drafts are prepared by themselves; absent for a stop, which
   * leaves what was said. */
  readonly byRun?: boolean;
}
export interface MonthToMake {
  readonly repeatId: string;
  readonly month: string;
  readonly version: number;
}
export type MonthMade =
  | { readonly status: 'made' | 'before'; readonly draftId: string }
  /** `ledger.<name>`, with what it says of itself behind a colon. */
  | { readonly status: 'refused'; readonly error: unknown };

class DraftNotMade extends Error {
  readonly code = 'SEMANTIC_OPERATION_INPUT_INVALID' as const;
}

/** The journals that repeat, with every month whose day has come. Who may read
 * them is asked before. */
async function readRepeats(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  shape: Shape,
): Promise<RepeatingJournals> {
  const { found } = (
    await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{
          found: {
            readonly today: string;
            readonly closedThrough: string | null;
            readonly booksStart: string | null;
            readonly total: number;
            readonly inactive: readonly string[];
            readonly run: {
              readonly now: string;
              readonly schedules: readonly ScheduleRow[];
              readonly left: readonly {
                readonly recordId: string;
                readonly reason: string;
                readonly day: string;
              }[];
            } | null;
            readonly repeats: readonly {
              readonly repeatId: string;
              readonly source: string;
              readonly versions: readonly RepeatVersion[];
              readonly made: Readonly<Record<string, string>>;
              readonly byRun: RepeatingJournal['byRun'];
              readonly prepared: RepeatingJournal['prepared'];
            }[];
          } | null;
        }>('SELECT platform.ledger_repeats($1,$2) AS found', [
          view.release.releaseId,
          company,
        ]),
    )
  ).rows[0]!;
  // A company without books has no journal that repeats.
  if (!found)
    return {
      today: '',
      closedThrough: null,
      booksStart: null,
      total: 0,
      repeats: [],
      run: { runs: [], left: [] },
    };
  const { today, closedThrough, booksStart, total, inactive, run } = found;
  const drafts = found.repeats.flatMap((r) => Object.values(r.made));
  const removed = new Set<string>();
  if (drafts.length) {
    const storage = new LineStockStorage(await storageOf(pool, view));
    const header = storage.entity(shape.entityId);
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{ id: string }>(
        `SELECT x.${storage.id(header)}::text AS id FROM ${storage.table(header)} x
              WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
                AND x.environment_id = north_star_internal.trusted_environment_id()
                AND x.${storage.company(header)} = $1::uuid
                AND x.${storage.id(header)} = ANY ($2::uuid[]) AND x.${storage.archived(header)} IS NOT NULL`,
        [company, drafts],
      ),
    );
    for (const { id } of rows) removed.add(id);
  }
  const repeats = found.repeats.map(({ made, ...one }) => ({
    ...one,
    removed: Object.values(made).filter((id) => removed.has(id)),
    ...repeatMonths({
      versions: one.versions,
      made,
      today,
      closedThrough,
      booksStart,
      inactive,
    }),
  }));
  // What it could not make and nobody made since.
  const left = (run?.left ?? []).flatMap(({ recordId, reason, day }) =>
    repeats.flatMap(({ repeatId, months }) =>
      months
        .filter(
          (m) =>
            m.state === 'due' && repeatDraftId(repeatId, m.month) === recordId,
        )
        .map(({ month }) => ({ repeatId, month, reason, day })),
    ),
  );
  return {
    today,
    closedThrough,
    booksStart,
    total,
    repeats,
    run: {
      runs: run ? scheduleRuns(run.schedules, run.now) : [],
      left,
    },
  };
}
/** The same for a list over them; null where the part was not added. */
export async function repeatsOf(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
): Promise<{
  readonly entityId: string;
  readonly all: RepeatingJournals;
} | null> {
  const shape = shapeOf(view, await storageOf(pool, view));
  return (
    shape && {
      entityId: shape.entityId,
      all: await readRepeats(pool, view, company, shape),
    }
  );
}

export function repeatingJournals(
  pool: Pool,
  policy: CurrentPolicyGateway,
  queries: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>,
  operations: Pick<SemanticOperationGateway, 'invoke'>,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
) {
  /** Every journal and its lines, whole: who sees only their own records, or
   * not one of these fields, is shown nothing here rather than a part. */
  const mayRead = async (
    view: RequestRuntimeView,
    company: string,
    shape: Shape,
  ) =>
    (await queries.authorizeWholeTypes(
      view as Parameters<typeof queries.authorizeWholeTypes>[0],
      [shape.entityId, shape.lineEntityId].map((entityId) => ({
        entityId,
        queryId: queryOf(entityId),
      })),
      company,
    )) !== null &&
    (
      await fieldsHiddenFromRoles(
        policy,
        view,
        [shape.stateFieldId, ...Object.values(shape.roles)],
        [company],
      )
    ).length === 0;
  const prepare = async (
    client: PoolClient,
    view: RequestRuntimeView,
    company: string,
    words: {
      readonly repeatId: string;
      readonly version: number;
      readonly byRun: boolean;
    },
  ) =>
    (
      await client.query<{ said: boolean }>(
        'SELECT platform.ledger_repeat_prepare($1,$2,$3,$4,$5) AS said',
        [
          view.release.releaseId,
          company,
          words.repeatId,
          words.version,
          words.byRun,
        ],
      )
    ).rows[0]!.said;
  const shaped = async (view: RequestRuntimeView, company: string) => {
    const shape = shapeOf(view, await storageOf(pool, view));
    return shape && (await mayRead(view, company, shape)) ? shape : null;
  };

  const gateway = {
    /** The record type the part stands beside, or null: then nothing shows. */
    async beside(view: RequestRuntimeView): Promise<{
      readonly entityId: string;
      readonly createOperationIds: readonly string[];
    } | null> {
      const shape = shapeOf(view, await storageOf(pool, view));
      return (
        shape && {
          entityId: shape.entityId,
          createOperationIds: [shape.create, shape.createLine],
        }
      );
    },

    async read(
      view: RequestRuntimeView,
      company: string,
    ): Promise<RepeatingJournals | 'withheld'> {
      const shape = await shaped(view, company);
      if (!shape) return 'withheld';
      return readRepeats(pool, view, company, shape);
    },

    /** The months the daily run may make now: asked for by a person, none before
     * the month they asked in, their day come, and nothing in the way. Read as the run; a person gets the same. */
    async toPrepare(
      view: RequestRuntimeView,
      company: string,
    ): Promise<
      readonly (MonthToMake & { readonly draftId: string })[] | 'withheld'
    > {
      const all = await gateway.read(view, company);
      return all === 'withheld'
        ? all
        : all.repeats.flatMap(({ repeatId, byRun, months }) =>
            byRun?.state === 'on'
              ? months
                  .filter(
                    (m) =>
                      m.state === 'due' &&
                      m.waits === undefined &&
                      m.month >= byRun.from,
                  )
                  .map(({ month, version }) => ({
                    repeatId,
                    month,
                    version,
                    draftId: repeatDraftId(repeatId, month),
                  }))
              : [],
          );
    },

    /** Everything the daily run may ask and do: read a journal draft and its
     * lines, and create both. Null without the part. */
    async runRights(view: RequestRuntimeView): Promise<{
      readonly createOperationId: string;
      readonly allowed: readonly StandingAuthorityEntry[];
    } | null> {
      const shape = shapeOf(view, await storageOf(pool, view));
      if (!shape) return null;
      const catalog = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      );
      const entries = [
        ...CURRENT_POLICY_RUNTIME_BINDINGS.map(
          ({ permissionId, resourceId }): StandingAuthorityEntry => ({
            operation: null,
            permission: permissionId,
            resource: resourceId,
          }),
        ),
        ...[shape.entityId, shape.lineEntityId].flatMap((entityId) =>
          [
            pinnedRecordReadQuery(view, entityId)?.queryId,
            queryOf(entityId),
          ].flatMap((queryId): StandingAuthorityEntry[] => {
            const read =
              queryId && registeredSemanticQueryFromPinnedView(view, queryId);
            return read
              ? [
                  {
                    operation: null,
                    permission: read.permissionId,
                    resource: read.sourceEntityId,
                  },
                ]
              : [];
          }),
        ),
        ...(
          [
            [shape.create, shape.entityId],
            [shape.createLine, shape.lineEntityId],
          ] as const
        ).map(([operationId, entityId]): StandingAuthorityEntry => ({
          operation: operationId,
          permission: catalog.find((op) => op.operationId === operationId)!
            .permissionId,
          resource: entityId,
        })),
      ];
      return {
        createOperationId: shape.create,
        allowed: [
          ...new Map(
            entries.map((entry) => [JSON.stringify(entry), entry]),
          ).values(),
        ],
      };
    },

    /** The journal a person opened, to be repeated. */
    async journal(
      view: RequestRuntimeView,
      company: string,
      recordId: string,
    ): Promise<JournalToRepeat | null> {
      const shape = await shaped(view, company);
      if (!shape) return null;
      const target = await storageOf(pool, view);
      const storage = new LineStockStorage(target);
      const header = storage.entity(shape.entityId);
      const line = storage.entity(shape.lineEntityId);
      const known = new Set<string>([
        shape.stateFieldId,
        shape.relationId,
        ...Object.values(shape.roles),
      ]);
      /** Every stored field and link by its ID, as text. */
      const all = (entity: typeof header) =>
        [
          ...entity.columns.map(
            (c) => [c.canonicalFieldId, c.physicalName] as const,
          ),
          ...target.relations
            .filter((r) => r.sourceEntityId === entity.entityId)
            .map((r) => [r.relationId, r.relationColumn.physicalName] as const),
        ].map(([id, column]) => `'${id}', x."${column}"::text`);
      const read = (entity: typeof header, where: string) =>
        `SELECT ${all(entity)
          .reduce<string[][]>((groups, one, i) => {
            if (i % 40 === 0) groups.push([]);
            groups.at(-1)!.push(one);
            return groups;
          }, [])
          .map((group) => `jsonb_build_object(${group.join(',')})`)
          .join('||')} AS held
           FROM ${storage.table(entity)} x
          WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
            AND x.environment_id = north_star_internal.trusted_environment_id()
            AND x.${storage.company(entity)} = $1::uuid AND x.${storage.archived(entity)} IS NULL
            AND ${where} = $2::uuid`;
      const [head, lines] = await moduleRead(pool, view, async (client) => {
        type Held = { held: Record<string, string | null> };
        const h = await client.query<Held>(
          read(header, `x.${storage.id(header)}`),
          [company, recordId],
        );
        const l = await client.query<Held>(
          `${read(line, `x.${storage.relation(line, shape.relationId)}`)}
           ORDER BY x.${storage.column(line, shape.roles.number)}, x.${storage.id(line)}`,
          [company, recordId],
        );
        return [h.rows[0]?.held, l.rows.map((r) => r.held)] as const;
      });
      if (!head) return null;
      const { roles, options } = shape;
      const held = [
        ...new Set(
          [head, ...lines].flatMap((row) =>
            Object.entries(row).flatMap(([id, value]) =>
              value === null || value === '' || known.has(id) ? [] : [id],
            ),
          ),
        ),
      ];
      // What is kept from this person is not named to them either.
      const kept = new Set(
        held.length
          ? await fieldsHiddenFromRoles(policy, view, held, [company])
          : [],
      );
      const trimmed = (amount: string) =>
        amount.includes('.')
          ? amount.replace(/0+$/u, '').replace(/\.$/u, '')
          : amount;
      return {
        date: head[roles.date] ?? '',
        opening: head[roles.kind] === options.opening,
        reverses: !!(roles.reverseOn && head[roles.reverseOn]),
        leftOut: held.filter((id) => !kept.has(id)),
        journal: {
          currency: head[roles.currency] ?? '',
          memo: head[roles.memo] ?? '',
          lines: lines.map((row) => ({
            account: row[roles.account] ?? '',
            side: row[roles.side] === options.debit ? 'D' : 'C',
            amount: trimmed(row[roles.amount] ?? ''),
          })),
        },
      };
    },

    /** Sets one up, changes it or stops it; the refusal is the ledger's own. */
    async put(
      view: RequestRuntimeView,
      company: string,
      words: RepeatWords,
      /** The transaction of whoever calls, where something stands beside it. */
      within: <T>(work: (client: PoolClient) => Promise<T>) => Promise<T> = (
        work,
      ) =>
        withRecordWrite(pool, trustedContextForRequestRuntimeView(view), work),
    ): Promise<number | 'withheld'> {
      if (!(await shaped(view, company))) return 'withheld';
      return within(async (client) => {
        const { version } = (
          await client.query<{ version: number }>(
            'SELECT platform.ledger_repeat_put($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9::jsonb,$10) AS version',
            [
              view.release.releaseId,
              company,
              words.repeatId,
              words.expected,
              words.source,
              words.from,
              words.until,
              words.day,
              words.journal === null ? null : JSON.stringify(words.journal),
              words.second === true,
            ],
          )
        ).rows[0]!;
        if (words.byRun !== undefined)
          await prepare(client, view, company, {
            ...words,
            version,
            byRun: words.byRun,
          });
        return version;
      });
    },

    /** Says whether the drafts of one journal are prepared by themselves. */
    async prepareByRun(
      view: RequestRuntimeView,
      company: string,
      words: {
        readonly repeatId: string;
        /** The version the person read. */
        readonly version: number;
        readonly byRun: boolean;
      },
    ): Promise<boolean | 'withheld'> {
      if (!(await shaped(view, company))) return 'withheld';
      return withRecordWrite(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => prepare(client, view, company, words),
      );
    },

    /** One month's draft, or why not. Another month is not touched by it. The
     * press and the daily run both come here; `runKey` is the run's own request
     * key, which its item keeps. */
    async make(
      view: RequestRuntimeView,
      company: string,
      wanted: MonthToMake,
      runKey?: string,
    ): Promise<MonthMade | 'withheld'> {
      const shape = await shaped(view, company);
      if (!shape) return 'withheld';
      const context = trustedContextForRequestRuntimeView(view);
      const part = (name: string) =>
        openedRecordKey(wanted.repeatId, `${wanted.month} ${name}`);
      const run = standingAuthorityOf(context) !== null;
      const draftId = repeatDraftId(wanted.repeatId, wanted.month);
      const create = (
        operationId: string,
        idempotencyKey: string,
        input: ImmutableJsonValue,
      ) =>
        withRecordWriterChildRequest(view, async (child) => {
          const done = await operations.invoke(
            child as Parameters<typeof operations.invoke>[0],
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey,
              confirmationGrant: null,
            },
            mediation.issueInvocation(
              child as Parameters<typeof mediation.issueInvocation>[0],
              run ? 'SYSTEM' : 'UI',
              company,
            ),
          );
          if (done.outcome !== 'succeeded')
            throw new DraftNotMade('You may not make a journal draft.');
        });
      const { roles, options } = shape;
      try {
        return await writeTogether(pool, context, async () => {
          const taken = await withRecordWrite(
            pool,
            context,
            async (client: PoolClient) =>
              (
                await client.query<{
                  taken:
                    | { readonly made: string }
                    | {
                        readonly made?: undefined;
                        readonly day: string;
                        readonly journal: RepeatedJournal;
                        /** For a run: the key of each line's request. */
                        readonly lineKeys: readonly string[] | null;
                      };
                }>(
                  'SELECT platform.ledger_repeat_take($1,$2,$3,$4::date,$5,$6) AS taken',
                  [
                    view.release.releaseId,
                    company,
                    wanted.repeatId,
                    wanted.month,
                    wanted.version,
                    draftId,
                  ],
                )
              ).rows[0]!.taken,
          );
          if (taken.made !== undefined)
            return { status: 'before' as const, draftId: taken.made };
          const { day, journal, lineKeys } = taken;
          await create(shape.create, runKey ?? part('create'), {
            recordId: draftId,
            legalEntityId: company,
            values: {
              [roles.kind]: options.manual,
              [roles.currency]: journal.currency,
              [roles.date]: day,
              ...(journal.memo && { [roles.memo]: journal.memo }),
            },
            relations: {},
          });
          for (const [at, line] of journal.lines.entries())
            await create(
              shape.createLine,
              lineKeys?.[at] ?? part(`line ${String(at)}`),
              {
                recordId: part(`line ${String(at)} record`),
                legalEntityId: company,
                values: {
                  [roles.number]: String(at + 1),
                  [roles.account]: line.account,
                  [roles.side]:
                    line.side === 'D' ? options.debit : options.credit,
                  [roles.amount]: line.amount,
                },
                relations: { [shape.relationId]: draftId },
              },
            );
          return { status: 'made' as const, draftId };
        });
      } catch (error) {
        return { status: 'refused', error };
      }
    },
  };
  return gateway;
}
