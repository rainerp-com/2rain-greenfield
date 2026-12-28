/**
 * GOING-OUT-1: an action waits until the bills of its record are paid, all of
 * them or a share the company names. This module holds what can be chosen, what
 * it compiles to and what a person reads; the figures come from the database
 * (`bills-paid-fact.ts`).
 *
 * What counts is what a button or a price rule billed from the record, on any
 * type of customer invoice. Money held for the record counts as paid, by the
 * word the company gave it: where one of its kinds is said to be a part of the
 * price, only those do, as `held-worth.ts` reads it.
 */
import { percentText, percentUnits } from './bill-share.js';
import { creditAmountText } from './credit-limit.js';
import { heldForRelationId } from './held-for.js';
import { active, recordGetOf, rows, target, type Json } from './record-fact.js';

/** The condition as the design keeps it. */
export interface BillsPaidDeclaration {
  readonly kind: 'billsPaid';
  /** So many percent of what was billed; absent, all of it. */
  readonly share?: string | undefined;
  /** And again when something of the record goes out. */
  readonly atOut?: true | undefined;
  readonly otherwise: 'refuse' | 'warn';
}

const ALL = 100n * 10_000n;
/** A share between nothing and all, as it is stored; null for any other. */
export function paidShareText(value: string): string | null {
  const units = percentUnits(value);
  return units !== null && units > 0n && units < ALL
    ? percentText(units)
    : null;
}

const labelOf = (revision: unknown, entityId: string) =>
  String(
    rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** Whether a button or a price rule of the design bills a customer from it. */
function billedFrom(revision: unknown, entityId: string): boolean {
  const invoices = new Set(
    customerInvoices(revision).map((item) => String(item.entityId)),
  );
  return (
    rows(revision, 'documentGenerations').some((button) => {
      const bill = button.target as Json | undefined;
      return (
        invoices.has(String(bill?.documentEntityId)) &&
        (bill?.kind === 'collect'
          ? rows(bill, 'sources').some((one) => one.entityId === entityId)
          : bill?.kind === 'bill' && button.sourceEntityId === entityId)
      );
    }) ||
    rows(revision, 'billingPlans').some((plan) => {
      const quote = (plan.bindings as Json | undefined)?.quoteQueryId;
      return (
        quote !== undefined &&
        rows(revision, 'queries').some(
          (one) =>
            one.queryId === quote &&
            (one.sourceEntityId ?? target(one.sourceEntity)) === entityId,
        )
      );
    })
  );
}
const customerInvoices = (revision: unknown) =>
  rows(revision, 'openItems').filter(
    (item) =>
      item.direction === 'receivable' &&
      item.side === 'debit' &&
      item.lines !== undefined,
  );
/** The kinds of money the design can hold for this record type. */
const heldFor = (revision: unknown, entityId: string) =>
  rows(revision, 'openItems').filter((item) =>
    rows(revision, 'relations').some(
      (r) =>
        active(r) &&
        r.relationId === heldForRelationId(String(item.entityId)) &&
        target(r.targetEntity) === entityId,
    ),
  );
/** Whether something of a record of this type can go out: a booking of it is
 * handed over, or its lines are taken from stock. */
const goesOut = (revision: unknown, entityId: string) =>
  rows(revision, 'operations').some((op) => {
    const booking = op.booking as Json | undefined;
    const host = (op.lineStock as Json | undefined)?.host as Json | undefined;
    return (
      active(op) &&
      ((booking?.operation === 'start' && booking.ownerEntity === entityId) ||
        host?.entity === entityId)
    );
  });

/** What the forms, the assistant and the checks choose from. */
export interface BillsPaidOffer {
  readonly bills: readonly string[];
  readonly held: readonly string[];
  readonly goesOut: boolean;
}
export function billsPaidOffer(
  revision: unknown,
  entityId: string,
): BillsPaidOffer | null {
  if (
    rows(revision, 'entities').find((e) => e.entityId === entityId)
      ?.companyOwnership !== 'entityOwned' ||
    !billedFrom(revision, entityId)
  )
    return null;
  return {
    bills: customerInvoices(revision).map((item) =>
      labelOf(revision, String(item.entityId)),
    ),
    held: heldFor(revision, entityId).map((item) =>
      labelOf(revision, String(item.entityId)),
    ),
    goesOut: goesOut(revision, entityId),
  };
}

/** Every rule of this kind in a design, with the type and move it stands on. */
export const billsPaidIn = (revision: unknown) =>
  rows(revision, 'stateMachines')
    .filter(active)
    .flatMap((machine) =>
      rows(machine, 'transitions').flatMap((move) =>
        rows(move, 'conditions').flatMap((one) =>
          one.kind === 'billsPaid'
            ? [
                {
                  move,
                  entityId: target(machine.entity),
                  condition: one as unknown as BillsPaidDeclaration,
                },
              ]
            : [],
        ),
      ),
    );
export const declaresBillsPaid = (revision: unknown): boolean =>
  billsPaidIn(revision).length > 0;

/** Why the condition cannot be decided for this record type, or null. */
export function billsPaidProblem(
  revision: unknown,
  entityId: string,
  c: BillsPaidDeclaration,
): string | null {
  const offer = billsPaidOffer(revision, entityId);
  if (!offer)
    return 'only a record type of one company, from which a button or a price rule bills a customer, can wait until its bills are paid';
  if (c.share !== undefined && paidShareText(c.share) !== c.share)
    return 'the share that has to be paid is a percentage between 0 and 100';
  if (c.atOut && !offer.goesOut)
    return 'only a record type whose booking is handed over, or whose lines are taken from stock, can be asked again when something goes out';
  if (c.atOut && c.otherwise !== 'refuse')
    return 'only an action that is refused can be asked again when something goes out';
  return null;
}

/** The stages an action that lets a record through leads to, where no action
 * that refuses leads there too: nothing is asked while it stands there. */
const letThroughStages = (revision: unknown, entityId: string): string[] => {
  const own = billsPaidIn(revision).filter((one) => one.entityId === entityId);
  const into = (otherwise: BillsPaidDeclaration['otherwise']) =>
    new Set(
      own
        .filter((one) => one.condition.otherwise === otherwise)
        .map((one) => target(one.move.toState)),
    );
  const refused = into('refuse');
  return [...into('warn')].filter((state) => !refused.has(state)).sort();
};

export function compileBillsPaid(
  revision: unknown,
  entityId: string,
  c: BillsPaidDeclaration,
) {
  if (billsPaidProblem(revision, entityId, c)) return null;
  const reads = (items: readonly Json[]) =>
    items
      .flatMap((item) => {
        const get = recordGetOf(revision, String(item.entityId));
        return get ? [String(get.queryId)] : [];
      })
      .sort();
  return {
    kind: 'billsPaid' as const,
    ...(c.share === undefined ? {} : { share: c.share }),
    billReadQueryIds: reads(customerInvoices(revision)),
    heldReadQueryIds: reads(heldFor(revision, entityId)),
    ...(c.atOut
      ? { atOut: { letThroughStateIds: letThroughStages(revision, entityId) } }
      : {}),
    otherwise: c.otherwise,
  };
}

/** The compiled moves of a catalog that wait for bills. */
const waiting = (catalog: unknown) =>
  rows(catalog, 'operations').flatMap((op) =>
    active(op)
      ? rows(op.effect, 'conditions').flatMap((one) =>
          one.kind === 'billsPaid' ? [{ op, one }] : [],
        )
      : [],
  );
/** Whether something is asked when a record of this type goes out. */
export const asksAtOut = (catalog: unknown, entityId: string): boolean =>
  waiting(catalog).some(
    ({ op, one }) =>
      one.atOut !== undefined &&
      target((op.effect as Json).entity) === entityId,
  );
/** Whether this action looks at the bills of its record. */
export const waitsForBills = (catalog: unknown, operationId: string): boolean =>
  waiting(catalog).some(({ op }) => op.operationId === operationId);

/** One bill as a sentence names it. */
export interface BillSaid {
  readonly name: string | null;
  readonly owes: string;
}
export interface PaidFigures {
  readonly currency: string;
  readonly billed: string;
  /** Paid on the bills, credits left out. */
  readonly paid: string;
  readonly held: string;
  readonly needed: string;
  /** What is missing; null when it is enough. */
  readonly missing: string | null;
  readonly open: readonly BillSaid[];
}

const money = (currency: string, value: string) =>
  `${currency} ${creditAmountText(value)}`;
const listed = (names: readonly string[]) =>
  `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${String(names.length - 3)} more` : ''}`;
const wanted = (share: string | undefined) =>
  share === undefined
    ? 'all of it has to be paid'
    : `${share} % of it has to be paid`;

export const BILLS_PAID_SENTENCES = Object.freeze({
  figures: (subject: string, share: string | undefined, f: PaidFigures) =>
    [
      f.missing === null
        ? `The bills of ${subject} in ${f.currency} are paid as far as they have to be.`
        : `${subject} is not paid yet: ${money(f.currency, f.missing)} is missing.`,
      `Its bills come to ${money(f.currency, f.billed)}, and ${wanted(share)}${share === undefined ? '' : `, ${money(f.currency, f.needed)}`}. Paid ${money(f.currency, f.paid)}, held for it ${money(f.currency, f.held)}.`,
      ...(f.missing !== null && f.open.length
        ? [
            `Open: ${listed(f.open.map((one) => `${one.name ?? 'a bill'} with ${money(f.currency, one.owes)}`))}.`,
            'Record the payment and use it on the bill, or hold it for this record.',
          ]
        : []),
    ].join(' '),
  none: (subject: string) =>
    `Nothing is billed for ${subject} yet, so nothing of it can be paid. Make its bill and issue it first.`,
  draft: (subject: string, drafts: readonly (string | null)[]) => {
    const named = drafts.filter((one) => one !== null);
    const many = drafts.length > 1;
    return `${many ? `${String(drafts.length)} bills` : 'A bill'} of ${subject} ${many ? 'are' : 'is'} a draft${named.length ? ` (${listed(named)})` : ''}, and a draft is owed by nobody yet. Issue ${many ? 'them' : 'it'}, or remove ${many ? 'them' : 'it'}, first.`;
  },
  /** To a person who may not read the bills or the money held. */
  hidden: (subject: string) =>
    `The bills of ${subject} are not paid as far as they have to be. You cannot see the figures. Ask somebody who may.`,
  unseen: (subject: string) =>
    `The bills of ${subject} are not paid, and you cannot see the figures. Somebody who may see them has to let it go.`,
  unreviewed: (subject: string) =>
    `${subject} can be let go unpaid only from its own page, where the figures are shown before you confirm.`,
  changed: (subject: string, now: string | null) =>
    `The figures of ${subject} are not the ones you confirmed. ${now ?? `The bills of ${subject} are paid now.`} Look at them and do it again.`,
  busy: (subject: string) =>
    `Somebody is changing a bill of ${subject}, or money held for it, at this moment. Nothing was changed. Try again.`,
});
