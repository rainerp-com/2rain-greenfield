/**
 * BOOKS-MONTH-1, part 1: a journal that repeats. What a person set up is kept
 * by `platform.ledger_repeat_put` (0304) in versions that are never changed.
 * What is due is worked out when somebody looks; nothing is made by itself.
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
import { storageOf } from './charge-so-far.js';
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

interface Shape {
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

/** The release's journal draft, when the company added the part to it. */
function shapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
): Shape | null {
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
  return create &&
    createLine &&
    hasMonthlyBook(
      view.projections.surface.payload,
      'repeatingJournal',
      entityId,
    )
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
}
export interface RepeatingJournals {
  readonly today: string;
  readonly closedThrough: string | null;
  readonly booksStart: string | null;
  /** All there are; at most 200 are listed, the newest first. */
  readonly total: number;
  readonly repeats: readonly RepeatingJournal[];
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
  const shaped = async (view: RequestRuntimeView, company: string) => {
    const shape = shapeOf(view, await storageOf(pool, view));
    return shape && (await mayRead(view, company, shape)) ? shape : null;
  };

  return {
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
                readonly repeats: readonly {
                  readonly repeatId: string;
                  readonly source: string;
                  readonly versions: readonly RepeatVersion[];
                  readonly made: Readonly<Record<string, string>>;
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
        };
      const { today, closedThrough, booksStart, total } = found;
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
      return {
        today,
        closedThrough,
        booksStart,
        total,
        repeats: found.repeats.map(({ repeatId, source, versions, made }) => ({
          repeatId,
          source,
          removed: Object.values(made).filter((id) => removed.has(id)),
          versions,
          ...repeatMonths({ versions, made, today, closedThrough, booksStart }),
        })),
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
    ): Promise<number | 'withheld'> {
      if (!(await shaped(view, company))) return 'withheld';
      return withRecordWrite(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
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
          ).rows[0]!.version,
      );
    },

    /** One month's draft, or why not. Another month is not touched by it. */
    async make(
      view: RequestRuntimeView,
      company: string,
      wanted: MonthToMake,
    ): Promise<MonthMade | 'withheld'> {
      const shape = await shaped(view, company);
      if (!shape) return 'withheld';
      const context = trustedContextForRequestRuntimeView(view);
      const part = (name: string) =>
        openedRecordKey(wanted.repeatId, `${wanted.month} ${name}`);
      const draftId = part('record');
      const create = (
        operationId: string,
        name: string,
        input: ImmutableJsonValue,
      ) =>
        withRecordWriterChildRequest(view, async (child) => {
          const done = await operations.invoke(
            child as Parameters<typeof operations.invoke>[0],
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: part(name),
              confirmationGrant: null,
            },
            mediation.issueInvocation(
              child as Parameters<typeof mediation.issueInvocation>[0],
              'UI',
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
          const { day, journal } = taken;
          await create(shape.create, 'create', {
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
            await create(shape.createLine, `line ${String(at)}`, {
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
            });
          return { status: 'made' as const, draftId };
        });
      } catch (error) {
        return { status: 'refused', error };
      }
    },
  };
}
