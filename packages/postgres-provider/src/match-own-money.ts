/**
 * BANK-MATCH-1, slice 3: two lines that are the same money, seen from two own accounts. One
 * press writes the one entry between them and matches both lines, or nothing: an ordinary
 * journal inside one company (`own-money-journal.ts`), the step between two companies, with
 * its own preview and its rights in both, otherwise. Undone, both come apart together and
 * the entry is taken back by its own way.
 */
import type { Pool, PoolClient } from 'pg';

import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  LEDGER_INTERCOMPANY_POST_CAPABILITY,
  LEDGER_INTERCOMPANY_REVERSE_CAPABILITY,
} from './ledger-capability-executor.js';
import type { CurrencyWorth } from '../../canonical-model/src/currency-words.js';
import type { OwnSide } from './match-papers.js';
import { journalRecordOf, ownMoneyJournal } from './own-money-journal.js';
import {
  commitConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { TickFiguresChanged } from '../../runtime/src/tick-engine.js';

type Channel = 'UI' | 'AGENT';
/** The line that was asked about, as far as a move needs it. */
export interface MovedLine {
  readonly day: string;
  readonly words: string;
  readonly left: string;
  readonly currency: string;
  readonly minorUnit: number;
  readonly accountId: string;
  readonly code?: string;
  readonly label?: string;
}
/** What a match has on its other side, as the ledger tells it. */
export interface MirrorTold {
  /** It reaches into a company where this person may not match. */
  readonly kept?: true;
  /** Every match that stands on the entry, in the order they are held. */
  readonly sides: readonly {
    readonly company: string;
    readonly matchSet: string;
  }[];
  readonly entry: number;
  readonly entityId: string | null;
  readonly recordId: string | null;
  readonly transactionId: string | null;
  readonly fromCompany: string | null;
  /** The day of the press, in every company it touches. */
  readonly today: string;
}
/** How the entry of a move is taken back: one operation and what it is given. */
export interface TakenBack {
  readonly company: string;
  readonly operationId: string;
  readonly input: ImmutableJsonValue;
}
interface Preview {
  readonly previewDigest: string;
  /** [company, account, debit, credit], in minor units. */
  readonly rows: readonly (readonly string[])[];
}

/** What the two buttons share with it. */
export interface MatchDeeds {
  readonly invoke: (
    view: RequestRuntimeView,
    company: string,
    operationId: string,
    input: ImmutableJsonValue,
    idempotencyKey: string,
    how: { readonly channel?: Channel },
  ) => Promise<void>;
  readonly revisionOf: (
    view: RequestRuntimeView,
    company: string,
  ) => Promise<number | undefined>;
  /** The match itself, by the right of the person in that company. */
  readonly matched: (
    view: RequestRuntimeView,
    company: string,
    expectedRevision: number,
    args: Readonly<Record<string, unknown>>,
    requestKey: string,
    channel?: Channel,
  ) => Promise<void>;
  /** An amount without its sign, as a document has it. */
  readonly plain: (units: bigint, places: number) => string;
}

export function ownMoneyMatch(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility' | 'prepareIssueConfirmation'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly deeds: MatchDeeds;
}) {
  const { pool, operationGateway, deeds } = options;
  const journals = ownMoneyJournal(options);

  const between = (view: RequestRuntimeView, capability: string) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId === capability,
    )?.operationId;
  const holds = async (
    view: RequestRuntimeView,
    company: string,
    operationId: string | undefined,
  ) =>
    operationId !== undefined &&
    (await operationGateway.previewTaskEligibility(
      view as never,
      [operationId],
      company,
    )) === 'eligible';

  /** Of the two sides, the one the money left first. */
  const ends = (company: string, line: MovedLine, side: OwnSide) => {
    const here = {
      company,
      accountId: line.accountId,
      code: line.code ?? '',
      label: line.label ?? '',
      company_code: '',
    };
    const there = {
      company: side.company?.company ?? company,
      accountId: side.accountId,
      code: side.code,
      label: side.label,
      company_code: side.company?.code ?? '',
    };
    return line.left.startsWith('-')
      ? { from: here, to: there }
      : { from: there, to: here };
  };
  /** The entry is of the day the first of the two banks showed it. */
  const dayOf = (line: MovedLine, side: OwnSide) =>
    line.day < side.day ? line.day : side.day;
  const amountOf = ({ left }: MovedLine) => BigInt(left.replace('-', ''));

  const mayMove = async (
    view: RequestRuntimeView,
    company: string,
    side: OwnSide,
  ): Promise<boolean> => {
    if (!side.company) return journals.mayIn(view, company);
    const post = between(view, LEDGER_INTERCOMPANY_POST_CAPABILITY);
    // The ledger asks the right in both companies again (0185, R3).
    return (
      (await holds(view, company, post)) &&
      (await holds(view, side.company.company, post))
    );
  };

  /** The arguments of a step between two companies, but for the code of its preview. */
  const stepOf = (
    company: string,
    line: MovedLine & { readonly own?: { readonly code: string } },
    side: OwnSide,
  ) => {
    const { from, to } = ends(company, line, side);
    return {
      company: from.company,
      args: {
        counterpartyCode: to.company_code || (line.own?.code ?? ''),
        currency: line.currency,
        amount: deeds.plain(amountOf(line), line.minorUnit),
        date: dayOf(line, side),
        fromAccountCode: from.code,
        toAccountCode: to.code,
      },
    };
  };
  const PREVIEW =
    'SELECT platform.ledger_intercompany_review($1,$2,$3,$4,$5) AS told';
  const asked = (
    view: RequestRuntimeView,
    { company, args }: ReturnType<typeof stepOf>,
  ) => [
    view.release.releaseId,
    view.pointer.fence,
    view.entryPolicyVersion,
    company,
    JSON.stringify(args),
  ];

  /** What would be posted, as rows of company, account, debit and credit; the ledger's own
   * plan where two companies book. */
  const plan = async (
    view: RequestRuntimeView,
    company: string,
    line: MovedLine & {
      readonly own?: { readonly code: string; readonly name: string };
    },
    side: OwnSide,
  ): Promise<readonly (readonly string[])[]> => {
    const { from, to } = ends(company, line, side);
    const amount = amountOf(line).toString();
    if (!side.company)
      return [
        ['', `${to.code} ${to.label}`, amount, ''],
        ['', `${from.code} ${from.label}`, '', amount],
      ];
    const { told } = (
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: Preview }>(
            PREVIEW,
            asked(view, stepOf(company, line, side)),
          ),
      )
    ).rows[0]!;
    const other = side.company;
    return told.rows.map(([of, code, debit, credit]) => [
      of === other.company ? other.name : (line.own?.name ?? ''),
      code!,
      debit!,
      credit!,
    ]);
  };

  /** CURRENCY-1: what the one entry between two own accounts is worth at home, where they are
   * in another currency. A step between two companies stays in the money of the books. */
  const worthOf = (
    view: RequestRuntimeView,
    company: string,
    line: MovedLine,
    side: OwnSide,
  ): Promise<CurrencyWorth | null> =>
    side.company
      ? Promise.resolve(null)
      : journals.worthOf(
          view,
          company,
          line.currency,
          dayOf(line, side),
          deeds.plain(amountOf(line), line.minorUnit),
        );

  /** All of it, or nothing. `again` finds the answer once more behind the locks. */
  const book = (
    view: RequestRuntimeView,
    company: string,
    line: MovedLine & { readonly own?: { readonly code: string } },
    lineId: string,
    side: OwnSide,
    proof: Readonly<Record<string, unknown>>,
    requestKey: string,
    /** CURRENCY-1: what the yes was given to; undefined where nobody read it (`again`). */
    agreed: CurrencyWorth | null | undefined,
    again?: (client: PoolClient) => Promise<void>,
  ): Promise<void> => {
    const channel: Channel = again ? 'AGENT' : 'UI';
    const context = trustedContextForRequestRuntimeView(view);
    const left = Number(line.left);
    // Of two companies the lower first, and in one company the lower account: 0429.
    const sides = [
      { company, accountId: line.accountId, lineId, amount: left, proof },
      {
        company: side.company?.company ?? company,
        accountId: side.accountId,
        lineId: side.lineId,
        amount: -left,
        proof: {
          ...proof,
          line: { day: side.day, words: side.words, amount: String(-left) },
          seenFrom: lineId,
        },
      },
    ].sort((a, b) =>
      `${a.company} ${a.accountId}` < `${b.company} ${b.accountId}` ? -1 : 1,
    );
    return commitConfirmedSteps(pool, context, requestKey, async () => {
      const revisions = new Map<string, number>();
      for (const one of sides) {
        const revision = await deeds.revisionOf(view, one.company);
        if (revision === undefined) throw new TickFiguresChanged();
        revisions.set(one.company, revision);
      }
      await withRecordWrite(pool, context, async (client) => {
        for (const one of sides)
          await client.query(
            'SELECT platform.bank_match_hold($1,$2,$3,$4,NULL)',
            [
              one.company,
              view.release.releaseId,
              view.pointer.fence,
              one.lineId,
            ],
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
      const key = openedRecordKey(requestKey, 'own money');
      let made = key;
      if (side.company) {
        const wanted = stepOf(company, line, side);
        await step('between companies', async (child) => {
          const { rows } = await withRecordWrite(
            pool,
            trustedContextForRequestRuntimeView(child),
            (client) =>
              client.query<{ told: Preview }>(PREVIEW, asked(child, wanted)),
          );
          await deeds.invoke(
            child,
            wanted.company,
            between(view, LEDGER_INTERCOMPANY_POST_CAPABILITY)!,
            {
              recordId: wanted.company,
              expectedRevision: revisions.get(wanted.company)!,
              arguments: {
                ...wanted.args,
                previewDigest: rows[0]!.told.previewDigest,
              },
            },
            key,
            { channel },
          );
        });
      } else {
        const journal = await journals.journalOf(view);
        if (!journal) throw new TickFiguresChanged();
        const { from, to } = ends(company, line, side);
        const worth =
          agreed === undefined
            ? await worthOf(view, company, line, side)
            : agreed;
        await journals.write(
          view,
          journal,
          key,
          {
            company,
            currency: line.currency,
            day: dayOf(line, side),
            memo: `From ${from.code} ${from.label} to ${to.code} ${to.label}`,
            amount: deeds.plain(amountOf(line), line.minorUnit),
            worth,
            lines: [
              [to.code, 'debit'],
              [from.code, 'credit'],
            ],
          },
          channel,
        );
        made = journalRecordOf(key);
      }
      for (const one of sides)
        await step(`match ${one.lineId}`, (child) =>
          deeds.matched(
            child,
            one.company,
            revisions.get(one.company)!,
            {
              act: 'match',
              proof: one.proof,
              parts: [{ lineId: one.lineId, made, amount: one.amount }],
            },
            one.lineId === lineId
              ? requestKey
              : openedRecordKey(requestKey, 'other side'),
            channel,
          ),
        );
    });
  };
  /** The journal a press made, to open it; a step between companies has no page of its own. */
  const madeBy = async (
    view: RequestRuntimeView,
    company: string,
    side: OwnSide,
    requestKey: string,
  ) => {
    const journal = side.company ? null : await journals.journalOf(view);
    return journal
      ? [
          {
            entityId: journal.shape.entityId,
            recordId: journalRecordOf(openedRecordKey(requestKey, 'own money')),
            company,
            label: 'Its journal',
          },
        ]
      : [];
  };

  /** How its entry is taken back today, or null for who may not, or where it cannot be. */
  const backOf = async (
    view: RequestRuntimeView,
    company: string,
    mirror: MirrorTold,
  ): Promise<TakenBack | null> => {
    if (mirror.transactionId !== null) {
      const operationId = between(view, LEDGER_INTERCOMPANY_REVERSE_CAPABILITY);
      for (const one of mirror.sides)
        if (!(await holds(view, one.company, operationId))) return null;
      const from = mirror.fromCompany!;
      const expectedRevision = await deeds.revisionOf(view, from);
      return expectedRevision === undefined
        ? null
        : {
            company: from,
            operationId: operationId!,
            input: {
              recordId: from,
              expectedRevision,
              arguments: {
                transactionId: mirror.transactionId,
                date: mirror.today,
              },
            },
          };
    }
    const journal = await journals.journalOf(view);
    if (
      !journal ||
      journal.shape.entityId !== mirror.entityId ||
      !(await holds(view, company, journal.post))
    )
      return null;
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{
          told: {
            readonly state: string;
            readonly revision: number;
            readonly digest: string | null;
          } | null;
        }>(
          'SELECT platform.ledger_turn_back_review($1,$2,$3,$4,$5::date) AS told',
          [
            view.release.releaseId,
            journal.post,
            company,
            mirror.recordId,
            mirror.today,
          ],
        ),
    );
    const told = rows[0]?.told;
    return told?.state === 'open' && told.digest
      ? {
          company,
          operationId: journal.post,
          input: {
            recordId: mirror.recordId!,
            expectedRevision: told.revision,
            arguments: {
              reversalDigest: told.digest,
              reverseOn: mirror.today,
            },
          },
        }
      : null;
  };

  /** Both matches first, because a matched entry is not taken back; then the entry. */
  const takeBack = (
    view: RequestRuntimeView,
    matchSet: string,
    mirror: MirrorTold,
    back: TakenBack,
    requestKey: string,
  ): Promise<void> => {
    const context = trustedContextForRequestRuntimeView(view);
    return commitConfirmedSteps(pool, context, requestKey, async () => {
      const revisions = new Map<string, number>();
      for (const { company } of mirror.sides) {
        const revision = await deeds.revisionOf(view, company);
        if (revision === undefined) throw new TickFiguresChanged();
        revisions.set(company, revision);
      }
      await withRecordWrite(pool, context, async (client) => {
        for (const one of mirror.sides)
          await client.query(
            'SELECT platform.bank_match_hold($1,$2,$3,NULL,$4)',
            [
              one.company,
              view.release.releaseId,
              view.pointer.fence,
              one.matchSet,
            ],
          );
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
      for (const one of mirror.sides)
        await step(`undo ${one.matchSet}`, (child) =>
          deeds.matched(
            child,
            one.company,
            revisions.get(one.company)!,
            { act: 'undo', matchSet: one.matchSet },
            one.matchSet === matchSet
              ? requestKey
              : openedRecordKey(requestKey, `undo ${one.matchSet}`),
          ),
        );
      await step('take back', (child) =>
        deeds.invoke(
          child,
          back.company,
          back.operationId,
          back.input,
          openedRecordKey(requestKey, 'take back'),
          {},
        ),
      );
    });
  };

  return {
    mayMove,
    plan,
    worthOf,
    book,
    madeBy,
    backOf,
    takeBack,
    ends,
    dayOf,
  };
}
export type OwnMoneyMatch = ReturnType<typeof ownMoneyMatch>;
