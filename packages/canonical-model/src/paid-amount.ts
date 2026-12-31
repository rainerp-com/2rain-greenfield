/**
 * OUTSIDE-1-A7: "a fixed amount, or an amount of the record, is paid" before an
 * action, also before there is a bill. It is a choice on the condition of
 * GOING-OUT-1 (`bills-paid.ts`), and what is paid comes from its one reader.
 * This module holds what can be chosen, what it compiles to and what a person
 * reads.
 */
import {
  creditAmountText,
  moneyOf,
  type CreditLimitField,
} from './credit-limit.js';
import type { HeldSaid } from './bills-paid.js';
import type { CompiledPaidAmount, PaidAmount } from './paid-amount-schema.js';
import { active, recordGetOf, rows, target, type Json } from './record-fact.js';

/** The money fields of a record that can say how much has to be paid. */
export const paidAmountFields = (
  revision: unknown,
  entityId: string,
): readonly CreditLimitField[] =>
  recordGetOf(revision, entityId) ? moneyOf(revision, entityId) : [];

/** Why this amount cannot be asked of the record type, or null. */
export const paidAmountProblem = (
  revision: unknown,
  entityId: string,
  amount: PaidAmount,
): string | null =>
  'fieldId' in amount &&
  !paidAmountFields(revision, entityId).some(
    (one) => one.fieldId === amount.fieldId,
  )
    ? 'the amount that has to be paid is a money field of the record that has a currency'
    : null;

/** The links of a record that name its customer: those a button or a price rule
 * bills by, or where none does, every link to the type whose money `items` are. */
export function customerLinks(
  revision: unknown,
  entityId: string,
  items: readonly Json[],
): string[] {
  const billedBy = rows(revision, 'documentGenerations').flatMap((button) => {
    const bill = button.target as Json | undefined;
    const own =
      bill?.kind === 'collect'
        ? rows(bill, 'sources').filter((one) => one.entityId === entityId)
        : bill?.kind === 'bill' && button.sourceEntityId === entityId
          ? [bill]
          : [];
    return own.map((one) => String(one.counterpartyRelationId));
  });
  // The link a price rule reads stands on the record, for its lines too.
  for (const plan of rows(revision, 'billingPlans')) {
    const bindings = plan.bindings as Json | undefined;
    const interval = bindings?.agreedInterval as Json | undefined;
    if (bindings?.drafts) billedBy.push(String(interval?.customerFieldId));
  }
  const links = rows(revision, 'relations').filter(active);
  const whose = new Set(
    items.map((item) =>
      target(
        links.find((one) => one.relationId === item.counterpartyRelationId)
          ?.targetEntity,
      ),
    ),
  );
  const named = links.flatMap((one) =>
    target(one.sourceEntity) === entityId &&
    one.cardinality === 'manyToOne' &&
    whose.has(target(one.targetEntity))
      ? [String(one.relationId)]
      : [],
  );
  const by = named.filter((one) => billedBy.includes(one));
  return (by.length ? by : named).sort();
}

export function compilePaidAmount(
  revision: unknown,
  entityId: string,
  amount: PaidAmount,
  items: readonly Json[],
): CompiledPaidAmount | null {
  const customerRelationIds = customerLinks(revision, entityId, items);
  if (!('fieldId' in amount)) return { ...amount, customerRelationIds };
  const field = paidAmountFields(revision, entityId).find(
    (one) => one.fieldId === amount.fieldId,
  );
  const get = recordGetOf(revision, entityId);
  return field && get
    ? { ...field, customerRelationIds, readQueryId: String(get.queryId) }
    : null;
}

/** Whether a yes to `letting` was a yes to all that `rule` asks. Two different
 * fields, or two currencies, cannot be compared: then it was not. */
export function amountAsksAsMuch(
  letting: PaidAmount | undefined,
  rule: PaidAmount | undefined,
): boolean {
  if (!letting || !rule) return letting === rule;
  if ('fieldId' in letting || 'fieldId' in rule)
    return (
      'fieldId' in letting &&
      'fieldId' in rule &&
      letting.fieldId === rule.fieldId
    );
  return (
    letting.currency === rule.currency &&
    BigInt(letting.value.replace('.', '')) >=
      BigInt(rule.value.replace('.', ''))
  );
}

export const declaresPaidAmount = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      machine.lifecycle !== 'retired' &&
      rows(machine, 'transitions').some((move) =>
        rows(move, 'conditions').some(
          (one) => one.kind === 'billsPaid' && one.amount !== undefined,
        ),
      ),
  );

/** The name, among the reads a person was granted, of the right to be told the
 * amount of the record and its currency. It names what it stands for. */
const TOLD = 'billsPaid:amount';
export interface AmountTold {
  readonly key: string;
  readonly readQueryId: string;
  readonly fieldIds: readonly string[];
}
export const amountTold = (
  amount: CompiledPaidAmount | undefined,
): AmountTold | null =>
  amount && 'fieldId' in amount
    ? told(amount.readQueryId, [
        amount.fieldId,
        ...('fieldId' in amount.currency ? [amount.currency.fieldId] : []),
      ])
    : null;
/** What a person has to be granted, beside the bills, to be told a figure. */
export const amountReads = (rule: {
  readonly amount?: CompiledPaidAmount | undefined;
}): readonly string[] => {
  const asked = amountTold(rule.amount);
  return asked ? [asked.readQueryId, asked.key] : [];
};
const told = (
  readQueryId: string,
  fieldIds: readonly string[],
): AmountTold => ({
  key: [TOLD, readQueryId, ...fieldIds].join('|'),
  readQueryId,
  fieldIds,
});
/** What such a name stands for; null for the name of a read. */
export function amountToldOf(key: string): AmountTold | null {
  const [kind, readQueryId, ...fieldIds] = key.split('|');
  return kind === TOLD ? told(readQueryId!, fieldIds) : null;
}
/** Every amount of a record that an action of this release asks for. */
export const amountsTold = (catalog: unknown): readonly AmountTold[] => [
  ...new Map(
    rows(catalog, 'operations').flatMap((op) =>
      rows(op.effect as Json | undefined, 'conditions').flatMap((one) => {
        const asked =
          one.kind === 'billsPaid'
            ? amountTold(one.amount as CompiledPaidAmount | undefined)
            : null;
        return asked ? [[asked.key, asked] as const] : [];
      }),
    ),
  ).values(),
];

export interface PaidSoFar {
  readonly currency: string;
  readonly needed: string;
  /** The field that says how much; absent, the rule itself does. */
  readonly field?: string;
  readonly paid: string;
  readonly held: readonly HeldSaid[];
  readonly apart: readonly HeldSaid[];
  readonly counting: readonly string[];
  readonly missing: string | null;
  /** The issued bills that still owe in this currency, by number. */
  readonly open: readonly (string | null)[];
  /** On bills that bill other records too, and counted for those. */
  readonly forOthers: string | null;
  /** Paid for lines that a credit took back since: it pays nothing more. */
  readonly takenBack: string | null;
  /** Taken off its bills by a write-off, or a credit that names no line. */
  readonly loose: string | null;
  /** Held for it, but from a credit note and no payment. */
  readonly unpaid: readonly HeldSaid[];
  /** The record names no customer yet, so nobody's money counts. */
  readonly noCustomer: boolean;
  /** Money of somebody who is not its customer, which pays nothing here. */
  readonly strangers: string | null;
  /** There is money for it in these, which pays nothing here. */
  readonly abroad: readonly string[];
}
const all = (names: readonly string[], word: string) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)!}`;

export const PAID_AMOUNT_SENTENCES = Object.freeze({
  figures: (subject: string, f: PaidSoFar) => {
    const money = (value: string) => `${f.currency} ${creditAmountText(value)}`;
    const kinds = (ones: readonly HeldSaid[]) =>
      ones.map((one) => `${money(one.amount)} (${one.label})`).join(' and ');
    const bills = f.open.map((one) => one ?? 'a bill');
    return [
      f.missing === null
        ? `What has to be paid for ${subject} is paid.`
        : `${subject} is not paid yet: ${money(f.missing)} is missing.`,
      `${money(f.needed)} has to be paid${f.field === undefined ? '' : `, as “${f.field}” says`}. Paid on its bills ${money(f.paid)}, held for it ${f.held.length ? kinds(f.held) : money('0')}.`,
      ...(f.apart.length
        ? [`${kinds(f.apart)} is held for it and does not count as paid.`]
        : []),
      ...(f.forOthers === null
        ? []
        : [
            `${money(f.forOthers)} more was paid on bills that bill other records too, and counts for those.`,
          ]),
      ...(f.takenBack === null
        ? []
        : [
            `${money(f.takenBack)} was paid for lines that were credited since and does not count.`,
          ]),
      ...(f.loose === null
        ? []
        : [
            `${money(f.loose)} was taken off its bills by a write-off or by a credit that names no line: that is no payment, and where such a bill bills other records too it stands against this one.`,
          ]),
      ...(f.unpaid.length
        ? [
            `${kinds(f.unpaid)} is held for it from a credit note and not from a payment, and does not count.`,
          ]
        : []),
      ...(f.noCustomer
        ? [
            `Its customer is not filled in, so nobody knows whose money counts${f.strangers === null ? '' : `, and ${money(f.strangers)} does not`}. Fill in the customer first.`,
          ]
        : f.strangers === null
          ? []
          : [
              `${money(f.strangers)} came from somebody who is not its customer and does not count.`,
            ]),
      ...(f.abroad.length
        ? [
            `Money in ${all(f.abroad, 'and')} does not count: nothing is converted.`,
          ]
        : []),
      ...(f.missing === null || f.noCustomer
        ? []
        : [
            f.counting.length
              ? `Record the payment and hold it for this record as ${all(f.counting, 'or')}${bills.length ? `, or use it on ${all(bills.slice(0, 3), 'or')}` : ''}.`
              : bills.length
                ? `Record the payment and use it on ${all(bills.slice(0, 3), 'or')}.`
                : 'Only what is paid on its issued bills counts: make its bill, issue it, and use the payment on it.',
          ]),
    ].join(' ');
  },
  empty: (subject: string, field: string) =>
    `“${field}” on ${subject} is empty, so nobody knows how much has to be paid. Fill it in first; 0.00 asks for nothing.`,
  below: (subject: string, field: string) =>
    `“${field}” on ${subject} is below nothing, so nobody knows how much has to be paid. Correct it first.`,
  noCurrency: (subject: string, field: string) =>
    `“${field}” on ${subject} has no currency, so nobody knows what has to be paid. Fill in its currency first.`,
  /** To a person who may not read the amount, the bills or the money held. */
  hidden: (subject: string) =>
    `What has to be paid for ${subject} is not paid yet. You cannot see the figures. Ask somebody who may.`,
});
