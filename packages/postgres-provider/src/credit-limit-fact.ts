/**
 * CREDIT-LIMIT-2: whether a record stays within its customer's credit limit,
 * asked by the action the company chose. A move that is refused holds the
 * customer's one credit lock first, the same the built-in Confirm takes, and
 * reads only then: of two at once the second counts the first, or is told to
 * try again. It never waits, as no fact does (`hangingOn`). A warning only
 * looks.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  CREDIT_LIMIT_SENTENCES as SAYS,
  type CompiledCreditLimit,
  type CreditElsewhere,
} from '../../canonical-model/src/credit-limit.js';
import {
  amountText,
  CREDIT_CENT,
  customerCreditKey,
  ownAmount,
  ownCredit,
  readCustomerLimit,
  settled,
} from './credit-exposure.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  RECEIVABLES_CAPABILITY_ID,
  RECEIVABLES_SETTLEMENT_SPEC,
} from './receivables-capability-executor.js';
import { hidden, tells, type Asked, type FactAnswer } from './record-facts.js';
import {
  settlementBinding,
  settlementElsewhere,
  settlementExposure,
} from './settlement-capability-executor.js';

const fromCents = (cents: bigint) => cents * CREDIT_CENT;

/** The answer; `within` asks for the figures of a record that passes too. */
export async function creditLimitAnswer(
  {
    client,
    storage,
    given,
    condition: rule,
    names,
  }: Asked<CompiledCreditLimit>,
  within = false,
): Promise<{ readonly over: boolean; readonly fact: FactAnswer } | null> {
  const { subject } = given;
  const target = storage as unknown as StorageTargetPayloadV1;
  const scope = [given.view.tenantId, given.view.environmentId];
  const stop = (sentence: string) => ({ over: true, fact: hidden(sentence) });
  const record = () =>
    ownAmount(client, target, rule, given.entityId, given.recordId);
  const { customer } = await record();
  if (customer === null)
    return stop(SAYS.noCustomer(subject, names.type(rule.customerEntityId)));
  if (rule.otherwise === 'refuse') {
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
  const { limit, currency } = await readCustomerLimit(
    client,
    target,
    rule,
    customer,
  );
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
      record: given.recordId,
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
    const abroad: CreditElsewhere[] = builtIn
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
        typeof one === 'bigint' ? String(one) : one,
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
      ...(rule.builtIn?.readQueryIds ?? []),
    ].every(names.mayRead) &&
    rule.charges.every(
      (one) => one.readQueryId !== undefined && names.mayRead(one.readQueryId),
    ) &&
    [...all.companies, ...(sold?.companies ?? [])].every(
      (one) => one === given.company,
    );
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
  if (!mayRead) return over ? stop(SAYS.hidden(subject)) : null;
  return {
    over,
    fact: tells(
      SAYS.figures(subject, {
        customer: await names.title(rule.customerEntityId, customer),
        currency: currency!,
        open: amountText(open),
        agreed: amountText(agreed),
        own: amountText(own.amount),
        together: amountText(together),
        limit: amountText(limit),
        over: over ? amountText(together - limit) : null,
        elsewhere: [...all.elsewhere, ...abroad],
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
