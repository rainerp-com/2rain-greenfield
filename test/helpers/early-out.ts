/**
 * EARLY-OUT-1: a hire billed by its actual time, reviewed as Generate charges
 * reviews it: the use as booking reports it, the coverage earlier bills left
 * behind, and the charge set of the next one. Nothing is stored; the pieces
 * are the shipped functions, in the order the provider calls them.
 */
import { randomUUID } from 'node:crypto';

import {
  agreedStartToKeep,
  coverageEvidence,
  chargeSetOf,
  EMPTY_BILLING_COVERAGE,
  standingPrices,
  type BillingChargeLine,
  type BillingCoverage,
  type BillingSourceFence,
} from '../../packages/canonical-model/src/billing-charge-set.js';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  pricePlan,
  type EarlyStart,
  type PriceSchedule,
  type TimePriceUnit,
} from '../../packages/customization/src/index.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { ZONE, type Prices } from './rate-start.js';

export interface EarlyRule {
  readonly prices: Prices;
  readonly schedule: PriceSchedule;
  readonly early: EarlyStart;
  readonly eachPeriod?: boolean;
  readonly bill?: 'actualEnd' | 'agreedEnd';
}
const iso = (at: number) => new Date(at).toISOString();
const compiled = new Map<string, ReturnType<typeof compileRatePlan>>();
export function planOf(rule: EarlyRule) {
  const key = JSON.stringify(rule);
  let plan = compiled.get(key);
  if (!plan) {
    const [unit, ...also] = Object.keys(rule.prices) as TimePriceUnit[];
    const field = (name: string) => `example:field.${name}`;
    plan = compileRatePlan({
      ...pricePlan({
        name: 'Time rates',
        unit: unit!,
        also,
        eachPeriod: rule.eachPeriod ?? false,
        schedule: rule.schedule,
        currency: 'CAD',
      }),
      bindings: {
        quoteQueryId: 'example:query.quote',
        evidenceQueryId: 'example:query.get',
        agreedInterval: {
          customerFieldId: field('customer'),
          currencyFieldId: field('currency'),
          startFieldId: field('start'),
          endFieldId: field('end'),
          zone: ZONE,
        },
        arrearsSource: {
          kind: 'evidenceQuery',
          queryId: 'example:query.use',
          protocol: 'northstar.evidence:protocol.service_use_v1',
          subjectId: 'slot',
          earlyReturn: { bill: rule.bill ?? 'actualEnd' },
          ...(rule.early !== 'ask' && { earlyHandOver: rule.early }),
        },
        termsQueryId: 'example:query.get',
        termsFieldId: field('terms'),
        publishOperationId: 'example:operation.publish',
        overrideOperationId: 'example:operation.override',
        assignmentOperationId: 'example:operation.assign',
      },
    });
    compiled.set(key, plan);
  }
  return plan;
}

interface Published {
  readonly prices: Prices;
  /** Applies from; published at. */
  readonly from: number;
  readonly at: number;
}
/** One hire and the bills made for it. */
export class Hire {
  coverage: BillingCoverage = EMPTY_BILLING_COVERAGE;
  readonly published: Published[];
  private cursor = 1;
  private revision = 1;
  constructor(
    readonly rule: EarlyRule,
    public agreed: { readonly start: number; readonly end: number },
    public out: number,
    public back: number | null,
    readonly quantity = '1',
    /** False to see what a review without the carried prices would say. */
    readonly carries = true,
  ) {
    this.published = [{ prices: rule.prices, from: 0, at: 0 }];
  }
  correct(moved: { out?: number; back?: number | null }) {
    this.cursor++;
    if (moved.out !== undefined) this.out = moved.out;
    if (moved.back !== undefined) this.back = moved.back;
  }
  /** The same hire with the same bills, to go on another way. */
  copy(): Hire {
    const other = new Hire(
      this.rule,
      this.agreed,
      this.out,
      this.back,
      this.quantity,
      this.carries,
    );
    other.published.splice(0, Infinity, ...this.published);
    other.coverage = this.coverage;
    other.cursor = this.cursor;
    other.revision = this.revision;
    return other;
  }
  /** An ordinary edit of the record: its agreed start. */
  startAt(start: number) {
    this.revision++;
    this.agreed = { ...this.agreed, start };
  }
  private get fence(): BillingSourceFence {
    return {
      recordId: 'hire',
      revision: this.revision,
      cursor: String(this.cursor),
    };
  }
  private reviewed(
    asOf: number,
    prior?: Pick<
      ReturnType<typeof coverageEvidence>,
      'periodStart' | 'allocations' | 'termPins' | 'pricedAt' | 'billedFrom'
    > & { readonly pricesOnly?: true },
    issuedFrom?: string,
  ) {
    const { plan, digest } = planOf(this.rule);
    const back = this.back !== null && this.back <= asOf ? this.back : null;
    const one = Object.keys(this.rule.prices).length === 1;
    const evidence: BillingQuoteEvidence = {
      schemaVersion: 'northstar.billing-quote-evidence/v1',
      tenantId: 't',
      environmentId: 'e',
      companyId: 'c',
      serviceId: 'hire',
      sourceQueryId: 'source',
      sourceRevision: '1',
      cursor: String(this.cursor),
      release: 'r',
      customerId: 'customer',
      currency: 'CAD',
      serviceUnit: 'each',
      zone: ZONE,
      anchor: iso(this.agreed.start),
      periodStart:
        (!prior?.pricesOnly && prior?.periodStart) || iso(this.agreed.start),
      serviceEnd: iso(this.agreed.end),
      asOf: iso(asOf),
      basis: 'agreed',
      bands: [
        {
          id: 'hire',
          quantity: '1',
          intervals: [
            {
              id: 'hire',
              revision: '1',
              start: iso(this.agreed.start),
              end: iso(this.agreed.end),
            },
          ],
        },
      ],
      pauses: [],
      usage: [],
      tables: this.published
        .filter((p) => p.at <= asOf)
        .map((p, k) => ({
          schemaVersion: 'northstar.billing-rate-table/v1',
          version: `v${String(k)}`,
          planDigest: digest,
          currency: 'CAD',
          effectiveFrom: iso(p.from),
          selector: { kind: 'base' },
          values: Object.fromEntries(
            Object.entries(p.prices).map(([unit, price]) => [
              one ? 'price' : unit,
              String(price),
            ]),
          ),
          publishedAt: iso(p.at),
        })),
      assignments: [],
      allocations: prior?.allocations ?? [],
      ...(prior?.termPins.length && { termPins: prior.termPins }),
      ...(prior?.pricedAt &&
        plan.pricingWindow === 'serviceTerm' && { pricedAt: prior.pricedAt }),
    };
    const side: Parameters<typeof reviewArrearsCharges>[3] = {
      checkpoint: prior !== undefined && !prior.pricesOnly,
      billedFrom: this.carries ? prior?.billedFrom : undefined,
    };
    const owner = { entityId: 'hires', recordId: 'hire', companyId: 'c' };
    const result = reviewArrearsCharges(
      plan,
      evidence,
      {
        snapshot: {
          schemaVersion: 'northstar.service-use/v1',
          owner,
          asOf: iso(asOf),
          cursor: String(this.cursor),
          complete: true,
          engagements: [
            {
              id: 'booking',
              subjectId: 'slot',
              mode: 'actual',
              unit: 'each',
              agreedEnd: iso(this.agreed.end),
              legs: [
                {
                  id: 'leg',
                  revision: '1',
                  start: iso(this.out),
                  end: back === null ? null : iso(back),
                  quantity: this.quantity,
                  unit: 'each',
                },
              ],
              pauses: [],
            },
          ],
        },
        subjectId: 'slot',
        owner,
        earlyReturn: { bill: this.rule.bill ?? 'actualEnd' },
        ...(this.rule.early !== 'ask' && { earlyHandOver: this.rule.early }),
        ...(issuedFrom !== undefined && { issuedFrom }),
      },
      side,
    );
    return { result, evidence, owed: side?.owed };
  }
  /** The service's one start, as the first read finds it: a list that applies
   * only later is then read from the standing bills, as the provider does. */
  private startOf(asOf: number, issuedFrom?: string) {
    try {
      return this.reviewed(asOf, undefined, issuedFrom).evidence.anchor;
    } catch (error) {
      const live = this.coverage.lines.filter((l) => l.issued && !l.released);
      if (
        !live.length ||
        (error as Error).message !== 'Missing effective rate table'
      )
        throw error;
      const { pricedAt, starts } = standingPrices(this.coverage, live);
      return this.reviewed(
        asOf,
        {
          periodStart: '',
          allocations: [],
          termPins: this.coverage.termPins,
          pricedAt,
          billedFrom: starts,
          pricesOnly: true,
        },
        issuedFrom,
      ).evidence.anchor;
    }
  }
  /** What a review with no bill before it says. */
  review(asOf: number) {
    return this.reviewed(asOf);
  }
  /** One press: null when nothing is due, else its lines, and what is kept. */
  press(asOf: number, issue = true) {
    const issued = this.coverage.lines.filter((l) => l.issued && !l.released);
    const issuedFrom = issued.length
      ? iso(Math.min(...issued.map((l) => Date.parse(l.periodStart))))
      : undefined;
    const prior = coverageEvidence(
      this.coverage,
      this.fence,
      this.startOf(asOf, issuedFrom),
      'customer',
    );
    const { result, evidence, owed } = this.reviewed(asOf, prior, issuedFrom);
    if (result.status !== 'due') return null;
    const closed =
      !!result.cycle &&
      Date.parse(result.cycle.end) > Date.parse(prior.periodStart);
    const set = chargeSetOf(
      result.quote.lines,
      closed,
      this.coverage,
      this.fence,
      { start: evidence.anchor, owed: owed ?? (() => null) },
    );
    if (set.status === 'refused') throw new Error(set.reason);
    if (set.status === 'nothingDue') return null;
    const chargeSetId = randomUUID();
    const withdrawn = new Set(set.withdraw);
    const pins = new Map(this.coverage.termPins.map((p) => [p.opening, p]));
    for (const pin of result.quote.terms) pins.set(pin.opening, pin);
    this.coverage = {
      revision: this.coverage.revision + 1,
      termPins: [...pins.values()].sort((a, b) =>
        a.opening < b.opening ? -1 : 1,
      ),
      pinsCustomerId: 'customer',
      chargeSets: [
        ...this.coverage.chargeSets,
        { chargeSetId, cycleEnd: closed ? result.cycle!.end : null },
      ],
      lines: [
        ...this.coverage.lines.map((l) =>
          withdrawn.has(l.lineId) ? { ...l, released: true } : l,
        ),
        ...set.lines.map((line) => ({
          lineId: randomUUID(),
          documentId: chargeSetId,
          chargeSetId,
          componentId: line.componentId,
          occurrence: line.occurrence,
          periodStart: line.periodStart,
          periodEnd: line.periodEnd,
          covers: line.covers,
          cents: line.cents,
          issued: issue,
          released: false,
          fence: {
            ...this.fence,
            ...(result.quote.pricedAt && { pricedAt: result.quote.pricedAt }),
            ...(this.rule.early === 'handOver'
              ? { startedAt: evidence.anchor }
              : agreedStartToKeep(
                  this.coverage.lines,
                  set.lines,
                  evidence.anchor,
                )),
          },
        })),
      ],
    };
    return { lines: set.lines, evidence, quote: result.quote };
  }
  /** Every bill due by a moment; the lines of all of them. */
  pressAll(asOf: number): BillingChargeLine[] {
    const lines: BillingChargeLine[] = [];
    for (let k = 0; ; k++) {
      if (k > 80) throw new Error('the bills do not come to an end');
      const before = this.coverage;
      const bill = this.press(asOf);
      if (!bill) return lines;
      lines.push(...bill.lines);
      // A closed period that owes nothing is kept once and never again.
      if (
        !bill.lines.length &&
        before.chargeSets.at(-1)?.cycleEnd ===
          this.coverage.chargeSets.at(-1)?.cycleEnd
      )
        return lines;
    }
  }
  /** Voids every invoice, or one of them. */
  void(documentId?: string) {
    this.coverage = {
      ...this.coverage,
      lines: this.coverage.lines.map((l) =>
        !documentId || l.documentId === documentId
          ? { ...l, released: true }
          : l,
      ),
    };
  }
  get live() {
    return this.coverage.lines.filter((l) => !l.released);
  }
  get billed() {
    return this.live.reduce((sum, l) => sum + Number(l.cents), 0);
  }
}
