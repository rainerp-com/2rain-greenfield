/**
 * ADOPT-1, slice 2: the act that brings the papers a company issued before its books
 * began into them. A person reads one list, with what stays out and why, and says yes
 * once. The database keeps that yes (0506) and holds every press to it; the page then
 * goes on by itself, a part at a time, and what is in stays in. It knows no kind of
 * paper by name, and books nothing by itself: `open_item_adopt_groups` does.
 */
import { randomUUID } from 'node:crypto';

import type { Pool, PoolClient } from 'pg';

import { canonicalizeAndHash } from '@north-star/canonical-model';

import { tickTotals } from '../../canonical-model/src/amount-totals.js';
import { currencySentence } from '../../canonical-model/src/currency-words.js';
import { dayText } from '../../canonical-model/src/day-text.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { catalogueActId } from '../../canonical-model/src/step-catalog.js';
import {
  POLICY_DECISION_EVIDENCE_VERSION,
  type EvidenceMetadataInput,
} from '../../platform-runtime/src/trust/contracts.js';
import type { restsAsker } from '../../runtime/src/engine-rests.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { booksAccounts } from './books-told.js';
import { ledgerOwnerType } from './ledger-owner-type.js';
import { uuidV5 } from './linked-step-runner.js';
import {
  apart,
  olderNames,
  olderPaperIndex,
  olderPaperKey,
  olderPapers,
  olderPaperWords,
  olderRights,
  readPapers,
  stillSeen,
  type Direction,
  type OlderAccount,
  type OlderPaper,
  type OlderPapers,
  type OlderRights,
  type Tie,
  type TypedBalance,
} from './older-papers.js';
import { openingBillSentence } from './opening-bill-words.js';
import {
  recordWriterAttempt,
  withRecordRead,
  withRecordWrite,
} from './record-writer-transaction.js';
import type {
  StepDone,
  StepEngine,
  StepPart,
  StepReading,
  StepRefused,
} from './step-engines.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';
import { BusinessWriteFenceError } from './write-fence.js';

const KIND = 'bringOlderPapersIn';
const ACT = catalogueActId(KIND);
const CAPABILITY = 'northstar.ledger:capability.ledger_older_papers';
/** One press works for so long, and then the page goes on by itself. */
const PART_MS = 8_000;
/** So many papers enter in one transaction: nobody else books in that company
 * meanwhile, so it is short. One group is never cut, however large. */
const AT_ONCE = 50;
/** As many as one yes may cover (0506). */
const MOST_AGREED = 10_000;
/** Of those that come in so many are named; the list itself has them all. */
const NAMED = 200;

/** The words of the yes, exactly as the database keeps them. */
interface Agreed {
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly arguments: {
    readonly booksStart: string;
    readonly accounts: readonly Omit<OlderAccount, 'names'>[];
    readonly groups: readonly (readonly {
      readonly entity: string;
      readonly record: string;
      readonly revision: number;
      readonly total: string;
      readonly left: string;
    }[])[];
  };
}
interface Kept {
  readonly yes: string;
  readonly company: string;
  readonly release: string;
  readonly input: Agreed;
  readonly over: boolean;
  /** The groups that are in, counted from 1. */
  readonly in: readonly number[];
  /** The balances somebody typed that stand now. */
  readonly beside: readonly TypedBalance[];
}
interface Pressed {
  readonly invocationId: string;
  readonly policyVersion: string;
  readonly revision: number;
  readonly changes: readonly { readonly fact: string; readonly new: string }[];
}

const papersWord = (n: number) =>
  `${String(n)} ${n === 1 ? 'paper' : 'papers'}`;
const OWED: Readonly<Record<Direction, string>> = {
  receivable: 'What customers owe you',
  payable: 'What you owe suppliers',
};
const without = (amount: string) => amount.replace(/^-/u, '');
/** A debit is owed to the company: on the side of suppliers it is the other way. */
const owed = (direction: Direction, debit: string) =>
  direction === 'receivable'
    ? debit
    : debit.startsWith('-')
      ? without(debit)
      : /[1-9]/u.test(debit)
        ? `-${debit}`
        : debit;
/** A yes that was never asked about these balances: the list asks, read again. */
const typedSince = (typed: readonly TypedBalance[]): StepRefused =>
  refused(
    'changed',
    `Balances were typed since you read this list: ${typed
      .map(
        ({ account, currency, amount }) =>
          `${account}, ${currency} ${moneyText(amount)}`,
      )
      .join(
        '; ',
      )}. One of them may be the same debt as one of these papers, and it would then stand in the books twice. Read the list again: it asks you. What is in the books stays there.`,
  );
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});

/** What keeps one group out, by the database's own name for it; anything else is
 * about the whole press. */
const OF_A_PAPER =
  /^openItemAdopt\.(?:alreadyIn|paper\w+|nameUnavailable|taxInside|usedOutside|useInOtherCurrency|figuresDiffer|nothingOnIt|neverBooked|notIssued|datedInsideTheBooks|kindUnknown)\b/u;
const messageOf = (error: unknown): string => {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 6;
    at = at.cause, depth += 1
  )
    if (/^(?:openItem\w*|ledger|calendar)\.\w+/u.test(at.message.trim()))
      return at.message.trim();
  return '';
};
/** A refusal of the whole press, in words; null: it is a fault. */
function wholeRefusal(error: unknown): StepRefused | null {
  if (error instanceof BusinessWriteFenceError) return refused('changed');
  const message = messageOf(error);
  if (!message) return null;
  if (message === 'ledger.unavailable') return refused('notAllowed');
  if (message.startsWith('openItemAdopt.yesEnded'))
    return refused(
      'changed',
      'Your yes to this list has ended: a day has passed, or the first day, an account or the application is another. Read the list again. What is in the books stays there.',
    );
  if (
    /^ledger\.(?:stale\w+|approval\w+)$/u.test(message) ||
    OF_A_PAPER.test(message)
  )
    return refused('changed');
  return {
    ...refused(
      'refused',
      openingBillSentence(message) ??
        currencySentence(message) ??
        `The books refused it: ${message.split(':')[0]!}. Nothing more was brought in.`,
    ),
    named: message,
  };
}

export function olderPapersEngine(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
  /** Without the login that attests a yes nothing can be booked. */
  readonly approvalPool?: Pool | undefined;
  readonly ask: (
    view: RequestRuntimeView,
    company: string,
  ) => Promise<ReturnType<typeof restsAsker>>;
  /** The monotonic clock one press is held to. */
  readonly now?: () => number;
}): StepEngine {
  const {
    pool,
    queryGateway,
    actorIssuer,
    approvalPool,
    now: clock = () => performance.now(),
  } = options;
  const rightsOf = async (view: RequestRuntimeView, company: string) =>
    olderRights(view, await options.ask(view, company));
  const reading = <T>(
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ) =>
    withRecordRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (await client.query<{ told: T }>(sql, [...values])).rows[0]!.told,
    );
  const keptUnder = (view: RequestRuntimeView, requestKey: string) =>
    reading<Kept | null>(
      view,
      'SELECT platform.open_item_adopt_yes($1,$2) AS told',
      [ACT, requestKey],
    );
  const applies = (kept: Kept, view: RequestRuntimeView, company: string) =>
    !kept.over &&
    kept.company === company &&
    kept.input.recordId === company &&
    kept.release === view.release.releaseId &&
    olderPaperIndex(company, kept.input.arguments.groups.flat()) !== null;
  const tiesNow = (view: RequestRuntimeView, company: string) =>
    reading<readonly Tie[]>(
      view,
      'SELECT platform.open_item_adopt_ties($1,$2,$3) AS told',
      [view.release.releaseId, view.pointer.fence, company],
    );

  /** One press of the database under this act, with its receipt. */
  const pressed = async (
    view: RequestRuntimeView,
    company: string,
    key: string,
    of: unknown,
    write: (client: PoolClient) => Promise<Pressed>,
  ): Promise<Pressed> => {
    const context = trustedContextForRequestRuntimeView(view);
    const { release, pointer } = view;
    const metadata: EvidenceMetadataInput = {
      legalEntityId: { classification: 'INTERNAL', value: company },
      operationId: { classification: 'INTERNAL', value: ACT },
    };
    const { mutationResult } = await new PostgresTrustService(
      pool,
    ).executeIdempotentAcceptedMutation<Pressed>(
      context,
      await actorIssuer.issue(context),
      {
        actionId: ACT,
        idempotencyKey: key,
        inputDigest: canonicalizeAndHash({
          schema: 'northstar.older-papers/v1',
          company,
          of,
        }).contentHash,
        releaseContentHash: release.contentHash,
        releaseId: release.releaseId,
        pointerId: pointer.pointerId,
        fence: pointer.fence,
      },
      async (client) => {
        const done = await write(client);
        return {
          mutationResult: done,
          command: {
            actionId: ACT,
            causationId: null,
            channel: 'UI' as const,
            correlationId: randomUUID(),
            // Minted by the database, which holds the receipt to it at commit.
            invocationId: done.invocationId,
            metadata,
            releaseContentHash: release.contentHash,
            releaseId: release.releaseId,
            policy: {
              decision: 'ALLOW' as const,
              evaluatorVersion: 'northstar.postgres-current-policy/v1',
              policyVersion: done.policyVersion,
              relevantInputs: metadata,
              schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            },
            change: {
              changeDocumentId: randomUUID(),
              recordId: company,
              recordType: ledgerOwnerType(view)!,
              revision: done.revision,
              changes: done.changes.map((change) => ({
                classification: 'INTERNAL' as const,
                fieldId: `northstar.ledger.fact.${change.fact}`,
                oldState: { state: 'ABSENT' as const },
                newState: { state: 'VALUE' as const, value: change.new },
              })),
            },
            event: {
              eventId: randomUUID(),
              eventSchemaVersion: 'northstar.ledger.operation/v1',
              eventType: ACT.replace(':act.', ':event.'),
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${ACT}:${context.principalId}:${key}`,
            },
          },
        };
      },
    );
    return mutationResult;
  };
  const agree = async (
    view: RequestRuntimeView,
    company: string,
    requestKey: string,
    input: Agreed,
  ): Promise<StepRefused | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    const { actor } = await actorIssuer.issue(context);
    const human =
      actor.approvingHumanId ??
      (actor.executionPrincipal.kind === 'HUMAN'
        ? actor.executionPrincipal.principalId
        : null);
    // It stands for a day, so nobody but the person who reads it says it.
    if (human !== context.principalId) return refused('notAllowed');
    const grant = randomUUID();
    const said = JSON.stringify(input);
    const attempt = recordWriterAttempt(pool, context);
    await approvalPool!.query(
      `SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'UI'${attempt ? ',$12,$13' : ''})`,
      [
        grant,
        CAPABILITY,
        context.tenantId,
        context.environmentId,
        context.principalId,
        human,
        view.release.releaseId,
        view.pointer.fence,
        ACT,
        requestKey,
        said,
        ...(attempt ? [attempt.mode, attempt.attemptId] : []),
      ],
    );
    await pressed(
      view,
      company,
      requestKey,
      input,
      async (client) =>
        (
          await client.query<{ done: Pressed }>(
            `SELECT platform.open_item_adopt_agree($1,$2,$3,$4,$5,'UI',$6,$7) AS done`,
            [
              grant,
              view.release.releaseId,
              view.pointer.fence,
              ACT,
              requestKey,
              view.entryPolicyVersion,
              said,
            ],
          )
        ).rows[0]!.done,
    );
    return null;
  };
  const enter = (
    view: RequestRuntimeView,
    company: string,
    requestKey: string,
    yes: string,
    groups: readonly number[],
    finalKey?: string,
  ) => {
    const key = finalKey ?? uuidV5(requestKey, `papers ${groups.join(',')}`);
    return pressed(
      view,
      company,
      key,
      { yes, groups },
      async (client) =>
        (
          await client.query<{ done: Pressed }>(
            `SELECT platform.open_item_adopt_groups($1,$2::integer[],$3,$4,$5,$6,'UI',$7) AS done`,
            [
              yes,
              groups,
              view.release.releaseId,
              view.pointer.fence,
              ACT,
              key,
              view.entryPolicyVersion,
            ],
          )
        ).rows[0]!.done,
    );
  };

  /** The yes is there: group by group, until the time of this press is over. */
  const goOn = async (
    view: RequestRuntimeView,
    company: string,
    requestKey: string,
    kept: Kept,
    { mayRead }: OlderRights,
    from: number,
    out: number,
  ): Promise<StepDone | StepRefused> => {
    const { groups } = kept.input.arguments;
    const began = clock();
    const all = groups.reduce((sum, group) => sum + group.length, 0);
    const there = new Set(kept.in);
    let inside = kept.in.reduce((sum, n) => sum + groups[n - 1]!.length, 0);
    let outside = out;
    const left: string[] = [];
    let unseen = 0;
    const says = () => [
      `${papersWord(inside)} of ${String(all)} ${inside === 1 ? 'is' : 'are'} in the books.`,
    ];
    const stayed = () => [...left, ...(unseen ? [unseenWords(unseen)] : [])];
    const carry = (at: number) => ({ at: String(at), out: String(outside) });
    /** What this press brought in when the tables were last counted. */
    let counted = -1;
    let came = 0;
    const count = async () => {
      if (counted >= 0 && came < Math.max(2 * counted, 2 * AT_ONCE)) return;
      counted = came;
      await withRecordWrite(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query('SELECT platform.open_item_adopt_count($1)', [kept.yes]),
      );
    };
    // Asked again at every press: a right may be gone since the yes, and then a paper
    // of it is a number and no more.
    const seen = await stillSeen(
      pool,
      view,
      company,
      groups.slice(from).flat(),
      mayRead,
    );
    const hidden = (group: number) =>
      groups[group - 1]!.some(
        (paper) => !seen.has(olderPaperKey(company, paper)),
      );
    let told: Promise<ReadonlyMap<string, string>> | null = null;
    const numbers = async (group: number): Promise<string> => {
      told ??= olderPapers(pool, view, company, mayRead).then(
        ({ papers }) =>
          new Map(
            papers.map((paper) => [
              olderPaperKey(company, paper),
              paper.number,
            ]),
          ),
      );
      const known = await told;
      return (
        groups[group - 1]!.flatMap(
          (paper) => known.get(olderPaperKey(company, paper)) || [],
        )
          .sort()
          .join(', ') || papersWord(groups[group - 1]!.length)
      );
    };
    const stay = async (group: number, message: string) => {
      const { length } = groups[group - 1]!;
      if (/^openItemAdopt\.alreadyIn\b/u.test(message)) {
        inside += length;
        return;
      }
      outside += length;
      left.push(
        `${await numbers(group)}: ${
          /^openItemAdopt\.(?:paperChanged|usedOutside|figuresDiffer)\b/u.test(
            message,
          )
            ? 'it changed since you read the list. Read the list again.'
            : olderPaperWords(message, null)
        }`,
      );
    };
    try {
      for (let at = from; at < groups.length;) {
        if (clock() - began >= PART_MS)
          return {
            kind: 'done',
            says: says(),
            left: stayed(),
            carry: carry(at),
          };
        await count();
        const piece: number[] = [];
        let size = 0;
        for (; at < groups.length; at += 1) {
          if (there.has(at + 1)) continue;
          const { length } = groups[at]!;
          if (hidden(at + 1)) {
            unseen += length;
            outside += length;
            continue;
          }
          if (size > 0 && size + length > AT_ONCE) break;
          piece.push(at + 1);
          size += length;
        }
        if (!piece.length) break;
        try {
          await enter(view, company, requestKey, kept.yes, piece);
          inside += size;
          came += size;
        } catch (error) {
          const message = messageOf(error);
          if (!OF_A_PAPER.test(message)) throw error;
          if (piece.length === 1) {
            await stay(piece[0]!, message);
            continue;
          }
          // One of them cannot: the others go, each by itself.
          for (const group of piece)
            try {
              await enter(view, company, requestKey, kept.yes, [group]);
              inside += groups[group - 1]!.length;
              came += groups[group - 1]!.length;
            } catch (again) {
              const why = messageOf(again);
              if (!OF_A_PAPER.test(why)) throw again;
              await stay(group, why);
            }
        }
      }
    } catch (error) {
      if (uncertainFailure(error)) throw error;
      const why = wholeRefusal(error);
      if (!why) throw error;
      // Whatever came before stays, and is told beside why it ends here.
      return inside || outside
        ? {
            kind: 'done',
            says: says(),
            left: stayed(),
            stopped:
              why.sentence ??
              (why.reason === 'notAllowed'
                ? 'You do not have the right to set up the books any more, so nothing more was brought in. Ask whoever gives out access.'
                : 'Something changed since you read the list. Read it again.'),
            more: 'What is not in the books yet stands in the list. Press again to go on with it.',
          }
        : why;
    }
    const ties = await tiesNow(view, company);
    const wrong = apart(ties);
    return {
      kind: 'done',
      says: [
        ...says(),
        ...(wrong.length ? [] : ties.map((tie) => `${same(tie)}.`)),
        ...(outside
          ? [
              `${papersWord(outside)} stayed out. The list names ${outside === 1 ? 'it' : 'them'} with the reason.`,
            ]
          : []),
      ],
      left: stayed(),
      ...(wrong.length && { stopped: differs(wrong) }),
    };
  };

  // A review may outlive this request. Do not keep names of other
  // records in it, or let somebody with a smaller view read it later.
  const rightsInSet = async (view: RequestRuntimeView, company: string) => {
    const rights = approvalPool ? await rightsOf(view, company) : null;
    return rights &&
      rights.mayRead.size === rights.labels.size &&
      [...rights.mayRead.values()].every((own) => !own.length)
      ? { ...rights, who: false }
      : null;
  };
  const reviewedList: NonNullable<StepEngine['reviewedList']> = {
    async may(view, company, types) {
      const rights = await rightsInSet(view, company);
      return !!rights && types.every((type) => rights.mayRead.has(type));
    },
    async read(view, company, answers, requestKey) {
      const rights = await rightsInSet(view, company);
      if (!rights) return refused('notAllowed');
      // Always read afresh. A single press can put the day, accounts and
      // several batches of papers here, each in its own transaction.
      const plan = await readPapers(pool, view, company, rights.mayRead);
      if (plan.problem) return refused('refused', plan.problem);
      if (plan.unseen) return refused('notAllowed');
      const wrong = apart(plan.ties);
      if (wrong.length) return refused('changed', differs(wrong));
      if (!plan.papers.length)
        return {
          kind: 'nothing',
          says:
            nothingWords(plan.nothing) ||
            'No older paper is waiting to come into the books.',
        };
      if (!Object.keys(answers).length)
        return refused(
          'changed',
          'Another older paper is waiting. Review the set again.',
        );
      const stays = plan.papers.find((one) => one.stays !== null);
      if (stays)
        return refused('refused', `${stays.number} ${stays.stays!}`.trim());
      if (answers.tax !== 'no') return refused('tax');
      if (answers.same !== 'no') return refused('same');
      if (plan.beside.length) return typedSince(plan.beside);
      const { groups, more } = within(plan.groups);
      if (!groups.length || more)
        return refused(
          'refused',
          'There are too many papers for one yes. Bring older papers in separately before entering balances.',
        );
      const input = agreedPapers(company, plan, groups);
      const approvalKey = requestKey
        ? uuidV5(requestKey, 'agreement to the list')
        : undefined;
      const kept = approvalKey ? await keptUnder(view, approvalKey) : null;
      if (kept && !applies(kept, view, company)) return refused('changed');
      const agreed = kept?.input ?? input;
      const inAlready = new Set(kept?.in ?? []);
      const pending = agreed.arguments.groups.flatMap((group, index) =>
        inAlready.has(index + 1) ? [] : [{ number: index + 1, group }],
      );
      if (kept) {
        if (kept.beside.length) return typedSince(kept.beside);
        if (input.arguments.booksStart !== agreed.arguments.booksStart)
          return refused(
            'changed',
            'The first day changed. Review the set again.',
          );
        if (
          paperMark(pending.map((one) => one.group)) !==
          paperMark(input.arguments.groups)
        )
          return refused(
            'changed',
            'The papers or the amounts still open have changed. Review the set again.',
          );
        if (
          !input.arguments.accounts.every((one) =>
            agreed.arguments.accounts.some(
              (before) => paperMark(before) === paperMark(one),
            ),
          )
        )
          return refused(
            'changed',
            'An account changed. Review the set again.',
          );
      }
      // During rehearsal accounts made by the set have temporary IDs.
      // Their actual codes, names and use must be the ones read then.
      const named = new Map<string, { code: string; label: string }>();
      for (const currency of new Set(
        agreed.arguments.accounts.map((one) => one.currency),
      )) {
        const accounts = await booksAccounts(pool)(view, company, currency);
        if (!accounts)
          return refused(
            'refused',
            'The accounts of the papers could not be read.',
          );
        for (const { accountId, code, label } of accounts)
          named.set(accountId, { code, label });
      }
      const accounts = agreed.arguments.accounts.map((one) => ({
        ...one,
        control: named.get(one.control),
        against: named.get(one.against),
      }));
      if (accounts.some((one) => !one.control || !one.against))
        return refused(
          'changed',
          'An account of the papers is missing. Check the accounts again.',
        );
      const digest = paperMark({
        ...agreed,
        arguments: { ...agreed.arguments, accounts },
      });
      const papers = agreed.arguments.groups;
      const review = {
        types: [...rights.labels.keys()],
        checks: [
          {
            digest: paperMark(agreed.arguments.booksStart),
            changed: 'The first day changed.',
          },
          {
            digest: paperMark(
              papers.map((group) =>
                group.map(({ entity, record }) => [entity, record]),
              ),
            ),
            changed: 'The list of older papers changed.',
          },
          {
            digest: paperMark(accounts),
            changed: 'An account or the rate for it changed.',
          },
          {
            digest: paperMark(
              papers.flat().map(({ total, left }) => [total, left]),
            ),
            changed: 'An amount on an older paper changed.',
          },
          { digest: paperMark(papers), changed: 'A paper has been edited.' },
          {
            digest: paperMark(agreed.expectedRevision),
            changed: 'The company has been edited.',
          },
        ],
      };
      const parts = await partsOf(
        pool,
        queryGateway,
        view,
        company,
        plan,
        groups,
        more,
        rights,
      );
      const coming = groups.flat().map((one) => ({
        accountKind: one.direction,
        currency: one.currency,
        amount: debit(one, one.left),
      }));
      if (!requestKey || !approvalKey)
        return { kind: 'review', digest, parts, coming, review };
      return {
        kind: 'review',
        digest,
        review,
        parts,
        coming,
        async run() {
          try {
            // Only the last batch gives the step itself its receipt. Every
            // earlier receipt is distinct and safe to look up on resuming.
            if (!kept)
              return (await agree(view, company, approvalKey, input)) ?? 'more';
            const next: number[] = [];
            let count = 0;
            for (const { number, group } of pending) {
              if (count && count + group.length > AT_ONCE) break;
              next.push(number);
              count += group.length;
            }
            const final = next.length === pending.length;
            await enter(
              view,
              company,
              requestKey,
              kept.yes,
              next,
              final ? requestKey : undefined,
            );
            const apartNow = apart(await tiesNow(view, company));
            if (apartNow.length) return refused('changed', differs(apartNow));
            return final ? 'done' : 'more';
          } catch (error) {
            if (uncertainFailure(error)) throw error;
            const why = wholeRefusal(error);
            if (!why) throw error;
            return why;
          }
        },
      };
    },
  };
  return Object.freeze({
    kind: KIND,
    reviewedList,
    may: async (view, { company }) =>
      approvalPool !== undefined &&
      company !== null &&
      (await rightsOf(view, company)) !== null,
    soFar: ({ out = '' }) =>
      /^[1-9]\d{0,5}$/u.test(out)
        ? [`${papersWord(Number(out))} stayed out so far.`]
        : [],
    async read(view, { company }, answers, { filled, requestKey }) {
      const rights =
        company && approvalPool ? await rightsOf(view, company) : null;
      if (!company || !rights) return refused('notAllowed');
      // This very form was agreed to: what was read then is what is gone on with,
      // whoever changed the list since. The database holds each group to it.
      const kept = requestKey ? await keptUnder(view, requestKey) : null;
      // Nothing is asked of it any more, whatever stands beside the papers by now.
      if (kept && !filled)
        return {
          kind: 'ask',
          parts: [],
          starts: {},
          problem: null,
          closed: { same: '' },
        };
      if (kept) {
        if (!applies(kept, view, company))
          return refused(
            'changed',
            'Your yes to this list has ended. Read the list again. What is in the books stays there.',
          );
        const late = kept.beside.filter((one) => one.late);
        if (late.length) return typedSince(late);
        return reviewOf(kept.input, agreedAlready(kept), async (yes) => {
          const at = counting(yes.carry?.at);
          return !yes.stillAgreed(kept.input) ||
            at > kept.input.arguments.groups.length
            ? refused('changed')
            : goOn(
                view,
                company,
                requestKey!,
                kept,
                rights,
                at,
                counting(yes.carry?.out),
              );
        });
      }
      const plan = await olderPapers(pool, view, company, rights.mayRead);
      if (plan.problem) return { kind: 'nothing', says: plan.problem };
      const wrong = apart(plan.ties);
      if (wrong.length) return { kind: 'nothing', says: differs(wrong) };
      if (!plan.papers.length)
        return {
          kind: 'nothing',
          says:
            [unseenWords(plan.unseen), nothingWords(plan.nothing)]
              .filter(Boolean)
              .join(' ') ||
            'No paper from before the books is waiting. Every one that has something open is in them.',
        };
      const { groups, more } = within(plan.groups);
      const parts = await partsOf(
        pool,
        queryGateway,
        view,
        company,
        plan,
        groups,
        more,
        rights,
      );
      if (!groups.length) return { ...refused('none'), parts };
      const asking = {
        kind: 'ask' as const,
        parts,
        starts: {},
        problem: null,
        ...(!plan.beside.length && { closed: { same: '' } }),
      };
      if (!filled) return asking;
      if (answers.tax === 'yes') return refused('tax');
      if (plan.beside.length && answers.same !== 'no')
        return answers.same === 'yes' ? refused('same') : asking;
      const input = agreedPapers(company, plan, groups);
      return reviewOf(input, parts, async (yes) => {
        if (!yes.stillAgreed(input) || yes.carry) return refused('changed');
        try {
          const not = await agree(view, company, yes.requestKey, input);
          if (not) return not;
        } catch (error) {
          if (uncertainFailure(error)) throw error;
          const why = wholeRefusal(error);
          if (!why) throw error;
          return why;
        }
        const now = await keptUnder(view, yes.requestKey);
        if (!now || !applies(now, view, company)) return refused('changed');
        // Those this list did not name: typed while it was read.
        const late = now.beside.filter(
          ({ entry }) => !plan.beside.some((one) => one.entry === entry),
        );
        if (late.length) return typedSince(late);
        return goOn(view, company, yes.requestKey, now, rights, 0, 0);
      });
    },
  } satisfies StepEngine);
}

/** Read again by whoever gave this yes and came back to the same form. */
const paperMark = (of: unknown) => canonicalizeAndHash({ of }).contentHash;
const agreedPapers = (
  company: string,
  plan: OlderPapers,
  groups: OlderPapers['groups'],
): Agreed => ({
  recordId: company,
  expectedRevision: plan.revision,
  arguments: {
    booksStart: plan.start!,
    accounts: accountsOf(plan, groups).map(
      ({ direction, currency, control, against, rate, home }) => ({
        direction,
        currency,
        control,
        against,
        rate,
        home,
      }),
    ),
    groups: groups.map((group) =>
      group.map(({ entity, record, revision, total, left }) => ({
        entity,
        record,
        revision,
        total,
        left,
      })),
    ),
  },
});
const agreedAlready = (kept: Kept): readonly StepPart[] => {
  const { groups } = kept.input.arguments;
  const all = groups.reduce((sum, group) => sum + group.length, 0);
  const inside = kept.in.reduce((sum, n) => sum + groups[n - 1]!.length, 0);
  return [
    {
      kind: 'follows',
      sentences: [
        `You said yes to this list of ${papersWord(all)} already, and ${String(inside)} of them ${inside === 1 ? 'is' : 'are'} in the books. This goes on with the others, exactly as you read them.`,
      ],
    },
  ];
};
const counting = (value: string | undefined): number =>
  /^\d{1,6}$/u.test(value ?? '') ? Number(value) : 0;
const reviewOf = (
  agreed: Agreed,
  parts: readonly StepPart[],
  run: StepReading['run'],
): StepReading => ({
  kind: 'review',
  parts,
  yes: 'Bring them into the books',
  agreed,
  locks: null,
  run,
});
/** As many groups as one yes may cover; the rest comes with the next press. */
function within(groups: OlderPapers['groups']): {
  readonly groups: OlderPapers['groups'];
  readonly more: number;
} {
  let sum = 0;
  const end = groups.findIndex((group) => (sum += group.length) > MOST_AGREED);
  return end < 0
    ? { groups, more: 0 }
    : {
        groups: groups.slice(0, end),
        more: groups.slice(end).reduce((all, one) => all + one.length, 0),
      };
}
const amount = (currency: string, value: string) =>
  `${currency} ${moneyText(value)}`;
const same = ({ direction, currency, papers }: Tie) =>
  `${OWED[direction]} is ${amount(currency, owed(direction, papers))} on the papers in the books, and the account holds the same`;
const differs = (ties: readonly Tie[]) =>
  `${ties
    .map(
      ({ direction, currency, papers, account }) =>
        `${OWED[direction]} is ${amount(currency, owed(direction, papers))} on the papers that are in the books, but ${amount(currency, owed(direction, account))} on the account.`,
    )
    .join(
      ' ',
    )} Find out why first: until both say the same, no older paper comes in.`;
const unseenWords = (unseen: number) =>
  unseen
    ? `${String(unseen)} more that you may not see; ask whoever may see ${unseen === 1 ? 'it' : 'them'}.`
    : '';
const nothingWords = (nothing: number) =>
  nothing
    ? `${papersWord(nothing)} of 0.00 or with everything paid ${nothing === 1 ? 'is' : 'are'} not in this list: ${nothing === 1 ? 'it comes' : 'they come'} to nothing in the books.`
    : '';

/** What a paper puts on the account of its side, a debit above nothing. */
const debit = ({ direction, side }: OlderPaper, value: string): string =>
  (side === 'debit') === (direction === 'receivable') ? value : `-${value}`;
const sums = (papers: readonly OlderPaper[], of: 'total' | 'left') =>
  new Map(
    [
      ...Map.groupBy(
        papers,
        ({ direction, currency }) => `${direction} ${currency}`,
      ),
    ].map(([key, own]) => [
      key,
      tickTotals(
        own.map((one) => ({
          unit: one.currency,
          value: debit(one, one[of]),
          money: true,
        })),
      )[0]!.value,
    ]),
  );
const plus = (one: string, other: string) =>
  tickTotals([
    { unit: null, value: one, money: true },
    { unit: null, value: other, money: true },
  ])[0]!.value;

/** The accounts that these papers stand on. */
const accountsOf = (
  { accounts }: OlderPapers,
  groups: OlderPapers['groups'],
): readonly OlderAccount[] =>
  accounts.filter((one) =>
    groups.some((group) =>
      group.some(
        ({ direction, currency }) =>
          direction === one.direction && currency === one.currency,
      ),
    ),
  );

/** Whether some of these types spread their income over months. */
const spreads = (view: RequestRuntimeView, entities: ReadonlySet<string>) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).some(
    (op) =>
      'openItem' in op &&
      isOpenItemIssue(op.openItem) &&
      entities.has(op.openItem.item.entityId) &&
      op.openItem.item.posting?.counterRole.recognition !== undefined,
  );

/** Everything a person reads before the yes. */
async function partsOf(
  pool: Pool,
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  company: string,
  plan: OlderPapers,
  groups: OlderPapers['groups'],
  more: number,
  { who, labels }: OlderRights,
): Promise<readonly StepPart[]> {
  const coming = groups
    .flat()
    .sort(
      (a, b) =>
        (a.day ?? '').localeCompare(b.day ?? '') ||
        a.number.localeCompare(b.number) ||
        (a.record < b.record ? -1 : 1),
    );
  const accounts = accountsOf(plan, groups);
  const staying = plan.papers.filter(({ stays }) => stays !== null);
  const shown = coming.slice(0, NAMED);
  const names = who
    ? await olderNames(pool, gateway, view, company, [...shown, ...staying])
    : null;
  const eve = dayText(plan.eve!);
  const enters = sums(coming, 'left');
  const outside = sums(staying, 'left');
  const table = (
    title: string,
    papers: readonly OlderPaper[],
    why: boolean,
  ): StepPart => ({
    kind: 'table',
    title,
    columns: [
      { label: 'Paper' },
      { label: 'Kind' },
      ...(names ? [{ label: 'Who' }] : []),
      { label: 'Dated' },
      { label: 'Total', figures: true },
      { label: 'Left', figures: true },
      ...(why ? [{ label: 'Why it stays out' }] : []),
    ],
    rows: papers.map((one) => [
      {
        entityId: one.entity,
        recordId: one.record,
        label: one.number || 'without a number',
      },
      labels.get(one.entity) ?? '',
      ...(names ? [names.get(olderPaperKey(company, one)) ?? ''] : []),
      one.day ? dayText(one.day) : '',
      amount(one.currency, one.total),
      amount(one.currency, one.left),
      ...(why ? [one.stays!] : []),
    ]),
  });
  return [
    ...(coming.length
      ? [
          {
            kind: 'totals' as const,
            rows: [...enters].map(([key, value]) => {
              const [direction, currency] = key.split(' ') as [
                Direction,
                string,
              ];
              return {
                label: `${OWED[direction]}, on the ${papersWord(coming.filter((one) => one.direction === direction && one.currency === currency).length)} that come in`,
                amount: owed(direction, value),
                currency,
              };
            }),
          },
          {
            kind: 'table' as const,
            title: 'The papers and the account',
            columns: [
              { label: '' },
              { label: 'In the books now', figures: true as const },
              { label: 'On the account now', figures: true as const },
              { label: 'Both, once these are in', figures: true as const },
              { label: 'Staying out', figures: true as const },
            ],
            rows: accounts.map(({ direction, currency }) => {
              const tie = plan.ties.find(
                (one) =>
                  one.direction === direction && one.currency === currency,
              );
              const key = `${direction} ${currency}`;
              const told = (value: string) =>
                amount(currency, owed(direction, value));
              return [
                `${OWED[direction]}, ${currency}`,
                told(tie?.papers ?? '0'),
                told(tie?.account ?? '0'),
                told(plus(tie?.papers ?? '0', enters.get(key) ?? '0')),
                told(outside.get(key) ?? '0'),
              ];
            }),
          },
        ]
      : []),
    ...(plan.beside.length
      ? [
          {
            kind: 'table' as const,
            title: 'Balances that were typed',
            columns: [
              { label: 'Account' },
              { label: 'Owed to you', figures: true as const },
              { label: 'Owed by you', figures: true as const },
            ],
            rows: plan.beside.map(
              ({ account, currency, amount: value, owes }) => [
                account,
                owes ? '' : amount(currency, value),
                owes ? amount(currency, value) : '',
              ],
            ),
          },
        ]
      : []),
    ...(coming.length
      ? [
          table(
            coming.length > NAMED
              ? `Coming into the books: ${papersWord(coming.length)}, of which these are the first ${String(NAMED)}. The list has them all`
              : `Coming into the books: ${papersWord(coming.length)}`,
            shown,
            false,
          ),
        ]
      : []),
    ...(staying.length
      ? [table(`Staying out: ${papersWord(staying.length)}`, staying, true)]
      : []),
    {
      kind: 'follows',
      sentences: [
        ...(coming.length
          ? [
              `Each paper goes into the books on ${eve}, the day before they begin, with its whole total, and older payments and credits with theirs. No income, cost or tax is counted again.`,
              ...accounts.map(
                ({
                  direction,
                  currency,
                  control,
                  against,
                  names: of,
                  rate,
                  home,
                }) =>
                  `${OWED[direction]} in ${currency} goes on ${of[control]!}, against ${of[against]!}.${rate === null ? '' : ` One ${currency} counts as ${rate} ${home}, the rate of that day.`}`,
              ),
              'A tax that somebody typed as an ordinary line is not seen by the program. Look for it before you say yes; how it is treated is for your accountant.',
              ...(spreads(view, new Set(coming.map(({ entity }) => entity)))
                ? [
                    'Income that is spread over months comes in whole as what is owed. The months still to come are part of the balances you type, not of this.',
                  ]
                : []),
              'As long as one of them stands, the first day of the books stays where it is. A paper goes out again by making it void; its exact opposite is then booked on the same day.',
              'With many papers it takes a while. After your yes the page goes on by itself, a part at a time; what is in stays in. Your yes ends after a day, and it sleeps while you do not have one of the rights it takes.',
            ]
          : []),
        ...(more
          ? [
              `${papersWord(more)} more can come in. One yes covers ${String(MOST_AGREED)}: press again afterwards.`,
            ]
          : []),
        ...[unseenWords(plan.unseen), nothingWords(plan.nothing)].filter(
          Boolean,
        ),
      ],
    },
  ];
}
