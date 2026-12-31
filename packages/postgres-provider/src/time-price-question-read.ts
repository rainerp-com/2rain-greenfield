/**
 * The reading half of `time-price-question.ts`: what the time of something comes
 * to that nobody saved. It says what is priced, out of the boxes, and hands that
 * to the half of a review that every bill goes through (`billingUnsavedPrice`):
 * no amount is worked out here but the sum of the rules of one type.
 *
 * All of a type's rules or no amount. A rule that asks more than a question can
 * say is refused by the key of its reason, never priced at 0.00 and never
 * guessed. Nothing is written.
 */
import { setImmediate as nextTurn } from 'node:timers/promises';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { EngineAmountAnswer } from '../../canonical-model/src/engine-sources.js';
import { billingEvidenceQuery } from '../../canonical-model/src/billing.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import {
  runtimeBillingRoles,
  type BillingRoles,
} from '../../canonical-model/src/billing-role-sources.js';
import { centsAmount } from '../../canonical-model/src/billing-running-charge.js';
import { compareDecimal } from '../../canonical-model/src/document-generation.js';
import { pricedAsks } from '../../canonical-model/src/priced-things.js';
import {
  SERVICE_USE_LATEST,
  SERVICE_USE_SNAPSHOT_VERSION,
} from '../../canonical-model/src/service-evidence.js';
import {
  sharedRoles,
  timeQuestionId,
  type TimeAlso,
  type TimeWhy,
} from '../../canonical-model/src/time-price-question.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  billingPlansIn,
  billingRoleBindingsIn,
  billingUnsavedPrice,
  refuseNewerRule,
  type NeverOut,
  type PlannedPrice,
} from './billing-quote.js';
import { readPageRows } from './charge-page.js';
import {
  registerEngineSourceReader,
  type EngineAsked,
  type EngineShownAt,
} from './engine-source-reads.js';
import { storageOf } from './release-payload.js';
import {
  joinOrOpenReadSnapshot,
  ReadSnapshotIntegrityError,
  ReadSnapshotPolicyChangedError,
  ReadSnapshotScopeError,
} from './request-context.js';

/** What the evidence calls a service, and a customer, that is nobody's. No
 * record and no list of prices has them. */
const NOBODY = '00000000-0000-4000-8000-000000000000';
const MOST_MS = 5 * 366 * 86_400_000;
const CONCURRENCY = 4;
/** How long the lines are worked out before the rest say so. */
const PATIENCE_MS = 2_000;

/** Why there is no amount; it carries a key and no word. */
class NoPrice extends Error {
  constructor(readonly why: TimeWhy) {
    super(why);
  }
}

type Plan = ReturnType<typeof billingPlansIn>[number];
type Bindings = NonNullable<Plan['bindings']>;
interface Rule {
  readonly plan: Plan;
  readonly bindings: Bindings;
  readonly roles: BillingRoles;
}
interface Line {
  readonly from: string;
  readonly until: string;
  readonly howMany: string;
  /** What stands in its boxes, by their names. */
  readonly said: Readonly<Record<string, string>>;
}

const rulesOf = (view: RequestRuntimeView) => {
  const surface = view.projections.surface;
  const roleBindings = billingRoleBindingsIn(surface.payload);
  return billingPlansIn(surface.payload).flatMap((plan) => {
    const { bindings } = plan;
    const roles = runtimeBillingRoles(plan, roleBindings);
    const quote =
      bindings &&
      registeredSemanticQueryFromPinnedView(view, bindings.quoteQueryId);
    return bindings && roles && quote
      ? [{ typeId: quote.sourceEntityId, rule: { plan, bindings, roles } }]
      : [];
  });
};

/** Why these rules can tell no price of anything unsaved, whatever is asked. */
export function whyNever(
  rules: readonly Pick<Rule, 'plan' | 'bindings' | 'roles'>[],
  zone: string,
): TimeWhy | null {
  if (rules.some(({ bindings }) => bindings.rhythm)) return 'byCustomer';
  if (
    rules.some(
      ({ plan, bindings }) =>
        bindings.arrearsSource?.kind === 'periodMeter' ||
        bindings.meterReadings ||
        plan.components.some(({ kind }) => kind === 'meter'),
    )
  )
    return 'meter';
  if (new Set(rules.map(({ plan }) => plan.currency)).size > 1)
    return 'currencies';
  if (!sharedRoles(rules.map(({ bindings }) => bindings.agreedInterval!)))
    return 'unlike';
  // Such a date is kept with the clock it was typed by, and the bill refuses
  // another one than its own.
  return rules.some(
    ({ bindings, roles }) =>
      [roles.start, roles.end].some(({ read }) => read === 'instant') &&
      bindings.agreedInterval!.zone !== zone,
  )
    ? 'zone'
    : null;
}

/** Whether a record could hold so many: a finer or longer number is no bill's. */
function fits(
  storage: StorageTargetPayloadV1,
  { bindings }: Rule,
  howMany: string,
): boolean {
  const type = storage.entities
    .flatMap((entity) => entity.columns)
    .find(
      (column) =>
        column.canonicalFieldId === bindings.agreedInterval!.quantityFieldId,
    )?.postgresqlType;
  if (type === undefined) return false;
  const [, precision = '9', scale = '0'] =
    /^numeric\((\d+),(\d+)\)$/u.exec(type) ?? [];
  const [whole = '', places = ''] = howMany.split('.');
  return (
    places.length <= Number(scale) &&
    whole.length <= Number(precision) - Number(scale)
  );
}

function quantityOf(
  storage: StorageTargetPayloadV1,
  rule: Rule,
  howMany: string,
): string {
  // By use a bill counts what is handed over; by dates a rule without a number
  // of its own bills one. Neither is ever multiplied.
  if (
    billingEvidenceQuery(rule.bindings.arrearsSource) ||
    !rule.roles.quantity
  ) {
    if (compareDecimal(howMany, '1') !== 0) throw new NoPrice('forOne');
    return '1';
  }
  if (!fits(storage, rule, howMany)) throw new NoPrice('tooFine');
  return howMany;
}

function alsoOf(
  { plan, bindings }: Rule,
  { parts, least }: PlannedPrice,
): TimeAlso[] {
  return [
    ...(plan.components.some(
      ({ id, kind }) => kind !== 'time' && BigInt(parts[id] ?? '0') !== 0n,
    )
      ? (['fees'] as const)
      : []),
    ...(least?.longer || Object.keys(least?.parts ?? {}).length
      ? (['least'] as const)
      : []),
    ...(bindings.drafts ? [] : (['noButton'] as const)),
  ];
}

const NO_PRICES = new Set([
  'Missing effective rate table',
  'No published rate table',
]);
/** The reason of a failure by its key; null: it is not theirs to read, which is
 * told as what is not there. */
function whyOf(error: unknown): TimeWhy | null {
  if (error instanceof NoPrice) return error.why;
  if (
    error instanceof SemanticQueryPolicyDeniedError ||
    (error as { code?: unknown }).code === '42501'
  )
    return null;
  if (
    error instanceof ReadSnapshotPolicyChangedError ||
    error instanceof ReadSnapshotIntegrityError ||
    error instanceof ReadSnapshotScopeError
  )
    throw error;
  if (error instanceof BillingReviewRefusal) return 'unknown';
  if (error instanceof Error && NO_PRICES.has(error.message)) return 'noPrice';
  // It reads like an ordinary reason, so a fault of the program would never be
  // noticed. Its kind alone: a message may hold a figure or a name.
  console.error('The price of a time could not be worked out', {
    kind: error instanceof Error ? error.name : typeof error,
    code: (error as { code?: unknown }).code,
  });
  return 'unknown';
}

async function comesTo(
  { view, company, pool }: EngineShownAt,
  storage: StorageTargetPayloadV1,
  typeId: string,
  rules: readonly Rule[],
  customer: string,
  { from, until, howMany, said }: Line,
  beforeWork: () => Promise<void>,
): Promise<EngineAmountAnswer> {
  const length = Date.parse(until) - Date.parse(from);
  if (!(length > 0)) throw new NoPrice('turned');
  if (length > MOST_MS) throw new NoPrice('tooLong');
  const { askOf } = pricedAsks(rules.map(({ bindings }) => bindings));
  let cents = 0n;
  const also = new Set<TimeAlso>();
  for (const rule of rules) {
    refuseNewerRule(rule.plan, view.projections.surface);
    const { pricedBy } = rule.bindings;
    // The door read it, as this person and in this company.
    const thing = pricedBy && said[askOf(pricedBy).id];
    if (pricedBy && !thing) throw new NoPrice('byThing');
    const service = {
      recordId: NOBODY,
      entityId: typeId,
      revision: 1,
      values: {},
    };
    const neverOut: NeverOut = {
      owner: service,
      snapshot: {
        schemaVersion: SERVICE_USE_SNAPSHOT_VERSION,
        owner: { entityId: typeId, recordId: NOBODY, companyId: company },
        asOf: SERVICE_USE_LATEST,
        cursor: '0',
        complete: true,
        engagements: [],
      },
    };
    const byUse = billingEvidenceQuery(rule.bindings.arrearsSource);
    const price = await billingUnsavedPrice(
      pool,
      view,
      {
        plan: rule.plan,
        company,
        customerId: customer || NOBODY,
        currency: rule.plan.currency,
        start: from,
        end: until,
        quantity: quantityOf(storage, rule, howMany),
        service,
        sourceRevision: '1',
        ...(thing && { thing }),
      },
      {
        booked: byUse ? 'asAgreed' : null,
        ...(byUse && { neverOut }),
        beforeWork,
        asksLeast: true,
      },
    );
    cents += BigInt(price.cents);
    for (const one of alsoOf(rule, price)) also.add(one);
  }
  return {
    amount: centsAmount(cents),
    currency: rules[0]!.plan.currency,
    ...(also.size && { also: [...also] }),
  };
}

export async function timePriceAnswer(
  at: EngineShownAt,
  questionId: string,
  { once, lines, zone }: EngineAsked,
  /** A clock that only goes forward. */
  now: () => number = () => performance.now(),
) {
  const { view, pool } = at;
  const all = rulesOf(view).filter(
    ({ typeId }) => timeQuestionId(typeId) === questionId,
  );
  const [first] = all;
  if (!first) return { lines: lines.map(() => null) };
  // Said once for all lines, so it is a box that is wrong.
  if (once.until && !(Date.parse(once.until) > Date.parse(once.from ?? '')))
    return { problem: { ask: 'until' } };
  const rules = all.map(({ rule }) => rule);
  const never = whyNever(rules, zone);
  if (never) return { lines: lines.map(() => ({ why: never })) };
  // One moment for all lines, and the prices of one customer are read once.
  return joinOrOpenReadSnapshot(pool, async () => {
    const storage = await storageOf(pool, view);
    const end = now() + PATIENCE_MS;
    // Working out a long time is one stretch of work, and all lines wait for one
    // read of prices. So they stand in a row: between two of them other people's
    // requests are served. A pause in each alone would end for all at once.
    let turn: Promise<unknown> = Promise.resolve();
    const told = await readPageRows(
      lines.map((_, i) => String(i)),
      CONCURRENCY,
      async (i): Promise<EngineAmountAnswer | null> => {
        const line = lines[Number(i)]!;
        try {
          return await comesTo(
            at,
            storage,
            first.typeId,
            rules,
            once.customer ?? '',
            {
              from: line.from ?? once.from ?? '',
              until: line.until ?? once.until ?? '',
              howMany: line.howMany || '1',
              said: line,
            },
            async () => {
              turn = turn.then(() => nextTurn());
              await turn;
              if (i !== '0' && now() > end) throw new NoPrice('later');
            },
          );
        } catch (error) {
          const why = whyOf(error);
          return why && { why };
        }
      },
    );
    // One rule for all: who may not read it for one line may for none.
    const kept = [...told.values()].includes(null);
    return {
      lines: lines.map((_, i) => (kept ? null : told.get(String(i))!)),
    };
  });
}

registerEngineSourceReader({
  provider: 'northstar.timeprice',
  answer: (at, questionId, asked) => timePriceAnswer(at, questionId, asked),
});
