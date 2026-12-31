/**
 * ACCRUE-1: the three presses on a row of "Expected and not here". No operation
 * carries their whole right, so THIS HALF ASKS IT: whoever drafts reads
 * everything every rule rests on, or a second draft for one thing could stand
 * unseen. A draft is made through the journal's own form, asked of the person's
 * rights, in ONE transaction with the row that takes the month (0442); what is
 * read again there stands under the company's key. No press takes an amount.
 */
import type { Pool, PoolClient } from 'pg';

import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import {
  noBillYetOf,
  fromMinor,
  numbersIn,
  type BoundNoBillYet,
} from '../../canonical-model/src/no-bill-yet.js';
import { restsWith } from '../../canonical-model/src/no-bill-yet-source.js';
import {
  endOfMonth,
  noBillYetNumbersProblem,
} from '../../canonical-model/src/no-bill-yet-work.js';
import { restsTogether } from '../../canonical-model/src/engine-sources.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import {
  monthOf,
  monthsOn,
  monthWords,
  repeatDayWords,
} from '../../canonical-model/src/monthly-books.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { restsAsker } from '../../runtime/src/engine-rests.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import { storageOf } from './charge-so-far.js';
import {
  alsoName,
  answersOf,
  amountWords,
  canDraft,
  minorUnitOf,
  noteWords,
  reachInside,
  reachOfPage,
  readNoBillYet,
  scopesOf,
  whyWords,
  costAccountOf,
  type NoBillYet,
  type NoBillYetAccount,
  keptOf,
  type NoBillYetReach,
  type NoBillYetThing,
  type FoundRow,
  TOO_MUCH,
  TOO_MUCH_WORDS,
} from './no-bill-yet-read.js';
import { postOf } from './journal-turn-back.js';
import {
  withRecordWrite,
  withRecordWriterChildRequest,
  writeTogether,
} from './record-writer-transaction.js';
import { journalShapeOf, type JournalShape } from './repeating-journals.js';
import type {
  StepAsking,
  StepChoice,
  StepDone,
  StepEngine,
  StepPart,
  StepReading,
  StepRefused,
  StepThing,
} from './step-engines.js';

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});

/** Whether this person may be told everything these rules rest on. */
export async function mayReadNoBillYet(
  queryGateway: SemanticQueryGateway,
  policy: CurrentPolicyGateway,
  view: RequestRuntimeView,
  company: string,
  rules: readonly BoundNoBillYet[],
): Promise<boolean> {
  const sources = view.engines?.sources ?? [];
  // A list that is not there any more has no right to ask, and tells nothing.
  if (
    !rules.length ||
    rules.some(
      ({ counted }) =>
        counted && !sources.some((one) => one.sourceId === counted.sourceId),
    )
  )
    return false;
  const allowed = await restsAsker(
    { gateway: queryGateway, policy },
    view,
    company,
  )(restsTogether(rules.map((rule) => restsWith(rule, sources))));
  return allowed !== null;
}
/** What is refused under the lock: nothing was written. */
class NoBillYetChanged extends Error {}

const LAST = 'northstar.no_bill_yet/v1';
interface Draft {
  readonly draftId: string;
  readonly number: number;
  readonly day: string;
  readonly back: string;
  readonly currency: string;
  readonly amount: string;
  readonly memo: string;
  readonly part: 'entry' | 'opposite';
  readonly of: string | null;
  /** What it is taken for, as the books of takes know it. */
  readonly takes: {
    readonly thing: string;
    readonly month: string;
    readonly end: string;
  };
  readonly lines: readonly {
    readonly account: string;
    readonly side: 'D' | 'C';
    readonly amount: string;
    /** Its job and its marks: an opposite carries those of its entry. */
    readonly marks?: Readonly<Record<string, string>>;
  }[];
}
/** The one draft a press on this row makes, with the account that was chosen. */
function draftOf(
  company: string,
  found: FoundRow,
  { kept }: NoBillYet,
  account: string,
  cost: NoBillYetAccount | null,
): Draft {
  const { thing, row, take } = found;
  const opposite = row.state === 'both';
  const part = opposite ? 'opposite' : 'entry';
  // What is known by itself is taken once for a month-end, for whatever month it
  // is said to be; the opposite goes to the very take of its entry.
  const takes = opposite
    ? { thing: take!.takenAs, month: take!.month, end: take!.end }
    : {
        thing: thing.key,
        month: thing.one ? row.end : row.month,
        end: row.end,
      };
  const number =
    1 +
    Math.max(
      0,
      ...kept.takes
        .filter(
          (one) =>
            one.rule === thing.rule.id &&
            one.takenAs === takes.thing &&
            one.month === takes.month &&
            one.end === takes.end &&
            one.part === part,
        )
        .map((one) => one.number),
    );
  const amount = fromMinor(row.amount!, minorUnitOf(thing.currency!));
  // Finished work is no secret of who bills it: it names its own record.
  const about = `${cost?.code ?? ''} ${cost?.label ?? ''}, ${monthWords(row.month)}`;
  return {
    // The same thing has the same draft, whoever presses first.
    draftId: openedRecordKey(
      company,
      JSON.stringify([
        LAST,
        thing.rule.id,
        takes.thing,
        takes.month,
        takes.end,
        part,
        number,
      ]),
    ),
    number,
    day: endOfMonth(row.end),
    back: monthsOn(row.end, 1),
    currency: thing.currency!,
    amount,
    // Whoever reads journals need not know whose bill is missing.
    memo: opposite
      ? `Takes entry ${String(take!.entry)} out of ${monthWords(row.end)}: ${row.paper ? 'the paper is here' : 'it is not owed there any more'}`
      : `Expected and not here: ${about}`,
    part,
    of: opposite ? take!.draft : null,
    takes,
    lines: opposite
      ? take!.lines!.map((line) => ({
          ...line,
          side: line.side === 'D' ? 'C' : 'D',
        }))
      : [
          { account: cost?.code ?? '', side: 'D', amount },
          { account, side: 'C', amount },
        ],
  };
}

export function noBillYetEngines({
  pool,
  policy,
  queryGateway,
  operationGateway,
  mediation,
}: {
  readonly pool: Pool;
  readonly policy: CurrentPolicyGateway;
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation'
  >;
}): readonly StepEngine[] {
  const rulesOf = (view: RequestRuntimeView) =>
    noBillYetOf(view.projections.surface.payload);
  const may = async (view: RequestRuntimeView, thing: StepThing) => {
    if (!thing.company) return false;
    const shape = journalShapeOf(view, await storageOf(pool, view));
    return (
      shape !== null &&
      (await operationGateway.previewTaskEligibility(
        view as never,
        [shape.create, shape.createLine],
        thing.company,
      )) === 'eligible' &&
      mayReadNoBillYet(queryGateway, policy, view, thing.company, rulesOf(view))
    );
  };
  const find = async (
    reach: NoBillYetReach,
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    { company, rowId }: StepThing,
  ) => {
    const all = await readNoBillYet(reach, view, storage, company!);
    if (all === TOO_MUCH) return TOO_MUCH;
    const found = all?.rows.find((one) => one.rowId === rowId);
    return all && found ? { all, found } : null;
  };
  const notThere = (now: typeof TOO_MUCH | null) =>
    now === TOO_MUCH ? refused('notNow', TOO_MUCH_WORDS) : refused('notFound');
  const facts = ({ thing, row }: FoundRow): StepPart => ({
    kind: 'facts',
    rows: [
      { label: 'What', value: thing.rule.label },
      ...(thing.party && thing.partyCalled !== null
        ? [
            {
              label: 'With whom',
              value: {
                entityId: thing.party.typeId,
                recordId: thing.party.id,
                label: thing.partyCalled,
              },
            },
          ]
        : []),
      ...(thing.account
        ? [
            {
              label: 'Account',
              value: `${thing.account.code} ${thing.account.label}`,
            },
          ]
        : []),
      { label: 'For the month', value: monthWords(row.month) },
      { label: 'Owed at', value: repeatDayWords(endOfMonth(row.end)) },
    ],
  });
  /** Every paper behind the amount, each to open. */
  const behind = ({ thing, row, papers }: FoundRow): StepPart => ({
    kind: 'table',
    title: 'What it is worked out from',
    columns: [
      { label: 'Month' },
      { label: 'Paper' },
      { label: 'Day' },
      ...(thing.currency
        ? [{ label: thing.currency, figures: true as const }]
        : []),
    ],
    rows: row.why.came.flatMap(({ month, paperIds }) =>
      paperIds.map((id) => {
        const paper = papers.get(id)!;
        return [
          monthWords(month),
          {
            entityId: paper.typeId,
            recordId: paper.id,
            label: paper.name,
          },
          paper.day,
          ...(thing.currency
            ? [
                paper.amount === null
                  ? ''
                  : fromMinor(paper.amount, minorUnitOf(thing.currency)),
              ]
            : []),
        ];
      }),
    ),
  });
  const say = (
    client: PoolClient,
    view: RequestRuntimeView,
    company: string,
    id: string,
    rule: string,
    about: string,
    kind: string,
    words: object,
  ) =>
    client.query(
      'SELECT platform.no_bill_yet_say($1,$2,$3,$4,$5,$6,$7::jsonb)',
      [
        view.release.releaseId,
        company,
        id,
        rule,
        about,
        kind,
        JSON.stringify(words),
      ],
    );
  const create = (
    view: RequestRuntimeView,
    company: string,
    operationId: string,
    idempotencyKey: string,
    input: ImmutableJsonValue,
  ) =>
    withRecordWriterChildRequest(view, async (child) => {
      const done = await operationGateway.invoke(
        child as never,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey,
          confirmationGrant: null,
        },
        mediation.issueInvocation(child as never, 'UI', company),
      );
      if (done.outcome !== 'succeeded')
        throw Object.assign(new Error('noBillYet.notAllowed'), {
          code: 'SEMANTIC_OPERATION_POLICY_DENIED',
        });
    });
  const write = async (
    view: RequestRuntimeView,
    company: string,
    shape: JournalShape,
    draft: Draft,
  ) => {
    const { roles, options } = shape;
    const marks = marksOf(view, shape.entityId);
    const ofLine = (one: Draft['lines'][number]) =>
      Object.fromEntries(
        marks.flatMap(({ kind, scope, relationId }) => {
          const id = one.marks?.[kind];
          return scope === 'line' && id ? [[relationId, id]] : [];
        }),
      );
    // A mark of the whole journal is that of any line that has one.
    const ofJournal = Object.fromEntries(
      marks.flatMap(({ kind, scope, relationId }) => {
        const id = draft.lines.find((one) => one.marks?.[kind])?.marks?.[kind];
        return scope === 'header' && id ? [[relationId, id]] : [];
      }),
    );
    const part = (name: string) => openedRecordKey(draft.draftId, name);
    await create(view, company, shape.create, part('create'), {
      recordId: draft.draftId,
      legalEntityId: company,
      values: {
        [roles.kind]: options.manual,
        [roles.currency]: draft.currency,
        [roles.date]: draft.day,
        [roles.memo]: draft.memo,
        [roles.reverseOn!]: draft.back,
      },
      relations: ofJournal,
    });
    for (const [at, line] of draft.lines.entries())
      await create(
        view,
        company,
        shape.createLine,
        part(`line ${String(at)}`),
        {
          recordId: part(`line ${String(at)} record`),
          legalEntityId: company,
          values: {
            [roles.number]: String(at + 1),
            [roles.account]: line.account,
            [roles.side]: line.side === 'D' ? options.debit : options.credit,
            [roles.amount]: plainAmount(line.amount),
          },
          relations: { ...ofLine(line), [shape.relationId]: draft.draftId },
        },
      );
  };
  const inWords = (error: unknown): StepRefused => {
    if (error instanceof NoBillYetChanged) return refused('changed');
    const message = error instanceof Error ? error.message : '';
    if (message === 'noBillYet.changed') return refused('changed');
    if (message === 'noBillYet.notEnded') return refused('notNow');
    if (message === 'ledger.unavailable') return refused('notAllowed');
    const books = booksRefused(error);
    if (books) return refused('refused', books);
    throw error;
  };
  /** One word, said under the company's key and only of what still stands. */
  const saying = async (
    view: RequestRuntimeView,
    thing: StepThing,
    agreed: (now: { all: NoBillYet; found: FoundRow }) => unknown,
    yes: { stillAgreed: (again: unknown) => boolean },
    word: (client: PoolClient, now: FoundRow) => Promise<unknown>,
    says: string,
  ): Promise<StepDone | StepRefused> => {
    const storage = await storageOf(pool, view);
    try {
      await withRecordWrite(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          const now = await find(
            reachInside(client, true),
            view,
            storage,
            thing,
          );
          if (!now || now === TOO_MUCH || !yes.stillAgreed(agreed(now)))
            throw new NoBillYetChanged();
          await word(client, now.found);
        },
      );
      return { kind: 'done', says: [says] };
    } catch (error) {
      return inWords(error);
    }
  };

  /** What one of something counted costs on average, and up to when it is paid. */
  const sayCounted = (
    view: RequestRuntimeView,
    thing: StepThing,
    answers: Readonly<Record<string, string>>,
    filled: boolean,
    found: FoundRow,
    all: NoBillYet,
  ): StepAsking | StepReading => {
    // What counts for this month-end: said of it, or of the last one before it.
    const saidBefore = (words: NoBillYet['words']) =>
      words
        .filter(
          (one) =>
            one.kind === 'counted' &&
            one.rule === found.thing.rule.id &&
            String(one.words.end) <= found.row.end,
        )
        .sort((a, b) => (String(a.words.end) < String(b.words.end) ? -1 : 1))
        .at(-1)?.words;
    const before = saidBefore(all.words);
    const { end } = found.row;
    const lastDay = endOfMonth(end);
    const said = {
      end,
      rate: (answers.rate ?? '').trim(),
      currency: answers.currency || (all.kept.currency ?? ''),
      through: (answers.through ?? '').trim(),
    };
    const problem =
      !/^\d{1,9}(\.\d{1,4})?$/u.test(said.rate) || Number(said.rate) <= 0
        ? 'Give what one costs on average as a number above 0.'
        : !(said.currency in CURRENCY_MINOR_UNITS_V0)
          ? 'Choose the currency.'
          : !/^\d{4}-\d{2}-\d{2}$/u.test(said.through) ||
              Number.isNaN(Date.parse(said.through)) ||
              said.through > lastDay
            ? `Give the last day whose pay stood in the books on ${repeatDayWords(lastDay)}. It is that day or before.`
            : null;
    const none = { scope: '', months: '', least: '', stopAfter: '', from: '' };
    if (!filled || problem)
      return {
        kind: 'ask',
        parts: [facts(found)],
        closed: none,
        starts: {
          rate: String(before?.rate ?? ''),
          currency: String(before?.currency ?? all.kept.currency ?? ''),
          through: '',
        },
        choices: {
          currency: Object.keys(CURRENCY_MINOR_UNITS_V0).map((id) => ({
            id,
            label: id,
          })),
        },
        hints: [
          `${whyWords(found)}.`,
          `“Paid up to” is asked for this month-end alone: up to which day the pay was in the books on ${repeatDayWords(lastDay)}. What was paid later belongs to the later month.`,
          'It is one average for everybody. It names nobody, and whoever reads this list sees it. It counts from this month-end on, and changes none before it.',
        ],
        problem: filled ? problem : null,
      };
    const agreed = ({ all: one }: { all: NoBillYet }) => ({
      said,
      before: saidBefore(one.words) ?? null,
    });
    return {
      kind: 'review',
      parts: [
        {
          kind: 'changes',
          rows: [
            {
              label: 'One costs on average',
              now: before
                ? `${String(before.currency)} ${String(before.rate)}`
                : 'not said',
              becomes: `${said.currency} ${said.rate}`,
            },
            {
              label: `In the books on ${repeatDayWords(lastDay)}, up to and with`,
              now:
                before?.end === end
                  ? String(before.through)
                  : 'not said for this month-end',
              becomes: said.through,
            },
          ],
        },
        {
          kind: 'follows',
          sentences: [
            'What was before that day is paid and is not counted again. What was drafted stays.',
          ],
        },
      ],
      agreed: agreed({ all }),
      locks: null,
      run: (yes) =>
        saying(
          view,
          thing,
          agreed,
          yes,
          (client) =>
            say(
              client,
              view,
              thing.company!,
              yes.requestKey,
              found.thing.rule.id,
              '',
              'counted',
              said,
            ),
          'Kept. The list goes by this now.',
        ),
    };
  };

  /** What this very form did already, where its answer was lost. */
  const keptBy = async (view: RequestRuntimeView, { company }: StepThing) => {
    const rules = rulesOf(view);
    if (!company || !rules.length) return null;
    return keptOf(reachOfPage(pool, view), view, company, rules);
  };
  const saidBefore =
    (wordOf: (requestKey: string) => string): NonNullable<StepEngine['did']> =>
    async (view, thing, requestKey) =>
      (await keptBy(view, thing))?.words.some(
        ({ id, by }) => id === wordOf(requestKey) && by === view.principalId,
      )
        ? { kind: 'done', says: ['What you said is kept.'] }
        : null;
  const firstWord = (requestKey: string) =>
    openedRecordKey(requestKey, 'word 0');

  return [
    {
      kind: 'draftNoBillYet',
      may,
      async did(view, thing, requestKey) {
        const take = (await keptBy(view, thing))?.takes.find(
          ({ form, by }) => form === requestKey && by === view.principalId,
        );
        const shape = take && journalShapeOf(view, await storageOf(pool, view));
        return shape
          ? {
              kind: 'done',
              says: ['The draft is made.'],
              made: [
                {
                  entityId: shape.entityId,
                  recordId: take.draft,
                  label: 'The journal draft',
                },
              ],
            }
          : null;
      },
      async read(view, thing, answers, { filled }) {
        if (!(await may(view, thing))) return refused('notAllowed');
        const storage = await storageOf(pool, view);
        const now = await find(reachOfPage(pool, view), view, storage, thing);
        if (!now || now === TOO_MUCH) return notThere(now);
        const { all, found } = now;
        const { row } = found;
        const shape = journalShapeOf(view, storage)!;
        if (row.take && row.state === 'drafted')
          return {
            kind: 'nothing',
            says: `The draft of ${amountWords(row.amount, found.thing.currency)!} is made already. It stands behind this row.`,
          };
        if (!canDraft(found))
          return refused('notNow', noteWords(found, all.kept) ?? undefined);
        // Only a Post that is read first takes a journal back by itself (0154).
        const post = postOf(view, shape.entityId);
        if (!shape.roles.reverseOn || !post || !declaresJournalCostObject(post))
          return refused('noWayBack');
        const owed = all.kept.accounts.filter(
          (one) =>
            one.active &&
            one.class === 'liability' &&
            !all.kept.ofGoods.includes(one.code),
        );
        const said = scopesOf(found.thing)
          .map((scope) =>
            all.words.findLast(
              (one) =>
                one.kind === 'account' &&
                one.rule === found.thing.rule.id &&
                one.thing === scope,
            ),
          )
          .find((one) => one !== undefined)?.words.code;
        const usual = owed.filter(({ kind }) => kind === 'accrued_liability');
        const start = owed.some(({ code }) => code === said)
          ? String(said)
          : usual.length === 1
            ? usual[0]!.code
            : '';
        const opposite = row.state === 'both';
        const account = opposite ? start : answers.account;
        // What names no account itself is asked once, and then remembered.
        const known = costAccountOf(found.thing, all.kept);
        const costs = all.kept.accounts.filter(
          (one) =>
            one.active &&
            one.class === 'expense' &&
            !all.kept.ofGoods.includes(one.code),
        );
        const cost = found.thing.account
          ? found.thing.account
          : (costs.find(({ code }) => code === (answers.cost || known?.code)) ??
            null);
        if (
          !opposite &&
          (!filled || !cost || !owed.some(({ code }) => code === account))
        )
          return {
            kind: 'ask',
            parts: [facts(found)],
            starts: { account: start, cost: known?.code ?? '' },
            ...(found.thing.account && {
              closed: {
                cost: `${found.thing.account.code} ${found.thing.account.label}`,
              },
            }),
            choices: {
              cost: costs.map(({ code, label }) => ({
                id: code,
                label: `${code} ${label}`,
              })),
              account: owed.map(({ code, label }) => ({
                id: code,
                label: `${code} ${label}`,
              })),
            },
            hints: owed.length
              ? [whyWords(found) + '.']
              : [
                  'There is no account for costs that are owed. Open one of that kind in the chart of accounts first.',
                ],
            problem: !filled
              ? null
              : cost
                ? 'Choose the account on the other side.'
                : 'Choose the account of the cost.',
          };
        // Written by hand on the account that was just chosen: looked at first.
        const byHand = opposite ? [] : handOnAccount(found, cost!.code);
        if (byHand.length)
          return {
            kind: 'ask',
            parts: [facts(found)],
            starts: { account: account ?? '', cost: cost!.code },
            choices: {
              cost: costs.map(({ code, label }) => ({
                id: code,
                label: `${code} ${label}`,
              })),
              account: owed.map(({ code, label }) => ({
                id: code,
                label: `${code} ${label}`,
              })),
            },
            problem: `Look first: ${byHand.map((one) => `entry ${one.entry} of ${repeatDayWords(one.day)}, ${amountWords(one.amount, found.thing.currency)!}, by hand on account ${one.code}`).join('; ')} may be it. Say with “Say what it is” whether it is, then draft this.`,
            problemAt: 'cost',
          };
        if (opposite && !filled)
          return {
            kind: 'ask',
            parts: [facts(found)],
            starts: {},
            closed: { account: '', cost: '' },
            problem: null,
          };
        const draft = draftOf(thing.company!, found, all, account ?? '', cost);
        const named = new Map(
          all.kept.accounts.map(({ code, label }) => [code, label]),
        );
        const agreed = (one: Draft) => ({ ...one, lines: [...one.lines] });
        return {
          kind: 'review',
          parts: [
            facts(found),
            {
              kind: 'table',
              title: `The draft, dated ${repeatDayWords(draft.day)}`,
              columns: [
                { label: 'Account' },
                { label: `Debit ${draft.currency}`, figures: true },
                { label: `Credit ${draft.currency}`, figures: true },
              ],
              rows: draft.lines.map((line) => [
                `${line.account} ${named.get(line.account) ?? ''}`.trim(),
                line.side === 'D' ? line.amount : '',
                line.side === 'C' ? line.amount : '',
              ]),
            },
            behind(found),
            {
              kind: 'follows',
              sentences: [
                `${whyWords(found)}.`,
                ...[noteWords(found, all.kept) ?? []].flat(),
                `The journal says that it is turned back on ${repeatDayWords(draft.back)}.${opposite ? '' : ' When the paper comes later, only the difference is left in that month.'}`,
                opposite
                  ? 'Each line has the job and the other marks of the line it takes out.'
                  : 'No job or other mark is filled in. Add it on the draft where the cost belongs to one.',
                'It stays a draft. Nothing is in the books before a person posts it.',
              ],
            },
          ],
          agreed: agreed(draft),
          locks: null,
          run: async ({
            stillAgreed,
            requestKey,
          }): Promise<StepDone | StepRefused> => {
            const company = thing.company!;
            try {
              const made = await writeTogether(
                pool,
                trustedContextForRequestRuntimeView(view),
                async () => {
                  const first = await withRecordWrite(
                    pool,
                    trustedContextForRequestRuntimeView(view),
                    async (client) => {
                      const again = await find(
                        reachInside(client, true),
                        view,
                        storage,
                        thing,
                      );
                      // Whoever was first has the draft: it is the same one.
                      if (
                        again &&
                        again !== TOO_MUCH &&
                        again.found.take &&
                        again.found.row.state === 'drafted'
                      )
                        return again.found.take.draft;
                      if (
                        !again ||
                        again === TOO_MUCH ||
                        !canDraft(again.found) ||
                        (!opposite &&
                          handOnAccount(again.found, cost!.code).length > 0) ||
                        !stillAgreed(
                          agreed(
                            draftOf(
                              company,
                              again.found,
                              again.all,
                              account ?? '',
                              cost,
                            ),
                          ),
                        )
                      )
                        throw new NoBillYetChanged();
                      const { rows } = await client.query<{
                        earlier: string | null;
                      }>(
                        'SELECT platform.no_bill_yet_take($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9,$10,$11,$12::numeric,$13,$14::date) AS earlier',
                        [
                          view.release.releaseId,
                          company,
                          found.thing.rule.id,
                          draft.takes.thing,
                          draft.takes.month,
                          draft.takes.end,
                          draft.part,
                          draft.number,
                          draft.draftId,
                          draft.of,
                          draft.currency,
                          draft.amount,
                          requestKey,
                          // Never after the month of this one itself.
                          [again.all.openFrom, draft.takes.month].sort()[0],
                        ],
                      );
                      if (
                        rows[0]!.earlier === null &&
                        !opposite &&
                        account !== start
                      )
                        await say(
                          client,
                          view,
                          company,
                          openedRecordKey(draft.draftId, 'account'),
                          found.thing.rule.id,
                          '',
                          'account',
                          { code: account },
                        );
                      if (
                        rows[0]!.earlier === null &&
                        !opposite &&
                        !found.thing.account &&
                        cost?.code !== known?.code
                      )
                        await say(
                          client,
                          view,
                          company,
                          openedRecordKey(draft.draftId, 'cost'),
                          found.thing.rule.id,
                          '',
                          'cost',
                          { code: cost!.code },
                        );
                      return rows[0]!.earlier;
                    },
                  );
                  if (first === null) await write(view, company, shape, draft);
                  return first;
                },
              );
              return {
                kind: 'done',
                says: [
                  made === null
                    ? `The draft is made: ${amountWords(row.amount, draft.currency)!}, dated ${repeatDayWords(draft.day)}. It is not in the books yet.`
                    : 'Somebody made this draft before. Nothing was made again.',
                ],
                made: [
                  {
                    entityId: shape.entityId,
                    recordId: made ?? draft.draftId,
                    label: 'The journal draft',
                  },
                ],
              };
            } catch (error) {
              return inWords(error);
            }
          },
        };
      },
    },
    {
      kind: 'answerNoBillYet',
      may,
      did: saidBefore(firstWord),
      async read(view, thing, answers, { filled }) {
        if (!(await may(view, thing))) return refused('notAllowed');
        const storage = await storageOf(pool, view);
        const now = await find(reachOfPage(pool, view), view, storage, thing);
        if (!now || now === TOO_MUCH) return notThere(now);
        const { found } = now;
        const { row, papers } = found;
        // What is known by itself is told at one month-end: said there, it takes
        // nothing off a month-end before it.
        const about = found.thing.one ? row.end : row.month;
        const month = monthWords(about);
        const near: readonly {
          readonly id: string;
          readonly name: string;
          readonly day: string;
          readonly to?: string;
        }[] = [...papers.values()].filter(
          ({ id, day }) =>
            !found.thing.one &&
            day >= row.month &&
            !row.why.came.some(({ paperIds }) => paperIds.includes(id)),
        );
        // Records that may be the very same cost: a person may know better.
        const others = answersOf(found);
        // Taking back what is said here takes back what was said earlier, too.
        const earlier =
          row.state === 'dismissed' ? neverFrom(now.all, found.thing) : null;
        const options: readonly StepChoice[] = [
          ...(row.state === 'came' || row.takenOff
            ? []
            : row.state === 'dismissed'
              ? [{ id: 'back', label: 'It is expected again' }]
              : [
                  { id: 'once', label: `It does not come for ${month}` },
                  {
                    id: 'good',
                    label: `It does not come any more, from ${month} on`,
                  },
                ]),
          ...(row.state === 'dismissed'
            ? []
            : (row.hand ?? found.maybe ?? [])
          ).flatMap(({ entry }) => [
            { id: `is ${entry}`, label: `Entry ${entry} was it` },
            { id: `not ${entry}`, label: `Entry ${entry} is something else` },
          ]),
          ...(row.placed
            ? [{ id: 'right -', label: 'Each is taken for the right month' }]
            : []),
          ...(row.placed ? placedChoices(row.placed, papers) : near).map(
            ({ id, name, day, to = row.month }) => ({
              id: `paper ${id} ${to}`,
              label: `“${name}” of ${repeatDayWords(day)} is for ${monthWords(to)}`,
            }),
          ),
          ...(found.also ?? []).map((one, i) => ({
            id: `apart ${String(i)}`,
            label: `“${alsoName(one)}” is something else: both are owed`,
          })),
          ...others.map(({ label }, i) => ({
            id: `other ${String(i)}`,
            label,
          })),
        ];
        const chosen = options.find(({ id }) => id === answers.answer);
        const reason = (answers.reason ?? '').trim();
        const needs = chosen !== undefined && !chosen.id.includes(' ');
        if (!filled || !chosen || (needs && !reason))
          return {
            kind: 'ask',
            parts: [facts(found)],
            starts: {},
            choices: { answer: options },
            hints: [`${whyWords(found)}.`],
            problem: !filled
              ? null
              : chosen
                ? 'Say why, in a few words.'
                : 'Choose what it is.',
            ...(filled && chosen && { problemAt: 'reason' }),
          };
        const [kind = '', of = '', to = ''] = chosen.id.split(' ');
        const apart =
          kind === 'apart'
            ? found.also![Number(of)]!.thing
            : kind === 'other'
              ? { rule: found.thing.rule, key: others[Number(of)]!.key }
              : null;
        const words: readonly [string, object][] = apart
          ? [['apart', { rule: apart.rule.id, thing: apart.key }]]
          : kind === 'paper' || kind === 'right'
            ? // The others stay where they were taken for, so that one word does
              // not move them.
              [
                ...(row.placed ?? []).flatMap(
                  ({ paper, month: at }): [string, object][] =>
                    paper.id === of
                      ? []
                      : [['paper', { paper: paper.id, month: at }]],
                ),
                ...(kind === 'paper'
                  ? ([['paper', { paper: of, month: to }]] as [
                      string,
                      object,
                    ][])
                  : []),
              ]
            : kind === 'is' || kind === 'not'
              ? [['hand', { entry: of, month: row.month, is: kind === 'is' }]]
              : kind === 'back'
                ? [
                    ['month', { month: about, is: false, reason }],
                    ['good', { month: about, is: false, reason }],
                  ]
                : [
                    [
                      kind === 'good' ? 'good' : 'month',
                      { month: about, is: true, reason },
                    ],
                  ];
        const agreed = ({ all, found: one }: typeof now) => ({
          rowId: one.rowId,
          state: one.row.state,
          ...(kind === 'back' && { earlier: neverFrom(all, one.thing) }),
          answer: chosen.id,
          words: words.map(([, said]) => ({ ...said })),
          reason,
        });
        return {
          kind: 'review',
          parts: [
            facts(found),
            {
              kind: 'follows',
              sentences: [
                `${chosen.label}.${reason ? ` ${reason}` : ''}`,
                `It is kept with your name. It counts for everybody in this company${apart ? '' : ', until somebody says it another way'}.`,
                ...(kind === 'other' ? [others[Number(of)]!.back] : []),
                ...(kind === 'apart'
                  ? [
                      `No other answer takes this back. If they are one after all, say “It does not come for ${month}” on the row of one of them, and the same at each later month-end that asks for both.`,
                    ]
                  : []),
                ...(kind === 'back' && earlier !== null && earlier !== about
                  ? [
                      `Somebody said for ${monthWords(earlier)} that it does not come any more. That is taken back as well: from ${monthWords(earlier)} on it is expected again.`,
                    ]
                  : []),
                ...(kind === 'is'
                  ? [
                      'It counts as long as that entry is in the books. Once it is turned back, this is owed again until its paper comes.',
                    ]
                  : []),
                ...(found.thing.one && (kind === 'once' || kind === 'good')
                  ? [
                      `What is owed at the end of a month before ${month} stays in the list.`,
                    ]
                  : []),
                ...(row.take && (kind === 'once' || kind === 'good')
                  ? [
                      row.take.state === 'draft'
                        ? 'The draft that was made for it cannot be posted any more. Archive it.'
                        : row.state === 'asks'
                          ? 'Our entry is one too many then: the list offers its opposite.'
                          : 'What was posted for it stays as it is.',
                    ]
                  : []),
              ],
            },
          ],
          agreed: agreed(now),
          locks: null,
          run: (yes) =>
            saying(
              view,
              thing,
              agreed,
              yes,
              async (client, { thing: about }) => {
                for (const [i, [what, said]] of words.entries())
                  await say(
                    client,
                    view,
                    thing.company!,
                    i === 0
                      ? firstWord(yes.requestKey)
                      : openedRecordKey(yes.requestKey, `word ${String(i)}`),
                    about.rule.id,
                    about.key,
                    what,
                    said,
                  );
              },
              `Kept: ${chosen.label.charAt(0).toLowerCase()}${chosen.label.slice(1)}.`,
            ),
        };
      },
    },
    {
      kind: 'sayNoBillYet',
      may,
      did: saidBefore((requestKey) => requestKey),
      async read(view, thing, answers, { filled }) {
        if (!(await may(view, thing))) return refused('notAllowed');
        const storage = await storageOf(pool, view);
        const now = await find(reachOfPage(pool, view), view, storage, thing);
        if (!now || now === TOO_MUCH) return notThere(now);
        const { all, found } = now;
        const about = found.thing;
        if (about.one?.kind === 'counted')
          return sayCounted(view, thing, answers, filled, found, all);
        if (about.one)
          return {
            kind: 'nothing',
            says: 'What is regular is asked only of what comes every month. This is known, and not guessed.',
          };
        const scopes = scopesChoices(about);
        const counts = (scope: string) => numbersFor(all, about, scope);
        const from = counts(about.key);
        const currency = about.currency ?? all.kept.currency ?? '';
        const asked = {
          months: Number(answers.months),
          least: Number(answers.least),
          stopAfter: Number(answers.stopAfter),
          from: (answers.from ?? '').trim(),
        };
        const plain = new RegExp(
          `^\\d{1,14}(?:\\.\\d{1,${String(minorUnitOf(currency))}})?$`,
          'u',
        ).test(asked.from);
        const problem = !scopes.some(({ id }) => id === answers.scope)
          ? 'Choose for what it counts.'
          : !plain
            ? 'Give the smallest amount as a number, 0 for any.'
            : noBillYetNumbersProblem(numbersIn(asked, minorUnitOf(currency)));
        if (!filled || problem)
          return {
            kind: 'ask',
            parts: [facts(found)],
            closed: { rate: '', currency: '', through: '' },
            starts: {
              scope: scopes[0]!.id,
              months: String(from.months),
              least: String(from.least),
              stopAfter: String(from.stopAfter),
              from: from.from,
            },
            choices: { scope: scopes },
            problem: filled ? problem : null,
          };
        const scope = answers.scope === 'all' ? '' : answers.scope!;
        const old = counts(scope);
        const agreed = ({ all: one }: { all: NoBillYet }) => ({
          scope,
          asked,
          old: numbersFor(one, about, scope),
        });
        return {
          kind: 'review',
          parts: [
            {
              kind: 'changes',
              rows: (
                [
                  ['Months that are looked at', 'months'],
                  ['It came in at least', 'least'],
                  ['No longer expected after', 'stopAfter'],
                  ['Only from this amount on', 'from'],
                ] as const
              ).map(([label, key]) => ({
                label,
                now: String(old[key]),
                becomes: String(asked[key]),
              })),
            },
            {
              kind: 'follows',
              sentences: [
                `It counts for: ${scopes.find(({ id }) => id === answers.scope)!.label}.`,
                'Numbers said for something closer go before these. What was drafted stays.',
              ],
            },
          ],
          agreed: agreed({ all }),
          locks: null,
          run: (yes) =>
            saying(
              view,
              thing,
              agreed,
              yes,
              (client) =>
                say(
                  client,
                  view,
                  thing.company!,
                  yes.requestKey,
                  about.rule.id,
                  scope,
                  'numbers',
                  asked,
                ),
              'Kept. The list goes by these numbers now.',
            ),
        };
      },
    },
  ];
}
/** From which month on somebody said that it does not come any more. */
const neverFrom = (
  { words }: NoBillYet,
  { rule, key }: NoBillYetThing,
): string | null => {
  const last = words.findLast(
    (one) => one.kind === 'good' && one.rule === rule.id && one.thing === key,
  )?.words;
  return last?.is === true ? String(last.month) : null;
};
/** The entries by hand on the account a person chose that may be it. */
const handOnAccount = ({ maybe = [] }: FoundRow, code: string) =>
  maybe.filter((one) => one.code === code);
/** Each paper whose month was guessed, for each of the months it may be of. */
const placedChoices = (
  placed: NonNullable<FoundRow['row']['placed']>,
  papers: FoundRow['papers'],
) => {
  const months = [
    ...new Set(
      placed.flatMap(({ month, paper }) => [month, monthOf(paper.day)]),
    ),
  ].sort();
  return placed.flatMap(({ paper, month }) =>
    months
      .filter((to) => to !== month)
      .map((to) => ({
        id: paper.id,
        name: papers.get(paper.id)!.name,
        day: paper.day,
        to,
      })),
  );
};
/** By which link of the journal, or of its lines, it says its job and each
 * other mark. */
function marksOf(view: RequestRuntimeView, journalType: string) {
  const { documentPosting } = (postOf(view, journalType) ?? {}) as {
    documentPosting?: {
      costObject?: { scope: 'header' | 'line'; relationId: string };
      dimensions?: readonly {
        dimensionId: string;
        scope: 'header' | 'line';
        relationId: string;
      }[];
    };
  };
  return [
    ...(documentPosting?.costObject
      ? [{ kind: 'costObject', ...documentPosting.costObject }]
      : []),
    ...(documentPosting?.dimensions ?? []).map(({ dimensionId, ...link }) => ({
      kind: dimensionId,
      ...link,
    })),
  ];
}
/** As the draft's own form stores it: no zeros at the end. */
const plainAmount = (amount: string) =>
  amount.includes('.')
    ? amount.replace(/0+$/u, '').replace(/\.$/u, '')
    : amount;
/** For what the numbers of a row can be said, the closest first. */
const scopesChoices = (thing: NoBillYetThing): readonly StepChoice[] =>
  scopesOf(thing).map((scope) =>
    scope === ''
      ? { id: 'all', label: `Everything under “${thing.rule.label}”` }
      : scope === thing.key
        ? { id: scope, label: 'Only this' }
        : scope.startsWith('party')
          ? {
              id: scope,
              label: `Everything with ${thing.partyCalled ?? 'the same one'}`,
            }
          : {
              id: scope,
              label: `Everything on account ${thing.account!.code}`,
            },
  );
/** The numbers that count for a scope: its own, or those of a wider one. */
function numbersFor(
  { words }: NoBillYet,
  thing: NoBillYetThing,
  scope: string,
): BoundNoBillYet['numbers'] {
  const all = scopesOf(thing);
  for (const one of all.slice(all.indexOf(scope))) {
    const said = words.findLast(
      (word) =>
        word.kind === 'numbers' &&
        word.rule === thing.rule.id &&
        word.thing === one,
    );
    if (said) return said.words as unknown as BoundNoBillYet['numbers'];
  }
  return thing.rule.numbers;
}
