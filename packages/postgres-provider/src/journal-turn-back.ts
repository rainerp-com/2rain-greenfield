/**
 * BOOKS-GAPS-1: a posted journal turned back, behind the catalogue. The person
 * names the day; the exact opposite is read before the yes and posted once,
 * through the journal's own Post and its rights (0402). What a paper posted is no
 * journal of this kind: it is undone on the paper, and the posted lines say so
 * (`undone_at` in books-sources.ts).
 */
import type { Pool } from 'pg';

import { moneyText } from '../../canonical-model/src/money-text.js';
import {
  JOURNAL_ENGINE,
  repeatDebit,
} from '../../canonical-model/src/monthly-books.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import { storageOf } from './charge-so-far.js';
import { calendarOfMoment, daySpans } from './day-spans.js';
import { ledgerDimensionColumns } from './ledger-capability-executor.js';
import { LineStockStorage } from './line-stock-guard.js';
import { quoteFulfillmentIdentifier } from './fulfillment.js';
import { queryOf } from './line-stock-position-read.js';
import { moduleRead } from './stock-numbers-read.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { withTrustedRequestRead } from './request-context.js';
import { withRecordRead } from './record-writer-transaction.js';
import { hasValue } from './row-matches.js';
import type {
  FormReceipts,
  StepAlike,
  StepEngine,
  StepRefused,
  StepThing,
} from './step-engines.js';

interface Told {
  readonly entryNumber: number;
  readonly postedOn: string;
}
type TurnBack =
  | (Told & {
      readonly state: 'posted';
      readonly reverseOn: string;
      readonly reversalEntryNumber: number;
    })
  | (Told & { readonly state: 'named'; readonly reverseOn: string })
  | (Told & {
      readonly state: 'open';
      readonly revision: number;
      readonly currency: string;
      readonly today: string;
      readonly closedThrough: string | null;
      readonly kinds: readonly string[];
      readonly rows: readonly (readonly string[])[];
      readonly digest: string | null;
    });

/** Up to this many posted journals can be compared. Never choose from a partial list. */
const MOST_ALIKE = 50;
const entry = (one: number) => `Journal entry ${String(one)}`;
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
/** What it is when nothing is left to turn back. */
const settledAs = (found: Exclude<TurnBack, { state: 'open' }>): StepRefused =>
  found.state === 'posted'
    ? refused(
        'already',
        `${entry(found.entryNumber)} was turned back on ${found.reverseOn} by journal entry ${String(found.reversalEntryNumber)}. That happens once.`,
      )
    : refused(
        'named',
        `${entry(found.entryNumber)} says itself that it is reversed on ${found.reverseOn}. It is turned back on that day, on the journal's page, and not on another one.`,
      );
const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
/** `today`: the first open day is offered where it has come already. */
const closedWords = (through: string, today?: string) => {
  const first = dayAfter(through);
  if (today === undefined)
    return `The books are closed through ${through}. Name a later day, or ask who may to open that month again.`;
  return first <= today
    ? `The books are closed through ${through}. The first open day is ${first}: name that day or a later one, or ask who may to open that month again.`
    : `The books are closed through ${through}. It can be turned back from ${first} on, or ask who may to open that month again.`;
};
const WEEKDAYS =
  'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
/** With its weekday, so that a day that was counted wrong is seen. */
const withWeekday = (day: string) =>
  `${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]!}, ${day}`;
/** What a journal moves: the sum of the debit side of its opposite. */
const movedBy = (rows: readonly (readonly string[])[]) =>
  repeatDebit({
    currency: '',
    memo: '',
    lines: rows
      .filter(([, debit]) => debit)
      .map(([account, debit]) => ({
        account: account!,
        side: 'D' as const,
        amount: debit!,
      })),
  });
const beforeWords = (posted: string) =>
  `The journal is dated ${posted}. It cannot be turned back before that day.`;
/** The ledger's own refusal at the press, in words. */
const lastWord = (error: unknown): StepRefused => {
  const message = error instanceof Error ? error.message : '';
  const day = /: (\d{4}-\d{2}-\d{2})$/u.exec(message)?.[1];
  if (message === 'ledger.reversalPosted') return refused('already');
  if (message.startsWith('ledger.reversalNamed')) return refused('named');
  if (message.startsWith('ledger.closedBooks'))
    return refused('closed', day && closedWords(day));
  if (message.startsWith('ledger.reversalBeforeEntry'))
    return refused('day', day && beforeWords(day));
  if (message === 'ledger.reversalNotDue') return refused('day');
  if (
    message === 'ledger.previewChanged' ||
    message === 'ledger.staleRevision' ||
    message === 'ledger.reversalUnscheduled'
  )
    return refused('changed');
  if (message === 'ledger.unavailable') return refused('notAllowed');
  const books = booksRefused(error);
  if (books) return refused('refused', books);
  throw error;
};

/** The Post of a journal type. */
export function postOf(view: RequestRuntimeView, entityId: string | null) {
  const post = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => {
    const { documentPosting } = op as {
      readonly documentPosting?: {
        readonly engine?: string;
        readonly header?: { readonly entity?: string };
      };
    };
    return (
      op.lifecycle === 'active' &&
      documentPosting?.engine === JOURNAL_ENGINE &&
      documentPosting.header?.entity === entityId
    );
  });
  return post;
}

export function turnBackEngine(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>;
  readonly receipts: FormReceipts;
}): StepEngine {
  const read = async (
    view: RequestRuntimeView,
    thing: StepThing,
    day: string | null,
  ): Promise<TurnBack | 'withheld' | null> => {
    const found = postOf(view, thing.entityId);
    if (!found || !thing.recordId || !thing.company) return null;
    const { rows } = await withRecordRead(
      options.pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ told: TurnBack | null }>(
          'SELECT platform.ledger_turn_back_review($1,$2,$3,$4,$5::date) AS told',
          [
            view.release.releaseId,
            found.operationId,
            thing.company,
            thing.recordId,
            day,
          ],
        ),
    ).catch((error: unknown) => {
      if ((error as Error).message === 'ledger.unavailable')
        return { rows: ['withheld' as const] };
      throw error;
    });
    const [row] = rows;
    return row === 'withheld' ? row : (row?.told ?? null);
  };
  /** Whether the journal itself names the day it is reversed on. A person who
   * turns one back writes nothing on it. */
  const saysItself = async (
    view: RequestRuntimeView,
    thing: StepThing,
  ): Promise<boolean> => {
    const { roles } = (
      postOf(view, thing.entityId) as unknown as {
        readonly documentPosting: {
          readonly roles: { readonly reverseOn?: string };
        };
      }
    ).documentPosting;
    if (roles.reverseOn === undefined) return false;
    const storage = await storageOf(options.pool, view);
    return withRecordRead(
      options.pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        hasValue(
          client,
          storage,
          thing.entityId!,
          thing.recordId!,
          roles.reverseOn!,
        ),
    );
  };
  /** Its lines are on the review, so it is shown to who reads every journal and
   * every line of one: a person kept to their own is not told a part. */
  const may = async (view: RequestRuntimeView, thing: StepThing) => {
    const found = postOf(view, thing.entityId);
    if (!found || !thing.company) return false;
    const { lines } = (
      found as unknown as {
        readonly documentPosting: {
          readonly lines: { readonly relation: string };
        };
      }
    ).documentPosting;
    const line = (await storageOf(options.pool, view)).relations.find(
      ({ relationId }) => relationId === lines.relation,
    )!.sourceEntityId;
    return (
      (await options.operationGateway.previewTaskEligibility(
        view as never,
        [found.operationId],
        thing.company,
      )) === 'eligible' &&
      (await options.queryGateway.authorizeWholeTypes(
        view as never,
        [thing.entityId!, line].map((entityId) => ({
          entityId,
          queryId: queryOf(entityId),
        })),
        thing.company,
      )) !== null
    );
  };
  /** SAY-ENTRY-1: the journals dated or posted on its day that can still be turned
   * back, itself first. Its day is the one it is dated, and the one it was posted
   * where the words name that. */
  const alike = async (
    view: RequestRuntimeView,
    thing: StepThing,
    means: (day: string) => boolean,
  ) => {
    const own = await read(view, thing, null);
    const found = postOf(view, thing.entityId);
    if (!own || own === 'withheld' || own.state !== 'open' || !found) return [];
    const { documentPosting: binding } = found as unknown as {
      readonly documentPosting: {
        readonly roles: { readonly date: string; readonly memo: string };
        readonly state: { readonly field: string; readonly to: string };
      };
    };
    const storage = new LineStockStorage(await storageOf(options.pool, view));
    const header = storage.entity(thing.entityId!);
    // A draft on the same day cannot be turned back. Filter by the
    // declared terminal posting state before taking the bounded list,
    // even when the owner has given the state field a different name.
    const derived = header.derivedStateFields.find(
      ({ fieldId }) => fieldId === binding.state.field,
    );
    const stateColumn = derived
      ? quoteFulfillmentIdentifier(derived.physicalName)
      : storage.column(header, binding.state.field);
    // Posted that day, whatever day it is dated: the history of the type says it.
    const { days, posted } = await withTrustedRequestRead(
      options.pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { zone } = await companyAccountHorizon(client, thing.company!);
        // BATCH-303: the day it was then, in the zone of that moment.
        const its = calendarOfMoment(
          'd.recorded_at',
          await daySpans(client, thing.company!),
          '$4::text',
          "'00:00'::time",
        );
        const day = `to_char(d.recorded_at AT TIME ZONE ${its.zone}, 'YYYY-MM-DD')`;
        const {
          rows: [itself],
        } = await client.query<{ day: string }>(
          `SELECT ${day} AS day
             FROM platform.trust_business_change_documents d
            WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id, d.action_id) =
                  ($5::uuid, $6::uuid, $1, $3, $2) AND $4::text IS NOT NULL
            ORDER BY d.recorded_at DESC LIMIT 1`,
          [
            thing.entityId,
            found.operationId,
            thing.recordId,
            zone,
            view.tenantId,
            view.environmentId,
          ],
        );
        const named = [own.postedOn, itself?.day].filter(
          (day): day is string => Boolean(day) && means(day!),
        );
        const days = named.length ? [...new Set(named)] : [own.postedOn];
        const { rows } = await client.query<{ id: string }>(
          `SELECT DISTINCT d.record_id AS id FROM platform.trust_business_change_documents d
            WHERE (d.tenant_id, d.environment_id, d.record_type, d.action_id) =
                  ($5::uuid, $6::uuid, $1, $2)
              AND $4::text IS NOT NULL AND ${day} = ANY ($3::text[])
              AND EXISTS (SELECT 1 FROM unnest($3::timestamp[]) AS one(day)
                    WHERE d.recorded_at >= (one.day - interval '1 day') AT TIME ZONE 'UTC'
                      AND d.recorded_at < (one.day + interval '2 days') AT TIME ZONE 'UTC')`,
          [
            thing.entityId,
            found.operationId,
            days,
            zone,
            view.tenantId,
            view.environmentId,
          ],
        );
        return { days, posted: rows };
      },
    );
    const { rows } = await moduleRead(options.pool, view, (client) =>
      client.query<{ id: string; memo: string | null }>(
        `SELECT x.${storage.id(header)}::text AS id, x.${storage.column(header, binding.roles.memo)}::text AS memo
           FROM ${storage.table(header)} x
          WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
            AND x.environment_id = north_star_internal.trusted_environment_id()
            AND x.${storage.company(header)} = $1::uuid AND x.${storage.archived(header)} IS NULL
            AND x.${stateColumn} = $5
            AND (x.${storage.column(header, binding.roles.date)}::date = ANY ($2::date[])
              OR x.${storage.id(header)}::text = ANY ($4::text[]))
          ORDER BY x.${storage.id(header)} = $3::uuid DESC, 1 LIMIT ${String(MOST_ALIKE + 1)}`,
        [
          thing.company,
          days,
          thing.recordId,
          posted.map(({ id }) => id),
          binding.state.to,
        ],
      ),
    );
    // An older or scheduled reversal may still be among these. The
    // review of each entry below remains the final authority.
    if (rows.length > MOST_ALIKE) return 'tooMany' as const;
    const others: StepAlike[] = [];
    for (const { id, memo } of rows) {
      const one = await read(view, { ...thing, recordId: id }, null);
      if (!one || one === 'withheld' || one.state !== 'open') continue;
      const moved = movedBy(one.rows);
      const number = String(one.entryNumber);
      others.push({
        recordId: id,
        says: `${entry(one.entryNumber)} of ${one.postedOn}${memo ? `, “${memo}”` : ''}, ${one.currency} ${moneyText(moved)} (${one.rows.map(([account]) => account).join(', ')})`,
        tells: [
          `=${number}`,
          ...['entry', 'number', 'no', 'no.', '#', 'entry number'].flatMap(
            (word) => [`${word} ${number}`, `${word}${number}`],
          ),
          moved,
          moneyText(moved),
          ...(/\.0+$/u.test(moved)
            ? [moved, moneyText(moved)].map((all) => all.replace(/\.0+$/u, ''))
            : []),
          ...(memo?.trim() ? [memo] : []),
        ],
      });
    }
    return others;
  };
  return Object.freeze({
    kind: 'turnBack',
    may,
    alike,
    /** Only on a journal that stands: not on a draft, nor on one taken back. */
    there: async (view: RequestRuntimeView, thing: StepThing) => {
      const found = await read(view, thing, null);
      return found && found !== 'withheld' && found.state === 'open'
        ? {}
        : null;
    },
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      answers: Readonly<Record<string, string>>,
      { filled }: Parameters<StepEngine['read']>[3],
    ): ReturnType<StepEngine['read']> {
      let { day } = answers;
      // BOOKS-IN-1: a whole list goes back with each journal on its own day, so
      // that every month is as it was. No person types this answer.
      if (filled && answers.onItsOwnDay === 'yes') {
        const stands = await read(view, thing, null);
        // Inside a transaction nothing can be asked after a refusal.
        if (stands === 'withheld') return refused('notAllowed');
        if (stands) day = stands.postedOn;
      }
      const found = await read(view, thing, filled ? (day ?? null) : null);
      if (found === 'withheld') return refused('notAllowed');
      if (!found) return refused('notPosted');
      if (found.state === 'posted' && (await saysItself(view, thing)))
        return { ...settledAs(found), planned: true };
      if (found.state !== 'open') return settledAs(found);
      const { entryNumber, postedOn, today, closedThrough } = found;
      if (!filled || !day)
        return {
          kind: 'ask',
          parts: [],
          starts: { day: today },
          // In words it is taken back as if it never was: in its own month.
          unsaid: { day: postedOn },
          hints: [
            `${entry(entryNumber)} is dated ${postedOn}.${closedThrough ? ` The books are closed through ${closedThrough}.` : ''}`,
          ],
          problem: null,
        };
      if (closedThrough !== null && day <= closedThrough)
        return refused('closed', closedWords(closedThrough, today));
      if (day < postedOn) return refused('day', beforeWords(postedOn));
      if (day > today)
        return refused(
          'day',
          `Today is ${today}. Name that day or an earlier one.`,
        );
      const post = postOf(view, thing.entityId)!;
      const input = {
        recordId: thing.recordId!,
        expectedRevision: found.revision,
        arguments: { reversalDigest: found.digest!, reverseOn: day },
      };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              {
                label: 'Turns back',
                value: `${entry(entryNumber)}, dated ${postedOn}`,
              },
              { label: 'On', value: withWeekday(day) },
            ],
          },
          {
            kind: 'table',
            title: 'What is posted',
            columns: [
              { label: 'Account' },
              { label: `Debit ${found.currency}`, figures: true },
              { label: `Credit ${found.currency}`, figures: true },
              ...ledgerDimensionColumns(view, found.kinds).map((label) => ({
                label,
              })),
            ],
            rows: found.rows,
          },
          {
            kind: 'follows',
            sentences: [
              `It is the exact opposite of ${entry(entryNumber).toLowerCase()}. Both stay in the books, and each names the other.`,
              'It happens once. If it was wrong, write the journal again.',
            ],
          },
        ],
        agreed: input,
        revision: found.revision,
        money: { currency: found.currency, total: movedBy(found.rows) },
        // The journal, the books and its accounts, found under the first lock.
        locks: null,
        run: async ({ requestKey, byAi }) => {
          try {
            const done = await options.operationGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: post.operationId,
                input,
                idempotencyKey: requestKey,
                // The person's one yes covers what `agreed` holds.
                confirmationGrant: options.mediation.issueTurnBackGrant(
                  view as never,
                  post.operationId,
                  input,
                ),
              },
              options.mediation.issueInvocation(
                view as never,
                byAi ? 'AGENT' : 'UI',
                thing.company ?? undefined,
              ),
            );
            if (done.outcome !== 'succeeded') return refused('unavailable');
          } catch (error) {
            return lastWord(error);
          }
          const now = await read(view, thing, null);
          return {
            kind: 'done',
            says: [
              now && now !== 'withheld' && now.state === 'posted'
                ? `${entry(entryNumber)} was turned back on ${day} by journal entry ${String(now.reversalEntryNumber)}.`
                : `${entry(entryNumber)} was turned back on ${day}.`,
            ],
          };
        },
      };
    },
  } satisfies StepEngine);
}
