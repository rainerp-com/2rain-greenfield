/**
 * BOOKS-GAPS-1: a posted journal turned back, behind the catalogue. The person
 * names the day; the exact opposite is read before the yes and posted once,
 * through the journal's own Post and its rights (0402). What a paper posted is no
 * journal of this kind: it is undone on the paper, and the posted lines say so
 * (`undone_at` in books-sources.ts).
 */
import type { Pool } from 'pg';

import { JOURNAL_ENGINE } from '../../canonical-model/src/monthly-books.js';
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
import { ledgerDimensionColumns } from './ledger-capability-executor.js';
import { queryOf } from './line-stock-position-read.js';
import { withRecordRead } from './record-writer-transaction.js';
import { hasValue } from './row-matches.js';
import type {
  FormReceipts,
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
const closedWords = (through: string) =>
  `The books are closed through ${through}. Name a later day, or ask who may to open that month again.`;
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
  return Object.freeze({
    kind: 'turnBack',
    may,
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
          hints: [
            `${entry(entryNumber)} is dated ${postedOn}.${closedThrough ? ` The books are closed through ${closedThrough}.` : ''}`,
          ],
          problem: null,
        };
      if (closedThrough !== null && day <= closedThrough)
        return refused('closed', closedWords(closedThrough));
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
              { label: 'On', value: day },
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
        // The journal, the books and its accounts, found under the first lock.
        locks: null,
        run: async ({ requestKey }) => {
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
                'UI',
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
