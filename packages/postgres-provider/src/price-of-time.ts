import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool } from 'pg';
import { z } from 'zod';

import {
  billingEvidenceQuery,
  type AuthoredBillingPlan,
} from '../../canonical-model/src/billing.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import { centsAmount } from '../../canonical-model/src/billing-running-charge.js';
import { pricedItemMissing } from '../../canonical-model/src/billing-refusals.js';
import { byLineName } from '../../canonical-model/src/billing-together.js';
import {
  engagementsWithUse,
  SERVICE_USE_LATEST,
} from '../../canonical-model/src/service-evidence.js';
import {
  TIME_PRICE,
  TIME_PRICE_PROVIDER,
} from '../../canonical-model/src/time-price-source.js';
import { companyMomentWords } from '../../runtime/src/company-time.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { correctedUse, liveBookings } from './billing-corrected.js';
import {
  bindingRefusal,
  refuseStoppedCharge,
  stagesOf,
  stoppedSentence,
} from './billing-generate.js';
import {
  billedLines,
  MOST_LINES,
  tooManyLines,
  type BilledLine,
  type LineTable,
} from './billing-members.js';
import {
  askingTheRecordOnly,
  billingPlannedPrice,
  billingPlansIn,
  readServiceUse,
} from './billing-quote.js';
import { readPageRows } from './charge-page.js';
import { maySeeReads, ruleReads, storageOf } from './charge-so-far.js';
import { registerEngineSourceReader } from './engine-source-reads.js';
import { fieldLabel } from './page-labels.js';
import {
  joinOrOpenReadSnapshot,
  ReadSnapshotIntegrityError,
  ReadSnapshotPolicyChangedError,
  ReadSnapshotScopeError,
  withTrustedRequestRead,
} from './request-context.js';

/**
 * OUTSIDE-1: what the agreed time of a saved record comes to, with all its
 * lines, before it is handed over. Each price rule is asked for its whole time
 * through the review and the calculation that bill it (`billingPlannedPrice`);
 * this only finds the rules, the dates and the reasons, and adds cents.
 *
 * It is the whole or it is no total: a rule that cannot tell its price, or a
 * line this person may not read, leaves none. A price is never guessed as 0.
 */
export interface PricedPart {
  readonly recordId: string;
  /** Null: the record itself. */
  readonly name: string | null;
  readonly amount?: string;
  readonly currency?: string;
  /** Why there is no amount, or what it takes for granted. */
  readonly said: readonly string[];
}
export type PriceOfTime =
  | { readonly status: 'withheld' }
  | {
      readonly status: 'price' | 'refused';
      readonly total?: string;
      readonly currency?: string;
      readonly parts: readonly PricedPart[];
      /** Beside the total: what of it is not the time itself, and what no bill
       * asks. The amounts named add up to the total. */
      readonly inIt?: readonly string[];
      /** About the whole: when it was asked, what is not in it, why no total. */
      readonly said: readonly string[];
    };

const CONCURRENCY = 4;
/** How many parts ask together: the most that one read of bookings takes. */
const TOGETHER = 50;
/** How long a page of records is worked out before the rest say so. */
const PAGE_MS = 2_000;
/** How many lines without a price, or fees, are called by name. */
const NAMED = 6;
const HIDDEN =
  'Not everything on this record is shown to you, so there is no total.';
const TOO_LONG =
  'The records on this page take too long to work out together. Open this record to see its price.';
const HANDED_OVER =
  'It was handed over, so the time it is really out counts now. “Charge so far” tells that.';
const FOR_ONE =
  'Nothing is booked on it yet: this is for one, in the dates agreed here.';
const CANCELLED = 'It was cancelled.';

/** What an amount is made of, by the calculation that made it. */
interface Made {
  /** The time by itself. */
  readonly time: bigint;
  /** What a least amount added to it, by the name of its rule. */
  readonly least: ReadonlyMap<string, bigint>;
  /** Each fee, deposit or percentage. */
  readonly fees: ReadonlyMap<string, bigint>;
  /** What is so of a rule and has no amount of its own. */
  readonly also: ReadonlySet<string>;
  /** Of all of it: what no button drafts. */
  readonly unbilled: bigint;
}
/** What one rule's price is made of. Its main part is called as the rule is,
 * a further one by its own name. */
function madeOf(
  { plan, bindings }: Rule,
  { cents, parts, least }: Awaited<ReturnType<typeof billingPlannedPrice>>,
): Made {
  let time = 0n;
  const added = new Map<string, bigint>();
  const fees = new Map<string, bigint>();
  const also = new Set<string>();
  for (const [k, { id, kind }] of plan.components.entries()) {
    const name = k ? id.replace(/_/gu, ' ') : plan.id;
    const own = BigInt(parts[id] ?? '0');
    if (kind !== 'time') {
      if (own) fees.set(name, own);
      continue;
    }
    const more = least.parts[id];
    if (more === null) also.add(leastUnknown(name));
    if (more) added.set(name, BigInt(more));
    time += own - BigInt(more ?? '0');
  }
  if (least.longer) also.add(leastTime(plan.id));
  return {
    time,
    least: added,
    fees,
    also,
    unbilled: bindings.drafts ? 0n : BigInt(cents),
  };
}
function addedUp(all: readonly Made[]): Made {
  const sum = (of: (one: Made) => bigint) =>
    all.reduce((total, one) => total + of(one), 0n);
  const byName = (of: (one: Made) => ReadonlyMap<string, bigint>) => {
    const names = new Map<string, bigint>();
    for (const [name, cents] of all.flatMap((one) => [...of(one)]))
      names.set(name, (names.get(name) ?? 0n) + cents);
    return names;
  };
  return {
    time: sum((one) => one.time),
    least: byName((one) => one.least),
    fees: byName((one) => one.fees),
    also: new Set(all.flatMap((one) => [...one.also])),
    unbilled: sum((one) => one.unbilled),
  };
}
const leastUnknown = (rule: string) =>
  `“${rule}” has a least amount or a least time, which may count here.`;
const leastTime = (rule: string) =>
  `“${rule}” has a least time that is longer than what is agreed here, and all of it is charged.`;
/** Beside an amount: nothing where all of it is the time itself. Whoever is
 * told an amount may read every rule and every line in it (`mayRead`). */
function inItWords({ time, least, fees, also, unbilled }: Made): string[] {
  const named = [
    ...[...least].map(
      ([rule, cents]) =>
        [cents, `added by the least amount of “${rule}”`] as const,
    ),
    ...[...fees].map(([name, cents]) => [cents, `for “${name}”`] as const),
  ];
  const rest = named.slice(NAMED).reduce((sum, [cents]) => sum + cents, 0n);
  const all = [
    ...(time ? [[time, 'for the time itself'] as const] : []),
    ...named.slice(0, NAMED),
    ...(rest ? [[rest, 'for others'] as const] : []),
  ];
  return [
    ...(named.length
      ? [
          `In it: ${all.map(([cents, what]) => `${centsAmount(cents)} ${what}`).join(', ')}.`,
        ]
      : []),
    ...also,
    ...(unbilled
      ? [`Of this, ${centsAmount(unbilled)} is not billed by a button.`]
      : []),
  ];
}

/** The page took its time: this part was not worked out. */
class OutOfTime extends Error {}

/** A booking as the history of its record tells it last. */
const BookedInHistory = z.object({
  bookings: z.array(
    z.object({
      bookingId: z.string(),
      slotId: z.string(),
      state: z.string(),
      quantity: z.string().nullish(),
      agreed: z.object({
        start: z.string().nullable(),
        end: z.string().nullable(),
      }),
    }),
  ),
});

type Bindings = NonNullable<AuthoredBillingPlan['bindings']>;
interface Rule {
  readonly plan: ReturnType<typeof billingPlansIn>[number];
  readonly bindings: Bindings;
  readonly quote: RegisteredQueryDefinition;
  readonly typeId: string;
}
type Entity = StorageTargetPayloadV1['entities'][number];
interface Lines extends LineTable {
  readonly rules: readonly Rule[];
}
/** The lines of one record, by the kind of line. */
type Found = readonly { readonly of: Lines; readonly lines: BilledLine[] }[];
interface Family {
  readonly entity: Entity;
  readonly rules: readonly Rule[];
  readonly lines: readonly Lines[];
}

/** The rules of a record type and of each type of its lines. */
function familyOf(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  entityId: string,
): Family | null {
  const all = billingPlansIn(view.projections.surface.payload).flatMap(
    (plan): Rule[] => {
      const { bindings } = plan;
      const quote =
        bindings?.agreedInterval &&
        registeredSemanticQueryFromPinnedView(view, bindings.quoteQueryId);
      return quote &&
        quote.queryType === 'get' &&
        quote.legalEntityScope?.cardinality === 'exactlyOne'
        ? [{ plan, bindings: bindings!, quote, typeId: quote.sourceEntityId }]
        : [];
    },
  );
  const of = (typeId: string) => all.filter((rule) => rule.typeId === typeId);
  const table = (typeId: string) =>
    storage.entities.find((one) => one.entityId === typeId);
  const entity = table(entityId);
  if (!entity?.legalEntity) return null;
  const lines = storage.relations.flatMap((relation): Lines[] => {
    const line =
      relation.ownership === 'parentScopedChild' &&
      relation.targetEntityId === entityId
        ? table(relation.sourceEntityId)
        : undefined;
    return line?.legalEntity
      ? [
          {
            entity: line,
            parent: relation.relationColumn.physicalName,
            rules: of(line.entityId),
          },
        ]
      : [];
  });
  const rules = of(entityId);
  return rules.length || lines.some((one) => one.rules.length)
    ? { entity, rules, lines }
    : null;
}

/** The readings a rule also goes by, as their fields are called. */
function metersOf(
  view: RequestRuntimeView,
  { plan, bindings }: Rule,
): readonly string[] | null {
  const { arrearsSource, meterReadings } = bindings;
  const fields = [
    ...(arrearsSource?.kind === 'periodMeter'
      ? [
          arrearsSource.openingReadingFieldId,
          arrearsSource.closingReadingFieldId,
        ]
      : []),
    ...(meterReadings ?? []).flatMap(({ readings }) =>
      readings.map(({ readingFieldId }) => readingFieldId),
    ),
  ];
  if (!fields.length && !plan.components.some(({ kind }) => kind === 'meter'))
    return null;
  return fields.flatMap((id) => fieldLabel(view, id) ?? []);
}
const meterWords = (names: readonly string[]) =>
  `Its price also goes by a meter${names.length ? ` (${names.map((name) => `“${name}”`).join(', ')})` : ''}. What that will read is not known yet, so no price can be told.`;

const refused = (...said: string[]): PriceOfTime => ({
  status: 'refused',
  parts: [],
  said,
});

const isSnapshotLost = (error: unknown) =>
  error instanceof ReadSnapshotPolicyChangedError ||
  error instanceof ReadSnapshotIntegrityError ||
  error instanceof ReadSnapshotScopeError;

/** Why no amount can be told, in words of its own. */
class CannotTell extends Error {}
/** Which bills count no more once it goes out: Generate tells them by the
 * change that begins the use, and that one is still to come. All that was
 * billed was for hand-overs that were taken back: of other bookings (`since`)
 * or of the one that stands (`again`). */
function takenBack(
  earlier: readonly string[],
  {
    bookingId,
    neverOut,
  }: {
    readonly bookingId?: string;
    readonly neverOut: Awaited<ReturnType<typeof readServiceUse>>;
  },
) {
  if (!earlier.length) return null;
  const next = String(BigInt(neverOut.snapshot.cursor) + 1n);
  if (bookingId === undefined || !earlier.includes(bookingId))
    return { since: next, again: undefined };
  if (earlier.length > 1)
    throw new CannotTell(
      'It was billed for more than one hand-over that was taken back, so what its next charge keeps cannot be told.',
    );
  return { since: undefined, again: next };
}

function whyNot(error: unknown): string {
  if (error instanceof CannotTell) return error.message;
  const stopped = stoppedSentence(error);
  if (stopped !== null) return stopped;
  const why = bindingRefusal(error);
  if (why === null) return 'Its price could not be worked out.';
  if (why === pricedItemMissing().sentence)
    return 'Its price goes by what is booked on it, and nothing is booked yet.';
  return `${why.charAt(0).toUpperCase()}${why.slice(1).replace(/\.$/u, '')}.`;
}

export function priceOfTime(
  pool: Pool,
  queryGateway: SemanticQueryGateway,
  /** A clock that only goes forward. */
  now: () => number = () => performance.now(),
) {
  const onClient =
    (view: RequestRuntimeView) =>
    <T>(run: Parameters<typeof withTrustedRequestRead<T>>[2]) =>
      withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        run,
      );

  /** One record by one query, or null where it is not this person's to read. */
  async function readBy(
    view: RequestRuntimeView,
    company: string,
    query: Rule['quote'],
    recordId: string,
  ) {
    const args = {
      recordId,
      ...(query.legalEntityScope && {
        [query.legalEntityScope.operand.parameterId]: company,
      }),
    };
    const result = await queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: args,
    });
    const [record] = result.records;
    return result.outcome === 'exact' && record?.recordId === recordId
      ? { result, record, args }
      : null;
  }
  type Read = NonNullable<Awaited<ReturnType<typeof readBy>>>;

  /** The dates a rule by use will bill, or why they cannot be told: once it was
   * out real use counts, and the price of a plan is the price of one. */
  async function bookedFor(
    view: RequestRuntimeView,
    company: string,
    rule: Rule,
    record: SemanticRecordDto,
  ): Promise<
    | { readonly refused: string }
    | {
        readonly dates: { readonly start: string; readonly end: string } | null;
        /** The booking they are of; absent where nothing is booked. */
        readonly bookingId?: string;
        /** What was read to know it, for the price of the same record. */
        readonly neverOut: Awaited<ReturnType<typeof readServiceUse>>;
      }
  > {
    const source = billingEvidenceQuery(rule.bindings.arrearsSource)!;
    const neverOut = await readServiceUse(
      { view, gateway: queryGateway },
      { companyId: company, asOf: SERVICE_USE_LATEST },
      record,
      source,
    );
    if (engagementsWithUse(neverOut.snapshot, source.subjectId).length)
      return { refused: HANDED_OVER };
    const bookings = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap((op) =>
      op.lifecycle === 'active' && 'booking' in op && op.booking
        ? [op.booking]
        : [],
    );
    // What is asked for by kind is booked beside it until one is picked.
    const roles = new Set([
      source.subjectId,
      ...bookings.flatMap((one) =>
        'names' in one && one.names?.slotId === source.subjectId
          ? [one.slotId]
          : [],
      ),
    ]);
    // Its history tells what stands booked too. Where that is more than one, a
    // set may be among it, and the booking engine says which of them count.
    const field = neverOut.usage.readModel?.resultFields.usage;
    const history = BookedInHistory.parse(
      field === undefined ? undefined : neverOut.owner.values[field],
    ).bookings.filter(
      ({ slotId, state }) =>
        roles.has(slotId) && (state === 'hold' || state === 'confirmed'),
    );
    const live =
      history.length > 1
        ? await liveBookings(
            { view, queryGateway, company, recordId: record.recordId },
            source.queryId,
          )
        : { bookings: history };
    if (!live) throw new Error('Its bookings cannot be read');
    const its = live.bookings.filter(({ slotId }) => roles.has(slotId));
    const many = its.reduce((sum, one) => sum + Number(one.quantity ?? 1), 0);
    if (its.length && many !== 1)
      return {
        refused: `${String(many)} are booked on it, and its price goes by how many are really handed over, so none can be told before that.`,
      };
    const [booked] = its;
    if (!booked)
      return bookings.some(
        ({ slotId, kind }) => slotId === source.subjectId && kind === 'pool',
      )
        ? {
            refused:
              'Nothing is booked on it yet, and its price goes by how many are.',
          }
        : { dates: null, neverOut };
    const iso = (instant: string | null) => {
      if (instant === null) throw new Error('Its booking has no end');
      return new Date(instant).toISOString();
    };
    return {
      dates: { start: iso(booked.agreed.start), end: iso(booked.agreed.end) },
      bookingId: booked.bookingId,
      neverOut,
    };
  }

  async function priceBy(
    view: RequestRuntimeView,
    company: string,
    rule: Rule,
    { result, record, args }: Read,
    beforeWork: () => void,
  ): Promise<
    | { readonly refused: string }
    | {
        readonly cents: bigint;
        readonly made: Made;
        readonly currency: string;
        readonly asOf: string;
        readonly forOne: boolean;
        readonly calledOff: boolean;
      }
  > {
    const meters = metersOf(view, rule);
    if (meters) return { refused: meterWords(meters) };
    const byUse = billingEvidenceQuery(rule.bindings.arrearsSource);
    const booked = byUse && (await bookedFor(view, company, rule, record));
    if (booked && 'refused' in booked) return booked;
    const price = await billingPlannedPrice(
      pool,
      {
        view,
        definition: rule.quote,
        arguments: args,
        result,
        gateway: queryGateway,
      },
      {
        record: {},
        booked: booked ? (booked.dates ?? 'asAgreed') : null,
        ...(booked && { neverOut: booked.neverOut }),
        beforeWork,
        asCharged: async () => {
          if (!booked) return null;
          const { earlier = [] } =
            (await correctedUse(
              { view, queryGateway, company, recordId: record.recordId },
              rule,
            )) ?? {};
          return takenBack(earlier, booked);
        },
      },
    );
    return {
      cents: BigInt(price.cents),
      made: madeOf(rule, price),
      currency: price.currency,
      asOf: price.asOf,
      forOne: booked?.dates === null,
      calledOff: price.calledOff,
    };
  }

  /** What Generate charges would refuse of the record or of a line, in the same
   * words: its stage, or a total agreed for it. */
  async function stopOf(
    view: RequestRuntimeView,
    company: string,
    storage: StorageTargetPayloadV1,
    entity: Entity,
    record: { readonly recordId: string; readonly revision: number },
    preconditions: readonly unknown[],
  ): Promise<string | null> {
    for (const precondition of preconditions)
      try {
        await refuseStoppedCharge({
          view,
          storage,
          entity,
          company,
          recordId: record.recordId,
          expectedRevision: record.revision,
          tenantScope: {
            tenantId: view.tenantId,
            environmentId: view.environmentId,
          },
          precondition,
          onClient: onClient(view),
        });
      } catch (error) {
        const said = stoppedSentence(error);
        if (said === null) throw error;
        return said;
      }
    return null;
  }

  /** The record itself (`name` null) or one of its priced lines. */
  interface Part {
    readonly name: string | null;
    readonly entity: Entity;
    readonly record: { readonly recordId: string; readonly revision: number };
    readonly rules: readonly Rule[];
    /** What stops the press that bills it, each once. */
    readonly stops: readonly unknown[];
  }
  /** What one part comes to by its rules; null where this person may not read
   * it, and `none` where no rule is for it. */
  type Told =
    | null
    | 'none'
    /** It was not reached in time. */
    | 'late'
    | {
        readonly shown: PricedPart;
        readonly cents?: bigint;
        readonly made?: Made;
        readonly asOf: readonly string[];
        readonly zone: string | null;
      };

  /** The parts of a record that have a price by time, itself first. */
  function partsOf(
    view: RequestRuntimeView,
    family: Family,
    of: Part['record'],
    found: Found,
  ): Part[] {
    const generates = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const pressed = ({ plan }: Rule) =>
      generates.find(
        (op) => op.operationId === plan.bindings?.drafts?.generateOperationId,
      )?.precondition;
    const own = (rules: readonly Rule[]) =>
      rules.map((rule) => stagesOf(rule.plan, pressed(rule)));
    const priced = found.filter((one) => one.of.rules.length);
    return [
      {
        name: null,
        entity: family.entity,
        record: of,
        rules: family.rules,
        stops: [
          ...new Set([
            ...own(family.rules),
            // The one press that bills its lines with it.
            ...priced.flatMap(({ of: { rules } }) =>
              rules.flatMap((rule) =>
                billedWithin(rule.plan) ? [pressed(rule)] : [],
              ),
            ),
          ]),
        ],
      },
      ...priced.flatMap(({ of: { entity, rules }, lines }) => {
        const stops = [...new Set(own(rules))];
        return lines.map((record) => ({
          name: record.name,
          entity,
          record,
          rules,
          stops,
        }));
      }),
    ];
  }

  async function tellPart(
    view: RequestRuntimeView,
    company: string,
    storage: StorageTargetPayloadV1,
    { name, entity, record, rules: priced, stops }: Part,
    beforeWork: () => void,
  ): Promise<Told> {
    // First of all, whether this person may read it: the lines were found
    // without asking that.
    const rules = [];
    for (const rule of priced) {
      const read = await askingTheRecordOnly(() =>
        readBy(view, company, rule.quote, record.recordId),
      );
      if (!read) return null;
      rules.push({ rule, read });
    }
    const base = { recordId: record.recordId, name };
    const stop = await stopOf(view, company, storage, entity, record, stops);
    if (stop !== null)
      return { shown: { ...base, said: [stop] }, asOf: [], zone: null };
    if (!rules.length) return 'none';
    const amounts: {
      readonly cents: bigint;
      readonly currency: string;
      readonly made: Made;
    }[] = [];
    const asOf: string[] = [];
    const why = new Set<string>();
    let zone: string | null = null;
    let forOne = false;
    let calledOff = false;
    for (const { rule, read } of rules)
      try {
        const price = await priceBy(view, company, rule, read, beforeWork);
        if ('refused' in price) why.add(price.refused);
        else {
          amounts.push(price);
          asOf.push(price.asOf);
          zone ??= rule.bindings.agreedInterval!.zone;
          forOne ||= price.forOne;
          calledOff ||= price.calledOff;
        }
      } catch (error) {
        if (isSnapshotLost(error)) throw error;
        if (error instanceof OutOfTime) return 'late';
        why.add(whyNot(error));
      }
    const currency = amounts[0]?.currency;
    if (amounts.some((one) => one.currency !== currency))
      why.add('Its price rules use two currencies.');
    if (why.size || currency === undefined)
      return { shown: { ...base, said: [...why] }, asOf, zone };
    const cents = amounts.reduce((sum, one) => sum + one.cents, 0n);
    return {
      shown: {
        ...base,
        amount: centsAmount(cents),
        currency,
        said: calledOff ? [CANCELLED] : forOne ? [FOR_ONE] : [],
      },
      cents,
      made: addedUp(amounts.map(({ made }) => made)),
      asOf,
      zone,
    };
  }

  async function wholeOf(
    view: RequestRuntimeView,
    company: string,
    found: Found,
    told: readonly Exclude<Told, 'late'>[],
  ): Promise<PriceOfTime> {
    // One part that is not theirs to read: no part of it is named either.
    if (told.includes(null)) return refused(HIDDEN);
    const parts = told
      .flatMap((one) => (one === null || one === 'none' ? [] : [one]))
      .sort((a, b) => byLineName(a.shown, b.shown));
    const shown = parts.map((one) => one.shown);
    const without = await withoutPrice(view, company, found);
    // Without a total each amount says itself what is in it.
    const none = (why: string): PriceOfTime => ({
      status: 'refused',
      parts: parts.map(({ shown, made }) =>
        made ? { ...shown, said: [...shown.said, ...inItWords(made)] } : shown,
      ),
      said: [why, ...without],
    });
    const [first] = parts;
    if (!first) return none('Nothing on it has a price by time yet.');
    if (parts.some(({ cents }) => cents === undefined))
      return none(
        parts.length > 1
          ? 'There is no total, because the price of a part of it cannot be told.'
          : 'There is no price.',
      );
    const { currency } = first.shown;
    if (shown.some((part) => part.currency !== currency))
      return none(
        'There is no total, because it has prices in two currencies.',
      );
    const asked = parts.flatMap(({ asOf }) => asOf).sort();
    const zone = parts.find((one) => one.zone !== null)?.zone ?? null;
    const inIt = inItWords(addedUp(parts.map(({ made }) => made!)));
    return {
      status: 'price',
      total: centsAmount(parts.reduce((sum, { cents }) => sum + cents!, 0n)),
      currency: currency!,
      parts: shown,
      ...(inIt.length && { inIt }),
      said: [
        `Before tax, at the prices known on ${companyMomentWords(asked.at(-1)!, zone)}. A price published later may change it.`,
        ...without,
      ],
    };
  }

  /** The lines no price rule is for, by name where this person may read them. */
  async function withoutPrice(
    view: RequestRuntimeView,
    company: string,
    found: Found,
  ): Promise<string[]> {
    const names: string[] = [];
    let more = false;
    let kinds = false;
    for (const { of, lines } of found) {
      if (of.rules.length) continue;
      const read = pinnedRecordReadQuery(view, of.entity.entityId);
      if (
        !read ||
        (await queryGateway.previewEligibility(view, read.queryId, company)) !==
          'eligible'
      ) {
        kinds = true;
        continue;
      }
      for (const line of lines) {
        if (names.length === NAMED) {
          more = true;
          break;
        }
        if (await readBy(view, company, read as Rule['quote'], line.recordId))
          names.push(line.name);
        else more = true;
      }
    }
    return [
      ...(names.length || more
        ? [
            `Not in it, because they have no price by time: ${[...names, ...(more ? ['others'] : [])].join(', ')}.`,
          ]
        : []),
      // Said of the kind, whether there is one or not.
      ...(kinds
        ? ['Lines of a kind that is not shown to you are not in it.']
        : []),
    ];
  }

  /** Whether this person may read every price a record of this type goes by. */
  const mayRead = (
    view: RequestRuntimeView,
    company: string,
    family: Family,
  ): Promise<boolean> =>
    maySeeReads(
      queryGateway,
      view,
      [
        ...new Set(
          [
            ...family.rules,
            ...family.lines.flatMap(({ rules }) => rules),
          ].flatMap(({ bindings }) => ruleReads(view, bindings)),
        ),
      ],
      [family.entity.entityId],
      company,
    );

  return {
    async mayRead(
      view: RequestRuntimeView,
      entityId: string,
      company: string,
    ): Promise<boolean> {
      const family = familyOf(view, await storageOf(pool, view), entityId);
      return family !== null && mayRead(view, company, family);
    },
    /** By record; null: this type has no price by time. */
    read: (
      view: RequestRuntimeView,
      asked: {
        readonly entityId: string;
        readonly company: string;
        readonly records: readonly {
          readonly recordId: string;
          readonly revision: number;
        }[];
      },
    ): Promise<ReadonlyMap<string, PriceOfTime> | null> =>
      joinOrOpenReadSnapshot(pool, async () => {
        const { company, records } = asked;
        const storage = await storageOf(pool, view);
        const family = familyOf(view, storage, asked.entityId);
        if (!family) return null;
        if (!(await mayRead(view, company, family)))
          return new Map(
            records.map(({ recordId }) => [recordId, { status: 'withheld' }]),
          );
        const found = await onClient(view)(async (client) => {
          const all = [];
          for (const of of family.lines)
            all.push({
              of,
              lines: (
                await billedLines(
                  client,
                  view,
                  of,
                  {
                    tenantId: view.tenantId,
                    environmentId: view.environmentId,
                    company,
                  },
                  records.map(({ recordId }) => recordId),
                )
              ).filter((line) => !line.archived),
            });
          return all;
        });
        const of = records.map((record) => {
          const own = found.map(({ of, lines }) => ({
            of,
            lines: lines.filter((line) => line.record === record.recordId),
          }));
          const parts = partsOf(view, family, record, own);
          return parts.length > MOST_LINES + 1
            ? { record, own, parts: [], many: true }
            : { record, own, parts, many: false };
        });
        // Every line is a row of its own, so that they all ask the bookings and
        // the prices together, and never one line after the other.
        const rows = of.flatMap(({ parts }, k) =>
          parts.map((part, n) => ({ id: `${String(k)}.${String(n)}`, part })),
        );
        const told = new Map<string, Told>();
        const until = now() + PAGE_MS;
        // A record is worked out whole or not at all, and the first one always:
        // one group holds many records, and one of them can take a second.
        const inTime = (id: string) => () => {
          if (!id.startsWith('0.') && now() > until) throw new OutOfTime();
        };
        for (let from = 0; from < rows.length; from += TOGETHER) {
          // The first record is always worked out.
          if (from >= of[0]!.parts.length && now() > until) break;
          const some = new Map(
            rows.slice(from, from + TOGETHER).map((row) => [row.id, row.part]),
          );
          for (const [id, one] of await readPageRows(
            [...some.keys()],
            CONCURRENCY,
            (id) => tellPart(view, company, storage, some.get(id)!, inTime(id)),
          ))
            told.set(id, one);
        }
        const answers = new Map<string, PriceOfTime>();
        for (const [k, { record, own, parts, many }] of of.entries()) {
          const its = parts.flatMap((_, n) => {
            const one = told.get(`${String(k)}.${String(n)}`);
            return one === undefined || one === 'late' ? [] : [one];
          });
          answers.set(
            record.recordId,
            many
              ? refused(tooManyLines())
              : its.length < parts.length
                ? refused(TOO_LONG)
                : await wholeOf(view, company, own, its),
          );
        }
        return answers;
      }),
  };
}

/** What stands beside the figure of a list: each reason once, with its line. */
const noteOf = (price: Exclude<PriceOfTime, { status: 'withheld' }>): string =>
  [
    ...(price.inIt ?? []),
    ...price.said,
    ...price.parts.flatMap(({ name, said }) =>
      said.map((words) => (name === null ? words : `${name}: ${words}`)),
    ),
  ].join(' ');

const typeOf = (view: RequestRuntimeView, figureId: string): string => {
  const figure = (view.engines?.figures ?? []).find(
    (one) => one.figureId === figureId,
  );
  if (!figure) throw new Error(`No price of time behind ${figureId}`);
  return figure.ofTypeId;
};

registerEngineSourceReader({
  provider: TIME_PRICE_PROVIDER,
  mayFigure: ({ view, company, pool, queryGateway }, figureId) =>
    priceOfTime(pool, queryGateway).mayRead(
      view,
      typeOf(view, figureId),
      company,
    ),
  shownFigure: async (
    { view, company, pool, queryGateway },
    figureId,
    records,
  ) => {
    const read = await priceOfTime(pool, queryGateway)
      .read(view, {
        entityId: typeOf(view, figureId),
        company,
        records: records.map(({ recordId, revision }) => ({
          recordId,
          revision,
        })),
      })
      .catch(() => null);
    return new Map(
      records.map(({ recordId }) => {
        const price = read?.get(recordId);
        return [
          recordId,
          !price || price.status === 'withheld'
            ? { [TIME_PRICE.note]: 'The price cannot be shown now.' }
            : {
                ...(price.status === 'price' && {
                  [figureId]: price.total!,
                  [TIME_PRICE.currency]: price.currency!,
                }),
                [TIME_PRICE.note]: noteOf(price),
              },
        ];
      }),
    );
  },
});
