/**
 * CREDIT-LIMIT-2: whether a record stays within its customer's credit limit,
 * asked by the action the company chose. A move that is refused holds the
 * customer's one credit lock first, the same the built-in Confirm takes, and
 * reads only then: of two at once the second counts the first, or is told to
 * try again. It never waits, as no fact does (`hangingOn`). A warning only
 * looks. A customer on credit hold stops every record that asks for the limit,
 * whether or not a limit is filled in, and no yes lets one through.
 */
import { createHash } from 'node:crypto';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  builtInCreditReads,
  CREDIT_AMOUNTS,
  CREDIT_LIMIT_SENTENCES as SAYS,
  type CompiledCreditLimit,
} from '../../canonical-model/src/credit-limit.js';
import {
  amountText,
  CREDIT_CENT,
  customerCreditKey,
  ownAmount,
  ownCredit,
  readCustomerLimit,
  settled,
  type RecordAfter,
} from './credit-exposure.js';
import { BILLS_PAID_SENTENCES as UNPAID } from '../../canonical-model/src/bills-paid.js';
import { billsPaidAnswer, type CompiledBillsPaid } from './bills-paid-fact.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  RECEIVABLES_CAPABILITY_ID,
  RECEIVABLES_SETTLEMENT_SPEC,
} from './receivables-capability-executor.js';
import {
  factCatalogs,
  hidden,
  holdsStill,
  tells,
  type Asked,
  type FactAnswer,
} from './record-facts.js';
import {
  settlementBinding,
  settlementElsewhere,
  settlementExposure,
} from './settlement-capability-executor.js';

const fromCents = (cents: bigint) => cents * CREDIT_CENT;

export interface CreditAnswer {
  readonly over: boolean;
  readonly fact: FactAnswer;
  /** It is over, and this person may not read by what. */
  readonly unseen?: true;
  /** Its customer is on credit hold. */
  readonly onHold?: true;
}
/** The answer; `within` asks for the figures of a record that passes too,
 * `after` for the record as a write that is prepared will leave it. */
export async function creditLimitAnswer(
  {
    client,
    storage,
    given,
    condition: rule,
    names,
    looks,
  }: Asked<CompiledCreditLimit>,
  /** `whether`: also whether this person may be told of it at all. */
  within: boolean | 'whether' = false,
  after: RecordAfter = {},
  hold = holdsStill({ condition: rule, looks }),
): Promise<CreditAnswer | null> {
  const { subject } = given;
  const target = storage as unknown as StorageTargetPayloadV1;
  const scope = [given.view.tenantId, given.view.environmentId];
  const stop = (sentence: string) => ({ over: true, fact: hidden(sentence) });
  const asking = { id: given.recordId, company: given.company };
  const record = () =>
    ownAmount(client, target, rule, given.entityId, asking, after);
  const { customer } = await record();
  if (customer === null)
    return stop(SAYS.noCustomer(subject, names.type(rule.customerEntityId)));
  if (hold) {
    const { rows } = await client.query<{ held: boolean }>(
      'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS held',
      [customerCreditKey(scope, RECEIVABLES_CAPABILITY_ID, customer)],
    );
    if (!rows[0]!.held)
      throw new ModuleRuntimeInterpreterError(
        'MODULE_TRANSITION_GUARD_REFUSED',
        SAYS.busy(subject),
      );
  }
  const { limit, currency, name, onHold } = await readCustomerLimit(
    client,
    target,
    rule,
    customer,
    given.company,
  );
  if (onHold) return { ...stop(SAYS.onHold(subject)), onHold: true };
  // Empty is no limit: nothing is added up and nothing is said.
  if (limit === null) return null;
  const builtIn = rule.builtIn
    ? settlementBinding(RECEIVABLES_SETTLEMENT_SPEC, target)
    : null;
  const read = async () => {
    const own = await record();
    if (currency === null || own.currency !== currency)
      return { own, all: null, sold: null, abroad: [] };
    const all = await ownCredit(client, target, rule, {
      customer,
      currency,
      company: given.company,
      record: asking,
    });
    const sold = builtIn
      ? await settlementExposure(
          client,
          RECEIVABLES_SETTLEMENT_SPEC,
          builtIn,
          scope,
          customer,
          currency,
          null,
        )
      : { open: 0n, onOrder: 0n, companies: [] };
    const abroad = builtIn
      ? await settlementElsewhere(
          client,
          RECEIVABLES_SETTLEMENT_SPEC,
          builtIn,
          scope,
          customer,
          currency,
        )
      : [];
    return { own, all, sold, abroad };
  };
  const { own, all, sold, abroad } = await settled(
    read,
    (value) =>
      JSON.stringify(value, (_key, one: unknown) =>
        typeof one === 'bigint'
          ? String(one)
          : one instanceof Map
            ? [...one]
            : one,
      ),
    () =>
      new ModuleRuntimeInterpreterError(
        'MODULE_TRANSITION_GUARD_REFUSED',
        SAYS.busy(subject),
      ),
  );
  if (!all) return stop(SAYS.otherCurrency(subject, own.currency, currency));
  if (own.tooMany || all.tooMany) return stop(SAYS.tooMany(subject));
  if (own.amount === null)
    return stop(SAYS.unknown(subject, subject, own.field));
  // Every record type that counts, and no other company's records: whoever
  // may not read one of them is told that it is over, and no figure.
  const mayRead =
    [
      rule.customerReadQueryId,
      ...rule.works.flatMap((one) => one.readQueryIds),
      ...builtInCreditReads(rule, factCatalogs(given.view).queries),
    ].every(names.mayRead) &&
    rule.charges.every(
      (one) => one.readQueryId !== undefined && names.mayRead(one.readQueryId),
    ) &&
    // What is named in another currency tells of its company as well.
    [
      ...all.companies,
      ...(sold?.companies ?? []),
      ...abroad.map(({ company }) => company),
    ].every((one) => one === given.company) &&
    names.mayRead(CREDIT_AMOUNTS);
  // OUTSIDE-1-A2: told the same whether it is over or not.
  if (within === 'whether' && !mayRead)
    return { ...stop(SAYS.hidden(subject)), unseen: true };
  if (all.unknown) {
    const { entityId, recordId, field } = all.unknown;
    const title = mayRead ? await names.title(entityId, recordId) : null;
    return stop(
      SAYS.unknown(
        subject,
        mayRead
          ? [names.type(entityId), title].filter(Boolean).join(' ')
          : null,
        field,
      ),
    );
  }
  if (!sold)
    return stop(
      SAYS.unknown(subject, mayRead ? 'a confirmed order' : null, 'Price'),
    );
  const open = all.open + fromCents(sold.open);
  const agreed = all.agreed + fromCents(sold.onOrder);
  const together = open + agreed + own.amount;
  const over = together > limit;
  if (!over && !within) return null;
  if (!mayRead)
    return over ? { ...stop(SAYS.hidden(subject)), unseen: true } : null;
  return {
    over,
    fact: tells(
      SAYS.figures(subject, {
        customer: name,
        currency: currency!,
        open: amountText(open),
        agreed: amountText(agreed),
        own: amountText(own.amount),
        together: amountText(together),
        limit: amountText(limit),
        over: over ? amountText(together - limit) : null,
        elsewhere: [
          ...all.elsewhere,
          ...abroad.map(({ name, amount }) => ({ name, amount })),
        ],
      }),
      rule.customerEntityId,
      1,
    ),
  };
}

/** Null while the record stays within the limit. */
export async function creditLimitFact(
  asked: Asked<CompiledCreditLimit>,
): Promise<FactAnswer | null> {
  const answer = await creditLimitAnswer(asked);
  return answer?.over ? answer.fact : null;
}

/** One name for the figures as they were shown. */
export const figuresSeen = (answer: CreditAnswer | null): string =>
  createHash('sha256')
    .update(answer ? answer.fact.sentence : 'no limit')
    .digest('hex');

/** The conditions with figures, that an action may let a record through. */
type WithFigures = CompiledCreditLimit | CompiledBillsPaid;
/** Those figures now, also of a record that passes. */
export const figuresOf = (
  asked: Asked<WithFigures>,
  hold: boolean,
): Promise<CreditAnswer | null> =>
  asked.condition.kind === 'billsPaid'
    ? billsPaidAnswer(asked as Asked<CompiledBillsPaid>, true, hold)
    : creditLimitAnswer(asked as Asked<CompiledCreditLimit>, true, {}, hold);

/**
 * The yes that lets a record through is a yes to figures. They are read again
 * under their lock; if they are not the ones that were shown, or none were,
 * the record is not moved. Returns why, or null.
 */
export async function throughRefusal(
  asked: Asked<WithFigures>,
  seen: unknown,
  /** Before the page that shows them: only what no figures could cure. */
  looking = false,
): Promise<string | null> {
  const { subject } = asked.given;
  const says = asked.condition.kind === 'billsPaid' ? UNPAID : SAYS;
  const answer = await figuresOf(asked, true);
  if (answer?.onHold) return answer.fact.sentence;
  if (answer?.unseen) return says.unseen(subject);
  if (looking) return null;
  if (typeof seen !== 'string') return says.unreviewed(subject);
  return seen === figuresSeen(answer)
    ? null
    : says.changed(subject, answer?.fact.sentence ?? null);
}
