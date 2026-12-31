/**
 * BANK-MATCH-1: the engine half of what a person does with a line of a statement: ties
 * it to what is open in the books, and undoes that. The ledger alone holds what may be
 * tied (`bank_match_lookup` reads, `bank_apply_match` writes); this half shows what is
 * open, adds up what was ticked, says what becomes of the rest, and gives the ledger the
 * person's yes. It knows no bank, no card and no page.
 */
import { tickedIn } from '../../canonical-model/src/ask-list.js';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { worthWords } from '../../canonical-model/src/currency-words.js';
import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { BANK_FITS } from '../../canonical-model/src/standing-open-sources.js';
import type {
  Answer,
  Found,
  Unsure,
} from '../../canonical-model/src/find-parts.js';
import { waitsFor, waitsWords } from '../../canonical-model/src/match-rule.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  TickFiguresChanged,
  TickRowsLeft,
} from '../../runtime/src/tick-engine.js';
import { booksRefused } from './books-refused.js';
import { storageOf } from './charge-so-far.js';
import { planJournalEntries } from './entry-plan.js';
import { counterpartyLockText } from './issue-locks.js';
import { LineStockStorage } from './line-stock-guard.js';
import {
  answersFor,
  type AskedOnce,
  entryKey,
  nameFieldOf,
  paperKey,
  payingShapes,
  ruleOf,
  type Answered,
  type AskedLine,
  mirrorKey,
  type OpenPaper,
  type OwnSide,
  type PayingShape,
  type SaidOfAccount,
} from './match-papers.js';
import { intercompanyRefusal } from './intercompany-review.js';
import { ownMoneyMatch, type MirrorTold } from './match-own-money.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import type { PlannedFacts } from '../../operations-agent/src/run-rights.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { cashChoices, holdOpenRows } from './settle-rows.js';
import { lockStepRecords } from './step-locks.js';
import {
  requireWorthRead,
  WorthChanged,
  wordsAtHome,
  worthOn,
} from './worth-before-yes.js';
import type {
  FormReceipts,
  StepAsking,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

type Gateway = Pick<
  SemanticOperationGateway,
  | 'invoke'
  | 'previewTaskEligibility'
  | 'previewTickEligibility'
  | 'prepareIssueConfirmation'
  | 'reviewUse'
>;
type Held = Parameters<Gateway['invoke']>[0];
type Channel = 'UI' | 'AGENT';
interface Operation {
  readonly operationId: string;
  readonly readBackQueryId: string;
}
interface Line {
  readonly refused?: string;
  readonly day: string;
  readonly words: string;
  readonly amount: string;
  readonly left: string;
  readonly currency: string;
  readonly minorUnit: number;
  readonly account: string;
  readonly finished: boolean;
  /** The largest difference the company allows, in minor units; -1: what it says
   * is an amount this currency does not have. */
  readonly most: string;
  /** False by the tick of who prepares the month: it books nothing. */
  readonly mayDiffer: boolean;
  readonly differenceAccount: string | null;
  readonly open: number;
  readonly cash: boolean;
  readonly accountId: string;
  readonly rule: SaidOfAccount;
  readonly others: AskedLine['others'];
  readonly before: AskedLine['before'];
  readonly code: string;
  readonly label: string;
  readonly own: NonNullable<AskedLine['own']>;
  readonly accounts: readonly string[];
  readonly mirrors: readonly OwnSide[];
  readonly mirrorsOpen: number;
  /** It is matched, and the other line of the same transfer with it. */
  readonly together?: boolean;
  readonly entries: readonly (AskedLine['entries'][number] & {
    readonly number: number;
    readonly of: string;
  })[];
}
interface Made {
  readonly refused?: string;
  readonly undone: boolean;
  readonly finished: boolean;
  readonly currency: string;
  readonly minorUnit: number;
  readonly difference: string;
  readonly posted: boolean;
  /** It is one side of own money: what the other side is, which goes with it. */
  readonly mirror?: MirrorTold;
  /** The payments that were made with it, which its undo takes back. */
  readonly payments: readonly {
    readonly entityId: string;
    readonly recordId: string;
  }[];
  readonly parts: readonly {
    readonly day: string;
    readonly words: string;
    readonly entry: number;
    readonly amount: string;
    readonly isDifference: boolean;
  }[];
}

/** Whole minor units as people read them: 1,234.50. */
const shown = (minor: string | bigint, places: number): string => {
  const units = BigInt(minor);
  const digits = (units < 0n ? -units : units)
    .toString()
    .padStart(places + 1, '0');
  const whole = digits
    .slice(0, digits.length - places)
    .replaceAll(/\B(?=(?:\d{3})+$)/gu, ',');
  return `${units < 0n ? '-' : ''}${whole}${places ? `.${digits.slice(-places)}` : ''}`;
};
/** Its stored column, or that of its state or figures the engines keep. */
const columnOf = (
  entity: StorageTargetPayloadV1['entities'][number],
  fieldId: string,
) =>
  `"${
    entity.derivedStateFields?.find((one) => one.fieldId === fieldId)
      ?.physicalName ??
    entity.columns.find((one) => one.canonicalFieldId === fieldId)!.physicalName
  }"`;
/** A stored amount as an exact decimal with its sign, as a list takes it. */
const decimalOf = (minor: string, places: number): string =>
  shown(minor, places).replaceAll(',', '');
const size = (units: bigint) => (units < 0n ? -units : units);
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});

/** What the ledger refuses by name, in a sentence. */
function sentenceOf(code: string, detail = ''): StepRefused {
  switch (code) {
    case 'bank.lineTaken':
    case 'bank.lineUnavailable':
    case 'bank.entryAlreadyMatched':
    case 'bank.matchUndone':
    case 'bank.reconciliationChanged':
    case 'ledger.staleRevision':
      return refused('changed');
    case 'ledger.unavailable':
      return refused('notAllowed');
    case 'ledger.previewChanged':
      return refused('changed');
    case 'ledger.intercompanyNotDesignated':
    case 'ledger.intercompanyTaxAccount':
    case 'ledger.intercompanyAccountUnknown':
      return refused(
        'refused',
        `${intercompanyRefusal(code)} Nothing was matched.`,
      );
    case 'bank.entryLeft': {
      const [number, left, chosen] = detail.split(' ');
      return refused(
        'refused',
        `Entry ${number ?? ''} has ${left ?? ''} left, you chose ${chosen ?? ''}. Nothing was matched.`,
      );
    }
    case 'bank.entryReversed':
    case 'bank.depositVoided':
      return refused(
        'refused',
        'One of the entries was taken back, so it matches nothing. Nothing was matched.',
      );
    case 'bank.reconciliationLocked':
      return refused(
        'refused',
        'This statement is finished. Reopen it first. Nothing was changed.',
      );
    case 'bank.differenceNeedsRight':
      return refused(
        'refused',
        'A difference is written into the books, and your role does not do that. Ask your bookkeeper. Nothing was matched.',
      );
    case 'bank.differenceAccount':
      return refused(
        'refused',
        `Account ${detail} is not in use, or is no account for income or costs. Say another one in Customize. Nothing was matched.`,
      );
    case 'bank.asksAPerson':
      return refused(
        'refused',
        'Your company asks a person for this one. Nothing was matched.',
      );
    case 'bank.notYourMatch':
      return refused(
        'refused',
        'Somebody else made this match, or something of it is in the books. Your role takes back only its own.',
      );
    default: {
      const books = booksRefused(
        new Error(detail ? `${code}: ${detail}` : code),
      );
      return refused('refused', books ?? undefined);
    }
  }
}
const REFUSAL = /^((?:ledger|bank)\.[A-Za-z]+)(?:: (.*))?$/u;
function refusalOf(error: unknown): StepRefused | null {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 5;
    at = at.cause, depth += 1
  ) {
    const [, code, detail] = REFUSAL.exec(at.message.trim()) ?? [];
    if (code) return sentenceOf(code, detail);
  }
  return null;
}
/** What the engines of the payment refuse, in the words of this act. */
function paymentRefused(error: unknown): StepRefused | null {
  if (error instanceof WorthChanged) return refused('changed', error.sentence);
  if (error instanceof TickRowsLeft || error instanceof TickFiguresChanged)
    return refused('changed');
  if ((error as { readonly code?: unknown }).code === MOVE_APPROVAL_REQUIRED)
    return refused(
      'refused',
      'A payment of this amount needs somebody’s yes first. Make it on its own page, then match it. Nothing was booked.',
    );
  if (error instanceof SemanticOperationPolicyDeniedError)
    return refused(
      'refused',
      'You do not have the right to make or take back such a payment. Nothing was booked.',
    );
  const message = error instanceof Error ? error.message : '';
  if (message.startsWith('ledger.closedBooks'))
    return refused(
      'refused',
      `The books are closed through ${message.split(': ')[1] ?? 'a later day'}. Nothing was booked.`,
    );
  if (
    /^openItem\.(?:targetNotOpen|exceedsBalance|recordChanged|sourceNotOpen|alreadyUnapplied|notApplied)/u.test(
      message,
    )
  )
    return refused('changed');
  // Something stands on the payment by now, and its own engine says which.
  if (/^openItem\./u.test(message))
    return refused('refused', booksWords(error));
  return refusalOf(error);
}
const booksWords = (error: unknown) =>
  booksRefused(error) ??
  'Something else happened with the payment since. Look at it first. Nothing was changed.';

/** So many parts of an answer are kept beside a match: as many papers as one payment is used
 * on. The books take no longer proof than they can keep (0428). */
const PARTS_KEPT = 100;
type ProofOfMatch = Readonly<{
  line: Pick<Line, 'day' | 'words'> & {
    readonly amount: Line['left'];
  };
  sure: Found['sure'];
  asked?: Unsure;
  looked: {
    readonly entries: number;
    readonly papers: number;
    readonly all: boolean;
  };
  answers: readonly {
    readonly count: number;
    readonly sum: number;
    readonly difference: Answer['difference'];
    readonly parts?: readonly Pick<
      Answer['parts'][number],
      'id' | 'amount' | 'namedBy' | 'apart'
    >[];
  }[];
  rule: Line['rule'];
  release: string;
}>;
/** What is kept of the reading beside the match: the best answer with its parts, and of each
 * other one only how many they are and what they come to. */
export const proofOf = (
  line: Pick<Line, 'day' | 'words' | 'left' | 'rule'> & {
    readonly entries: readonly unknown[];
  },
  {
    found,
    notAll,
    papers,
  }: Pick<Answered, 'found' | 'notAll'> & {
    readonly papers: readonly unknown[];
  },
  release: string,
): ProofOfMatch => ({
  line: { day: line.day, words: line.words, amount: line.left },
  sure: found.sure,
  ...(found.unsure && { asked: found.unsure }),
  looked: {
    entries: line.entries.length,
    papers: papers.length,
    all: !notAll,
  },
  answers: found.answers.map(({ parts, difference }, at) => ({
    count: parts.length,
    sum: parts.reduce((all, { amount }) => all + amount, 0),
    difference,
    ...(at === 0 && {
      parts: parts
        .slice(0, PARTS_KEPT)
        .map(({ id, amount, namedBy, apart }) => ({
          id,
          amount,
          namedBy,
          apart,
        })),
    }),
  })),
  rule: line.rule,
  release,
});

/** Null: the line is matched. Else, in a sentence, why it waits for a person. */
export type MatchItself = (
  view: RequestRuntimeView,
  company: string,
  lineId: string,
  requestKey: string,
  run: MatchingRun,
) => Promise<string | null>;
/** The open run of the AI it is done in. It belongs to the person of the view, whose rights
 * hold; the database asks for both. */
export interface MatchingRun {
  readonly runId: string;
  /** What the company's limits on its AI say to it, with all the run did before, as its
   * worker asks before every deed. Null: it may; else why not. */
  readonly may: (deed: PlannedFacts) => Promise<string | null>;
}

/**
 * `engines`: the two buttons. `itself`: the same act in a run of the AI, as the person the run
 * belongs to, for what fits exactly, where the company said so. The answer is found again behind the locks and has to be
 * the same one. NOTHING CALLS IT: no kind of work is registered for it, and that waits for the
 * owner.
 */
export function bankMatching(options: {
  readonly pool: Pool;
  readonly operationGateway: Gateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly policy: CurrentPolicyGateway;
  readonly receipts: FormReceipts;
}): { readonly engines: readonly StepEngine[]; readonly itself: MatchItself } {
  const { pool, operationGateway, mediation, queryGateway, policy } = options;

  const operationOf = (view: RequestRuntimeView): Operation | null => {
    const found = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId === 'northstar.ledger:capability.bank_match',
    );
    return found ?? null;
  };
  /** By the person's own right, or by the tick of who prepares the month there. */
  const wayIn = async (
    view: RequestRuntimeView,
    { operationId }: Operation,
    company: string,
  ): Promise<'own' | 'tick' | null> =>
    (await operationGateway.previewTaskEligibility(
      view as Held,
      [operationId],
      company,
    )) === 'eligible'
      ? 'own'
      : (await operationGateway.previewTickEligibility(
            view as Held,
            operationId,
            company,
          )) === 'eligible'
        ? 'tick'
        : null;
  /** What the ledger tells; null for who may not. */
  const toldOn = async <T>(
    client: PoolClient,
    view: RequestRuntimeView,
    company: string,
    args: Readonly<Record<string, unknown>>,
  ): Promise<T | null> =>
    (
      await client.query<{ told: T | null }>(
        'SELECT platform.bank_match_lookup($1,$2,$3,$4) AS told',
        [
          company,
          view.release.releaseId,
          view.pointer.fence,
          JSON.stringify(args),
        ],
      )
    ).rows[0]!.told;
  const told = <T>(
    view: RequestRuntimeView,
    company: string,
    args: Readonly<Record<string, unknown>>,
  ): Promise<T | null> =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) => toldOn<T>(client, view, company, args),
      'read committed',
    );
  /** The version of the company's record that a step of its books names. */
  const revisionOf = async (
    view: RequestRuntimeView,
    { readBackQueryId: queryId }: Operation,
    company: string,
  ): Promise<number | undefined> => {
    const scope = registeredQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const read = await queryGateway.invoke(
      view as Held,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId: company,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      } as never,
    );
    return read.records[0]?.revision;
  };
  /** One operation under the yes of the form; what is refused ends all of it. */
  const invoke = async (
    view: RequestRuntimeView,
    company: string,
    operationId: string,
    input: ImmutableJsonValue,
    idempotencyKey: string,
    {
      confirmed = true,
      ticked = false,
      channel = 'UI',
    }: {
      confirmed?: boolean;
      ticked?: boolean;
      channel?: Channel;
    } = {},
  ): Promise<void> => {
    const own = view as Held;
    const done = await operationGateway.invoke(
      own,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: input as never,
        idempotencyKey,
        confirmationGrant: confirmed
          ? mediation.issueConfirmationGrant(own, operationId, input as never)
          : null,
      },
      ticked
        ? mediation.issueTickPress(own, company)
        : mediation.issueInvocation(own, channel, company),
    );
    if (done.outcome !== 'succeeded')
      throw new SemanticOperationPolicyDeniedError(operationId, own);
  };
  /** What the match itself is, once it is agreed: with a payment or without. */
  const matched = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
    expectedRevision: number,
    args: Readonly<Record<string, unknown>>,
    requestKey: string,
    channel: Channel = 'UI',
  ): Promise<void> => {
    const way = await wayIn(view, operation, company);
    if (way === null)
      throw new SemanticOperationPolicyDeniedError(
        operation.operationId,
        view as Held,
      );
    await invoke(
      view,
      company,
      operation.operationId,
      {
        recordId: company,
        expectedRevision,
        arguments: args,
      } as unknown as ImmutableJsonValue,
      requestKey,
      { ticked: way === 'tick', channel },
    );
  };

  /** Minor units as a document has them. */
  const plain = (units: bigint, places: number) => {
    const digits = units.toString().padStart(places + 1, '0');
    const cents = places ? digits.slice(-places).replace(/0+$/u, '') : '';
    return `${places ? digits.slice(0, -places) : digits}${cents && `.${cents}`}`;
  };
  const ownMoney = ownMoneyMatch({
    pool,
    operationGateway,
    mediation,
    deeds: {
      invoke,
      revisionOf: (view, company) =>
        revisionOf(view, operationOf(view)!, company),
      matched: (view, company, revision, args, key, channel) =>
        matched(
          view,
          operationOf(view)!,
          company,
          revision,
          args,
          key,
          channel,
        ),
      plain,
    },
  });

  const mayPay = async (
    view: RequestRuntimeView,
    company: string,
    operationIds: readonly (string | null)[],
  ): Promise<boolean> => {
    for (const operationId of operationIds)
      if (
        operationId === null ||
        (await operationGateway.previewTaskEligibility(
          view as Held,
          [operationId],
          company,
        )) !== 'eligible'
      )
        return false;
    return true;
  };
  /** What the company allows as a difference on this line: never more than the line itself. */
  const allowedOn = ({ most, left }: Line): bigint => {
    const [said, all] = [BigInt(most), size(BigInt(left))];
    return said < all ? said : all;
  };
  /** What may be booked as a difference by this person's press. */
  const mostOf = (line: Line) =>
    line.mayDiffer && !line.most.startsWith('-')
      ? allowedOn(line).toString()
      : '0';
  const answeredAlone = (
    view: RequestRuntimeView,
    company: string,
    line: Line,
    client?: PoolClient,
    asked?: AskedOnce,
  ) =>
    answersFor(
      {
        pool,
        policy,
        queryGateway,
        mayPay: ({ create, issue, opens }) =>
          mayPay(view, company, [
            create,
            issue,
            ...opens.map(({ apply }) => apply),
          ]),
        mayMove: (side) => ownMoney.mayMove(view, company, side),
      },
      view,
      company,
      { ...line, most: mostOf(line) },
      client,
      asked,
    );
  /** The line an answer names as its other side. */
  const sideOf = (
    { mirrors }: Pick<Answered, 'mirrors'>,
    { parts }: Pick<NonNullable<Answered['found']['answers'][number]>, 'parts'>,
  ): OwnSide | undefined =>
    mirrors.find((one) => parts.some(({ id }) => id === mirrorKey(one)));
  /**
   * What a line may stand for. Own money is sure only where it is so from both sides: the
   * other line is asked too, and has to name this one as its only answer. `other`: that line,
   * whose account may have a rule of its own.
   */
  const answered = async (
    view: RequestRuntimeView,
    company: string,
    lineId: string,
    line: Line,
    client?: PoolClient,
    asked?: AskedOnce,
  ): Promise<Answered & { readonly other?: Line }> => {
    const read = await answeredAlone(view, company, line, client, asked);
    const [best] = read.found.answers;
    const side = best && sideOf(read, best);
    if (!side || read.found.sure === 'ask') return read;
    const args = { lineId: side.lineId };
    const other = client
      ? await toldOn<Line>(client, view, company, args)
      : await told<Line>(view, company, args);
    const seen =
      other && !other.refused && !other.finished
        ? await answeredAlone(view, company, other, client, asked)
        : null;
    return other &&
      seen?.found.sure === 'exact' &&
      seen.found.answers[0]!.parts[0]!.id === mirrorKey({ lineId })
      ? { ...read, other }
      : {
          ...read,
          found: { ...read.found, sure: 'ask', unsure: { why: 'otherSide' } },
        };
  };

  /** What a line is tied to: each with what of it is used, in minor units. */
  interface Chosen {
    readonly entries: readonly {
      readonly entryId: string;
      readonly lineNumber: number;
      readonly amount: bigint;
    }[];
    readonly papers: readonly {
      readonly paper: OpenPaper;
      readonly amount: bigint;
    }[];
    /** The line less all of it. */
    readonly apart: bigint;
  }
  const chosenBy = (
    line: Line,
    papers: readonly OpenPaper[],
    ids: readonly string[],
    partly: boolean,
  ): (Chosen & { readonly sum: bigint; readonly piece: boolean }) | null => {
    const amount = BigInt(line.left);
    const entries = line.entries.filter((one) => ids.includes(entryKey(one)));
    const open = papers.filter((one) => ids.includes(paperKey(one)));
    if (entries.length + open.length !== ids.length) return null;
    const signed = (left: bigint) => (amount < 0n ? -left : left);
    const sum = [
      ...entries.map(({ left }) => BigInt(left)),
      ...open.map(({ left }) => signed(left)),
    ].reduce((all, one) => all + one, 0n);
    const apart = amount - sum;
    // More is open of the one thing than came: a part of it.
    const piece =
      ids.length === 1 &&
      sum > 0n === amount > 0n &&
      size(sum) > size(amount) &&
      // What the company allows as a difference is one, also where this person books none.
      (size(apart) > allowedOn(line) || partly);
    return {
      entries: entries.map(({ entryId, lineNumber, left }) => ({
        entryId,
        lineNumber,
        amount: piece ? amount : BigInt(left),
      })),
      papers: open.map((paper) => ({
        paper,
        amount: piece ? size(amount) : paper.left,
      })),
      sum,
      piece,
      apart: piece ? 0n : apart,
    };
  };

  /** One payment for each party and kind of payment, in one fixed order. */
  const paymentsOf = (
    papers: Chosen['papers'],
    shapes: readonly PayingShape[],
  ) =>
    [
      ...Map.groupBy(
        papers.map((one) => ({
          ...one,
          shape: shapes.find(({ opens }) =>
            opens.some(({ item }) => item.entityId === one.paper.entityId),
          )!,
        })),
        ({ shape, paper }) => `${shape.pays.entityId} ${paper.partyId}`,
      ).entries(),
    ]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([part, own]) => ({
        part,
        own,
        shape: own[0]!.shape,
        party: own[0]!.paper,
        amount: own.reduce((sum, one) => sum + one.amount, 0n),
      }));
  /**
   * The press, all of it or nothing: the locks in the one order of the books, a payment for
   * each party used on its papers, and the match with its difference. `again` finds the
   * answer once more behind the locks and refuses another one.
   */
  const book = (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
    line: Line,
    lineId: string,
    chosen: Chosen,
    shapes: readonly PayingShape[],
    proof: Readonly<Record<string, unknown>>,
    requestKey: string,
    again?: (client: PoolClient) => Promise<void>,
    /** CURRENCY-1: what it says of another currency: the payments at home, what each use gains
     * or loses, the difference at home. `looks`: done and undone, to be read. `agreed`: what was
     * read and said yes to; the press works it out once more and books nothing else. */
    says?:
      { readonly looks: string[] } | { readonly agreed: readonly string[] },
  ): Promise<void> => {
    // What the AI does in a run is told apart from a person's press, in every entry of it.
    const channel: Channel = again ? 'AGENT' : 'UI';
    const context = trustedContextForRequestRuntimeView(view);
    const looks = says && 'looks' in says ? says.looks : null;
    const said = looks ?? [];
    const press = looks ? rehearseConfirmedSteps : commitConfirmedSteps;
    return press(pool, context, requestKey, async () => {
      const target = await storageOf(pool, view);
      const revision = await revisionOf(view, operation, company);
      if (revision === undefined) throw new TickFiguresChanged();
      const payments = paymentsOf(chosen.papers, shapes);
      await withRecordWrite(pool, context, async (client) => {
        for (const partyEntityId of [
          ...new Set(payments.map(({ shape }) => shape.partyEntityId)),
        ].sort()) {
          const own = payments.filter(
            ({ shape }) => shape.partyEntityId === partyEntityId,
          );
          await holdOpenRows(
            client,
            target,
            {
              partyEntityId,
              opens: [...new Set(own.map(({ shape }) => shape))].flatMap(
                ({ opens }) => opens,
              ),
            },
            { tenantId: view.tenantId, environmentId: view.environmentId },
            company,
            own.flatMap((one) => one.own.map(({ paper }) => paper)),
          );
        }
        // The parties and the papers first, as whoever issues or settles takes them: with the
        // company in hand it would wait for them while they wait for the company.
        await client.query(
          'SELECT platform.bank_match_hold($1,$2,$3,$4,NULL)',
          [company, view.release.releaseId, view.pointer.fence, lineId],
        );
        await again?.(client);
      });
      const step = <T>(
        part: string,
        work: (child: RequestRuntimeView) => Promise<T>,
      ) =>
        withConfirmedStepRequest(
          view,
          openedRecordKey(requestKey, `${part} request`),
          work,
        );
      const recordOf = (part: string) =>
        openedRecordKey(requestKey, `${part} record`);
      for (const { part, shape, party, amount } of payments)
        await step(`${part} create`, (child) =>
          invoke(
            child,
            company,
            shape.create,
            {
              recordId: recordOf(part),
              legalEntityId: company,
              values: {
                [nameFieldOf(shape)]:
                  line.words.replaceAll(/\s+/gu, ' ').trim().slice(0, 80) ||
                  `Bank ${line.day}`,
                [shape.pays.currencyFieldId]: line.currency,
                [shape.pays.posting!.documentDateFieldId]: line.day,
                [shape.pays.amountFieldId!]: plain(amount, line.minorUnit),
              },
              relations: { [shape.pays.counterpartyRelationId]: party.partyId },
            },
            openedRecordKey(requestKey, `${part} create`),
            { confirmed: false, channel },
          ),
        );
      // Every lock of every entry, before the first one is written: that of the
      // difference is the row of the books, which each of the others has too.
      const series = payments.map(({ shape }) => shape.pays.number.sequenceId);
      if (payments.length)
        await withRecordWrite(pool, context, (client) =>
          planJournalEntries(client, view.release.releaseId, {
            companyId: company,
            slips: 0,
            items: [],
            series: chosen.apart === 0n ? series : [...series, series[0]!],
          }),
        );
      for (const { part, shape, own } of payments) {
        let revisionNow = await step(`${part} issue`, async (child) => {
          const { review } = await operationGateway.prepareIssueConfirmation(
            child as Held,
            shape.issue,
            recordOf(part),
            company,
            undefined,
            line.accountId,
            // The one yes of this press covers it: no token of its own leaves.
            false,
          );
          if (review.worth) said.push(review.worth);
          await invoke(
            child,
            company,
            shape.issue,
            review.input,
            openedRecordKey(requestKey, `${part} issue`),
            { channel },
          );
          return (
            (review.input as { readonly expectedRevision: number })
              .expectedRevision + 1
          );
        });
        for (const { item, apply } of shape.opens) {
          const used = own.filter(
            ({ paper }) => paper.entityId === item.entityId,
          );
          if (!used.length) continue;
          const expectedRevision = revisionNow;
          revisionNow += 1;
          await step(`${part} use ${item.entityId}`, async (child) => {
            const input = {
              recordId: recordOf(part),
              expectedRevision,
              arguments: {
                lines: used.map(({ paper, amount }) => ({
                  applicationId: openedRecordKey(
                    requestKey,
                    `used ${paper.recordId}`,
                  ),
                  target: paper.recordId,
                  amount: plain(amount, line.minorUnit),
                })),
              },
            };
            const words =
              says &&
              (await operationGateway.reviewUse(
                child as Held,
                apply,
                input,
                company,
              ));
            if (words) said.push(words);
            await invoke(
              child,
              company,
              apply,
              input,
              openedRecordKey(requestKey, `${part} use ${item.entityId}`),
              { channel },
            );
          });
        }
      }
      const sign = line.left.startsWith('-') ? -1n : 1n;
      await step('match', (child) =>
        matched(
          child,
          operation,
          company,
          revision,
          {
            act: 'match',
            proof,
            parts: [
              ...chosen.entries.map((one) => ({
                lineId,
                entryId: one.entryId,
                lineNumber: one.lineNumber,
                amount: Number(one.amount),
              })),
              ...payments.map(({ part, amount }) => ({
                lineId,
                made: recordOf(part),
                amount: Number(sign * amount),
              })),
            ],
          },
          requestKey,
          channel,
        ),
      );
      if (says && chosen.apart !== 0n)
        said.push(
          ...(await withRecordWrite(pool, context, (client) =>
            differenceAtHome(client, operation, company, line, chosen.apart),
          )),
        );
      // Behind the locks: from the entries on nobody types a rate for this company.
      if (says && 'agreed' in says) requireWorthRead(says.agreed, said);
    });
  };
  /** CURRENCY-1: what a small difference is worth at home; nothing in the money of the books. */
  const differenceAtHome = async (
    client: PoolClient,
    { operationId }: Operation,
    company: string,
    { currency, day, minorUnit }: Line,
    apart: bigint,
  ): Promise<readonly string[]> =>
    wordsAtHome(
      currency,
      await worthOn(client, {
        company,
        currency,
        day,
        amount: plain(size(apart), minorUnit),
        operationId,
      }),
    );
  /** CURRENCY-1: whether a line is in another currency than the books: then its code stands
   * beside every figure. One without a rate is one too. */
  const isAbroad = async (
    view: RequestRuntimeView,
    { operationId }: Operation,
    company: string,
    { currency, day, left, minorUnit }: Line,
  ): Promise<boolean> => {
    const amount = plain(size(BigInt(left)), minorUnit);
    try {
      return (
        (await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            worthOn(client, { company, currency, day, amount, operationId }),
        )) !== null
      );
    } catch (error) {
      const why = refusalOf(error);
      if (!why) throw error;
      return why.reason !== 'notAllowed';
    }
  };
  const DONE = {
    kind: 'done',
    says: ['The line is matched.'],
  } as const satisfies StepDone;

  /** What an answer stands for, in the words of the form and of the list. */
  const wordsOf = (line: Line, whose: Answered['whose']) => {
    const paperWords = ({ party, number }: OpenPaper) =>
      `${[party, number].filter(Boolean).join(', ')}, not paid yet`;
    return {
      entryWords: (one: Line['entries'][number]) => {
        const paper = whose.get(entryKey(one));
        return `Entry ${String(one.number)}, ${paper ? [paper.party, paper.number].filter(Boolean).join(', ') : one.of.replaceAll('_', ' ')}`;
      },
      sideWords: ({ code, label, company: other }: OwnSide) =>
        `${line.left.startsWith('-') ? 'To' : 'From'} your account ${code} ${label}${other ? ` in ${other.name}` : ''}`,
      paperWords,
    };
  };
  /** So many of an answer are named in a cell; the others are counted. */
  const NAMED = 3;
  /** How long one page of the list may be worked out; what is left says so. */
  const PAGE_MS = 3_000;
  /** What fits each line of a page, as the form would say it. */
  const tells: NonNullable<StepEngine['tells']> = async (
    view,
    company,
    rowIds,
  ) => {
    const found = new Map<string, Record<string, string | null>>();
    const asked: AskedOnce = new Map();
    const began = performance.now();
    for (const lineId of rowIds) {
      if (performance.now() - began > PAGE_MS) {
        found.set(lineId, {
          [BANK_FITS.why]:
            'There was no time for every line of this page. Open this one to see what fits.',
        });
        continue;
      }
      const line = await told<Line>(view, company, { lineId });
      if (!line || line.refused || line.finished || line.left === '0') continue;
      const { found: said, ...read } = await answered(
        view,
        company,
        lineId,
        line,
        undefined,
        asked,
      );
      const words = wordsOf(line, read.whose);
      const [best] = said.answers;
      const names = (best?.parts ?? []).map(({ id }) => {
        const entry = line.entries.find((one) => entryKey(one) === id);
        const paper = read.papers.find((one) => paperKey(one) === id);
        const side = read.mirrors.find((one) => mirrorKey(one) === id);
        return entry
          ? words.entryWords(entry)
          : paper
            ? words.paperWords(paper)
            : side
              ? words.sideWords(side)
              : '';
      });
      const waits = waitsFor(
        said,
        Number(line.left),
        ruleOf(line.rule, line.minorUnit),
      );
      found.set(lineId, {
        [BANK_FITS.left]: decimalOf(line.left, line.minorUnit),
        [BANK_FITS.guess]: names.length
          ? `${names.slice(0, NAMED).join('; ')}${names.length > NAMED ? `; and ${String(names.length - NAMED)} more` : ''}`
          : null,
        [BANK_FITS.sure]:
          said.sure === 'exact'
            ? 'exact'
            : said.sure === 'exactWithDifference'
              ? 'difference'
              : best
                ? 'ask'
                : 'none',
        [BANK_FITS.why]: waits
          ? waitsWords(waits, (cents) => shown(BigInt(cents), line.minorUnit))
          : 'It fits exactly.',
        [BANK_FITS.others]: String(Math.max(0, said.answers.length - 1)),
      });
    }
    return found;
  };

  const match: StepEngine['read'] = async (
    view,
    thing,
    answers,
    { filled, ticked: together },
  ) => {
    const operation = operationOf(view);
    const { company, rowId } = thing;
    if (!operation || !company || !rowId) return refused('unavailable');
    const line = await told<Line>(view, company, { lineId: rowId });
    if (!line) return refused('notAllowed');
    if (line.refused) return sentenceOf(line.refused);
    if (line.finished) return sentenceOf('bank.reconciliationLocked');
    if (line.left === '0')
      return refused(
        'refused',
        line.together
          ? 'This line is matched, together with the other line of the same transfer. Nothing is left to do.'
          : 'This line is matched already.',
      );
    const money = (units: string | bigint) => shown(units, line.minorUnit);
    const most = mostOf(line);
    const facts: StepPart = {
      kind: 'facts',
      rows: [
        { label: 'Account', value: line.account },
        { label: 'Day', value: line.day },
        { label: 'Words', value: line.words },
        { label: `Amount, ${line.currency}`, value: money(line.amount) },
      ],
    };
    const read = await answered(view, company, rowId, line);
    const { papers, shapes, whose, found } = read;
    const [best, ...others] = found.answers;
    // Of several, the only one whose names or numbers stand in the words.
    const named = ({ parts }: NonNullable<typeof best>) =>
      parts.every(({ namedBy }) => namedBy !== null);
    const likely =
      best?.how === 'whole' &&
      // The amount alone says little of own money.
      (!sideOf(read, best) || named(best)) &&
      // The text itself says that it is another one.
      found.unsure?.why !== 'namesAnother' &&
      found.unsure?.why !== 'longerName' &&
      (found.unsure?.why !== 'several' || (named(best) && !others.some(named)));
    const waits = waitsFor(
      found,
      Number(line.left),
      ruleOf(line.rule, line.minorUnit),
    );
    // Of several ticked lines nobody looks at each: only what is sure.
    if (together && found.sure !== 'exact')
      return refused(
        'refused',
        found.sure === 'ask'
          ? `${waitsWords(found.unsure ?? { why: 'nothing' }, (cents) => money(BigInt(cents)))} Match it by itself.`
          : 'It fits but for a small difference. Match it by itself.',
      );
    const isOut = line.left.startsWith('-');
    const { entryWords, sideWords, paperWords } = wordsOf(line, whose);
    const asking: StepAsking = {
      kind: 'ask',
      parts: [facts],
      // The likeliest is ticked beforehand, where it is one alone; a person says yes.
      starts: {
        ...(likely && { entries: best.parts.map(({ id }) => id).join(',') }),
      },
      choices: {
        entries: [
          ...line.entries.map((one) => ({
            id: entryKey(one),
            label: `${one.day} ${entryWords(one)}`,
            detail: money(one.left),
          })),
          ...papers.map((one) => ({
            id: paperKey(one),
            label: `${one.day ?? ''} ${paperWords(one)}`.trim(),
            detail: money(isOut ? -one.left : one.left),
          })),
          ...read.mirrors.map((one) => ({
            id: mirrorKey(one),
            label: `${one.day} ${sideWords(one)}, “${one.words}”`,
            detail: money(-BigInt(line.left)),
          })),
        ],
      },
      hints: [
        ...(waits
          ? [waitsWords(waits, (cents) => money(BigInt(cents)))]
          : ['It fits exactly.']),
        ...(read.kept
          ? [
              'Invoices or bills that you may not read or pay are not among these.',
            ]
          : []),
        ...(read.notOffered
          ? [
              'Some open invoices or bills are not among these: their payment needs more than a match can fill in, or is not booked on a bank account. Pay them on their own page, then match the payment.',
            ]
          : []),
        ...(read.mirrorsKept
          ? [
              'The same amount went the other way on another of your accounts, and your role does not book money between them.',
            ]
          : []),
        ...(line.mirrorsOpen > line.mirrors.length
          ? [
              `${String(line.mirrorsOpen)} lines of your other accounts have this amount the other way. The ${String(line.mirrors.length)} nearest are shown.`,
            ]
          : []),
        ...(line.open === 0
          ? ['Nothing is open in the books of this account up to that day.']
          : []),
        ...(line.open > line.entries.length
          ? [
              `${String(line.open)} entries are open. The ${String(line.entries.length)} nearest to this line are shown.`,
            ]
          : []),
        ...(line.most.startsWith('-')
          ? [
              `The difference your company allows cannot be written in ${line.currency}, so none is booked here.`,
            ]
          : line.most === '0'
            ? []
            : line.mayDiffer
              ? [
                  `A difference of up to ${money(most)} is booked on ${line.differenceAccount ?? 'an account that is not there'}.`,
                ]
              : ['Your role books no difference.']),
      ],
      problem: null,
    };
    if (!filled) return asking;
    const ticked = tickedIn(answers.entries ?? '');
    if (ticked.length === 0)
      return { ...asking, problem: 'Tick what this line stands for.' };
    const side = read.mirrors.find((one) => ticked.includes(mirrorKey(one)));
    if (side) {
      if (ticked.length > 1)
        return {
          ...asking,
          problem:
            'Money between your own accounts is one line here and one there. Tick nothing beside it.',
        };
      return moveReview(
        view,
        operation,
        company,
        rowId,
        line,
        read,
        side,
        facts,
      );
    }
    const chosen = chosenBy(line, papers, ticked, answers.part === 'yes');
    if (!chosen) return refused('changed');
    const { apart, sum } = chosen;
    if (size(apart) > BigInt(most)) {
      if (!line.mayDiffer && size(apart) <= allowedOn(line))
        return {
          ...asking,
          problem: `What you ticked misses ${money(size(apart))}. That difference would be written into the books, and your role does not do that. Ask your bookkeeper.`,
        };
      return {
        ...asking,
        problem: `What you ticked comes to ${money(sum)}, the line is ${money(line.left)}. ${money(size(apart))} is ${most === '0' ? 'missing between them' : size(apart) <= BigInt(line.most) ? 'more than the line itself, so it is no small difference' : `more than the ${money(most)} your company allows`}.`,
      };
    }
    const expectedRevision = await revisionOf(view, operation, company);
    if (expectedRevision === undefined) return refused('notFound');
    const payments = paymentsOf(chosen.papers, shapes);
    const used = new Map(
      chosen.entries.map((one) => [entryKey(one), one.amount]),
    );
    const entries = line.entries.filter((one) => used.has(entryKey(one)));
    const parts = chosen.entries.map((one) => ({
      lineId: rowId,
      entryId: one.entryId,
      lineNumber: one.lineNumber,
      amount: Number(one.amount),
    }));
    const proof = proofOf(line, read, view.release.releaseId);
    // CURRENCY-1: only where the company has other currencies, whose accounts say theirs.
    const abroad: string[] = [];
    if (!payments.length && apart !== 0n)
      try {
        abroad.push(
          ...(await withTrustedRequestRead(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              differenceAtHome(client, operation, company, line, apart),
          )),
        );
      } catch (error) {
        const why = refusalOf(error);
        if (why) return why;
        throw error;
      }
    if (payments.length) {
      const accounts = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => cashChoices(client, view, payments[0]!.shape, company),
      );
      // In the money of the books there is nothing to say.
      if (accounts.some((one) => one.abroad && one.currency === line.currency))
        try {
          await book(
            view,
            operation,
            company,
            line,
            rowId,
            chosen,
            shapes,
            proof,
            randomUUID(),
            undefined,
            { looks: abroad },
          );
        } catch (error) {
          const why = paymentRefused(error);
          if (why) return why;
          throw error;
        }
    }
    // What is said of the difference is the last of it, and stands beside it.
    const differs = abroad.length && apart !== 0n ? 1 : 0;
    const foreign =
      abroad.length > 0 || (await isAbroad(view, operation, company, line));
    const coded = (cents: bigint) =>
      foreign ? `${line.currency} ${money(cents)}` : money(cents);
    const headed = (label: string) =>
      foreign ? `${label}, ${line.currency}` : label;
    return {
      kind: 'review',
      parts: [
        facts,
        {
          kind: 'table',
          title: 'It is matched with',
          columns: [
            { label: 'Entry' },
            { label: 'Day' },
            { label: headed('Matched'), figures: true },
            { label: headed('Left after it'), figures: true },
          ],
          rows: [
            ...entries.map((one) => [
              String(one.number),
              one.day,
              money(used.get(entryKey(one))!),
              money(BigInt(one.left) - used.get(entryKey(one))!),
            ]),
            ...chosen.papers.map(({ paper, amount }) => [
              paperWords(paper),
              paper.day ?? '',
              money(isOut ? -amount : amount),
              money(paper.left - amount),
            ]),
          ],
        },
        {
          kind: 'follows',
          sentences: [
            ...payments.map(
              ({ party, amount, own }) =>
                `A payment of ${coded(amount)} ${isOut ? 'to' : 'from'} ${party.party} is booked on ${line.account}, dated ${line.day}, and used on ${own.map(({ paper }) => paper.number || paperWords(paper)).join(', ')}.`,
            ),
            ...abroad.filter((_, at) => at < abroad.length - differs),
            ...(payments.length
              ? ['No bank is told: the money moved already.']
              : []),
            ...(apart === 0n
              ? payments.length
                ? []
                : ['Nothing is written into the books.']
              : [
                  `The difference of ${coded(size(apart))} is booked on ${line.differenceAccount ?? 'an account that is not there'}, dated ${line.day}.`,
                  ...abroad.slice(abroad.length - differs),
                ]),
            `The whole match can be undone, under the matches of the bank${payments.length ? ', and what it booked goes with it' : ''}.`,
          ],
        },
      ],
      agreed: {
        company,
        expectedRevision,
        line: {
          day: line.day,
          words: line.words,
          left: line.left,
          currency: line.currency,
          accountId: line.accountId,
          differenceAccount: line.differenceAccount,
          most: line.most,
        },
        entries,
        parts,
        papers: chosen.papers.map(({ paper, amount }) => ({
          recordId: paper.recordId,
          revision: paper.revision,
          amount: amount.toString(),
        })),
        ...(abroad.length && { abroad }),
      },
      // The ledger locks the company and then the account, itself.
      locks: null,
      run: async ({ requestKey }) => {
        try {
          if (payments.length || abroad.length)
            await book(
              view,
              operation,
              company,
              line,
              rowId,
              chosen,
              shapes,
              proof,
              requestKey,
              undefined,
              abroad.length ? { agreed: abroad } : undefined,
            );
          else
            await matched(
              view,
              operation,
              company,
              expectedRevision,
              { act: 'match', parts, proof },
              requestKey,
            );
        } catch (error) {
          const why =
            payments.length || abroad.length
              ? paymentRefused(error)
              : error instanceof SemanticOperationPolicyDeniedError
                ? refused('notAllowed')
                : refusalOf(error);
          if (why) return why;
          throw error;
        }
        return {
          ...DONE,
          made: payments.map(({ part, shape, party }) => ({
            entityId: shape.pays.entityId,
            recordId: openedRecordKey(requestKey, `${part} record`),
            company,
            label: `The payment ${isOut ? 'to' : 'from'} ${party.party}`,
          })),
        };
      },
    };
  };

  /** One line here and one on another own account: what is read before the yes, and the press. */
  const moveReview = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
    lineId: string,
    line: Line,
    read: Answered,
    side: OwnSide,
    facts: StepPart,
  ): Promise<Awaited<ReturnType<StepEngine['read']>>> => {
    const money = (units: string) =>
      units ? shown(units, line.minorUnit) : '';
    const { from, to } = ownMoney.ends(company, line, side);
    const day = ownMoney.dayOf(line, side);
    let rows: Awaited<ReturnType<typeof ownMoney.plan>>;
    let worth: Awaited<ReturnType<typeof ownMoney.worthOf>>;
    try {
      rows = await ownMoney.plan(view, company, line, side);
      worth = await ownMoney.worthOf(view, company, line, side);
    } catch (error) {
      const why = refusalOf(error);
      if (why) return why;
      throw error;
    }
    const expectedRevision = await revisionOf(view, operation, company);
    if (expectedRevision === undefined) return refused('notFound');
    const other = side.company;
    const proof = proofOf(line, read, view.release.releaseId);
    return {
      kind: 'review',
      parts: [
        facts,
        {
          kind: 'table',
          title: 'What is posted',
          columns: [
            ...(other ? [{ label: 'Company' }] : []),
            { label: 'Account' },
            { label: `Debit ${line.currency}`, figures: true },
            { label: `Credit ${line.currency}`, figures: true },
          ],
          rows: rows.map(([of, account, debit, credit]) => [
            ...(other ? [of!] : []),
            account!,
            money(debit!),
            money(credit!),
          ]),
        },
        {
          kind: 'follows',
          sentences: [
            `The other line is on ${side.code} ${side.label}${other ? ` in ${other.name}` : ''}, ${side.day}: “${side.words}”.`,
            other
              ? `One step between the two companies is booked, dated ${day}, and matched with both lines.`
              : `One entry from ${from.code} ${from.label} to ${to.code} ${to.label} is booked, dated ${day}, and matched with both lines. It is no income and no cost.`,
            ...(worth ? [worthWords(line.currency, worth)] : []),
            'No bank is told: the money moved already.',
            'Undone from either line, both are open again and what was booked is taken back.',
          ],
        },
      ],
      agreed: {
        company,
        expectedRevision,
        line: {
          day: line.day,
          words: line.words,
          left: line.left,
          currency: line.currency,
          accountId: line.accountId,
        },
        side,
        rows,
        // CURRENCY-1: the yes covers the rate it was shown.
        ...(worth && { worth }),
      },
      // The ledger locks both accounts itself, in one order.
      locks: null,
      run: async ({ requestKey }) => {
        try {
          await ownMoney.book(
            view,
            company,
            line,
            lineId,
            side,
            proof,
            requestKey,
            worth,
          );
        } catch (error) {
          const why = paymentRefused(error);
          if (why) return why;
          throw error;
        }
        return {
          kind: 'done',
          says: ['Both lines are matched.'],
          made: await ownMoney.madeBy(view, company, side, requestKey),
        };
      },
    } as Awaited<ReturnType<StepEngine['read']>>;
  };

  const itself: MatchItself = async (
    view,
    company,
    lineId,
    requestKey,
    run,
  ) => {
    const operation = operationOf(view);
    if (!operation) return 'There is nothing here that matches with the bank.';
    // The tick of who prepares the month is for their own press.
    if ((await wayIn(view, operation, company)) !== 'own')
      return 'The person this is done for may not match with the bank.';
    const ask = async (client?: PoolClient) => {
      const line = client
        ? await toldOn<Line>(client, view, company, { lineId })
        : await told<Line>(view, company, { lineId });
      if (!line || line.refused || line.finished || line.left === '0')
        return null;
      const read = await answered(view, company, lineId, line, client);
      const waits = (one: Line) =>
        waitsFor(
          read.found,
          Number(line.left),
          ruleOf(one.rule, line.minorUnit),
        );
      return {
        line,
        read,
        // Of own money both accounts have to allow it.
        waits: waits(line) ?? (read.other ? waits(read.other) : null),
      };
    };
    const first = await ask();
    if (!first) return 'This line is not open any more.';
    const { line, read, waits } = first;
    if (waits)
      return waitsWords(waits, (cents) => shown(BigInt(cents), line.minorUnit));
    const best = read.found.answers[0]!;
    const side = sideOf(read, best);
    const chosen = side
      ? null
      : chosenBy(
          line,
          read.papers,
          best.parts.map(({ id }) => id),
          false,
        )!;
    const no = await run.may({
      kind: 'moneyMoving',
      recordTypeIds: chosen
        ? [
            ...new Set(
              paymentsOf(chosen.papers, read.shapes).map(
                ({ shape }) => shape.pays.entityId,
              ),
            ),
          ]
        : (await ownMoney.madeBy(view, company, side!, requestKey)).map(
            ({ entityId }) => entityId,
          ),
      amount: { currency: line.currency, amount: BigInt(line.left) },
    });
    if (no !== null) return no;
    const proof = {
      ...proofOf(line, read, view.release.releaseId),
      run: run.runId,
    };
    // Somebody may have paid it, or another line may have come, since.
    const same = async (client: PoolClient) => {
      const now = await ask(client);
      if (
        !now ||
        now.waits ||
        JSON.stringify(now.read.found) !== JSON.stringify(read.found)
      )
        throw new TickFiguresChanged();
    };
    try {
      if (chosen)
        await book(
          view,
          operation,
          company,
          line,
          lineId,
          chosen,
          read.shapes,
          proof,
          requestKey,
          same,
        );
      else
        await ownMoney.book(
          view,
          company,
          line,
          lineId,
          side!,
          proof,
          requestKey,
          undefined,
          same,
        );
    } catch (error) {
      const why = paymentRefused(error);
      if (why)
        return why.sentence ?? 'Something changed since it was looked at.';
      throw error;
    }
    return null;
  };

  /** The payments a match made, as they stand now, each with its uses. */
  const madeWith = async (
    view: RequestRuntimeView,
    company: string,
    { payments }: Made,
  ) => {
    const target = await storageOf(pool, view);
    const shapes = [true, false].flatMap((into) =>
      payingShapes(view, target, into),
    );
    const storage = new LineStockStorage(target);
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const found = [];
          for (const { entityId, recordId } of payments) {
            const shape = shapes.find(({ pays }) => pays.entityId === entityId);
            if (!shape) return null;
            const own = storage.entity(entityId);
            const { rows } = await client.query<{
              revision: number;
              party: string;
              number: string;
              state: string;
            }>(
              `SELECT ${storage.revision(own)}::int AS revision, ${storage.relation(own, shape.pays.counterpartyRelationId)}::text AS party,
                      ${columnOf(own, shape.pays.numberFieldId)}::text AS number, ${columnOf(own, shape.pays.stateFieldId)}::text AS state
                 FROM ${storage.table(own)} WHERE tenant_id=$1 AND environment_id=$2 AND ${storage.company(own)}=$3 AND ${storage.id(own)}=$4`,
              [view.tenantId, view.environmentId, company, recordId],
            );
            if (!rows[0]) return null;
            const uses = [];
            for (const { use, unapply, item } of shape.opens) {
              const type = storage.entity(use.entityId);
              const paper = storage.entity(item.entityId);
              const { rows: live } = await client.query<{
                id: string;
                target: string;
                number: string;
              }>(
                `SELECT u.${storage.id(type)}::text AS id, u.${storage.relation(type, use.targetRelationId)}::text AS target,
                        coalesce(p.${columnOf(paper, item.numberFieldId)}::text, '') AS number
                   FROM ${storage.table(type)} u JOIN ${storage.table(paper)} p ON p.tenant_id=u.tenant_id AND p.environment_id=u.environment_id
                    AND p.${storage.id(paper)}=u.${storage.relation(type, use.targetRelationId)}
                  WHERE u.tenant_id=$1 AND u.environment_id=$2 AND u.${storage.relation(type, use.sourceRelationId)}=$3 AND u.${storage.archived(type)} IS NULL
                  ORDER BY 1`,
                [view.tenantId, view.environmentId, recordId],
              );
              if (live.length) uses.push({ unapply, live });
            }
            found.push({ shape, recordId, ...rows[0], uses });
          }
          return found;
        }),
    );
  };

  const undo: StepEngine['read'] = async (
    view,
    thing,
    _answers,
    { filled },
  ) => {
    const operation = operationOf(view);
    const { company, rowId } = thing;
    if (!operation || !company || !rowId) return refused('unavailable');
    if (!filled) return { kind: 'ask', parts: [], starts: {}, problem: null };
    const made = await told<Made>(view, company, { matchSet: rowId });
    if (!made) return refused('notAllowed');
    if (made.refused) return refused('notFound');
    if (made.undone)
      return refused('refused', 'This match was undone already.');
    if (made.finished) return sentenceOf('bank.reconciliationLocked');
    const { mirror } = made;
    if (mirror?.kept)
      return refused(
        'refused',
        'The other side of this money is in another company, and you do not have the right to take it apart there. Nothing was changed.',
      );
    const back = mirror ? await ownMoney.backOf(view, company, mirror) : null;
    if (mirror && !back)
      return refused(
        'refused',
        'What was booked between your accounts with this match cannot be taken back by you, or not any more. Look at its entry in the journal. Nothing was changed.',
      );
    const payments = made.payments.length
      ? await madeWith(view, company, made)
      : [];
    if (!payments)
      return refused(
        'refused',
        'The payment that was made with it is not of a kind this application takes back any more. Nothing was changed.',
      );
    for (const { shape, uses, state, number } of payments) {
      if (
        !(await mayPay(view, company, [
          shape.void,
          ...uses.map(({ unapply }) => unapply),
        ]))
      )
        return refused(
          'refused',
          'A payment was made with this match, and you do not have the right to take it back. Nothing was changed.',
        );
      if (state === shape.pays.states.void)
        return refused(
          'refused',
          `Payment ${number} was made void since. Undo this match on the page of the company, with “Match statement lines”: give the number of the line under “Undo matches”.`,
        );
    }
    const expectedRevision = await revisionOf(view, operation, company);
    if (expectedRevision === undefined) return refused('notFound');
    return {
      kind: 'review',
      parts: [
        {
          kind: 'table',
          title: 'It comes apart',
          columns: [
            { label: 'Day' },
            { label: 'Line' },
            { label: 'Entry' },
            { label: `Matched, ${made.currency}`, figures: true },
          ],
          rows: made.parts.map((one) => [
            one.day,
            one.words,
            `${String(one.entry)}${one.isDifference ? ', the difference' : ''}`,
            shown(one.amount, made.minorUnit),
          ]),
        },
        {
          kind: 'follows',
          sentences: [
            ...payments.map(
              ({ number, uses }) =>
                // As it stands now: somebody may have used it on other papers since.
                `Payment ${number} was made with it. ${uses.length ? `It is taken off ${uses.flatMap(({ live }) => live.map((one) => one.number)).join(', ')}, open again after that, and` : 'It is on no paper any more, and'} is made void today.`,
            ),
            ...(mirror
              ? [
                  `Entry ${String(mirror.entry)} was booked between your accounts with it. It is taken back on ${mirror.today}${mirror.transactionId ? ', in both companies' : ''}.`,
                ]
              : []),
            ...(made.posted
              ? ['What was booked with it is turned back in the books.']
              : payments.length
                ? ['Its entry is turned back in the books.']
                : mirror
                  ? []
                  : ['Nothing is written into the books.']),
            'The lines and the entries are open again.',
          ],
        },
      ],
      agreed: {
        company,
        expectedRevision,
        matchSet: rowId,
        made,
        back,
        payments: payments.map(({ recordId, revision, uses }) => ({
          recordId,
          revision,
          uses,
        })),
      },
      locks: null,
      run: async ({ requestKey }) => {
        try {
          if (mirror)
            await ownMoney.takeBack(view, rowId, mirror, back!, requestKey);
          else if (payments.length)
            await takeBack(
              view,
              operation,
              company,
              rowId,
              expectedRevision,
              payments,
              requestKey,
            );
          else
            await matched(
              view,
              operation,
              company,
              expectedRevision,
              { act: 'undo', matchSet: rowId },
              requestKey,
            );
        } catch (error) {
          const why =
            payments.length || mirror
              ? paymentRefused(error)
              : error instanceof SemanticOperationPolicyDeniedError
                ? refused('notAllowed')
                : refusalOf(error);
          if (why) return why;
          throw error;
        }
        return { kind: 'done', says: ['The match is undone.'] };
      },
    };
  };
  /** The match first, because a matched payment is not made void; then each payment comes off
   * its papers and is made void. All of the day of the press, all or nothing. */
  const takeBack = (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
    matchSet: string,
    expectedRevision: number,
    payments: NonNullable<Awaited<ReturnType<typeof madeWith>>>,
    requestKey: string,
  ): Promise<void> => {
    const context = trustedContextForRequestRuntimeView(view);
    const scope = {
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    };
    return commitConfirmedSteps(pool, context, requestKey, async () => {
      const target = await storageOf(pool, view);
      await withRecordWrite(pool, context, async (client) => {
        const parties = [...new Set(payments.map(({ party }) => party))];
        for (const text of parties
          .map((party) => counterpartyLockText(scope, company, party))
          .sort())
          await client.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [text],
          );
        await withModuleRuntimeRole(client, () =>
          lockStepRecords(
            client,
            target,
            scope,
            payments.flatMap(({ shape, recordId, uses }) => [
              { entityId: shape.pays.entityId, recordId },
              ...uses.flatMap(({ live, unapply }) => {
                const { item } = shape.opens.find(
                  (one) => one.unapply === unapply,
                )!;
                return live.map((one) => ({
                  entityId: item.entityId,
                  recordId: one.target,
                }));
              }),
            ]),
          ),
        );
        await client.query(
          'SELECT platform.bank_match_hold($1,$2,$3,NULL,$4)',
          [company, view.release.releaseId, view.pointer.fence, matchSet],
        );
        await client.query('SELECT platform.bank_match_undo_plan($1,$2)', [
          company,
          matchSet,
        ]);
      });
      const step = (
        part: string,
        work: (child: RequestRuntimeView) => Promise<void>,
      ) =>
        withConfirmedStepRequest(
          view,
          openedRecordKey(requestKey, `${part} request`),
          work,
        );
      await step('undo', (child) =>
        matched(
          child,
          operation,
          company,
          expectedRevision,
          { act: 'undo', matchSet },
          requestKey,
        ),
      );
      for (const { shape, recordId, revision, uses } of payments) {
        let now = revision;
        for (const { unapply, live } of uses) {
          const expected = now;
          now += 1;
          await step(`${recordId} off ${unapply!}`, (child) =>
            invoke(
              child,
              company,
              unapply!,
              {
                recordId,
                expectedRevision: expected,
                arguments: { applicationIds: live.map(({ id }) => id) },
              },
              openedRecordKey(requestKey, `${recordId} off ${unapply!}`),
            ),
          );
        }
        const last = now;
        await step(`${recordId} void`, (child) =>
          invoke(
            child,
            company,
            shape.void!,
            {
              recordId,
              expectedRevision: last,
              arguments: { reason: 'Its match with the bank was undone.' },
            },
            openedRecordKey(requestKey, `${recordId} void`),
          ),
        );
      }
    });
  };

  const engines = (
    [
      ['matchLine', match, DONE],
      ['undoMatch', undo, { kind: 'done', says: ['The match is undone.'] }],
    ] as const
  ).map(([kind, read, done]) =>
    Object.freeze({
      kind,
      ...(kind === 'matchLine' && {
        tells,
        // Of several ticked lines each says itself which one it is.
        called: async (
          view: RequestRuntimeView,
          { company, rowId }: StepThing,
        ) => {
          const line =
            company && rowId
              ? await told<Line>(view, company, { lineId: rowId })
              : null;
          return line && !line.refused
            ? `${line.day} ${line.words}, ${shown(line.amount, line.minorUnit)}`
            : null;
        },
      }),
      may: async (view, thing, { company }) => {
        const operation = operationOf(view);
        const one = company || thing.company;
        return Boolean(
          operation && one && (await wayIn(view, operation, one)) !== null,
        );
      },
      did: async (view, _thing, requestKey) => {
        const operation = operationOf(view);
        return operation &&
          (await options.receipts(view, [operation.operationId], requestKey))
          ? done
          : null;
      },
      read,
    } satisfies StepEngine),
  );
  return { engines, itself };
}
