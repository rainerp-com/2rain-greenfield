/**
 * MADE-COST-1: the three acts of a record's gathered cost, behind the
 * catalogue: which costs its company uses, what it cost so far put on the
 * account where it waits, and that taken back. The ledger works every figure
 * out and asks every right (migration 0406); this half reads its answer to the
 * person and gives it their yes. It knows no record type and no account.
 */
import type { Pool } from 'pg';

import {
  type GatheredCostAct,
  type GatheredLine,
  gatheredCostOperation,
  PARTS_LINE,
} from '../../canonical-model/src/gathered-cost.js';
import {
  costTold,
  costWarnings,
  finishMoney,
  stockFinishSentence,
  type CostTold,
} from '../../canonical-model/src/stock-finish.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { booksRefused } from './books-refused.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

interface WayLine {
  readonly line: string;
  readonly account?: string;
  readonly waits?: string;
  readonly value?: string;
  readonly currency?: string;
  readonly accountName?: string | null;
  readonly waitsName?: string | null;
  /** What it was called when it was chosen. */
  readonly label?: string;
}
interface Ways {
  readonly revision: number;
  readonly today: string;
  readonly closedThrough: string | null;
  readonly design: readonly GatheredLine[];
  /** The newest first. */
  readonly ways: readonly {
    readonly from: string;
    readonly lines: readonly WayLine[];
  }[];
  /** Each waiting account, in the books and by the records. */
  readonly standing?: readonly {
    readonly name: string;
    readonly currency: string;
    readonly scale: number;
    readonly books: string;
    readonly records: string;
  }[];
  readonly accounts?: readonly {
    readonly id: string;
    readonly code: string;
    readonly label: string;
    readonly waits: boolean;
  }[];
}
interface WaitPlan {
  readonly act: 'put' | 'back';
  readonly digest: string;
  readonly revision: number;
  readonly day: string;
  readonly currency: string;
  readonly scale: number;
  readonly total: string;
  readonly nothingLeft: boolean;
  /** Null, with the reason, while the other figures cannot be worked out. */
  readonly told: CostTold | null;
  readonly problem: string | null;
  /** Its costs changed, and on the accounts nothing did. */
  readonly cancels: boolean;
  readonly rows: readonly {
    readonly code: string;
    readonly label: string;
    readonly side: 'D' | 'C';
    readonly amount: string;
    readonly for?: string;
  }[];
}

const PARTS = 'Parts and bills';
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
/** What the ledger refuses, in its own words. */
const whyNot = (error: unknown): StepRefused => {
  const message = error instanceof Error ? error.message : '';
  if (message === 'ledger.unavailable') return refused('notAllowed');
  if (
    message === 'ledger.staleRevision' ||
    message === 'stockFinish.reviewChanged'
  )
    return refused('changed');
  const sentence = stockFinishSentence(message);
  if (sentence)
    return refused(
      /nothing(?:New|Waits)/u.test(message) ? 'nothing' : 'notNow',
      sentence,
    );
  const books = booksRefused(error);
  if (books) return refused('refused', books);
  throw error;
};
/** `lines.0.account` and its like, a line each, in their order. */
function linesOf(answers: StepAnswers): Record<string, string>[] {
  const lines = new Map<number, Record<string, string>>();
  for (const [key, value] of Object.entries(answers)) {
    const [, at, ask] = /^lines\.(\d+)\.(\w+)$/u.exec(key) ?? [];
    if (at && ask && value.trim())
      lines.set(Number(at), {
        ...lines.get(Number(at)),
        [ask]: value.trim(),
      });
  }
  return [...lines].sort(([a], [b]) => a - b).map(([, line]) => line);
}
/** The last day of the month before `today`. */
const monthBefore = (today: string) =>
  new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 0),
  )
    .toISOString()
    .slice(0, 10);

export function gatheredCostEngines(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
}): readonly StepEngine[] {
  const { pool, operationGateway, mediation } = options;
  const operationOf = (
    view: RequestRuntimeView,
    thing: StepThing,
    act: GatheredCostAct,
  ): string | undefined => {
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const found = gatheredCostOperation({ operations }, thing.entityId, act);
    return found && String(found.operationId);
  };
  const ask = async <T>(
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ): Promise<T> =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (await client.query<{ told: T }>(sql, [...values])).rows[0]!.told,
      'read committed',
    );
  const waysOf = (
    view: RequestRuntimeView,
    thing: StepThing,
    act: GatheredCostAct,
  ): Promise<Ways> =>
    ask(view, 'SELECT platform.cost_ways_read($1,$2,$3) AS told', [
      view.release.releaseId,
      operationOf(view, thing, act) ?? '',
      thing.recordId,
    ]);
  const may = async (
    view: RequestRuntimeView,
    thing: StepThing,
    act: GatheredCostAct,
  ): Promise<boolean> => {
    const operationId = operationOf(view, thing, act);
    if (!operationId || !thing.company) return false;
    if (
      (await operationGateway.previewTaskEligibility(
        view as never,
        [operationId],
        thing.company,
      )) !== 'eligible'
    )
      return false;
    // On a list there is no record to ask about yet; the press asks each one.
    if (!thing.recordId) return true;
    return waysOf(view, thing, act).then(
      () => true,
      (error: unknown) => {
        if ((error as Error).message === 'ledger.unavailable') return false;
        throw error;
      },
    );
  };
  const press = async (
    view: RequestRuntimeView,
    thing: StepThing,
    act: GatheredCostAct,
    input: ImmutableJsonValue,
    requestKey: string,
    says: string,
  ): Promise<StepDone | StepRefused> => {
    const operationId = operationOf(view, thing, act)!;
    try {
      const done = await operationGateway.invoke(
        view as never,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as never,
          idempotencyKey: requestKey,
          // The person's one yes covers what `agreed` holds.
          confirmationGrant: mediation.issueConfirmationGrant(
            view as never,
            operationId,
            input as never,
          ),
        },
        mediation.issueInvocation(
          view as never,
          'UI',
          thing.company ?? undefined,
        ),
      );
      return done.outcome === 'succeeded'
        ? { kind: 'done', says: [says] }
        : refused('unavailable');
    } catch (error) {
      return whyNot(error);
    }
  };

  const chooseCosts: StepEngine = {
    kind: 'chooseCosts',
    may: (view, thing) => may(view, thing, 'choose'),
    async read(view, thing, answers, { filled }) {
      let ways: Ways;
      try {
        ways = await waysOf(view, thing, 'choose');
      } catch (error) {
        return whyNot(error);
      }
      const { design, accounts = [], today, closedThrough } = ways;
      const [now] = ways.ways;
      const named = [
        { line: PARTS_LINE, label: PARTS, kind: 'parts' as const },
        ...design,
      ];
      const labelOf = (id: string) =>
        named.find(({ line }) => line === id)?.label ??
        now?.lines.find(({ line }) => line === id)?.label ??
        'A cost taken off';
      const account = (id: string | undefined) => {
        const found = accounts.find((one) => one.id === id);
        return found ? `${found.code} ${found.label}` : '';
      };
      const told = (title: string, lines: readonly WayLine[]): StepPart => ({
        kind: 'table',
        title,
        columns: [
          { label: 'Cost' },
          { label: 'It leaves' },
          { label: 'How much', figures: true },
          { label: 'Meanwhile it waits on' },
        ],
        rows: lines.map((one) => [
          labelOf(one.line),
          account(one.account) ||
            (one.accountName ?? '') ||
            'Where it is booked',
          one.value === undefined
            ? (one.currency ?? '')
            : one.currency
              ? `${one.currency} ${one.value} an hour`
              : `${one.value} %`,
          account(one.waits) ||
            (one.waitsName ?? '') ||
            'No account: it stays where it is',
        ]),
      });
      if (!filled) {
        // What is chosen now, else every line, with no account named for anybody.
        // One that left the design is told above, and cannot be chosen again.
        const lines: readonly WayLine[] =
          now?.lines.filter(({ line }) =>
            named.some((one) => one.line === line),
          ) ?? named.map(({ line }) => ({ line }));
        return {
          kind: 'ask',
          parts: [
            ...(now ? [told(`Chosen now, from ${now.from}`, now.lines)] : []),
            ...(ways.standing?.length
              ? [
                  {
                    kind: 'follows' as const,
                    title: 'What waits now',
                    sentences: ways.standing.map((one) => {
                      const apart = BigInt(one.books) - BigInt(one.records);
                      return `${one.name}: ${finishMoney(one.records, one)} waits for records, and ${finishMoney(one.books, one)} stands there in the books.${apart ? ` ${finishMoney(String(apart), one)} of it belongs to no record: look for a journal by hand.` : ''}`;
                    }),
                  },
                ]
              : []),
          ],
          starts: {
            from: today,
            ...Object.fromEntries(
              lines.flatMap((one, at) =>
                (['line', 'account', 'value', 'currency', 'waits'] as const)
                  .filter((key) => one[key] !== undefined)
                  .map((key) => [`lines.${String(at)}.${key}`, one[key]!]),
              ),
            ),
          },
          choices: {
            'lines.line': named.map(({ line, label }) => ({ id: line, label })),
            'lines.account': accounts
              .filter(({ waits }) => !waits)
              .map(({ id }) => ({ id, label: account(id) })),
            'lines.waits': accounts
              .filter(({ waits }) => waits)
              .map(({ id }) => ({ id, label: account(id) })),
          },
          hints: [
            ...(now
              ? []
              : [
                  'Recommended: every cost below, each waiting on an account of the kind Other current asset, for example “Being built”. That is how the accounting standards IAS 2, ASPE 3031 and ASC 330 see it: what is being made is an asset until it is finished.',
                ]),
            'Leave a line out and that cost stays out of what is made; the finish then says so.',
            'Hours leave the account your wages are booked on, so no wage counts twice. Book the wages with the shop or department too, if you look at results for each of them.',
            'A rate for a kind of work that only one person does tells what that person costs, to everybody who may read stock costs or journals.',
          ],
          problem: null,
        };
      }
      const from = answers.from ?? '';
      if (closedThrough !== null && from <= closedThrough)
        return refused(
          'day',
          `The books are closed through ${closedThrough}. Name a later day.`,
        );
      if (now && from < now.from)
        return refused(
          'day',
          `Something else is chosen from ${now.from}. Name that day or a later one.`,
        );
      const chosen: WayLine[] = [];
      for (const one of linesOf(answers)) {
        const own = named.find(({ line }) => line === one.line);
        if (!own)
          return refused(
            'line',
            `“${labelOf(one.line ?? '')}” is no longer a cost of this record type. Take its line off.`,
          );
        if (chosen.some(({ line }) => line === own.line))
          return refused('line');
        const amount = one.value?.replace(',', '.');
        const wants = own.kind === 'perHour' || own.kind === 'percent';
        if (own.kind !== 'parts' && !account(one.account))
          return refused(
            'line',
            `Name the account that “${own.label}” leaves. No account is chosen for you.`,
          );
        if (wants && !/^\d{1,9}(?:\.\d{1,4})?$/u.test(amount ?? ''))
          return refused(
            'value',
            own.kind === 'percent'
              ? `Say how many percent “${own.label}” is, for example 10.`
              : `Say how much “${own.label}” is for an hour, for example 15.00.`,
          );
        const currency = one.currency?.toUpperCase();
        const inMoney = own.kind === 'perHour' || own.kind === 'field';
        if (inMoney && !currency)
          return refused(
            'value',
            `Say in which currency “${own.label}” is, for example CAD.`,
          );
        chosen.push({
          line: own.line,
          ...(own.kind !== 'parts' && { account: one.account! }),
          ...(wants && { value: amount! }),
          ...(inMoney && { currency: currency! }),
          ...(one.waits && { waits: one.waits }),
        });
      }
      const input = {
        recordId: thing.recordId!,
        expectedRevision: ways.revision,
        arguments: { from, lines: JSON.stringify(chosen) },
      };
      const out = named.filter(
        ({ line }) =>
          line !== PARTS_LINE && !chosen.some((one) => one.line === line),
      );
      return {
        kind: 'review',
        parts: [
          { kind: 'facts', rows: [{ label: 'From', value: from }] },
          told('What goes into the cost', chosen),
          {
            kind: 'follows',
            sentences: [
              ...out.map(({ label }) => `${label} stays out of what is made.`),
              `Nothing booked before ${from} changes, and hours of an earlier day are not gathered.`,
              'It holds for this company alone.',
            ],
          },
        ],
        agreed: input,
        locks: null,
        run: ({ requestKey }) =>
          press(
            view,
            thing,
            'choose',
            input,
            requestKey,
            `From ${from} this company gathers its cost this way.`,
          ),
      };
    },
  };

  const move = (kind: 'costsWait' | 'costsBack'): StepEngine => {
    const act = kind === 'costsWait' ? 'put' : 'back';
    return {
      kind,
      may: (view, thing) => may(view, thing, 'wait'),
      async read(view, thing, { day = '', much = '' }, { filled }) {
        let ways: Ways;
        try {
          ways = await waysOf(view, thing, 'wait');
        } catch (error) {
          return whyNot(error);
        }
        const { today, closedThrough } = ways;
        if (act === 'put' && !ways.ways.length)
          return refused(
            'notNow',
            'This company has not said yet how the cost is gathered, so it waits on no account. Somebody who sets up its stock accounts chooses that first.',
          );
        if (!filled || !day) {
          const last = monthBefore(today);
          return {
            kind: 'ask',
            parts: [],
            starts: {
              day:
                act === 'put' &&
                (closedThrough === null || last > closedThrough)
                  ? last
                  : today,
            },
            hints: [
              ...(act === 'put'
                ? ['Only what is dated up to that day counts.']
                : []),
              ...(closedThrough
                ? [`The books are closed through ${closedThrough}.`]
                : []),
            ],
            problem: null,
          };
        }
        const typed = much.trim().replace(',', '.');
        if (typed && !/^\d{1,12}(?:\.\d{1,4})?$/u.test(typed))
          return refused('notNow', 'This is no amount.');
        let plan: WaitPlan;
        try {
          plan = await ask<WaitPlan>(
            view,
            'SELECT platform.cost_wait_review($1,$2,$3,$4,$5::date,$6) AS told',
            [
              view.release.releaseId,
              operationOf(view, thing, 'wait'),
              thing.recordId,
              act,
              day,
              typed || null,
            ],
          );
        } catch (error) {
          return whyNot(error);
        }
        // Why the rest cannot be told stops nothing that goes back.
        const told = plan.told
          ? costTold(plan.told, plan)
          : [stockFinishSentence(plan.problem ?? '') ?? ''].filter(Boolean);
        const warnings = plan.told ? costWarnings(plan.told, plan) : told;
        // What goods carry too much is named here too: nothing takes it back.
        if (!plan.rows.length)
          return refused(
            'nothing',
            [
              stockFinishSentence(
                `stockFinish.${plan.cancels ? 'cancels' : 'nothingNew'}`,
              )!,
              ...told,
            ].join(' '),
          );
        const money = (minor: string) => finishMoney(minor, plan);
        const back = plan.total.startsWith('-');
        const sum = money(plan.total.replace('-', ''));
        const marked = plan.rows.some((row) => row.for !== undefined);
        const input = {
          recordId: thing.recordId!,
          expectedRevision: plan.revision,
          arguments: { act, day, much: typed || null, digest: plan.digest },
        };
        return {
          kind: 'review',
          parts: [
            {
              kind: 'facts',
              rows: [
                { label: 'On', value: plan.day },
                {
                  label: back ? 'Goes back' : 'Waits from now on',
                  value: sum,
                },
              ],
            },
            {
              kind: 'table',
              title: 'What is posted',
              columns: [
                { label: 'Account' },
                { label: `Debit ${plan.currency}`, figures: true },
                { label: `Credit ${plan.currency}`, figures: true },
                ...(marked ? [{ label: 'For' }] : []),
              ],
              rows: plan.rows.map((row) => {
                const amount = money(row.amount).replace(
                  `${plan.currency} `,
                  '',
                );
                return [
                  `${row.code} ${row.label}`,
                  row.side === 'D' ? amount : '',
                  row.side === 'C' ? amount : '',
                  ...(marked ? [row.for ?? ''] : []),
                ];
              }),
            },
            {
              kind: 'follows',
              sentences: [
                ...(plan.nothingLeft && act === 'put'
                  ? [
                      'Nothing is left to finish here, so nothing is added and what still waits goes back.',
                    ]
                  : []),
                ...(act === 'back' && typed
                  ? [
                      'A part is taken from what waits as a whole, not from one bill. Putting the cost so far on its account again sets each cost right.',
                    ]
                  : []),
                ...told,
              ],
            },
          ],
          ...(warnings.length && { warnings }),
          revision: plan.revision,
          agreed: input,
          // The record, then the books of its company: found under its own locks.
          locks: null,
          run: ({ requestKey }) =>
            press(
              view,
              thing,
              'wait',
              input,
              requestKey,
              back
                ? `${sum} went back to where it came from.`
                : `${sum} more waits on its account, up to ${plan.day}.`,
            ),
        };
      },
    };
  };
  return [chooseCosts, move('costsWait'), move('costsBack')];
}
