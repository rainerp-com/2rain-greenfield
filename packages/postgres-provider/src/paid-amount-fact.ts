/**
 * OUTSIDE-1-A7: whether so much is paid for a record, also before it has a
 * bill. What is paid and held is what `readPaid` found, under the same lock and
 * for the same record alone; nothing is worked out a second time. One currency
 * counts and nothing is rounded.
 *
 * Only money that came in is a payment: what a write-off or a credit note took
 * off is none, on a bill as in what is held.
 *
 * A bill that bills other records too is paid for them first: what is left of
 * the payment once their lines are covered, with their tax, counts here.
 * So the same payment never carries the fixed amount of two records.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  PAID_AMOUNT_SENTENCES as SAYS,
  type PaidSoFar,
} from '../../canonical-model/src/paid-amount.js';
import type { CompiledPaidAmount } from '../../canonical-model/src/paid-amount-schema.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { columnOf, entityOf, HERE } from './billed-stands.js';
import { creditLinesOn } from './billing-credited.js';
import {
  heldSaid,
  least,
  text,
  units,
  type Bill,
  type CompiledBillsPaid,
  type readPaid,
} from './bills-paid-fact.js';
import type { CreditAnswer } from './credit-limit-fact.js';
import { asRuntime, hidden, tells, type Asked } from './record-facts.js';
import { quotedIdentifier as identifier, recordTable } from './record-table.js';

/** A cent in the units of `units`, at 18 places. */
const CENT = 10n ** 16n;
const above0 = (value: bigint) => (value < 0n ? 0n : value);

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

/** What some lines of a bill come to with their tax, less what issued credits
 * took back of them. The tax is what the reckoning of a credit of just that says
 * (0297), from what was stored when the bill was issued: never a rate again. */
async function stillClaimed(
  client: AskedAmount['client'],
  company: string,
  bill: Bill,
  lines: readonly { readonly line: string; readonly left: bigint }[],
): Promise<bigint> {
  const owing = lines.filter(({ left }) => left > 0n);
  const net = lines.reduce((sum, { left }) => sum + left, 0n);
  if (!owing.length) return least(net, 0n);
  const { rows } = await client.query<{ whole: string | null }>(
    `SELECT north_star_internal.tax_credit_fit($1,$2,$3,$4,$5)->>'whole' AS whole`,
    [
      company,
      bill.entityId,
      bill.id,
      // Room for all of it: it is asked what they come to, not what fits.
      text(2n * bill.total),
      JSON.stringify(
        owing.map(({ line, left }) => ({ line, amount: text(left) })),
      ),
    ],
  );
  // Without tax there is nothing to reckon.
  const whole = rows[0]?.whole ?? null;
  return whole === null ? net : units(whole);
}

/**
 * Of what was paid on a bill, what counts for this record. The lines of others
 * come first, with their tax and less what was credited on them. A credit that
 * names no line is nobody's, so it is not taken off what the others claim. It
 * is never more than its own lines still come to; where nothing is owed any
 * more and no such credit stands, it is that, so a cent of rounding between two
 * records is missing for neither.
 */
async function paidForIt(
  { client, storage: stored, given }: AskedAmount,
  bill: Bill,
): Promise<{
  readonly counts: bigint;
  /** What counts for the other records of the bill. */
  readonly others: bigint;
  /** What was paid for lines that a credit took back since. */
  readonly takenBack: bigint;
}> {
  const paid = bill.received;
  if (paid <= 0n || !bill.lines)
    return { counts: paid, others: 0n, takenBack: 0n };
  const storage = stored as unknown as StorageTargetPayloadV1;
  const { relationId, amountFieldId, entityId } = bill.lines;
  const [parent, more] = storage.relations.filter(
    (r) =>
      r.relationId === relationId &&
      r.sourceEntityId === entityId &&
      r.targetEntityId === bill.entityId,
  );
  if (!parent || more)
    throw new Error('paid amount: the lines of a bill have no storage');
  const line = entityOf(storage, parent.sourceEntityId);
  const { view, company } = given;
  if (!company || !line.legalEntity)
    throw new Error('paid amount: the lines of a bill need a company');
  const { rows } = await client.query<{ id: string; amount: string | null }>(
    `SELECT record_id::text AS id, ${columnOf(storage, line, amountFieldId)}::text AS amount
       FROM ${recordTable(line)}
      WHERE ${HERE} AND archived_at IS NULL AND ${identifier(line.legalEntity.column)}=$2
        AND ${identifier(parent.relationColumn.physicalName)} = $1`,
    [bill.id, company],
  );
  const { supplied } = bill;
  const credits = await asRuntime(client, () =>
    creditLinesOn(
      client,
      {
        storage,
        operations: parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ),
        scope: {
          tenantId: view.tenantId,
          environmentId: view.environmentId,
          company,
        },
      },
      bill.entityId,
      rows.map(({ id }) => id),
    ),
  );
  const own = new Set(bill.own);
  const shared = supplied.some((one) => !own.has(one.line));
  const claimed = (ofOthers: boolean) =>
    stillClaimed(
      client,
      company,
      bill,
      rows
        // A line somebody typed is nobody else's where the bill is its alone.
        .filter(({ id }) => (shared && !own.has(id)) === ofOthers)
        .map(({ id, amount }) => ({
          line: id,
          left: credits
            .filter((one) => one.lineId === id)
            .reduce((left, one) => left - one.cents * CENT, units(amount)),
        })),
    );
  const its = await claimed(false);
  const settled = bill.owes <= 0n && bill.loose === 0n;
  const theirs = shared ? await claimed(true) : 0n;
  const left = settled ? its : paid - theirs;
  const counts = above0(least(paid, its, left));
  const others = least(paid - counts, theirs);
  return {
    counts,
    others,
    takenBack: credits.length ? paid - counts - others : 0n,
  };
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
  let forOthers = 0n;
  let takenBack = 0n;
  let loose = 0n;
  let strangers = 0n;
  for (const one of issued)
    if (one.currency === currency) {
      if (!itsOwn(one.customer)) {
        strangers += one.received;
        continue;
      }
      const its = await paidForIt(asked, one);
      paid += its.counts;
      forOthers += its.others;
      takenBack += its.takenBack;
      loose += one.loose;
    }
  const kinds = rule.held.map((kind) => {
    const own = funds.filter(
      (one) => one.itemId === kind.itemId && one.currency === currency,
    );
    const sum = (ones: typeof own, of: 'funds' | 'money') =>
      ones.reduce((all, one) => all + one[of], 0n);
    const its = own.filter((one) => itsOwn(one.customer));
    if (kind.counts)
      strangers += sum(
        own.filter((one) => !itsOwn(one.customer)),
        'money',
      );
    // What a credit note funds was never paid.
    const money = sum(its, kind.counts ? 'money' : 'funds');
    return { ...kind, funds: money, unpaid: sum(its, 'funds') - money };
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
    ...issued.filter((one) => one.received > 0n).map((one) => one.currency),
    ...funds
      .filter((one) => counted.some(({ itemId }) => itemId === one.itemId))
      .map((one) => one.currency),
  ]);
  abroad.delete(currency);
  const said = (value: bigint) => (value > 0n ? text(value) : null);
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
    forOthers: said(forOthers),
    takenBack: said(takenBack),
    loose: said(loose),
    unpaid: counted
      .filter((one) => one.unpaid > 0n)
      .map((one) => heldSaid({ label: one.label, funds: one.unpaid })),
    strangers: said(strangers),
    noCustomer: customers?.size === 0,
    abroad: [...abroad].sort(),
  };
  return { ...answer(SAYS.figures(subject, figures), owing), over };
}
