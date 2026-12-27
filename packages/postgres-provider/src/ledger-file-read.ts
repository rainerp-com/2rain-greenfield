/**
 * LEDGER-FILE-1: the whole ledger of one company, for a file. Everything is
 * read in one snapshot and handed on in parts as it is read. The balances and
 * the lines come from two reads (0353); the lines are added up here and must
 * reach each closing balance, or the file is broken off.
 */
import type { Pool } from 'pg';
import { z } from 'zod';
import { JOURNAL_INQUIRY_BINDING } from '../../canonical-model/src/ledger-report.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { formatMinor } from './ledger-budget.js';
import {
  recordLabel,
  recordLabelFields,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';
import {
  withReadSnapshot,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

/** The most lines of one file. */
export const LEDGER_FILE_LINES = 50_000;
const PART = 2_000;
const FILE_MS = 60_000;
const STATEMENT_MS = 10_000;
/** Each holds a connection while it is read; pages need the others. */
const AT_ONCE = 2;

const units = z.string().regex(/^-?\d+$/u);
const day = z.iso.date();
const accountsAnswer = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('accounts'),
    from: day,
    through: day,
    fiscal: day,
    booksStart: day,
    closedThrough: day.nullable(),
    zone: z.string(),
    boundary: z.string(),
    readInstant: z.string(),
    lines: z.int().nonnegative(),
    accounts: z.array(
      z.object({
        currency: z.string(),
        minorUnit: z.int().min(0).max(4),
        account: z.uuid().nullable(),
        code: z.string(),
        label: z.string(),
        opening: units,
        debits: units,
        credits: units,
        closing: units,
        lines: z.int().nonnegative(),
      }),
    ),
  }),
  z.object({
    kind: z.literal('twoYears'),
    from: day,
    through: day,
    fiscal: day,
  }),
  z.object({
    kind: z.literal('tooMany'),
    lines: z.int(),
    most: z.int(),
    from: day,
    fits: day.nullable(),
  }),
]);
const linesAnswer = z.array(
  z.object({
    currency: z.string(),
    code: z.string(),
    account: z.uuid(),
    entry: units,
    line: z.int(),
    day,
    kind: z.string(),
    source: z.boolean(),
    type: z.string().nullable(),
    record: z.uuid().nullable(),
    side: z.enum(['D', 'C']),
    amount: units,
  }),
);
type Accounts = Extract<z.infer<typeof accountsAnswer>, { kind: 'accounts' }>;
type Line = z.infer<typeof linesAnswer>[number];

export type LedgerFileHead = Omit<Accounts, 'kind' | 'accounts'>;
/** One row of the file; amounts are plain decimals of the currency. */
export interface LedgerFileRow {
  readonly row: 'opening' | 'line' | 'closing';
  readonly currency: string;
  readonly code: string;
  readonly label: string;
  readonly day: string;
  readonly balance: string;
  readonly line?: {
    readonly entry: string;
    readonly kind: string;
    readonly words: string;
    /** `none`: no document stands behind it; `withheld`: not this person's. */
    readonly from:
      'none' | 'withheld' | { readonly type: string; readonly name: string };
    readonly debit: string;
    readonly credit: string;
  };
}
export type LedgerFileAnswer =
  | { readonly kind: 'sent' }
  | Exclude<z.infer<typeof accountsAnswer>, { kind: 'accounts' }>
  | {
      readonly kind:
        'unavailable' | 'badDate' | 'wrongDays' | 'slow' | 'busy' | 'failed';
    };
export interface LedgerFileRequest {
  readonly company: string;
  readonly from?: string | undefined;
  readonly through?: string | undefined;
  readonly currency?: string | undefined;
}
export interface LedgerFileSink {
  /** Called once, when nothing can refuse the file any more. */
  start(head: LedgerFileHead): void;
  rows(rows: readonly LedgerFileRow[]): void | Promise<void>;
}
/** A file that was begun and cannot be finished: it must not look whole. */
export class LedgerFileBrokenError extends Error {
  override readonly name = 'LedgerFileBrokenError';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isDay = (value: string | undefined) =>
  value === undefined || day.safeParse(value).success;

interface PinnedQuery {
  readonly queryId: string;
  readonly sourceEntityId: string;
  readonly queryType: string;
  readonly tier: string;
  readonly lifecycle: string;
  readonly readModel?: {
    readonly binding: string;
    readonly resultFields?: { readonly trialBalance?: unknown };
  };
  readonly legalEntityScope?: { readonly cardinality: string };
  readonly filter?: { readonly kind: string; readonly value?: unknown };
}
const pinnedQueries = (view: RequestRuntimeView) =>
  (
    view.projections.query.payload as unknown as {
      readonly queries: readonly PinnedQuery[];
    }
  ).queries.filter((query) => query.lifecycle === 'active');

/** Whether this person may open the application's own trial balance here. */
async function mayOpenTrialBalance(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  company: string,
): Promise<boolean> {
  const found = pinnedQueries(view).find(
    (query) =>
      query.readModel?.binding === JOURNAL_INQUIRY_BINDING &&
      query.readModel.resultFields?.trialBalance !== undefined,
  );
  const query = found && registeredQueryFromPinnedView(view, found.queryId);
  if (!query?.legalEntityScope) return false;
  try {
    const answer = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: company,
        [query.legalEntityScope.operand.parameterId]: company,
        describe: true,
      },
    });
    return answer.outcome === 'exact';
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return false;
    throw error;
  }
}

/** The memo field of each journal type, by the type. */
function memoFields(view: RequestRuntimeView): ReadonlyMap<string, string> {
  const { operations = [] } = view.projections.operation.payload as unknown as {
    readonly operations?: readonly {
      readonly documentPosting?: {
        readonly header?: { readonly entity: string };
        readonly roles?: { readonly memo?: string };
      };
    }[];
  };
  return new Map(
    operations.flatMap(({ documentPosting: posting }) =>
      posting?.header && posting.roles?.memo
        ? [[posting.header.entity, posting.roles.memo] as const]
        : [],
    ),
  );
}

interface Named {
  readonly name: string;
  readonly words: string;
}

/**
 * The documents of a part as this person may read them, a hundred at a time
 * through the type's own list. The page asks for each by the type's get; a
 * person who may not use that get reads no name here either.
 */
function documentNames(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  company: string,
) {
  const known = new Map<string, Named | null>();
  const memos = memoFields(view);
  const readable = new Map<string, readonly PinnedQuery[] | null>();
  const queriesOf = async (type: string) => {
    const held = readable.get(type);
    if (held !== undefined) return held;
    const plain = pinnedQueries(view).filter(
      (query) =>
        query.sourceEntityId === type &&
        query.tier === 'q0' &&
        !query.readModel &&
        query.legalEntityScope !== undefined &&
        query.filter?.kind === 'booleanPredicate' &&
        query.filter.value === true,
    );
    const gets = plain.filter(
      (query) =>
        query.queryType === 'get' &&
        query.legalEntityScope?.cardinality === 'exactlyOne',
    );
    const eligible = async (query: PinnedQuery) =>
      (await gateway.previewEligibility(view, query.queryId, company)) ===
      'eligible';
    let found: readonly PinnedQuery[] | null = null;
    if (gets.length === 1 && (await eligible(gets[0]!))) {
      found = gets;
      for (const list of plain.filter((query) => query.queryType === 'list'))
        if (await eligible(list)) {
          found = [list];
          break;
        }
    }
    readable.set(type, found);
    return found;
  };
  const named = (type: string, row: SemanticRecordDto): Named => {
    const label = recordLabel(row, recordLabelFields(view, type));
    const memo = memos.get(type);
    const words =
      memo && !row.withheldFieldIds?.includes(memo) ? row.values[memo] : null;
    return {
      name:
        label === UNTITLED_RECORD || label === UNOPENABLE_RECORD ? '' : label,
      words: typeof words === 'string' ? words : '',
    };
  };
  return async (lines: readonly Line[]) => {
    const missing = new Map<string, Set<string>>();
    for (const { type, record } of lines)
      if (type && record && !known.has(`${type} ${record}`)) {
        known.set(`${type} ${record}`, null);
        missing.set(type, (missing.get(type) ?? new Set()).add(record));
      }
    for (const [type, records] of missing) {
      const [query] = (await queriesOf(type)) ?? [];
      const registered =
        query && registeredQueryFromPinnedView(view, query.queryId);
      if (!query || !registered?.legalEntityScope) continue;
      const { cardinality, operand } = registered.legalEntityScope;
      const scope = {
        [operand.parameterId]:
          cardinality === 'exactlyOne' ? company : [company],
      };
      const ask = async (more: Record<string, unknown>) => {
        const answer = await gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: registered.queryId,
          arguments: { ...scope, ...more } as never,
        });
        if (answer.outcome === 'exact')
          for (const row of answer.records)
            if (!row.archived)
              known.set(`${type} ${row.recordId}`, named(type, row));
      };
      const ids = [...records];
      if (query.queryType === 'get')
        for (const recordId of ids)
          await ask({ recordId, legalEntityId: company });
      else {
        const size = Math.min(100, registered.maximumResultCount);
        for (let at = 0; at < ids.length; at += size)
          await ask({
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor: null,
              matchMode: 'substring',
              pageSize: size,
              search: '',
              sort: [],
              relationLabels: [],
              recordIds: ids.slice(at, at + size),
            },
          });
      }
    }
    return ({ type, record }: Line) =>
      type && record ? (known.get(`${type} ${record}`) ?? null) : null;
  };
}

/** How many lines one file may have, and how many are read at a time. */
export interface LedgerFileLimits {
  readonly lines: number;
  readonly part: number;
}
const LIMITS: LedgerFileLimits = { lines: LEDGER_FILE_LINES, part: PART };

export function ledgerFileRead(pool: Pool, gateway: SemanticQueryGateway) {
  const send = async (
    view: RequestRuntimeView,
    request: LedgerFileRequest,
    sink: LedgerFileSink,
    begun: () => void,
    limits: LedgerFileLimits,
  ): Promise<LedgerFileAnswer> => {
    const { company, from, through, currency } = request;
    if (!UUID.test(company)) return { kind: 'unavailable' };
    if (!isDay(from) || !isDay(through)) return { kind: 'badDate' };
    if (from && through && from > through) return { kind: 'wrongDays' };
    if (currency !== undefined && !/^[A-Z]{3}$/u.test(currency))
      return { kind: 'unavailable' };
    if (!(await mayOpenTrialBalance(view, gateway, company)))
      return { kind: 'unavailable' };
    const context = trustedContextForRequestRuntimeView(view);
    const access = [
      company,
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
    ];
    const end = performance.now() + FILE_MS;
    const left = () => {
      const ms = Math.ceil(end - performance.now());
      if (ms <= 0) throw new Error('Report deadline exceeded');
      return Math.min(STATEMENT_MS, ms);
    };
    const answer = await requestDeadline.run(left, () =>
      withReadSnapshot(
        pool,
        async (): Promise<LedgerFileAnswer> => {
          // A read that ends the snapshot would go on in a later one.
          let snapshot: unknown;
          const ask = async (sql: string, values: readonly unknown[]) => {
            const { held, answered } = await withTrustedRequestRead(
              pool,
              context,
              async (client, handle) => ({
                held: handle,
                answered: (
                  await client.query<{ answer: unknown }>(sql, [
                    ...access,
                    ...values,
                  ])
                ).rows[0]?.answer,
              }),
            );
            snapshot ??= held;
            if (!held || held !== snapshot)
              throw new LedgerFileBrokenError('The snapshot did not last');
            return answered;
          };
          const head = await ask(
            'SELECT platform.ledger_file_accounts($1,$2,$3,$4,$5::date,$6::date,$7,$8) AS answer',
            [from ?? null, through ?? null, currency ?? null, limits.lines],
          );
          if (head === null) return { kind: 'unavailable' };
          const found = accountsAnswer.parse(head);
          if (found.kind !== 'accounts') return found;
          const { accounts, kind: _, ...facts } = found;
          const nameOf = documentNames(view, gateway, company);
          const waiting = [...accounts];
          let open:
            | {
                readonly of: Accounts['accounts'][number];
                balance: bigint;
                debits: bigint;
                credits: bigint;
                lines: number;
              }
            | undefined;
          const row = (
            kind: 'opening' | 'closing',
            of: Accounts['accounts'][number],
          ): LedgerFileRow => ({
            row: kind,
            currency: of.currency,
            code: of.code,
            label: of.label,
            day: kind === 'opening' ? found.from : found.through,
            balance: formatMinor(of[kind], of.minorUnit),
          });
          const close = (rows: LedgerFileRow[]) => {
            if (!open) return;
            const { of, balance, debits, credits, lines } = open;
            if (
              balance !== BigInt(of.closing) ||
              debits !== BigInt(of.debits) ||
              credits !== BigInt(of.credits) ||
              lines !== of.lines
            )
              throw new LedgerFileBrokenError(
                'The lines of an account do not reach its closing balance',
              );
            rows.push(row('closing', of));
            open = undefined;
          };
          const next = (rows: LedgerFileRow[]) => {
            close(rows);
            const of = waiting.shift();
            if (!of) throw new LedgerFileBrokenError('A line has no account');
            rows.push(row('opening', of));
            open = {
              of,
              balance: BigInt(of.opening),
              debits: 0n,
              credits: 0n,
              lines: 0,
            };
            return open;
          };
          let seek: readonly unknown[] | null = null;
          let started = false;
          for (;;) {
            const lines = linesAnswer.parse(
              await ask(
                'SELECT platform.ledger_file_lines($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9) AS answer',
                [
                  found.from,
                  found.through,
                  currency ?? null,
                  seek && JSON.stringify(seek),
                  limits.part,
                ],
              ),
            );
            const document = await nameOf(lines);
            const rows: LedgerFileRow[] = [];
            for (const line of lines) {
              let at = open;
              // An account without a line in the period stands on its own.
              while (
                !at ||
                at.of.account !== line.account ||
                at.of.currency !== line.currency
              )
                at = next(rows);
              const amount = BigInt(line.amount);
              if (line.side === 'D') at.debits += amount;
              else at.credits += amount;
              at.balance += line.side === 'D' ? amount : -amount;
              at.lines += 1;
              const money = (value: string) =>
                formatMinor(value, at.of.minorUnit);
              const named = document(line);
              rows.push({
                row: 'line',
                currency: line.currency,
                code: at.of.code,
                label: at.of.label,
                day: line.day,
                balance: money(at.balance.toString()),
                line: {
                  entry: line.entry,
                  kind: line.kind,
                  words: named?.words ?? '',
                  from: !line.source
                    ? 'none'
                    : named
                      ? { type: line.type!, name: named.name }
                      : 'withheld',
                  debit: money(line.side === 'D' ? line.amount : '0'),
                  credit: money(line.side === 'C' ? line.amount : '0'),
                },
              });
            }
            const last = lines.at(-1);
            const done = lines.length < limits.part || !last;
            if (done) {
              while (waiting.length) next(rows);
              close(rows);
            }
            if (!started) {
              begun();
              sink.start(facts);
              started = true;
            }
            await sink.rows(rows);
            if (done) return { kind: 'sent' };
            seek = [
              last.currency,
              last.code,
              last.account,
              last.entry,
              last.line,
            ];
          }
        },
        {
          // What was sent cannot be sent again.
          retry: false,
          deadline: {
            signal: AbortSignal.timeout(FILE_MS),
            remainingMilliseconds: left,
          },
        },
      ),
    );
    if (answer.kind !== 'sent') return answer;
    // Whoever lost the right meanwhile keeps no whole file.
    const live = await withTrustedRequestTransaction(
      pool,
      context,
      async (client) =>
        (
          await client.query<{ ok: boolean }>(
            'SELECT platform.ledger_report_access($1,$2,$3,$4) AS ok',
            access,
          )
        ).rows[0]?.ok,
    );
    if (!live) throw new LedgerFileBrokenError('The right ended meanwhile');
    return answer;
  };
  let running = 0;
  return {
    /**
     * Answers `sent` when the whole file went into `sink`, or why nothing did.
     * Throws when it was begun and could not be finished.
     */
    async whole(
      view: RequestRuntimeView,
      request: LedgerFileRequest,
      sink: LedgerFileSink,
      limits = LIMITS,
    ): Promise<LedgerFileAnswer> {
      if (running >= AT_ONCE) return { kind: 'busy' };
      let started = false;
      running += 1;
      try {
        return await send(
          view,
          request,
          sink,
          () => {
            started = true;
          },
          limits,
        );
      } catch (error) {
        if (started) throw error;
        return {
          kind:
            error instanceof Error &&
            (('code' in error && error.code === '57014') ||
              error.name === 'TimeoutError' ||
              error.message === 'Report deadline exceeded')
              ? 'slow'
              : 'failed',
        };
      } finally {
        running -= 1;
      }
    },
  };
}
export type LedgerFiles = ReturnType<typeof ledgerFileRead>;
