/**
 * PAY-ONLINE-1: "Book it", "Book what came online" and "Take back what came back". A payment that the service confirmed is
 * booked by a person, by the acts that make, issue and use any payment (`paper-payment.ts`),
 * into the money that waits to be brought to the bank. The database says what may be booked,
 * and afterwards compares what was booked with what the service confirmed
 * (`pay_book_done`). Only two things are ever asked: whose it is, where nobody here asked for
 * it, and whether it is used on its paper. It knows no service and no kind of paper.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import {
  NOT_BANKED_YET,
  PAY_WHY,
} from '../../canonical-model/src/online-payment-types.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  readByAPerson,
  type Warned,
} from '../../runtime/src/review-warnings.js';
import { TickFiguresChanged } from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import { planJournalEntries } from './entry-plan.js';
import { issueConditionsIn } from './field-changed.js';
import { counterpartyLockText } from './issue-locks.js';
import { ledgerOwnerType } from './ledger-owner-type.js';
import { payingShapes, type PayingShape } from './match-papers.js';
import {
  bookPaperPayments,
  holdPayments,
  invoker,
  mayAll,
  paymentRecordOf,
  plainAmount,
  standingPayments,
  takePaymentsBack,
  type PaymentToBook,
  type StandingPayment,
} from './paper-payment.js';
import { paymentRefused } from './match-steps.js';
import { payRefusalOf } from './online-payment-steps.js';
import { typeLabel } from './pick-list-read.js';
import { recordChoices } from './record-choices.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { holdOpenRows } from './settle-rows.js';
import { requireWorthRead, worthAtHome } from './worth-before-yes.js';
import type {
  FormReceipts,
  StepAsking,
  StepChoice,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepReading,
} from './step-engines.js';

type Gateway = Pick<
  SemanticOperationGateway,
  'invoke' | 'previewTaskEligibility' | 'prepareIssueConfirmation' | 'reviewUse'
>;
/** What the database says of one payment that came. */
interface Came {
  readonly refused: string | null;
  readonly amount: string;
  /** What of it went back to the payer meanwhile. */
  readonly back: string;
  readonly currency: string;
  readonly places: number;
  readonly paidOn: string;
  readonly day: string;
  readonly reference: string;
  readonly account: string;
  readonly why: keyof typeof PAY_WHY | null;
  readonly entity: string | null;
  readonly record: string | null;
  readonly revision: number | null;
  readonly party: string | null;
  readonly number: string | null;
  readonly left: string;
}
/** One payment with what a person answered, ready to be booked. */
interface Booking {
  readonly payment: string;
  readonly came: Came;
  readonly shape: PayingShape;
  readonly party: StepChoice;
  /** What of it is used on its paper; the rest stays open for the customer. */
  readonly used: bigint;
}

/** CURRENCY-1: what a press says of money that is not that of the books. `looks`: done and
 * undone, to be read. `agreed`: what was read and said yes to; the press works it out once
 * more, behind the locks, and books nothing else. */
type Says =
  | { readonly looks: string[]; readonly warned: string[] }
  | {
      readonly agreed: readonly string[];
      /** AI-WARNS-1: what the company wants a person to read first, and they read. */
      readonly warned: readonly string[];
    };
/** So many are booked in one press. */
const MOST_AT_ONCE = 50;
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const WAITS: Readonly<Record<string, StepRefused>> = {
  'pay.unavailable': refused('notAllowed'),
  'pay.bookedAlready': refused('refused', 'This payment is booked already.'),
  'pay.notConfirmed': refused(
    'refused',
    'The service has not confirmed this payment yet. It is asked again by itself.',
  ),
  'pay.trial': refused('refused', 'This is a trial: no money came.'),
  'pay.wentBack': refused(
    'refused',
    'All of this went back to the payer, and it is taken back in the books.',
  ),
  'pay.nothingBack': refused(
    'refused',
    'Nothing of this payment went back that is not taken back already.',
  ),
  'pay.bookFirst': refused(
    'refused',
    'This payment is not booked yet. Book it first, then take back what came back: the payout holds both.',
  ),
  'pay.otherAccount': refused(
    'refused',
    'This is of another account than this connection, so it is not booked here. Ask whoever made the connection.',
  ),
};
const BY_CODE = /^(pay\.[A-Za-z]+)/u;
/** What refuses a booking, in a sentence. */
function refusalOf(error: unknown): StepRefused | null {
  if ((error as { readonly code?: unknown }).code === MOVE_APPROVAL_REQUIRED)
    return refused(
      'refused',
      'A payment of this amount needs somebody’s yes first, and that cannot be asked here. Nothing was booked.',
    );
  const code =
    error instanceof Error ? BY_CODE.exec(error.message.trim())?.[1] : null;
  return (code && WAITS[code]) || payRefusalOf(error) || paymentRefused(error);
}
const shown = (minor: bigint, places: number): string => {
  const digits = minor.toString().padStart(places + 1, '0');
  const whole = digits
    .slice(0, digits.length - places)
    .replaceAll(/\B(?=(?:\d{3})+$)/gu, ',');
  return `${whole}${places ? `.${digits.slice(-places)}` : ''}`;
};
const least = (a: bigint, b: bigint) => (a < b ? a : b);

export function onlinePaymentBooking(options: {
  readonly pool: Pool;
  readonly operationGateway: Gateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly receipts: FormReceipts;
}): readonly StepEngine[] {
  const { pool, operationGateway, queryGateway } = options;
  const invoke = invoker(operationGateway, options.mediation);
  const ask = async <T>(
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ): Promise<readonly T[]> =>
    (
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => client.query(sql, [...values]),
        'read committed',
      )
    ).rows as T[];
  const cameOf = async (
    view: RequestRuntimeView,
    company: string,
    payment: string,
  ) =>
    (
      await ask<{ told: Came | null }>(
        view,
        'SELECT platform.pay_book_review($1,$2) AS told',
        [company, payment],
      )
    )[0]!.told;

  const shapesOf = async (view: RequestRuntimeView) =>
    payingShapes(
      view,
      await storageOf(pool, view),
      true,
      NOT_BANKED_YET,
    ).filter(
      ({ pays }) => pays.posting?.counterRole.defaultRoleId === NOT_BANKED_YET,
    );
  /** Those this person makes, issues and uses there. */
  const mayBook = async (
    view: RequestRuntimeView,
    company: string,
    shapes: readonly PayingShape[],
  ): Promise<readonly PayingShape[]> => {
    const may = await Promise.all(
      shapes.map(({ create, issue, opens }) =>
        mayAll(operationGateway, view, company, [
          create,
          issue,
          ...opens.map(({ apply }) => apply),
        ]),
      ),
    );
    return shapes.filter((_, at) => may[at]);
  };
  const opens = (shape: PayingShape, entityId: string | null) =>
    shape.opens.some(({ item }) => item.entityId === entityId);
  const customers = (
    view: RequestRuntimeView,
    { partyEntityId }: PayingShape,
    search: string | undefined,
    chosen: readonly string[],
    company: string,
  ) =>
    recordChoices(
      queryGateway,
      view,
      partyEntityId,
      search?.trim() ? [search.trim()] : [],
      chosen,
      company,
    );

  const money = ({ currency, places }: Came, minor: bigint) =>
    `${shown(minor, places)} ${currency}`;
  const says = ({ came, party, used }: Booking): readonly string[] => {
    const all = BigInt(came.amount);
    return [
      `A payment of ${money(came, all)} from ${party.label} is booked, dated ${came.day}${
        used > 0n
          ? `, and ${money(came, used)} of it is used on ${came.number ?? 'its paper'}`
          : ''
      }.${used < all ? ` ${money(came, all - used)} stays open for this customer.` : ''}`,
      ...(came.day === came.paidOn
        ? []
        : [
            `It was paid on ${came.paidOn}. The books are closed that day, so it stands on the first open one.`,
          ]),
    ];
  };
  const AFTER = [
    'It waits to be brought to the bank, with the payout it comes in. What the service keeps for itself is booked then, not now.',
    'No money is moved: it came already.',
  ];

  const hold = async (
    client: PoolClient,
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    company: string,
    bookings: readonly Booking[],
  ) => {
    const { rows } = await client.query<{ told: Came & { payment: string } }>(
      'SELECT told FROM platform.pay_book_hold($1,$2,false) AS told',
      [company, bookings.map(({ payment }) => payment)],
    );
    for (const { payment, came } of bookings) {
      const now = rows.find(({ told }) => told.payment === payment)?.told;
      // What was agreed to is what stands now, behind the lock.
      if (
        !now ||
        now.refused ||
        (Object.keys(came) as (keyof Came)[]).some(
          (name) => now[name] !== came[name],
        )
      )
        throw new TickFiguresChanged();
    }
    const scope = {
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    };
    const papers = bookings.filter(({ used }) => used > 0n);
    for (const partyEntityId of [
      ...new Set(papers.map(({ shape }) => shape.partyEntityId)),
    ].sort()) {
      const own = papers.filter(
        ({ shape }) => shape.partyEntityId === partyEntityId,
      );
      await holdOpenRows(
        client,
        target,
        {
          partyEntityId,
          opens: [...new Set(own.map(({ shape }) => shape))].flatMap(
            (shape) => shape.opens,
          ),
        },
        scope,
        company,
        [
          ...new Map(
            own.map(({ came }) => [
              came.record!,
              {
                entityId: came.entity!,
                recordId: came.record!,
                revision: came.revision!,
              },
            ]),
          ).values(),
        ],
      );
    }
    // Of one that is used on no paper the customer alone is held.
    for (const text of bookings
      .filter(({ used }) => used === 0n)
      .map(({ party }) => counterpartyLockText(scope, company, party.id))
      .sort())
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [text],
      );
    await client.query('SELECT FROM platform.pay_book_hold($1,NULL,true)', [
      company,
    ]);
  };
  /** One press, or a look at what it would say. */
  const pressed = (
    view: RequestRuntimeView,
    requestKey: string,
    says: Says | undefined,
    work: (
      context: ReturnType<typeof trustedContextForRequestRuntimeView>,
      said: string[] | undefined,
      looked: Warned[],
    ) => Promise<void>,
  ): Promise<void> => {
    const context = trustedContextForRequestRuntimeView(view);
    const looks = says && 'looks' in says ? says.looks : null;
    const said = says && (looks ?? []);
    return (looks ? rehearseConfirmedSteps : commitConfirmedSteps)(
      pool,
      context,
      requestKey,
      async () => {
        const looked: Warned[] = [];
        await work(context, said, looked);
        const warned = readByAPerson(...looked) ?? [];
        if (says && 'looks' in says) says.warned.push(...warned);
        else if (JSON.stringify(warned) !== JSON.stringify(says?.warned ?? []))
          throw new TickFiguresChanged();
        // Behind the locks: from the entries on nobody types a rate for this company.
        if (says && 'agreed' in says) requireWorthRead(says.agreed, said!);
      },
    );
  };
  /** What a press says of another currency, and what the company wrote on the Issue of such a
   * payment: it is done and undone. Nothing where there is neither. */
  const saidBefore = async (
    view: RequestRuntimeView,
    company: string,
    amounts: readonly {
      readonly currency: string;
      readonly places: number;
      readonly day: string;
      readonly amount: bigint;
      readonly shape: PayingShape;
    }[],
    look: (says: Says) => Promise<void>,
  ): Promise<{
    readonly agreed: readonly string[];
    readonly warned: readonly string[];
  }> => {
    const says = { looks: [] as string[], warned: [] as string[] };
    const { looks: agreed, warned } = says;
    let asks = amounts.some(({ shape }) =>
      issueConditionsIn(view, shape.pays.entityId),
    );
    for (const { currency, places, day, amount, shape } of new Map(
      amounts.map((one) => [one.currency, one]),
    ).values())
      asks ||=
        (await worthAtHome(pool, view, {
          company,
          currency,
          day,
          amount: plainAmount(amount, places),
          operationId: shape.issue,
        })) !== null;
    if (asks) await look(says);
    return { agreed, warned };
  };
  const partOf = (at: number) => `came ${String(at + 1)}`;
  const book = (
    view: RequestRuntimeView,
    company: string,
    bookings: readonly Booking[],
    requestKey: string,
    says?: Says,
  ) =>
    pressed(view, requestKey, says, async (context, said, looked) => {
      const target = await storageOf(pool, view);
      await withRecordWrite(pool, context, (client) =>
        hold(client, view, target, company, bookings),
      );
      const payments = bookings.map(
        ({ came, shape, party, used }, at): PaymentToBook => ({
          part: partOf(at),
          shape,
          partyId: party.id,
          amount: BigInt(came.amount),
          name: `Paid online ${came.paidOn}`,
          day: came.day,
          currency: came.currency,
          minorUnit: came.places,
          uses:
            used > 0n
              ? [
                  {
                    paper: { entityId: came.entity!, recordId: came.record! },
                    amount: used,
                  },
                ]
              : [],
        }),
      );
      await bookPaperPayments(
        { operationGateway, invoke, view, company, requestKey, said, looked },
        payments,
        () =>
          withRecordWrite(pool, context, (client) =>
            planJournalEntries(client, view.release.releaseId, {
              companyId: company,
              slips: 0,
              items: [],
              series: payments.map(({ shape }) => shape.pays.number.sequenceId),
            }),
          ),
      );
      await withRecordWrite(pool, context, async (client) => {
        for (const [at, { payment, shape, party }] of bookings.entries())
          await client.query('SELECT platform.pay_book_done($1,$2,$3,$4,$5)', [
            company,
            payment,
            shape.pays.entityId,
            paymentRecordOf(requestKey, partOf(at)),
            party.id,
          ]);
      });
    });
  const DONE: StepDone = {
    kind: 'done',
    says: ['What came is booked, and waits to be brought to the bank.'],
  };
  const reviewed = async (
    view: RequestRuntimeView,
    company: string,
    bookings: readonly Booking[],
    parts: readonly StepPart[],
  ): Promise<StepReading | StepRefused> => {
    let read: Awaited<ReturnType<typeof saidBefore>>;
    try {
      read = await saidBefore(
        view,
        company,
        bookings.map(({ came, shape }) => ({
          currency: came.currency,
          places: came.places,
          day: came.day,
          amount: BigInt(came.amount),
          shape,
        })),
        (says) => book(view, company, bookings, randomUUID(), says),
      );
    } catch (error) {
      const why = refusalOf(error);
      if (why) return why;
      throw error;
    }
    return {
      kind: 'review' as const,
      parts: [
        ...parts,
        {
          kind: 'follows' as const,
          sentences: [
            ...read.warned,
            ...bookings.flatMap(says),
            ...read.agreed,
            ...AFTER,
          ],
        },
      ],
      agreed: {
        company,
        bookings: bookings.map(({ payment, came, shape, party, used }) => ({
          payment,
          came,
          kind: shape.pays.entityId,
          party: party.id,
          used: used.toString(),
        })),
        ...((read.agreed.length || read.warned.length) && { read }),
      },
      locks: null,
      run: async ({ requestKey }: { readonly requestKey: string }) => {
        try {
          await book(view, company, bookings, requestKey, read);
        } catch (error) {
          const why = refusalOf(error);
          if (why) return why;
          throw error;
        }
        return {
          ...DONE,
          made: bookings.map(({ shape, party }, at) => ({
            entityId: shape.pays.entityId,
            recordId: paymentRecordOf(requestKey, partOf(at)),
            company,
            label: `The payment from ${party.label}`,
          })),
        };
      },
    };
  };
  const did: StepEngine['did'] = async (view, _thing, requestKey) =>
    (await options.receipts(
      view,
      (await shapesOf(view)).map(({ create }) => create),
      openedRecordKey(requestKey, `${partOf(0)} create`),
    ))
      ? DONE
      : null;
  const NONE_HERE = refused(
    'refused',
    'No kind of payment here can be booked by this: it needs more than what the service says, or you may not make it. Make the payment on its own page, then use it on the paper.',
  );

  const readOne: StepEngine['read'] = async (
    view,
    { company, rowId },
    answers,
    { filled, search },
  ) => {
    if (!company || !rowId) return refused('unavailable');
    const came = await cameOf(view, company, rowId);
    if (!came) return refused('notFound');
    if (came.refused) return WAITS[came.refused] ?? refused('refused');
    const known = came.record !== null;
    const may = (await mayBook(view, company, await shapesOf(view))).filter(
      (shape) => !known || opens(shape, came.entity),
    );
    if (!may.length) return NONE_HERE;
    const shape =
      may.length === 1
        ? may[0]!
        : may.find(({ pays }) => pays.entityId === answers.kind);
    const of = shape ?? may[0]!;
    // Whose it is says its paper; nobody is asked, so no other answer is taken.
    if (known && answers.customer && answers.customer !== came.party)
      return refused('changed');
    const wanted = known ? came.party! : answers.customer;
    const offered = await customers(
      view,
      of,
      known ? undefined : search.customer,
      wanted ? [wanted] : [],
      company,
    );
    const party = offered.find(({ id }) => id === wanted);
    const all = BigInt(came.amount);
    const fits = least(all, BigInt(came.left));
    const facts: StepPart = {
      kind: 'facts',
      rows: [
        { label: 'Came online', value: money(came, all) },
        { label: 'Paid on', value: came.paidOn },
        { label: 'Reference there', value: came.reference },
        { label: 'Account there', value: came.account },
        ...(known
          ? [
              { label: 'Asked for on', value: came.number ?? '' },
              { label: 'Customer', value: party?.label ?? '' },
              {
                label: 'Left to pay there',
                value: money(came, BigInt(came.left)),
              },
            ]
          : []),
      ],
    };
    if (known && !party)
      return refused(
        'refused',
        'You cannot open the customer of this paper, so you cannot book a payment for them.',
      );
    const asking: StepAsking = {
      kind: 'ask',
      parts: [facts],
      starts: { use: fits > 0n ? 'yes' : 'no' },
      choices: {
        customer: offered,
        kind: may.map(({ pays }) => ({
          id: pays.entityId,
          label: typeLabel(view, pays.entityId),
        })),
      },
      closed: {
        ...(known && { customer: party!.label }),
        ...(may.length === 1 && {
          kind: typeLabel(view, of.pays.entityId),
        }),
        ...(fits <= 0n && {
          use: 'No: it stays open for this customer, to be used on another paper',
        }),
      },
      hints: [
        ...(came.why ? [`${PAY_WHY[came.why]}.`] : []),
        ...(came.back === '0'
          ? []
          : [
              `${money(came, BigInt(came.back))} of it went back to the payer since. Book it whole; then take that back, on this row.`,
            ]),
      ],
      problem: null,
    };
    if (!filled) return asking;
    if (!shape) return { ...asking, problem: 'Say which kind of payment.' };
    if (!party) return { ...asking, problem: 'Say whose payment it is.' };
    return reviewed(
      view,
      company,
      [
        {
          payment: rowId,
          came,
          shape,
          party,
          used: fits > 0n && answers.use !== 'no' ? fits : 0n,
        },
      ],
      [facts],
    );
  };

  /** What the database says of a payment of which something went back. */
  interface Back {
    readonly refused: string | null;
    readonly back: string;
    readonly rest: string;
    /** What went back besides, each taken back by a press of its own. */
    readonly more: string;
    readonly currency: string;
    readonly places: number;
    readonly reference: string;
    readonly entity: string | null;
    readonly record: string | null;
    readonly own: string | null;
    /** The payment that was made void the last time something was taken back. */
    readonly last: string | null;
    readonly day: string;
  }
  const backOf = async (
    view: RequestRuntimeView,
    company: string,
    payment: string,
  ) =>
    (
      await ask<{ told: Back | null }>(
        view,
        'SELECT platform.pay_return_review($1,$2) AS told',
        [company, payment],
      )
    )[0]!.told;
  /** What stayed, on the papers it was on: its own first, each as far as it had it. */
  const staysOn = (
    { shape, uses }: StandingPayment,
    { own, rest }: Back,
  ): PaymentToBook['uses'] => {
    let left = BigInt(rest);
    return uses
      .flatMap(({ unapply, live }) =>
        live.map((one) => ({
          paper: {
            entityId: shape.opens.find((of) => of.unapply === unapply)!.item
              .entityId,
            recordId: one.target,
          },
          amount: BigInt(one.amount),
        })),
      )
      .sort(
        (a, b) =>
          Number(b.paper.recordId === own) - Number(a.paper.recordId === own),
      )
      .flatMap(({ paper, amount }) => {
        const used = least(amount, left);
        left -= used;
        return used > 0n ? [{ paper, amount: used }] : [];
      });
  };
  const REST = 'what stayed';
  const takeBack = (
    view: RequestRuntimeView,
    company: string,
    payment: string,
    back: Back,
    standing: StandingPayment,
    requestKey: string,
    says?: Says,
  ) => {
    const { shape } = standing;
    const rest = BigInt(back.rest);
    return pressed(view, requestKey, says, async (context, said, looked) => {
      const target = await storageOf(pool, view);
      await withRecordWrite(pool, context, async (client) => {
        const { rows } = await client.query<{ told: Back | null }>(
          'SELECT platform.pay_return_hold($1,$2) AS told',
          [company, payment],
        );
        const now = rows[0]!.told;
        if (
          !now ||
          (Object.keys(back) as (keyof Back)[]).some(
            (name) => now[name] !== back[name],
          )
        )
          throw new TickFiguresChanged();
        await holdPayments(client, target, view, company, [standing]);
        await client.query('SELECT FROM platform.pay_book_hold($1,NULL,true)', [
          company,
        ]);
        await client.query('SELECT platform.pay_return_plan($1,$2,$3)', [
          company,
          payment,
          shape.pays.number.sequenceId,
        ]);
      });
      await takePaymentsBack(
        { invoke, view, company, requestKey },
        [standing],
        'The payment service gave this money back.',
      );
      if (rest > 0n)
        await bookPaperPayments(
          { operationGateway, invoke, view, company, requestKey, said, looked },
          [
            {
              part: REST,
              shape,
              partyId: standing.party,
              amount: rest,
              name: `Paid online, what stayed on ${back.day}`,
              day: back.day,
              currency: back.currency,
              minorUnit: back.places,
              uses: staysOn(standing, back),
            },
          ],
          () => Promise.resolve(),
        );
      await withRecordWrite(pool, context, (client) =>
        client.query('SELECT platform.pay_return_done($1,$2,$3,$4,$5)', [
          company,
          payment,
          back.back,
          shape.pays.entityId,
          rest > 0n ? paymentRecordOf(requestKey, REST) : null,
        ]),
      );
    });
  };
  const TAKEN_BACK: StepDone = {
    kind: 'done',
    says: ['What came back is taken back in the books.'],
  };
  const readBack: StepEngine['read'] = async (view, { company, rowId }) => {
    if (!company || !rowId) return refused('unavailable');
    const back = await backOf(view, company, rowId);
    if (!back) return refused('notFound');
    if (back.refused) return WAITS[back.refused] ?? refused('refused');
    const shapes = await shapesOf(view);
    const [standing] =
      (await standingPayments(
        pool,
        view,
        company,
        [{ entityId: back.entity!, recordId: back.record! }],
        () => shapes,
        back.places,
      )) ?? [];
    if (!standing) return NONE_HERE;
    const { shape, uses, number } = standing;
    const rest = BigInt(back.rest);
    if (
      !(await mayAll(operationGateway, view, company, [
        shape.void,
        ...uses.map(({ unapply }) => unapply),
        ...(rest > 0n
          ? [shape.create, shape.issue, ...shape.opens.map((one) => one.apply)]
          : []),
      ]))
    )
      return refused(
        'refused',
        'You do not have the right to make such a payment void or to book one. Nothing was changed.',
      );
    let read: Awaited<ReturnType<typeof saidBefore>> = {
      agreed: [],
      warned: [],
    };
    // CURRENCY-1: what its uses gained or lost at home goes with them.
    const turned: string[] = [];
    try {
      for (const { unapply, live } of uses) {
        const words = await operationGateway.reviewUse(
          view as Parameters<Gateway['reviewUse']>[0],
          unapply!,
          {
            recordId: standing.recordId,
            arguments: { applicationIds: live.map(({ id }) => id) },
          },
          company,
        );
        if (words) turned.push(words);
      }
      if (rest > 0n)
        read = await saidBefore(
          view,
          company,
          [{ ...back, amount: rest, shape }],
          (says) =>
            takeBack(view, company, rowId, back, standing, randomUUID(), says),
        );
    } catch (error) {
      const why = refusalOf(error);
      if (why) return why;
      throw error;
    }
    const said = (minor: bigint) =>
      `${shown(minor, back.places)} ${back.currency}`;
    const papers = uses.flatMap(({ live }) => live);
    const kept = staysOn(standing, back);
    return {
      kind: 'review',
      parts: [
        {
          kind: 'facts',
          rows: [
            { label: 'Went back', value: said(BigInt(back.back)) },
            { label: 'Stays', value: said(rest) },
            { label: 'Reference there', value: back.reference },
            { label: 'Payment here', value: number },
          ],
        },
        {
          kind: 'follows',
          sentences: [
            ...read.warned,
            `Payment ${number} is ${papers.length ? `taken off ${papers.map((one) => one.number).join(', ')} and ` : ''}made void today.`,
            ...turned,
            ...(rest > 0n
              ? [
                  `What stayed, ${said(rest)}, is booked anew, dated ${back.day}${
                    kept.length
                      ? `, and used on ${kept
                          .map(
                            ({ paper, amount }) =>
                              `${papers.find((one) => one.target === paper.recordId)!.number}: ${said(amount)}`,
                          )
                          .join(', ')}`
                      : ''
                  }.`,
                  ...read.agreed,
                ]
              : []),
            ...(papers.length
              ? ['What the customer owes again stands open on the paper.']
              : []),
            ...(back.more === '0'
              ? []
              : [
                  `${said(BigInt(back.more))} more went back in another return. It is taken back next, by another press.`,
                ]),
            'The service gave the money back already: nothing is sent from here. It comes off with the payout that holds it.',
          ],
        },
      ],
      agreed: {
        company,
        payment: rowId,
        back,
        standing,
        ...(turned.length && { turned }),
        ...((read.agreed.length || read.warned.length) && { read }),
      },
      locks: null,
      run: async ({ requestKey }) => {
        try {
          await takeBack(
            view,
            company,
            rowId,
            back,
            standing,
            requestKey,
            read,
          );
        } catch (error) {
          const why = refusalOf(error);
          if (why) return why;
          throw error;
        }
        return TAKEN_BACK;
      },
    };
  };

  /** The companies this person books such payments in, by name. */
  const own = async (view: RequestRuntimeView, chosen: readonly string[]) => {
    const type = ledgerOwnerType(view);
    const shapes = await shapesOf(view);
    if (type === null || !shapes.length) return [];
    const seen = await recordChoices(queryGateway, view, type, [], chosen);
    const may = await Promise.all(
      seen.map(
        async ({ id }) =>
          (await mayBook(view, id, shapes)).length > 0 &&
          (
            await ask<{ may: boolean }>(
              view,
              'SELECT platform.pay_link_review($1,NULL,NULL) IS NOT NULL AS may',
              [id],
            )
          )[0]!.may,
      ),
    );
    return seen.filter((_, at) => may[at]);
  };
  const readAll: StepEngine['read'] = async (
    view,
    thing,
    answers,
    { filled },
  ) => {
    const here =
      thing.entityId === ledgerOwnerType(view) ? thing.recordId : thing.company;
    const companies = await own(
      view,
      [here, answers.company].flatMap((id) => (id ? [id] : [])),
    );
    if (!companies.length) return refused('notAllowed');
    const company =
      answers.company ||
      companies.find(({ id }) => id === here)?.id ||
      (companies.length === 1 ? companies[0]!.id : '');
    const shapes = companies.some(({ id }) => id === company)
      ? await mayBook(view, company, await shapesOf(view))
      : [];
    const rows = shapes.length
      ? await ask<{ payment: string; told: Came }>(
          view,
          'SELECT payment, told FROM platform.pay_book_fitting($1)',
          [company],
        )
      : [];
    const left = new Map<string, bigint>();
    const names = new Map<string, readonly StepChoice[]>();
    const fitting: Booking[] = [];
    for (const { payment, told: came } of rows) {
      const shape = shapes.find((one) => opens(one, came.entity));
      if (!shape || fitting.length === MOST_AT_ONCE) continue;
      if (!names.has(came.party!))
        names.set(
          came.party!,
          await customers(view, shape, undefined, [came.party!], company),
        );
      const party = names.get(came.party!)!.find(({ id }) => id === came.party);
      // Two that fit alone, and not together: the second waits for its own look.
      const open = left.get(came.record!) ?? BigInt(came.left);
      const used = BigInt(came.amount);
      if (!party || used > open) continue;
      left.set(came.record!, open - used);
      fitting.push({ payment, came, shape, party, used });
    }
    const asking: StepAsking = {
      kind: 'ask',
      parts: [],
      starts: {
        ...(company && { company }),
        payments: fitting.map(({ payment }) => payment).join(','),
      },
      choices: {
        company: companies,
        payments: fitting.map(({ payment, came, party }) => ({
          id: payment,
          label: `${came.paidOn} ${party.label}, ${came.number ?? ''}`,
          detail: money(came, BigInt(came.amount)),
        })),
      },
      hints: company
        ? [
            fitting.length
              ? 'Only what fits its paper stands here. Anything else is booked on its own row, under “Payments online”.'
              : 'Nothing that came online fits its paper and waits. Look under “Payments online” for the rest.',
          ]
        : [],
      problem: null,
    };
    if (!filled) return asking;
    const ticked = (answers.payments ?? '').split(',').filter(Boolean);
    if (!ticked.length)
      return { ...asking, problem: 'Tick what you want to book.' };
    const chosen = fitting.filter(({ payment }) => ticked.includes(payment));
    if (chosen.length !== ticked.length) return refused('changed');
    return reviewed(view, company, chosen, [
      {
        kind: 'table',
        title: 'What came online',
        columns: [
          { label: 'Paid on' },
          { label: 'Customer' },
          { label: 'Paper' },
          { label: 'Amount', figures: true },
        ],
        rows: chosen.map(({ came, party }) => [
          came.paidOn,
          party.label,
          came.number ?? '',
          money(came, BigInt(came.amount)),
        ]),
      },
    ]);
  };

  return Object.freeze([
    {
      kind: 'bookPayment',
      may: async (view, thing) =>
        thing.rowId === null ||
        (thing.company !== null &&
          (await cameOf(view, thing.company, thing.rowId)) !== null),
      there: async (view, thing) => {
        const came =
          thing.company && thing.rowId
            ? await cameOf(view, thing.company, thing.rowId)
            : null;
        return came && !came.refused ? {} : null;
      },
      read: readOne,
      did,
    },
    {
      kind: 'takeBackPayment',
      may: async (view, thing) =>
        thing.rowId === null ||
        (thing.company !== null &&
          (await backOf(view, thing.company, thing.rowId)) !== null),
      there: async (view, thing) => {
        const back =
          thing.company && thing.rowId
            ? await backOf(view, thing.company, thing.rowId)
            : null;
        return back && !back.refused ? {} : null;
      },
      read: readBack,
      // A press that is done already leaves nothing to take back, and says so.
      did: async (view, { company, rowId }, requestKey) => {
        const shapes = await shapesOf(view);
        const back =
          company && rowId ? await backOf(view, company, rowId) : null;
        return back?.last &&
          (await options.receipts(
            view,
            shapes.flatMap((one) => (one.void ? [one.void] : [])),
            openedRecordKey(requestKey, `${back.last} void`),
          ))
          ? TAKEN_BACK
          : null;
      },
    },
    {
      kind: 'bookPayments',
      may: async (view, thing, { company }) => {
        const one = company || thing.company;
        const mine = await own(view, one ? [one] : []);
        return one ? mine.some(({ id }) => id === one) : mine.length > 0;
      },
      companies: async (view) => (await own(view, [])).map(({ id }) => id),
      read: readAll,
      did,
    },
  ] satisfies readonly StepEngine[]);
}
