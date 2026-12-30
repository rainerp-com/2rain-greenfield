/**
 * OUTSIDE-1-A7: whether so much is paid for a record, also before it has a
 * bill. What is paid and held is what `readPaid` found, under the same lock and
 * for the same record alone; nothing is worked out a second time. One currency
 * counts and nothing is rounded.
 *
 * A bill that bills other records too is paid for them first: what is left of
 * the payment once all that is not this record's lines is covered counts here.
 * So the same payment never carries the fixed amount of two records.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  PAID_AMOUNT_SENTENCES as SAYS,
  type PaidSoFar,
} from '../../canonical-model/src/paid-amount.js';
import type { CompiledPaidAmount } from '../../canonical-model/src/paid-amount-schema.js';
import { columnOf, entityOf, HERE } from './billed-stands.js';
import {
  heldSaid,
  paidOn,
  text,
  units,
  type Bill,
  type CompiledBillsPaid,
  type readPaid,
} from './bills-paid-fact.js';
import type { CreditAnswer } from './credit-limit-fact.js';
import { asRuntime, hidden, tells, type Asked } from './record-facts.js';
import { quotedIdentifier as identifier, recordTable } from './record-table.js';

type AskedAmount = Asked<CompiledBillsPaid>;
/** How much has to be paid, and by whom; `wrong`: why nobody can say. */
interface Needed {
  readonly units: bigint;
  readonly currency: string;
  readonly field?: string;
  /** The customers the record names; null: it has no link that names one. */
  readonly customers: ReadonlySet<string> | null;
}
type Said = Needed | { readonly wrong: string };

/** The amount as it stands now: of the record, what the action wrote. */
export async function readAmount(
  { client, storage: stored, given }: AskedAmount,
  amount: CompiledPaidAmount,
): Promise<Said> {
  const storage = stored as unknown as StorageTargetPayloadV1;
  const entity = entityOf(storage, given.entityId);
  const at = (one: string) => `${columnOf(storage, entity, one)}::text`;
  const by = 'fieldId' in amount ? amount : null;
  const { rows } = await client.query<{
    amount: string | null;
    currency: string | null;
    customers: readonly (string | null)[];
  }>(
    `SELECT ${by ? at(by.fieldId) : 'NULL::text'} AS amount,
            ${by && 'fieldId' in by.currency ? at(by.currency.fieldId) : 'NULL::text'} AS currency,
            ARRAY[${amount.customerRelationIds.map(at).join(', ')}]::text[] AS customers
       FROM ${recordTable(entity)}
      WHERE ${HERE} AND record_id = $1 AND legal_entity_id = $2`,
    [given.recordId, given.company],
  );
  const [row] = rows;
  const customers = amount.customerRelationIds.length
    ? new Set((row?.customers ?? []).flatMap((one) => one ?? []))
    : null;
  if (!('fieldId' in amount))
    return { units: units(amount.value), currency: amount.currency, customers };
  const { currency, label } = amount;
  const wrong = (says: (subject: string, field: string) => string) => ({
    wrong: says(given.subject, label),
  });
  if (!row?.amount) return wrong(SAYS.empty);
  const found = units(row.amount);
  if (found < 0n) return wrong(SAYS.below);
  const code = 'fieldId' in currency ? row.currency : currency.code;
  return code
    ? { units: found, currency: code, field: label, customers }
    : wrong(SAYS.noCurrency);
}

/** Of what was paid on a bill, what counts for this record. */
async function paidForIt(
  { client, storage: stored }: AskedAmount,
  bill: Bill,
): Promise<bigint> {
  const paid = paidOn(bill);
  const shared = await asRuntime(client, async () => {
    const { rows } = await client.query<{ others: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM platform.open_item_supplied_of($1) s
                       WHERE NOT s.released AND s.line_id <> ALL($2::uuid[])) AS others`,
      [bill.id, bill.own],
    );
    return rows[0]!.others;
  });
  if (!shared || !bill.lines) return paid;
  const storage = stored as unknown as StorageTargetPayloadV1;
  const { relationId, amountFieldId } = bill.lines;
  const parent = storage.relations.find((r) => r.relationId === relationId);
  if (!parent) return 0n;
  const line = entityOf(storage, parent.sourceEntityId);
  const { rows } = await client.query<{ sum: string | null }>(
    `SELECT sum(${columnOf(storage, line, amountFieldId)})::text AS sum
       FROM ${recordTable(line)}
      WHERE ${HERE} AND archived_at IS NULL AND record_id = ANY($1::uuid[])
        AND ${identifier(parent.relationColumn.physicalName)} = $2`,
    [bill.own, bill.id],
  );
  const left = paid - (bill.total - units(rows[0]!.sum));
  return left < 0n ? 0n : left < paid ? left : paid;
}

/** The answer; `within` asks for the figures of a record that is paid too. */
export async function paidAmountAnswer(
  asked: AskedAmount,
  needed: Said,
  { bills, funds }: Awaited<ReturnType<typeof readPaid>>,
  mayRead: boolean,
  within: boolean,
): Promise<CreditAnswer | null> {
  const { condition: rule, given } = asked;
  const { subject } = given;
  const answer = (sentence: string, about: readonly Bill[] = []) =>
    mayRead
      ? {
          over: true,
          fact: tells(sentence, about[0]?.entityId ?? null, about.length),
        }
      : {
          over: true,
          fact: hidden(SAYS.hidden(subject)),
          unseen: true as const,
        };
  if ('wrong' in needed) return answer(needed.wrong);
  const { currency, customers } = needed;
  const itsOwn = (customer: string | null) =>
    customers === null || (customer !== null && customers.has(customer));
  const issued = bills.filter((one) => !one.draft);
  let paid = 0n;
  let whole = 0n;
  let strangers = 0n;
  for (const one of issued)
    if (one.currency === currency) {
      if (!itsOwn(one.customer)) {
        strangers += paidOn(one);
        continue;
      }
      whole += paidOn(one);
      paid += await paidForIt(asked, one);
    }
  const kinds = rule.held.map((kind) => {
    const own = funds.filter(
      (one) => one.itemId === kind.itemId && one.currency === currency,
    );
    const sum = (ones: typeof own) =>
      ones.reduce((all, one) => all + one.funds, 0n);
    if (kind.counts)
      strangers += sum(own.filter((one) => !itsOwn(one.customer)));
    return { ...kind, funds: sum(own.filter((one) => itsOwn(one.customer))) };
  });
  const counted = kinds.filter((one) => one.counts);
  const missing =
    needed.units - paid - counted.reduce((sum, one) => sum + one.funds, 0n);
  const over = missing > 0n;
  if (!mayRead) return over ? answer('') : null;
  if (!over && !within) return null;
  const owing = issued.filter(
    (one) => one.currency === currency && one.owes > 0n && itsOwn(one.customer),
  );
  const abroad = new Set([
    ...issued.filter((one) => paidOn(one) > 0n).map((one) => one.currency),
    ...funds
      .filter((one) => counted.some(({ itemId }) => itemId === one.itemId))
      .map((one) => one.currency),
  ]);
  abroad.delete(currency);
  const figures: PaidSoFar = {
    currency,
    needed: text(needed.units),
    ...(needed.field === undefined ? {} : { field: needed.field }),
    paid: text(paid),
    held: counted.filter((one) => one.funds > 0n).map(heldSaid),
    apart: kinds.filter((one) => !one.counts && one.funds > 0n).map(heldSaid),
    counting: counted.map((one) => one.label),
    missing: over ? text(missing) : null,
    open: owing.map((one) => one.number?.trim() || null),
    forOthers: whole > paid ? text(whole - paid) : null,
    strangers: strangers > 0n ? text(strangers) : null,
    abroad: [...abroad].sort(),
  };
  return { ...answer(SAYS.figures(subject, figures), owing), over };
}
