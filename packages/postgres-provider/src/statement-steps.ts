/**
 * BANK-LINES-1: the engine half of what a person does with statements: says that an
 * account has them, brings one in from a file, takes one back, and starts a
 * reconciliation on the lines that came. The ledger alone finds which lines are new
 * and writes them (`bank_lines_review`, `bank_apply_statement`); this half reads the
 * file, puts its questions to the person and gives the ledger their yes. It knows no
 * bank, no card and no page.
 */
import { tickedIn } from '../../canonical-model/src/ask-list.js';
import type { Pool } from 'pg';

import {
  DAY_STYLES,
  layoutFits,
  heldSeen,
  heldTextOfRows,
  isSeen,
  plainMinor,
  proposeLayout,
  readOfx,
  readSeen,
  STATEMENT_ASKED,
  statementColumns,
  StatementFileError,
  statementOfTable,
  type StatementFile,
  type StatementLayout,
  type StatementRows,
} from '../../runtime/src/statement-file/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { recordReadState } from '../../runtime/src/record-read-state.js';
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
import { personLinksOf } from './paper-steps.js';
import { recordChoices } from './record-choices.js';
import { readRecordLabels } from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  heldFileOf,
  type StepAnswers,
  type StepAsking,
  type StepChoice,
  type StepEngine,
  type StepFiles,
  type StepPart,
  type StepReading,
  type StepRefused,
  type StepThing,
} from './step-engines.js';

type Gateway = Pick<
  SemanticOperationGateway,
  'invoke' | 'previewTaskEligibility' | 'previewTickEligibility'
>;
type Held = Parameters<Gateway['invoke']>[0];
interface Operation {
  readonly operationId: string;
  readonly readBackQueryId: string;
  readonly entityId: string;
}
interface Account {
  readonly accountId: string;
  readonly code: string;
  readonly label: string;
  readonly owes: boolean;
  readonly has: boolean;
  readonly takes: boolean;
  readonly layout: StatementLayout | null;
  readonly holds: readonly string[];
}
interface Accounts {
  readonly currencies: Readonly<Record<string, number>>;
  readonly mayName: boolean;
  readonly accounts: readonly Account[];
}
interface FoundLine {
  readonly line: number | null;
  readonly lineId: string | null;
  readonly day: string;
  readonly amount: string;
  readonly words: string;
  readonly stands?: {
    readonly day: string;
    readonly amount: string;
    readonly words: string;
  };
}
interface Plan {
  readonly refused?: string;
  readonly detail?: string;
  readonly expectedPlan: string;
  readonly late: number;
  readonly cameBefore: { readonly name: string; readonly day: string } | null;
  readonly found: Readonly<
    Record<
      string,
      {
        readonly count: number;
        readonly total: string;
        readonly lines: readonly FoundLine[];
      }
    >
  >;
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
const refused = (
  reason: string,
  sentence?: string,
): StepRefused & { readonly kind: 'refused' } => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});

/** CARD-1: an account that was handed back, and nobody has it yet. */
const NOBODY = { id: 'nobody', label: 'Nobody, from that day on' } as const;

/** What the ledger refuses by name, in a sentence; `detail` in minor units. */
function sentenceOf(
  code: string,
  detail: string | undefined,
  places: number,
): StepRefused {
  const difference = () => shown(detail ?? '0', places);
  switch (code) {
    case 'bank.linesChanged':
    case 'bank.reconciliationChanged':
    case 'ledger.staleRevision':
      return refused('changed');
    case 'ledger.unavailable':
      return refused('notAllowed');
    case 'bank.statementDoesNotAddUp':
      return refused(
        'refused',
        `The balances and the lines do not agree: ${difference()} is missing between them. Nothing was kept.`,
      );
    case 'bank.lineBound':
      return refused(
        'refused',
        'A line that would change stands in a reconciliation, is matched, or something was made of it. Discard that one first (reopen it before that, if it is finished), undo the match, or undo what was made. Nothing was kept.',
      );
    case 'bank.linesBound':
      return refused(
        'refused',
        `${detail ?? 'Some'} lines of this statement stand in a reconciliation, are matched, or something was made of them. Discard that one, undo the matches, or undo what was made, first.`,
      );
    case 'bank.importReplacedSince':
      return refused(
        'refused',
        `“${detail ?? 'Another statement'}” came later and changed lines of this one. Take that one back first.`,
      );
    case 'bank.importCameAgain':
      return refused(
        'refused',
        `“${detail ?? 'Another statement'}” came later and brought lines that this one had changed or withdrawn. They would stand twice. Take that one back first, or discard the reconciliation it was typed for; bring it in again afterwards.`,
      );
    case 'bank.importTakenBack':
      return refused('refused', 'This statement was taken back already.');
    case 'bank.importOfReconciliation':
      return refused(
        'refused',
        'These lines were typed for a reconciliation. Discard that one, and they go with it.',
      );
    case 'bank.importOfConnection':
      return refused(
        'refused',
        'A connection brought these lines, and would bring them again. End it first.',
      );
    case 'bank.importConnectionFirst':
      return refused(
        'refused',
        `The connection “${detail ?? ''}” changed lines of this one, or brought them again. End that connection first, then take back what it brought, and then this.`,
      );
    case 'bank.rowsChanged':
      return refused('changed');
    case 'bank.rowUnavailable':
      return refused('notFound');
    case 'bank.rowAnswer':
      return refused(
        'refused',
        'This is no answer for this row. Read it again. Nothing was changed.',
      );
    case 'bank.dayClosed':
      return refused(
        'refused',
        'The days of this line are closed: they lie in a finished reconciliation, or in closed books. Nothing was changed.',
      );
    case 'bank.notYourImport':
      return refused(
        'refused',
        'Somebody else brought this statement in. Your role takes back only its own.',
      );
    case 'bank.balancesRequired':
      return refused(
        'refused',
        'This account owes, so its statement needs both balances. Nothing was kept.',
      );
    case 'bank.holderNamesNobody':
      return refused(
        'refused',
        'This record names nobody. Fill in the person first.',
      );
    case 'bank.holderUnavailable':
      return refused('changed');
    case 'bank.accountHeld':
      return refused(
        'refused',
        'Another record holds this account from that very day. Take that back first, or name another day.',
      );
    case 'bank.accountTakesNoLines':
    case 'bank.accountNotBank':
      return refused(
        'refused',
        'This account takes no statement lines. Say first that it does.',
      );
    case 'bank.accountHasNoLines':
      return refused(
        'refused',
        'An account can have statement lines if it is something the company has or owes, and no list of customers, suppliers or own companies keeps it.',
      );
    case 'bank.reconciliationOpen':
      return refused(
        'refused',
        'A reconciliation of this account is open. Finish or discard it first.',
      );
    case 'bank.periodOverlaps':
      return refused(
        'refused',
        `This account is finished through ${detail ?? 'a later day'}. Begin the day after.`,
      );
    case 'bank.openingMismatch':
      return refused(
        'refused',
        `The last reconciliation ended with ${difference()}. This one has to begin with that.`,
      );
    default: {
      const books = booksRefused(new Error(code));
      return refused('refused', books?.replace('posted', 'done') ?? undefined);
    }
  }
}
const REFUSAL = /^((?:ledger|bank)\.[A-Za-z]+)(?:: (.*))?$/u;
function refusalOf(error: unknown, places: number): StepRefused | null {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 5;
    at = at.cause, depth += 1
  ) {
    const [, code, detail] = REFUSAL.exec(at.message.trim()) ?? [];
    if (code) return sentenceOf(code, detail, places);
  }
  return null;
}

const UNSURE = [
  {
    ask: 'again',
    verdict: 'askAgain',
    title: 'They look like lines that are here',
    answers: { same: 'They are the same lines', other: 'They are other lines' },
    problem:
      'Some lines look like lines that are here, and nobody can tell from the file. Say whether they are the same.',
  },
  {
    ask: 'changed',
    verdict: 'askChanged',
    title: 'They may be a line that is here, changed',
    answers: {
      changed: 'It changed: the new one stands for the old one',
      other: 'They are other lines',
    },
    problem:
      'Some lines may be a line that is here, with another day or amount. Say which it is.',
  },
  {
    ask: 'missing',
    verdict: 'askMissing',
    title: 'They are here, and this file does not show them',
    answers: {
      stays: 'They stay',
      gone: 'The bank took them back: withdraw them',
    },
    problem:
      'Some lines are here, and the file shows their days without them. Say what becomes of them.',
  },
] as const;
/** What a person may say of a row that waits for this reason (0433). */
const rowAnswers = (why: string): readonly StepChoice[] => {
  const leave = { id: 'leave', label: 'Leave the lines here as they are' };
  const other = { id: 'other', label: 'It is a line of its own: it comes in' };
  switch (why) {
    case 'alike':
      return [
        { id: 'same', label: 'It is the line that is here: it stands once' },
        other,
        leave,
      ];
    case 'changed':
      return [
        {
          id: 'same',
          label:
            'It is the line that is here, changed: the new form stands for it',
        },
        other,
        leave,
      ];
    case 'gone':
    case 'ahead':
      return [other, leave];
    default:
      return [{ id: 'take', label: 'What the service says now counts' }, leave];
  }
};
const ticksOf = (said: string | undefined): ReadonlySet<string> =>
  new Set(tickedIn(said ?? ''));
const COLUMNS = 'day days amount sign out in numbers words words2 number'.split(
  ' ',
);
const choices = (of: Readonly<Record<string, string>>): StepChoice[] =>
  Object.entries(of).map(([id, label]) => ({ id, label }));

export function statementEngines(options: {
  readonly pool: Pool;
  readonly operationGateway: Gateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly files: () => StepFiles | null;
  /** Whether a paper can be read here. */
  readonly papers: boolean;
}): readonly StepEngine[] {
  const { pool, operationGateway, mediation, queryGateway } = options;

  const operationOf = (view: RequestRuntimeView): Operation | null => {
    const found = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId ===
          'northstar.ledger:capability.bank_statement',
    );
    const query =
      found && registeredQueryFromPinnedView(view, found.readBackQueryId);
    return query
      ? {
          operationId: found.operationId,
          readBackQueryId: found.readBackQueryId,
          entityId: query.sourceEntityId,
        }
      : null;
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
  const own = async (
    view: RequestRuntimeView,
    operation: Operation,
    chosen: readonly string[],
  ): Promise<readonly StepChoice[]> => {
    const seen = await recordChoices(
      queryGateway,
      view,
      operation.entityId,
      [],
      chosen,
    );
    const may = await Promise.all(
      seen.map(({ id }) => wayIn(view, operation, id)),
    );
    return seen.filter((_, at) => may[at] !== null);
  };
  const companyOf = (operation: Operation, thing: StepThing) =>
    thing.entityId === operation.entityId ? thing.recordId : thing.company;
  /** What the ledger tells; null for who may not. It locks nothing it keeps. */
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
            'SELECT platform.bank_lines_review($1,$2,$3,$4) AS told',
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
  const revisionOf = async (
    view: RequestRuntimeView,
    { readBackQueryId: queryId }: Operation,
    company: string,
  ): Promise<number | null> => {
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
    return read.records[0]?.revision ?? null;
  };

  /** One yes: the operation of the ledger, under the key of the form. */
  const reviewed = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
    places: number,
    args: Readonly<Record<string, unknown>>,
    parts: readonly StepPart[],
    agreed: Readonly<Record<string, unknown>>,
    says: readonly string[],
  ): Promise<StepReading | StepRefused> => {
    const expectedRevision = await revisionOf(view, operation, company);
    if (expectedRevision === null) return refused('notFound');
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
          const why = refusalOf(error, places);
          if (why) return why;
          throw error;
        }
        return { kind: 'done', says };
      },
    };
  };

  /** The company and the accounts, for every form of these. */
  const opening = async (
    view: RequestRuntimeView,
    operation: Operation,
    thing: StepThing,
    answers: StepAnswers,
    offers: (account: Account) => boolean,
  ) => {
    const here = companyOf(operation, thing);
    const companies = await own(
      view,
      operation,
      [here, answers.company].flatMap((id) => (id ? [id] : [])),
    );
    const company =
      answers.company ||
      companies.find(({ id }) => id === here)?.id ||
      (companies.length === 1 ? companies[0]!.id : '');
    const books = companies.some(({ id }) => id === company)
      ? await told<Accounts>(view, company, {})
      : null;
    const accounts = (books?.accounts ?? []).filter(offers);
    const account = accounts.find(({ code }) => code === answers.account);
    const held = new Set(
      (account ? [account] : accounts).flatMap((a) => a.holds),
    );
    return {
      company,
      books,
      account,
      ask: {
        kind: 'ask' as const,
        parts: [] as readonly StepPart[],
        starts: {
          ...(company && { company }),
          ...(accounts.length === 1 && { account: accounts[0]!.code }),
          ...(held.size === 1 && { currency: [...held][0]! }),
        },
        choices: {
          company: companies,
          account: accounts.map(({ code, label }) => ({
            id: code,
            label: `${code} ${label}`,
          })),
        } as Record<string, readonly StepChoice[]>,
        problem: null as string | null,
      },
    };
  };
  const nameOf = ({ code, label }: Account) => `${code} ${label}`;
  const atThe = ({ owes }: Account, when: 'start' | 'end', currency: string) =>
    `${owes ? 'Owed at' : 'At'} the ${when}, ${currency}`;
  const asPaper = ({ owes }: Account, units: string | bigint, places: number) =>
    shown(owes ? -BigInt(units) : units, places);
  /** A balance as its paper writes it: on an account that owes, what is owed. */
  const balanceOf = (
    text: string,
    account: Account,
    places: number,
  ): bigint | null | 'twoWays' => {
    const units = plainMinor(text, places);
    return typeof units === 'bigint' && account.owes ? -units : units;
  };
  const twoWays = (text: string) =>
    `“${text}” can be read two ways, as thousands or as decimals. Write it without a mark between the thousands, like 1200.00.`;
  const tableOf = (
    title: string,
    lines: readonly FoundLine[],
    count: number,
    places: number,
    beside = lines.some(({ stands }) => stands),
  ): StepPart => ({
    kind: 'table',
    title:
      count > lines.length
        ? `${title}: the first ${String(lines.length)} of ${String(count)}`
        : `${title}: ${String(count)}`,
    columns: [
      { label: 'Day' },
      { label: 'Words' },
      { label: 'Amount', figures: true },
      ...(beside
        ? [
            { label: 'Here as' },
            { label: 'With the amount', figures: true as const },
          ]
        : []),
    ],
    rows: lines.map(({ day, words, amount, stands }) => [
      day,
      words,
      shown(amount, places),
      ...(beside
        ? [
            stands ? `${stands.day} ${stands.words}` : '',
            stands ? shown(stands.amount, places) : '',
          ]
        : []),
    ]),
  });

  /** What was said of the columns, or what the file proposes. */
  const layoutOf = (
    rows: StatementRows,
    answers: StepAnswers,
    account: Account,
  ) => {
    const names = statementColumns(rows).map(({ name }) => name);
    const asked =
      answers.columns === 'yes' ||
      Boolean(answers.day) ||
      !account.layout ||
      !layoutFits(account.layout, rows);
    if (!asked)
      return {
        names,
        asked,
        layout: account.layout!,
        fills: {},
        problem: null,
      };
    const { layout: found } = proposeLayout(rows);
    const fills: Record<string, string> = answers.day
      ? {}
      : {
          ...(found.day && { day: found.day }),
          ...(found.days && { days: found.days }),
          ...(found.amount && { amount: found.amount }),
          ...(found.out && { out: found.out }),
          ...(found.in && { in: found.in }),
          ...(found.numbers && { numbers: found.numbers }),
          ...(found.words && { words: found.words[0]! }),
          sign: account.owes ? 'out' : 'in',
        };
    const missing = !answers.day
      ? 'Look where each column goes, then go on. It is remembered for this account.'
      : !answers.words
        ? 'Choose the column of the words.'
        : !answers.amount && !(answers.out && answers.in)
          ? 'Choose the column of the amount, or one for money out and one for money in.'
          : answers.amount && (answers.out || answers.in)
            ? 'Choose the column of the amount, or the two for money out and in, not both.'
            : !answers.days
              ? 'A day of this file can be read two ways. Say how its days are written.'
              : !answers.numbers
                ? 'An amount of this file can be read two ways. Say how its amounts are written.'
                : null;
    if (missing) return { names, asked, layout: null, fills, problem: missing };
    const layout: StatementLayout = {
      day: answers.day!,
      days: answers.days as StatementLayout['days'],
      words: [answers.words, answers.words2].flatMap((one) =>
        one ? [one] : [],
      ),
      ...(answers.amount
        ? {
            amount: answers.amount,
            ...(answers.sign === 'out' && { plainIsOut: true as const }),
          }
        : { out: answers.out!, in: answers.in! }),
      ...(answers.number && { number: answers.number }),
      numbers: answers.numbers as StatementLayout['numbers'],
    };
    return { names, asked, layout, fills, problem: null };
  };

  const bringIn: StepEngine['read'] = async (view, thing, answers, given) => {
    const operation = operationOf(view);
    const files = options.files();
    if (!operation || !files)
      return refused(
        'unavailable',
        operation ? 'Files are not taken in here yet.' : undefined,
      );
    const { company, books, account, ask } = await opening(
      view,
      operation,
      thing,
      answers,
      ({ takes }) => takes,
    );
    const everyLater = [
      'sheet',
      'columns',
      ...COLUMNS,
      'opening',
      'closing',
      ...UNSURE.flatMap(({ ask: one }) => [one, `${one}But`]),
    ];
    const first: StepAsking = {
      ...ask,
      later: everyLater,
      hints:
        books && !ask.choices.account!.length
          ? [
              'No account of this company takes statement lines. Say first which one does.',
            ]
          : options.papers
            ? [
                'A PDF or a picture is read by the AI, up to 20 pages. It has to show the balance at the start and at the end.',
              ]
            : [],
    };
    const held = heldFileOf(answers.file ?? '');
    if (!books || !account || !held) return first;
    const currency = (answers.currency ?? '').toUpperCase();
    const places = books.currencies[currency];
    if (places === undefined)
      return given.filled
        ? { ...first, problem: `The books know no currency “${currency}”.` }
        : first;
    const file = await files.held(view, company, held.id);
    if (!file)
      return {
        ...first,
        fills: {},
        problem:
          'That file is not held any more. Choose it again; nothing was done.',
      };
    const sheets = file.sheets.filter(({ rows }) => rows.length > 1);
    const sheet =
      sheets.length < 2
        ? (sheets[0] ?? file.sheets[0])
        : sheets.find(({ name }) => name === answers.sheet);
    const withFile: StepAsking = {
      ...first,
      later: everyLater.filter(
        (one) => !(one === 'sheet' && sheets.length > 1),
      ),
      choices: {
        ...first.choices,
        sheet: sheets.map(({ name }) => ({ id: name, label: name })),
      },
    };
    if (!sheet)
      return { ...withFile, problem: 'Choose which sheet holds the lines.' };

    const signs = {
      sign: choices({
        in: 'Money in',
        out: 'Money out, as a card writes it',
      }),
    };
    const hints = account.owes
      ? ['On this account a balance is what is owed, as its paper writes it.']
      : [];
    const refusedFile = (asking: StepAsking, error: unknown): StepAsking => {
      if (!(error instanceof StatementFileError)) throw error;
      return {
        ...asking,
        problem: `${error.message} Nothing of the file was kept.`,
      };
    };
    const side = ({ lines }: StatementFile, out: boolean) => {
      const some = lines.filter(({ amount }) => amount.startsWith('-') === out);
      const sum = some.reduce((all, { amount }) => all + BigInt(amount), 0n);
      return `${String(some.length)} lines, ${shown(out ? -sum : sum, places)}`;
    };
    const marked = heldTextOfRows(sheet.rows);
    let sha256 = file.sha256;
    /** Read from a paper by an AI: both balances have to be there. */
    const seen = marked !== null && isSeen(marked);
    let statement: StatementFile;
    let asking: StepAsking;
    /** What was said of the columns now, to be remembered. */
    let said: StatementLayout | null = null;
    if (marked !== null) {
      asking = {
        ...withFile,
        later: withFile.later!.filter(
          (one) => !['sign', 'opening', 'closing'].includes(one),
        ),
        choices: { ...withFile.choices, ...signs },
        fills: {},
        hints,
      };
      let printed: Readonly<Record<string, string>> = {};
      try {
        if (seen) {
          const paper = readSeen(marked, currency, places);
          statement = paper;
          ({ sha256, printed } = paper);
        } else
          statement = readOfx(marked, (code) => books.currencies[code] ?? null);
      } catch (error) {
        return refusedFile(asking, error);
      }
      if (statement.currency !== null && statement.currency !== currency)
        return {
          ...asking,
          problem: `This file is in ${statement.currency}, not in ${currency}. Choose that currency, or the right file.`,
        };
      const { closing } = statement;
      if (!answers.sign) {
        // Makers differ in the sign of what is owed: below nothing it is
        // clear, above it is asked.
        const units = closing && BigInt(closing.amount);
        const clear =
          units !== null && closing!.ends && (!account.owes || units <= 0n);
        return {
          ...asking,
          fills: {
            sign: 'in',
            ...printed,
            ...(clear && {
              closing: shown(account.owes ? -units : units, places).replaceAll(
                ',',
                '',
              ),
            }),
          },
          parts: [
            {
              kind: 'facts',
              rows: [
                {
                  label: `Money out, ${currency}`,
                  value: side(statement, true),
                },
                {
                  label: `Money in, ${currency}`,
                  value: side(statement, false),
                },
                ...(closing
                  ? [
                      {
                        label: `Balance on ${closing.day}, as the file writes it`,
                        value: shown(closing.amount, places),
                      },
                    ]
                  : []),
              ],
            },
          ],
          problem: seen
            ? 'The AI read this paper. Compare both balances with it, look whether money out and money in are the right way round, then go on.'
            : account.owes
              ? 'Look whether what was bought stands under money out. If it is the other way round, say that an amount without a minus is money out. Then go on.'
              : 'Look whether money out and money in are the right way round, then go on.',
        };
      }
      if (seen && !(answers.opening && answers.closing))
        return {
          ...asking,
          problem:
            'Fill in both balances as the paper prints them. Without them nobody can tell whether every line was read.',
        };
      if (answers.sign === 'out')
        statement = {
          ...statement,
          lines: statement.lines.map((line) => ({
            ...line,
            amount: (-BigInt(line.amount)).toString(),
          })),
        };
    } else {
      let read: ReturnType<typeof layoutOf>;
      try {
        read = layoutOf(sheet.rows, answers, account);
      } catch (error) {
        return refusedFile(withFile, error);
      }
      const columns = read.names.map((name) => ({ id: name, label: name }));
      asking = {
        ...withFile,
        later: withFile.later!.filter(
          (one) =>
            !['columns', 'opening', 'closing'].includes(one) &&
            !(read.asked && COLUMNS.includes(one)),
        ),
        choices: {
          ...withFile.choices,
          day: columns,
          amount: columns,
          out: columns,
          in: columns,
          words: columns,
          words2: columns,
          number: columns,
          days: choices(DAY_STYLES),
          ...signs,
          numbers: choices({ dot: '1,234.56', comma: '1.234,56' }),
        },
        fills: read.fills,
        hints,
      };
      if (!read.layout) return { ...asking, problem: read.problem };
      if (read.asked) said = read.layout;
      try {
        statement = statementOfTable(sheet.rows, read.layout, places);
      } catch (error) {
        return refusedFile(asking, error);
      }
    }
    if (!statement.lines.length)
      return { ...asking, problem: 'This file has no lines of a statement.' };
    const [opened, closed] = [answers.opening, answers.closing].map(
      (one) => one?.trim() ?? '',
    ) as [string, string];
    // Never of a paper that was read: only its balances say that every line was.
    const none = !seen && /^none$/iu.test(opened);
    if (none && closed && !/^none$/iu.test(closed))
      return {
        ...asking,
        problem:
          'You say that the file prints no balance, and one is filled in at the end. Take one of the two away.',
      };
    if (account.owes && !none && !(opened && closed))
      return {
        ...asking,
        problem:
          'Fill in both balances of the statement: what was owed at its start and at its end. The lines have to add up from the one to the other. If the file prints none, as a list from the middle of a month does, write “none” at the start.',
      };
    const balances: Record<string, string> = {};
    for (const [id, name] of [
      ['opening', 'openingBalance'],
      ['closing', 'closingBalance'],
    ] as const) {
      if (none || !answers[id]) continue;
      const units = balanceOf(answers[id], account, places);
      if (units === 'twoWays')
        return { ...asking, problem: twoWays(answers[id]) };
      if (units === null)
        return {
          ...asking,
          problem: `“${answers[id]}” is no balance in ${currency}.`,
        };
      balances[name] = units.toString();
    }
    const args = {
      bankAccountId: account.accountId,
      currency,
      way: seen ? 'read' : 'file',
      fileName: file.name,
      fileSha256: sha256,
      lines: statement.lines.map(({ day, amount, words, number }) => ({
        date: day,
        amount: Number(amount),
        description: words,
        ...(number && { number }),
      })),
      ...(account.owes && none && { noBalances: true }),
      ...Object.fromEntries(
        Object.entries(balances).map(([name, units]) => [name, Number(units)]),
      ),
    };
    if (args.lines.some(({ amount }) => !Number.isSafeInteger(amount)))
      return { ...asking, problem: 'An amount of this file is too large.' };
    const plain = await told<Plan>(view, company, args);
    if (!plain) return refused('notAllowed');
    if (plain.refused) return sentenceOf(plain.refused, plain.detail, places);
    const unsure = UNSURE.filter(({ verdict }) => plain.found[verdict]);
    // One answer decides all of a kind, so nobody gives one for lines that the
    // form cannot show: each has to be seen, with a tick of its own.
    const unseen = unsure
      .map(({ verdict }) => plain.found[verdict]!)
      .find(({ count, lines }) => count > lines.length);
    if (unseen)
      return {
        ...asking,
        problem: `${unseen.count.toLocaleString('en-US')} lines of this file have to be compared with lines that are here, one by one, and a form shows at most ${String(unseen.lines.length)}. Bring in a file of a shorter time. Nothing was kept.`,
      };
    const says = Object.fromEntries(
      unsure.flatMap(({ ask: one }): [string, unknown][] =>
        answers[one]
          ? [
              [one, answers[one]],
              ...(answers[`${one}But`]
                ? ([[`${one}But`, tickedIn(answers[`${one}But`]!)]] as [
                    string,
                    unknown,
                  ][])
                : []),
            ]
          : [],
      ),
    );
    const open = unsure.find(({ ask: one }) => !answers[one]);
    const questions: StepAsking = {
      ...asking,
      parts: unsure.map(({ verdict, title }) =>
        tableOf(
          title,
          plain.found[verdict]!.lines,
          plain.found[verdict]!.count,
          places,
        ),
      ),
      later: asking.later!.filter(
        (one) =>
          !unsure.some(({ ask: id }) => one === id || one === `${id}But`),
      ),
      choices: {
        ...asking.choices,
        ...Object.fromEntries(
          unsure.flatMap(({ ask: one, answers: said, verdict }) => [
            [one, choices(said)],
            [
              `${one}But`,
              plain.found[verdict]!.lines.map((line) => ({
                id: line.line === null ? line.lineId! : String(line.line),
                label: `${line.day} ${line.words}`,
                detail: shown(line.amount, places),
              })),
            ],
          ]),
        ),
      },
      problem: open?.problem ?? null,
    };
    if (open || !given.filled) return questions;
    const agreedArgs = unsure.length ? { ...args, says } : args;
    const plan = unsure.length
      ? await told<Plan>(view, company, agreedArgs)
      : plain;
    if (!plan) return refused('notAllowed');
    if (plan.refused) return sentenceOf(plan.refused, plan.detail, places);
    const of = (verdict: string) => plan.found[verdict]?.count ?? 0;
    const before = plan.cameBefore
      ? [`A file with the same content came in on ${plan.cameBefore.day}.`]
      : [];
    if (!of('new') && !of('changed') && !of('gone'))
      return {
        kind: 'nothing',
        says: ['Nothing in this file is new.', ...before].join(' '),
      };
    const held_ = of('bound');
    if (held_) return sentenceOf('bank.lineBound', undefined, places);
    return reviewed(
      view,
      operation,
      company,
      places,
      {
        ...agreedArgs,
        act: 'bringIn',
        expectedPlan: plan.expectedPlan,
        ...(said && { layout: said }),
      },
      [
        {
          kind: 'facts',
          rows: [
            { label: 'Account', value: nameOf(account) },
            { label: 'File', value: file.name },
            { label: `Money out, ${currency}`, value: side(statement, true) },
            { label: `Money in, ${currency}`, value: side(statement, false) },
            ...(
              [
                ['openingBalance', 'start'],
                ['closingBalance', 'end'],
              ] as const
            ).flatMap(([name, when]) =>
              balances[name] === undefined
                ? []
                : [
                    {
                      label: atThe(account, when, currency),
                      value: asPaper(account, balances[name], places),
                    },
                  ],
            ),
            { label: 'New lines', value: String(of('new')) },
            { label: 'Here already', value: String(of('here')) },
            ...(of('changed')
              ? [
                  {
                    label: 'Stand for a line that changed',
                    value: String(of('changed')),
                  },
                ]
              : []),
            ...(of('gone')
              ? [{ label: 'Withdrawn', value: String(of('gone')) }]
              : []),
          ],
        },
        ...(
          [
            ['new', 'New'],
            ['changed', 'Changed'],
            ['gone', 'Withdrawn'],
          ] as const
        ).flatMap(([verdict, title]) =>
          of(verdict)
            ? [
                tableOf(
                  title,
                  plan.found[verdict]!.lines,
                  of(verdict),
                  places,
                  verdict === 'changed',
                ),
              ]
            : [],
        ),
        {
          kind: 'follows',
          sentences: [
            ...(seen
              ? [
                  'An AI read these lines. That they add up from the one balance to the other says that the amounts together are right, not each day and each word: compare them with the paper before you say yes.',
                ]
              : []),
            'If money out and money in are the wrong way round, go back and turn the sign.',
            'Nothing is posted to the books. The file itself is not kept.',
            ...(plan.late
              ? [
                  `${String(plan.late)} of the new lines lie in days that a reconciliation covers without them. They come in and stand on none; the next one asks for them.`,
                ]
              : []),
            ...(statement.empty.length
              ? [
                  `${String(statement.empty.length)} rows with an amount of nothing are left out.`,
                ]
              : []),
            ...before,
            ...(account.owes && none
              ? [
                  'The file prints no balance, so nobody can tell whether a line is missing. The statement stands as not checked until a reconciliation covers its days.',
                ]
              : []),
          ],
        },
      ],
      { expectedPlan: plan.expectedPlan, balances },
      [
        `${String(of('new') + of('changed'))} lines came in. ${String(of('here'))} were here already.`,
      ],
    );
  };

  const nameAccount: StepEngine['read'] = async (
    view,
    thing,
    answers,
    { filled },
  ) => {
    const operation = operationOf(view);
    if (!operation) return refused('unavailable');
    const { company, account, ask } = await opening(
      view,
      operation,
      thing,
      answers,
      () => true,
    );
    if (!filled || !account) return ask;
    const takes = answers.takes!;
    const kinds =
      takes === 'yes' &&
      (await holding(view, company, {
        account: account.accountId,
        from: '0001-01-02',
      }));
    const waits =
      kinds &&
      kinds.accounts.some(
        (one) => one.accountId === account.accountId && one.waits,
      );
    if ((takes === 'yes') === account.takes)
      return {
        kind: 'nothing',
        says: account.takes
          ? `${nameOf(account)} takes statement lines already.`
          : `${nameOf(account)} takes no statement lines already.`,
      };
    return reviewed(
      view,
      operation,
      company,
      2,
      { act: 'nameAccount', bankAccountId: account.accountId, takes },
      [
        {
          kind: 'changes',
          rows: [
            {
              label: nameOf(account),
              now: account.takes ? 'Takes statement lines' : 'Takes none',
              becomes: takes === 'yes' ? 'Takes statement lines' : 'Takes none',
            },
          ],
        },
        {
          kind: 'follows',
          sentences:
            takes === 'yes'
              ? [
                  'Its statements can come in, it can be compared with them, and money can be moved between it and your other accounts that have statements.',
                  'What the books hold on it shows as not matched until its lines are here.',
                  ...(waits
                    ? [
                        'It is an account for costs still owed. Counted by when paid, what is bought on it counts on the day it is paid, not on its own day. Either way it counts once.',
                      ]
                    : []),
                ]
              : ['Lines that came stay, and nothing new comes in.'],
        },
      ],
      { account: account.accountId, takes },
      ['It is done.'],
    );
  };

  const takeBack: StepEngine['read'] = async (
    view,
    thing,
    answers,
    { filled },
  ) => {
    const operation = operationOf(view);
    if (!operation || !thing.company || !thing.rowId)
      return refused('unavailable');
    if (!filled) return { kind: 'ask', parts: [], starts: {}, problem: null };
    const seen = await told<{
      refused?: string;
      state: string;
      fileName: string | null;
      account: string;
      currency: string;
      minorUnit: number;
      firstDay: string | null;
      lastDay: string | null;
      ofReconciliation: boolean;
      ofConnection: boolean;
      connectionFirst: string | null;
      lines: number;
      total: string;
      bound: number;
      back: number;
      again: readonly string[];
      cameAgain: string | null;
    }>(view, thing.company, { importId: thing.rowId });
    if (!seen) return refused('notAllowed');
    if (seen.refused) return refused('notFound');
    if (seen.state !== 'stands')
      return sentenceOf('bank.importTakenBack', undefined, 0);
    if (seen.ofReconciliation)
      return sentenceOf('bank.importOfReconciliation', undefined, 0);
    if (seen.ofConnection)
      return sentenceOf('bank.importOfConnection', undefined, 0);
    if (seen.connectionFirst)
      return sentenceOf('bank.importConnectionFirst', seen.connectionFirst, 0);
    if (seen.cameAgain)
      return sentenceOf('bank.importCameAgain', seen.cameAgain, 0);
    const { papers, made } = (await lookup<{
      readonly papers: number;
      readonly made: number;
    }>(view, thing.company, { importId: thing.rowId })) ?? {
      papers: 0,
      made: 0,
    };
    // A paper that a person put on a line goes along to the right file; a line
    // that something was made of holds its statement. Which one, before the yes.
    if (seen.bound && made)
      return refused(
        'refused',
        [
          `${String(seen.bound)} lines of this statement hold it. Something was made of ${String(made)} of them, such as a paper that was asked for: undo that first, on the list of what was made from rows.`,
          ...(seen.bound > made
            ? [
                'The others stand in a reconciliation or are matched: discard that one, or undo the matches.',
              ]
            : []),
          ...(papers
            ? [
                `The ${String(papers)} papers that were put on lines by hand hold nothing back: they go along to the right file.`,
              ]
            : []),
          'Nothing was taken back.',
        ].join(' '),
      );
    if (seen.bound) return sentenceOf('bank.linesBound', String(seen.bound), 0);
    return reviewed(
      view,
      operation,
      thing.company,
      seen.minorUnit,
      { act: 'takeBack', importId: thing.rowId, reason: answers.reason },
      [
        {
          kind: 'facts',
          rows: [
            { label: 'Statement', value: seen.fileName ?? 'Typed' },
            { label: 'Account', value: seen.account },
            {
              label: 'Days',
              value: `${seen.firstDay ?? ''} to ${seen.lastDay ?? ''}`,
            },
            { label: 'Lines that go', value: String(seen.lines) },
            {
              label: `They come to, ${seen.currency}`,
              value: shown(seen.total, seen.minorUnit),
            },
          ],
        },
        {
          kind: 'follows',
          sentences: [
            ...(seen.back
              ? [
                  `${String(seen.back)} lines that it had changed or withdrawn stand again as they were.`,
                ]
              : []),
            ...(seen.again.length
              ? [
                  `These came later and showed the same days, and brought none of these lines, because they were here: ${seen.again.join(', ')}. Bring them in again afterwards.`,
                ]
              : []),
            ...(papers
              ? [
                  `${String(papers)} papers are on these lines. When the right file comes in, each goes to the one line of the same number, or of the same day, amount and words. Where several fit, it has to be put on its line again.`,
                ]
              : []),
            'The same file may come in again.',
          ],
        },
      ],
      { importId: thing.rowId, seen, papers },
      [`${String(seen.lines)} lines were taken back.`],
    );
  };

  /** BANK-LINK-1: a row of a connection that waits for a person. */
  const answerRow: StepEngine['read'] = async (
    view,
    thing,
    answers,
    { filled },
  ) => {
    const operation = operationOf(view);
    if (!operation || !thing.company || !thing.rowId)
      return refused('unavailable');
    const seen = await told<{
      account: string;
      currency: string;
      minorUnit: number;
      why: string | null;
      stand: string;
      rows: readonly {
        readonly rowId: string;
        readonly version: number;
        readonly day: string;
        readonly amount: string;
        readonly words: string;
        readonly goes: boolean;
        readonly here: null | {
          readonly day: string;
          readonly amount: string;
          readonly words: string;
        };
      }[];
    }>(view, thing.company, { outsideRow: thing.rowId });
    if (!seen) return refused('notFound');
    const [row, ...others] = seen.rows;
    if (seen.stand !== 'waits' || seen.why === 'new' || !row)
      return { kind: 'nothing', says: 'This row waits for no answer.' };
    const offered = rowAnswers(seen.why!);
    const one = (line: { day: string; amount: string; words: string }) =>
      `${line.day}, ${shown(line.amount, seen.minorUnit)}, ${line.words || 'no words'}`;
    const chosen = [
      row,
      ...others.filter(({ rowId }) => ticksOf(answers.more).has(rowId)),
    ];
    const table: StepPart = {
      kind: 'table',
      columns: [
        { label: `What the service says now, ${seen.currency}` },
        { label: 'The line here' },
      ],
      rows: (filled ? chosen : [row]).map((line) => [
        `${line.goes ? 'Taken back: ' : ''}${one(line)}`,
        line.here ? one(line.here) : 'None',
      ]),
    };
    if (!filled || !offered.some(({ id }) => id === answers.answer))
      return {
        kind: 'ask',
        parts: [table],
        starts: {},
        choices: {
          answer: offered,
          more: others.map((line) => ({
            id: line.rowId,
            label: one(line),
            ...(line.here && { detail: `Here: ${one(line.here)}` }),
          })),
        },
        problem: filled ? 'Say what it is.' : null,
      };
    const args = {
      act: 'answerRows',
      answer: answers.answer,
      rows: chosen.map(({ rowId, version }) => ({
        rowId,
        version: String(version),
      })),
    };
    return reviewed(
      view,
      operation,
      thing.company,
      seen.minorUnit,
      args,
      [
        { kind: 'facts', rows: [{ label: 'Account', value: seen.account }] },
        table,
        {
          kind: 'follows',
          sentences: [
            offered.find(({ id }) => id === answers.answer)!.label + '.',
            'Nothing is posted to the books.',
          ],
        },
      ],
      { args, chosen },
      [
        chosen.length === 1
          ? 'The row is answered.'
          : `${String(chosen.length)} rows are answered.`,
      ],
    );
  };

  const start: StepEngine['read'] = async (
    view,
    thing,
    answers,
    { filled },
  ) => {
    const operation = operationOf(view);
    if (!operation) return refused('unavailable');
    const { company, books, account, ask } = await opening(
      view,
      operation,
      thing,
      answers,
      ({ takes }) => takes,
    );
    if (!books || !account) return { ...ask, later: ['late'] };
    const currency = (answers.currency ?? '').toUpperCase();
    const places = books.currencies[currency];
    if (places === undefined)
      return {
        ...ask,
        later: ['late'],
        ...(answers.currency && {
          problem: `The books know no currency “${currency}”.`,
        }),
      };
    const args = {
      bankAccountId: account.accountId,
      currency,
      periodStart: answers.from,
      periodEnd: answers.to,
    };
    const seen = await told<{
      finishedThrough: string | null;
      closing: string | null;
      lines: number;
      total: string;
      late: readonly {
        readonly lineId: string;
        readonly day: string;
        readonly amount: string;
        readonly words: string;
      }[];
    }>(view, company, { start: args });
    if (!seen) return refused('notAllowed');
    const asking: StepAsking = {
      ...ask,
      later: seen.late.length ? [] : ['late'],
      choices: {
        ...ask.choices,
        late: seen.late.map(({ lineId, day, words, amount }) => ({
          id: lineId,
          label: `${day} ${words}`,
          detail: shown(amount, places),
        })),
      },
      fills: seen.finishedThrough
        ? {
            from: new Date(Date.parse(seen.finishedThrough) + 86_400_000)
              .toISOString()
              .slice(0, 10),
            opening: asPaper(account, seen.closing!, places).replaceAll(
              ',',
              '',
            ),
          }
        : {},
      hints: [
        ...(account.owes
          ? [
              'On this account a balance is what is owed, as its paper writes it.',
            ]
          : []),
        ...(seen.late.length
          ? [
              'Tick only those that stand on this very statement. The others wait.',
            ]
          : []),
      ],
    };
    if (!filled) return asking;
    const from = balanceOf(answers.opening!, account, places);
    const to = balanceOf(answers.closing!, account, places);
    if (from === 'twoWays' || to === 'twoWays')
      return {
        ...asking,
        problem: twoWays(
          from === 'twoWays' ? answers.opening! : answers.closing!,
        ),
      };
    if (from === null || to === null)
      return {
        ...asking,
        problem: `Write both balances in ${currency}, like 1200.50.`,
      };
    const late = tickedIn(answers.late ?? '');
    const ticked = seen.late.filter(({ lineId }) => late.includes(lineId));
    const total = ticked.reduce(
      (all, { amount }) => all + BigInt(amount),
      BigInt(seen.total),
    );
    if (to - from !== total)
      return {
        ...asking,
        problem: `The balances differ by ${shown(to - from, places)}, and the ${String(seen.lines + ticked.length)} lines come to ${shown(total, places)}: ${shown(to - from - total, places)} is missing. Bring in what is missing, or look at the days and the balances.`,
      };
    return reviewed(
      view,
      operation,
      company,
      places,
      {
        ...args,
        openingBalance: Number(from),
        closingBalance: Number(to),
        late,
      },
      [
        {
          kind: 'facts',
          rows: [
            { label: 'Account', value: nameOf(account) },
            { label: 'Days', value: `${answers.from!} to ${answers.to!}` },
            { label: 'Lines', value: String(seen.lines + ticked.length) },
            {
              label: atThe(account, 'start', currency),
              value: asPaper(account, from, places),
            },
            {
              label: atThe(account, 'end', currency),
              value: asPaper(account, to, places),
            },
          ],
        },
        {
          kind: 'follows',
          sentences: [
            'Its lines are then matched with the books. While it is open or finished, none of them changes.',
          ],
        },
      ],
      { args, from: from.toString(), to: to.toString(), late, seen },
      ['The reconciliation is started.'],
    );
  };

  /** CARD-1: whose accounts are, and what a new word on it would show. Null for
   * who may not say it. */
  const lookup = async <T>(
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
            'SELECT platform.bank_paper_lookup($1,$2,$3,$4) AS told',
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
  const holding = (
    view: RequestRuntimeView,
    company: string,
    about: Readonly<Record<string, string>> = {},
  ) =>
    lookup<{
      /** The lines from the day on, until another holds it. */
      readonly lines: number;
      /** Whom the link names now. */
      readonly names: string | null;
      readonly accounts: readonly {
        readonly accountId: string;
        readonly code: string;
        readonly label: string;
        readonly waits: boolean;
        readonly held: readonly {
          readonly holderId: string;
          /** Null where it was said that nobody holds it from that day. */
          readonly recordId: string | null;
          readonly from: string;
        }[];
      }[];
    }>(view, company, { holder: true, ...about });
  const holderRead =
    (act: 'sayHolder' | 'unsayHolder'): StepEngine['read'] =>
    async (view, thing, answers, { filled }) => {
      const operation = operationOf(view);
      const { company, entityId, recordId } = thing;
      if (!operation || !company || !entityId || !recordId)
        return refused('unavailable');
      const told = await holding(view, company);
      if (!told) return refused('notAllowed');
      if (
        (await recordReadState(queryGateway, view, {
          recordType: entityId,
          recordId,
          companyId: company,
        })) !== 'read'
      )
        return refused('notFound');
      const called = (
        await readRecordLabels(
          queryGateway,
          view,
          entityId,
          [recordId],
          company,
        )
      ).get(recordId)!;
      const own: StepPart = {
        kind: 'facts',
        rows: [
          { label: 'Record', value: { entityId, recordId, label: called } },
        ],
      };
      const name = ({ code, label }: { code: string; label: string }) =>
        `${code} ${label}`;
      if (act === 'unsayHolder') {
        const mine = told.accounts.flatMap((account) =>
          account.held
            .filter(
              (one, at) =>
                (one.recordId ?? account.held[at - 1]?.recordId) === recordId,
            )
            .map((one) => ({
              id: one.holderId,
              label: `${name(account)}, ${one.recordId ? 'from' : 'held by nobody from'} ${one.from}`,
              nobody: !one.recordId,
            })),
        );
        if (!mine.length)
          return { kind: 'nothing', says: 'This record holds no account.' };
        const chosen = mine.find(({ id }) => id === answers.held);
        if (!filled || !chosen)
          return {
            kind: 'ask',
            parts: [own],
            starts: { ...(mine.length === 1 && { held: mine[0]!.id }) },
            choices: {
              held: mine.map(({ id, label }) => ({ id, label })),
            },
            problem: null,
          };
        return reviewed(
          view,
          operation,
          company,
          2,
          { act, holderId: chosen.id },
          [
            {
              kind: 'changes',
              rows: [
                {
                  label: chosen.label,
                  now: chosen.nobody ? 'Nobody' : called,
                  becomes: '',
                },
              ],
            },
            {
              kind: 'follows',
              sentences: [
                'Its lines go back to who held the account before that day, if anybody did.',
                ...(chosen.nobody
                  ? []
                  : [
                      'If the card or the account was only handed back, say instead under “Whose account this is” that nobody holds it from that day: the older days then stay as they are.',
                    ]),
                'The lines and their papers stay.',
              ],
            },
          ],
          { held: chosen.id },
          ['It is taken back.'],
        );
      }
      const { people, links } = await personLinksOf(pool, view, entityId);
      const ask: StepAsking = {
        kind: 'ask',
        parts: [own],
        starts: {
          ...(told.accounts.length === 1 && {
            account: told.accounts[0]!.accountId,
          }),
          ...(links.length === 1 && { link: links[0]!.id }),
        },
        choices: {
          account: told.accounts.map((one) => ({
            id: one.accountId,
            label: name(one),
            ...(one.held.length && {
              detail: `held by ${one.held.at(-1)!.recordId ? 'a record' : 'nobody'} from ${one.held.at(-1)!.from}`,
            }),
          })),
          link: [...links, NOBODY],
        },
        hints: told.accounts.length
          ? []
          : [
              'No account of this company takes statement lines. Say first which one does.',
            ],
        problem: null,
      };
      const account = told.accounts.find(
        ({ accountId }) => accountId === answers.account,
      );
      const link = links.find(({ id }) => id === answers.link);
      const nobody = answers.link === NOBODY.id;
      if (!filled || !account || !(link || nobody)) return ask;
      if (account.held.some(({ from }) => from === answers.from))
        return sentenceOf('bank.accountHeld', undefined, 0);
      const next = account.held.find(({ from }) => from > answers.from!);
      const days = next
        ? `From ${answers.from!} until the day before ${next.from}`
        : `From ${answers.from!}`;
      if (!link) {
        const free = await holding(view, company, {
          account: account.accountId,
          from: answers.from!,
        });
        if (!free) return refused('notAllowed');
        return reviewed(
          view,
          operation,
          company,
          2,
          { act, bankAccountId: account.accountId, fromDay: answers.from },
          [
            {
              kind: 'facts',
              rows: [
                { label: 'Account', value: name(account) },
                { label: 'Held by', value: 'Nobody' },
                {
                  label: 'Lines of those days so far',
                  value: String(free.lines),
                },
                { label: 'Days', value: days },
              ],
            },
            {
              kind: 'follows',
              sentences: [
                'Whoever held it before that day keeps seeing the lines of their own days, and none from that day on.',
              ],
            },
          ],
          {
            account: account.accountId,
            link: NOBODY.id,
            from: answers.from,
            held: account.held,
          },
          ['It is said.'],
        );
      }
      const seen = await holding(view, company, {
        account: account.accountId,
        from: answers.from!,
        entityId,
        recordId,
        relationId: link.id,
      });
      if (!seen) return refused('notAllowed');
      if (!seen.names || !people)
        return sentenceOf('bank.holderNamesNobody', undefined, 0);
      const names = await readRecordLabels(
        queryGateway,
        view,
        people,
        [seen.names],
        company,
      );
      const who = {
        entityId: people,
        recordId: seen.names,
        label: names.get(seen.names)!,
      };
      return reviewed(
        view,
        operation,
        company,
        2,
        {
          act,
          bankAccountId: account.accountId,
          entityId,
          recordId,
          relationId: link.id,
          personId: seen.names,
          fromDay: answers.from,
        },
        [
          own,
          {
            kind: 'facts',
            rows: [
              { label: 'Account', value: name(account) },
              { label: link.label, value: who },
              {
                label: 'Lines of those days so far',
                value: String(seen.lines),
              },
              {
                label: 'Days',
                value: days,
              },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              'The person sees day, words and amount of the lines of those days, and no balance.',
              'If this record names somebody else later, nobody sees them until you say it again.',
            ],
          },
        ],
        {
          account: account.accountId,
          link: link.id,
          from: answers.from,
          held: account.held,
          names: seen.names,
        },
        ['It is said.'],
      );
    };

  const engineOf = (
    kind: string,
    read: StepEngine['read'],
    onlyOwn = false,
  ): StepEngine =>
    Object.freeze({
      kind,
      may: async (view, thing, { company }) => {
        const operation = operationOf(view);
        if (!operation) return false;
        const one = company || companyOf(operation, thing);
        const way = one ? await wayIn(view, operation, one) : null;
        return one
          ? way === 'own' || (way === 'tick' && !onlyOwn)
          : (await own(view, operation, [])).length > 0;
      },
      companies: async (view) => {
        const operation = operationOf(view);
        return operation
          ? (await own(view, operation, [])).map(({ id }) => id)
          : [];
      },
      read,
    } satisfies StepEngine);
  return [
    // Which accounts have statements is a setting of the books: not by a tick.
    engineOf('nameStatementAccount', nameAccount, true),
    {
      ...engineOf('bringInStatement', bringIn),
      paper: { ...STATEMENT_ASKED, held: heldSeen },
    },
    engineOf('takeStatementBack', takeBack),
    engineOf('startFromLines', start),
    engineOf('answerRow', answerRow),
    // Who may see lines is a setting of the books: not by a tick.
    engineOf('sayHolder', holderRead('sayHolder'), true),
    engineOf('unsayHolder', holderRead('unsayHolder'), true),
  ];
}
