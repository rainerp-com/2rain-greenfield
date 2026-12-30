/**
 * BANK-MATCH-1: the engine half of what a person does with a line of a statement: ties
 * it to what is open in the books, and undoes that. The ledger alone holds what may be
 * tied (`bank_match_lookup` reads, `bank_apply_match` writes); this half shows what is
 * open, adds up what was ticked, says what becomes of the rest, and gives the ledger the
 * person's yes. It knows no bank, no card and no page.
 */
import type { Pool } from 'pg';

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
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepAsking,
  StepEngine,
  StepPart,
  StepReading,
  StepRefused,
} from './step-engines.js';

type Gateway = Pick<
  SemanticOperationGateway,
  'invoke' | 'previewTaskEligibility' | 'previewTickEligibility'
>;
type Held = Parameters<Gateway['invoke']>[0];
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
  readonly entries: readonly {
    readonly entryId: string;
    readonly lineNumber: number;
    readonly number: number;
    readonly day: string;
    readonly left: string;
    readonly of: string;
  }[];
}
interface Made {
  readonly refused?: string;
  readonly undone: boolean;
  readonly finished: boolean;
  readonly currency: string;
  readonly minorUnit: number;
  readonly difference: string;
  readonly posted: boolean;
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
    case 'bank.countsTwice': {
      const [entry = '', paper = ''] = detail.split(' ');
      return refused(
        'refused',
        paper === 'will'
          ? `Entry ${entry} would count beside the paper of this line, and records of that type go into the books too: one purchase would be there twice. Match the line with the entry of its paper once it is booked, or take the paper off the line. Nothing was matched.`
          : `Entry ${entry} would count beside the paper of this line, which is in the books too, as entry ${paper}: one purchase would be there twice. Match the line with entry ${paper}, or with what paid it, and take the other one back. Nothing was matched.`,
      );
    }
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

export function matchEngines(options: {
  readonly pool: Pool;
  readonly operationGateway: Gateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
}): readonly StepEngine[] {
  const { pool, operationGateway, mediation, queryGateway } = options;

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
  const told = async <T>(
    view: RequestRuntimeView,
    company: string,
    args: Readonly<Record<string, unknown>>,
  ): Promise<T | null> =>
    (
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: T | null }>(
            'SELECT platform.bank_match_lookup($1,$2,$3,$4) AS told',
            [
              company,
              view.release.releaseId,
              view.pointer.fence,
              JSON.stringify(args),
            ],
          ),
        'read committed',
      )
    ).rows[0]!.told;
  /** The entries of the papers of a line; null for who is told no line. */
  const paperEntries = async (
    view: RequestRuntimeView,
    company: string,
    lineId: string,
  ): Promise<{ readonly entries?: readonly string[] } | null> =>
    (
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{
            told: { readonly entries?: readonly string[] } | null;
          }>('SELECT platform.bank_paper_lookup($1,$2,$3,$4) AS told', [
            company,
            view.release.releaseId,
            view.pointer.fence,
            JSON.stringify({ lineId }),
          ]),
        'read committed',
      )
    ).rows[0]!.told;
  /** One yes: the operation of the ledger, under the key of the form. */
  const reviewed = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
    args: Readonly<Record<string, unknown>>,
    parts: readonly StepPart[],
    agreed: Readonly<Record<string, unknown>>,
    says: readonly string[],
  ): Promise<StepReading | StepRefused> => {
    const queryId = operation.readBackQueryId;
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
    const expectedRevision = read.records[0]?.revision;
    if (expectedRevision === undefined) return refused('notFound');
    const input = { recordId: company, expectedRevision, arguments: args };
    return {
      kind: 'review',
      parts,
      agreed: { company, expectedRevision, ...agreed },
      // The ledger locks the company and then the account, itself.
      locks: null,
      run: async ({ requestKey }) => {
        const way = await wayIn(view, operation, company);
        if (way === null) return refused('notAllowed');
        try {
          const done = await operationGateway.invoke(
            view as Held,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: operation.operationId,
              input: input as never,
              idempotencyKey: requestKey,
              confirmationGrant: mediation.issueConfirmationGrant(
                view as Held,
                operation.operationId,
                input as never,
              ),
            },
            way === 'tick'
              ? mediation.issueTickPress(view as Held, company)
              : mediation.issueInvocation(view as Held, 'UI', company),
          );
          if (done.outcome !== 'succeeded') return refused('unavailable');
        } catch (error) {
          const why = refusalOf(error);
          if (why) return why;
          throw error;
        }
        return { kind: 'done', says };
      },
    };
  };

  const match: StepEngine['read'] = async (
    view,
    thing,
    answers,
    { filled },
  ) => {
    const operation = operationOf(view);
    if (!operation || !thing.company || !thing.rowId)
      return refused('unavailable');
    const line = await told<Line>(view, thing.company, { lineId: thing.rowId });
    if (!line) return refused('notAllowed');
    if (line.refused) return sentenceOf(line.refused);
    if (line.finished) return sentenceOf('bank.reconciliationLocked');
    if (line.left === '0')
      return refused('refused', 'This line is matched already.');
    const money = (units: string | bigint) => shown(units, line.minorUnit);
    const most = BigInt(line.most) >= 0n ? line.most : '0';
    // The tick of who prepares the month books nothing: said before the yes.
    const mayDiffer = most !== '0' && line.mayDiffer;
    const facts: StepPart = {
      kind: 'facts',
      rows: [
        { label: 'Account', value: line.account },
        { label: 'Day', value: line.day },
        { label: 'Words', value: line.words },
        { label: `Amount, ${line.currency}`, value: money(line.amount) },
      ],
    };
    const keyOf = (one: Line['entries'][number]) =>
      `${one.entryId}_${String(one.lineNumber)}`;
    const alike = line.entries.filter(({ left }) => left === line.left);
    // CARD-1: the entry of a paper of this line is its booking, so it goes
    // before another one of the same amount.
    const papers =
      (await paperEntries(view, thing.company, thing.rowId))?.entries ?? [];
    const own = line.entries.filter(({ entryId }) => papers.includes(entryId));
    const ownAlike = own.filter(({ left }) => left === line.left);
    const first = ownAlike.length === 1 ? ownAlike : own.length ? [] : alike;
    const asking: StepAsking = {
      kind: 'ask',
      parts: [facts],
      // One entry with this very amount is ticked beforehand; a person says yes.
      starts: { ...(first.length === 1 && { entries: keyOf(first[0]!) }) },
      choices: {
        entries: line.entries.map((one) => ({
          id: keyOf(one),
          label: `${one.day} Entry ${String(one.number)}, ${one.of.replaceAll('_', ' ')}`,
          detail: money(one.left),
        })),
      },
      hints: [
        ...(own.length
          ? [
              `The paper of this line is in the books as entry ${own.map(({ number }) => String(number)).join(' and ')}. That is what the line is matched with.`,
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
        ...(most === line.most
          ? []
          : [
              `The difference your company allows cannot be written in ${line.currency}, so none is booked here.`,
            ]),
        ...(most === '0'
          ? []
          : mayDiffer
            ? [
                `A difference of up to ${money(most)} is booked on ${line.differenceAccount ?? 'an account that is not there'}.`,
              ]
            : ['Your role books no difference.']),
      ],
      problem: null,
    };
    if (!filled) return asking;
    const ticked = (answers.entries ?? '').split(',').filter(Boolean);
    const chosen = line.entries.filter((one) => ticked.includes(keyOf(one)));
    if (chosen.length !== ticked.length) return refused('changed');
    if (chosen.length === 0)
      return { ...asking, problem: 'Tick what this line stands for.' };
    const amount = BigInt(line.left);
    const sum = chosen.reduce((all, { left }) => all + BigInt(left), 0n);
    const apart = amount - sum;
    const allowed = size(apart) <= BigInt(most);
    // More is open of the one entry than came: a part of it.
    const piece =
      chosen.length === 1 &&
      sum > 0n === amount > 0n &&
      size(sum) > size(amount) &&
      (!allowed || answers.part === 'yes');
    if (apart !== 0n && !piece && !allowed)
      return {
        ...asking,
        problem: `What you ticked comes to ${money(sum)}, the line is ${money(amount)}. ${money(size(apart))} is ${most === '0' ? 'missing between them' : `more than the ${money(most)} your company allows`}.`,
      };
    const differs = apart !== 0n && !piece;
    if (differs && !mayDiffer)
      return {
        ...asking,
        problem: `What you ticked misses ${money(size(apart))}. That difference would be written into the books, and your role does not do that. Ask your bookkeeper.`,
      };
    const parts = chosen.map((one) => ({
      lineId: thing.rowId!,
      entryId: one.entryId,
      lineNumber: one.lineNumber,
      amount: Number(piece ? amount : BigInt(one.left)),
    }));
    return reviewed(
      view,
      operation,
      thing.company,
      { act: 'match', parts },
      [
        facts,
        {
          kind: 'table',
          title: 'It is matched with',
          columns: [
            { label: 'Entry' },
            { label: 'Day' },
            { label: 'Matched', figures: true },
            { label: 'Left after it', figures: true },
          ],
          rows: chosen.map((one, at) => [
            String(one.number),
            one.day,
            money(BigInt(parts[at]!.amount)),
            money(BigInt(one.left) - BigInt(parts[at]!.amount)),
          ]),
        },
        {
          kind: 'follows',
          sentences: [
            ...(differs
              ? [
                  `The difference of ${money(size(apart))} is booked on ${line.differenceAccount ?? 'an account that is not there'}, dated ${line.day}.`,
                ]
              : ['Nothing is written into the books.']),
            'The whole match can be undone, under the matches of the bank.',
          ],
        },
      ],
      { line: { ...line, entries: chosen, open: 0 }, parts },
      ['The line is matched.'],
    );
  };

  const undo: StepEngine['read'] = async (
    view,
    thing,
    _answers,
    { filled },
  ) => {
    const operation = operationOf(view);
    if (!operation || !thing.company || !thing.rowId)
      return refused('unavailable');
    if (!filled) return { kind: 'ask', parts: [], starts: {}, problem: null };
    const made = await told<Made>(view, thing.company, {
      matchSet: thing.rowId,
    });
    if (!made) return refused('notAllowed');
    if (made.refused) return refused('notFound');
    if (made.undone)
      return refused('refused', 'This match was undone already.');
    if (made.finished) return sentenceOf('bank.reconciliationLocked');
    return reviewed(
      view,
      operation,
      thing.company,
      { act: 'undo', matchSet: thing.rowId },
      [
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
            made.posted
              ? 'What was booked with it is turned back in the books.'
              : 'Nothing is written into the books.',
            'The lines and the entries are open again.',
          ],
        },
      ],
      { matchSet: thing.rowId, made },
      ['The match is undone.'],
    );
  };

  return (
    [
      ['matchLine', match],
      ['undoMatch', undo],
    ] as const
  ).map(([kind, read]) =>
    Object.freeze({
      kind,
      may: async (view, thing, { company }) => {
        const operation = operationOf(view);
        const one = company || thing.company;
        return Boolean(
          operation && one && (await wayIn(view, operation, one)) !== null,
        );
      },
      read,
    } satisfies StepEngine),
  );
}
