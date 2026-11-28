/**
 * BILLING-1 s3b: a review's charges become draft lines against the
 * service's coverage (the design note's worked numbers). Pure: an in-memory
 * coverage stands in for the provider's tables, and each step does what one
 * Generate does in its transaction.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import {
  chargeSetOf,
  coverageEvidence,
  EMPTY_BILLING_COVERAGE,
  type BillingCoverage,
  type BillingSourceFence,
} from '../../packages/domain/src/billing/charge-set.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';

const start = '2027-06-10T06:00:00.000Z';
const day = (n: number) =>
  new Date(Date.parse(start) + 86_400_000 * n).toISOString();
const old = '2020-01-01T00:00:00.000Z';

function plan(
  options: { window?: 'day'; timing?: 'advance' | 'arrears' } = {},
) {
  return {
    schemaVersion: 'v6',
    id: 'rent',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'each',
    schedule: { kind: 'fixedDays', days: 7 },
    ...(options.window && { pricingWindow: options.window }),
    slots: [{ id: 'd', kind: 'money', currency: 'CAD', scale: 2 }],
    components: [
      {
        kind: 'time',
        id: 'time',
        base: 'serviceInterval',
        stage: 'beforeMinimum',
        taxClassification: 'standard',
        rates: { day: 'd' },
        timing: { when: options.timing ?? 'advance' },
      },
    ],
    bindings: {
      quoteQueryId: 'q',
      evidenceQueryId: 's',
      agreedInterval: {
        customerFieldId: 'c',
        currencyFieldId: 'cur',
        startFieldId: 'a',
        endFieldId: 'b',
        zone: 'America/Edmonton',
      },
      arrearsSource: { kind: 'agreedInterval' },
      publishOperationId: 'p',
      overrideOperationId: 'o',
      assignmentOperationId: 'x',
      termsQueryId: 't',
      termsFieldId: 'tf',
    },
  };
}
type Plan = ReturnType<typeof plan>;
function table(p: Plan, version: string, value: string, from = old, at = old) {
  return {
    schemaVersion: 'northstar.billing-rate-table/v1',
    publishedAt: at,
    version,
    planDigest: compileRatePlan(p).digest,
    currency: 'CAD',
    effectiveFrom: from,
    selector: { kind: 'base' },
    values: { d: value },
  };
}

/** One service: its source, its stored coverage and its documents. */
class Service {
  coverage: BillingCoverage = EMPTY_BILLING_COVERAGE;
  revision = 1;
  end: number | null = null;
  issued = new Set<string>();
  documents: string[] = [];
  #sets = 0;
  #lines = 0;
  constructor(
    readonly p: Plan,
    public tables: unknown[],
  ) {}
  get fence(): BillingSourceFence {
    return { recordId: 'agreement', revision: this.revision };
  }
  review(asOf: number) {
    const state = coverageEvidence(this.coverage, this.fence, start);
    const end = this.end === null ? null : day(this.end);
    const review = reviewArrearsCharges(compileRatePlan(this.p).plan, {
      schemaVersion: 'northstar.billing-quote-evidence/v1',
      release: 'r',
      sourceQueryId: 's',
      sourceRevision: String(this.revision),
      cursor: String(this.revision),
      serviceId: 'agreement',
      companyId: 'co',
      tenantId: 't',
      environmentId: 'e',
      customerId: 'account',
      serviceUnit: 'each',
      currency: 'CAD',
      anchor: start,
      zone: 'America/Edmonton',
      asOf: day(asOf),
      periodStart: state.periodStart,
      serviceEnd: end,
      basis: 'agreed',
      bands: [
        {
          id: 'band',
          quantity: '1',
          intervals: [{ id: 'leg', revision: '1', start, end }],
        },
      ],
      usage: [],
      pauses: [],
      assignments: [],
      tables: this.tables as never,
      allocations: state.allocations,
      ...(state.termPins.length && { termPins: state.termPins }),
    });
    return review;
  }
  /** One Generate: returns the drafted [from, to, cents] or a status. */
  generate(asOf: number) {
    const review = this.review(asOf);
    if (review.status !== 'due') return review.status;
    const set = chargeSetOf(
      review.quote.lines,
      review.cycle !== null,
      this.coverage,
      this.fence,
    );
    if (set.status !== 'draft') return set.status;
    const open = this.documents.find(
      (d) =>
        !this.issued.has(d) &&
        this.coverage.lines.some((l) => l.documentId === d && !l.released),
    );
    const document = open ?? `D${String(this.documents.length + 1)}`;
    if (!open) this.documents.push(document);
    const chargeSetId = `CS${String(++this.#sets)}`;
    this.coverage = {
      revision: this.coverage.revision + 1,
      termPins: review.quote.terms,
      chargeSets: [
        ...this.coverage.chargeSets,
        { chargeSetId, cycleEnd: review.cycle?.end ?? null },
      ],
      lines: [
        ...this.coverage.lines.map((l) =>
          set.withdraw.includes(l.lineId) ? { ...l, released: true } : l,
        ),
        ...set.lines.map((l) => ({
          lineId: `L${String(++this.#lines)}`,
          documentId: document,
          chargeSetId,
          componentId: l.componentId,
          occurrence: l.occurrence,
          periodEnd: l.periodEnd,
          cents: l.cents,
          issued: false,
          released: false,
          fence: this.fence,
        })),
      ],
    };
    return set.lines.map((l) => [
      document,
      (Date.parse(l.periodStart) - Date.parse(start)) / 86_400_000,
      (Date.parse(l.periodEnd) - Date.parse(start)) / 86_400_000,
      l.cents,
    ]);
  }
  issue(document: string) {
    // The issue fence: a live line whose source moved refuses.
    const lines = this.coverage.lines.filter(
      (l) => l.documentId === document && !l.released,
    );
    if (lines.some((l) => l.fence.revision !== this.revision))
      return 'openItem.lineSourceChanged';
    this.issued.add(document);
    this.coverage = {
      ...this.coverage,
      lines: this.coverage.lines.map((l) =>
        l.documentId === document ? { ...l, issued: true } : l,
      ),
    };
    return lines.reduce((sum, l) => sum + BigInt(l.cents), 0n).toString();
  }
}

test('s3b: a weekly rental in advance, day 0 to a day-8 return (design note 7)', () => {
  const p = plan();
  const s = new Service(p, [table(p, 't1', '30')]);
  // Day 0: the first week, 210.00, on a new draft.
  assert.deepEqual(s.generate(0), [['D1', 0, 7, '21000']]);
  // A re-run adds nothing: the coverage already holds the week.
  assert.equal(s.generate(0), 'nothingDue');
  assert.equal(s.generate(0), 'nothingDue');
  assert.equal(s.issue('D1'), '21000');
  // Day 7: the second week opens: +210.00 for [7, 14) on a new draft.
  assert.deepEqual(s.generate(7), [['D2', 7, 14, '21000']]);
  assert.equal(s.generate(7), 'nothingDue');
  // Day 8: returned, the end set to day 8 (revision 2): the draft is fenced.
  s.revision = 2;
  s.end = 8;
  assert.equal(s.issue('D2'), 'openItem.lineSourceChanged');
  // The refresh withdraws the stale 210.00 and drafts the 30.00 [7, 8).
  assert.deepEqual(s.generate(8), [['D2', 7, 8, '3000']]);
  assert.equal(s.issue('D2'), '3000');
  // Day 9: the final cycle [7, 8) closes with nothing left: a zero charge
  // set moves the checkpoint, and then nothing is due.
  assert.deepEqual(s.generate(9), []);
  assert.equal(s.generate(10), 'nothingDue');
  // 240.00 = 8 x 30.00 billed once each.
  const live = s.coverage.lines.filter((l) => !l.released);
  assert.equal(
    live.reduce((sum, l) => sum + BigInt(l.cents), 0n),
    24000n,
  );
});

test('s3b: carried pins keep an already billed week at its rate (s3a-ii-c review note 1)', () => {
  const p = plan({ window: 'day' });
  const s = new Service(p, [table(p, 't1', '30')]);
  assert.deepEqual(s.generate(0), [['D1', 0, 7, '21000']]);
  // CAD 40 from day 5, published on day 3, after week one was billed.
  s.tables = [...s.tables, table(p, 't2', '40', day(5), day(3))];
  // Week two at 40.00 a day; week one keeps 30.00: +280.00, not +300.00.
  assert.deepEqual(s.generate(7), [['D1', 7, 14, '28000']]);
  // Without the pins the same review re-prices week one (510.00 cumulative).
  const fresh = new Service(p, s.tables);
  assert.deepEqual(fresh.generate(7), [['D1', 0, 14, '51000']]);
});

test('s3b: arrears progresses past the first cycle through the checkpoint', () => {
  const p = plan({ timing: 'arrears' });
  const s = new Service(p, [table(p, 't1', '30')]);
  s.end = 8;
  assert.equal(s.generate(3), 'notDue');
  assert.deepEqual(s.generate(7), [['D1', 0, 7, '21000']]);
  // The next review starts at the checkpoint: the final cycle [7, 8).
  assert.deepEqual(s.generate(8), [['D1', 7, 8, '3000']]);
  assert.equal(s.generate(9), 'notDue');
});

test('s3b: a negative difference refuses, never a negative line', () => {
  const p = plan();
  const s = new Service(p, [table(p, 't1', '30')]);
  s.end = 10;
  assert.deepEqual(s.generate(7), [['D1', 0, 10, '30000']]);
  assert.equal(s.issue('D1'), '30000');
  // Corrected to a nine-day hire after issue: 270.00 against 300.00 issued.
  s.revision = 2;
  s.end = 9;
  assert.equal(s.generate(8), 'refused');
  // Shortened behind the checkpoint, the review itself refuses (fail closed).
  s.end = 3;
  assert.throws(() => s.generate(8), /Invalid billing prefix/);
});
