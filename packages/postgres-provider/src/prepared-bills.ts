/**
 * REPEAT-BILL-1: draft invoices prepared on the day they are due. This is the due
 * reader and the step of `daily-work.ts` for every record type whose release says
 * `prepared` (declarePreparedBills), the owner's own setup of its daily run, and
 * what the list "Ready to check" reads.
 *
 * What is due is worked out from each record by the charge so far, never from the
 * calendar: a day nobody ran, a second run and a second worker change nothing. The
 * step is the record's own Generate charges. Nothing here issues or sends.
 *
 * The host starts in the local demo only. In a store people sign in to,
 * `startDailyRun` refuses it: ADR-0073's condition is still open.
 */
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool } from 'pg';

import {
  billingEvidenceQuery,
  preparedGenerates,
} from '../../canonical-model/src/billing.js';
import type {
  ChargesSoFar,
  ChargeSoFar,
} from '../../canonical-model/src/billing-running-charge.js';
import { RUNNING_CHARGE_PAGE_LIMIT } from '../../canonical-model/src/surface-list.js';
import {
  dailyRunLines,
  type DailyRunLine,
  type DailyWork,
  type DueQuestion,
  type DueRecord,
} from '../../runtime/src/daily-work.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  billingRefusalWords,
  NOT_BEGUN,
  pressedOnList,
  receivableIssue,
} from './billing-generate.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import { lineTableOf } from './billing-members.js';
import { billingPageFacts, type PageFact } from './billing-page-facts.js';
import { billingPlansIn } from './billing-quote.js';
import { chargesSoFar, storageOf } from './charge-so-far.js';
import {
  CURRENT_POLICY_RUNTIME_BINDINGS,
  PostgresCurrentPolicyGateway,
} from './current-policy.js';
import {
  calendarDays,
  dailyAct,
  setUpDailyRun,
  startDailyRun,
} from './daily-items.js';
import { draftDocumentStates } from './open-item-capability-executor.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import { withTrustedRequestRead } from './request-context.js';
import type { StandingAuthorityEntry } from './standing-authority.js';
import {
  repeatingJournalsWork,
  type JournalsForRun,
} from './repeating-journal-run.js';

export type { DuePage, DueRecord } from '../../runtime/src/daily-work.js';

export const PREPARED_BILLS_KIND = 'billing.prepare';

type Charge = Extract<ChargeSoFar, { status: 'charge' }>;
type ChargesReader = Pick<ReturnType<typeof chargesSoFar>, 'read'>;

export { calendarDays };

class PreparedBillsRefusal extends Error {
  readonly code = 'SEMANTIC_OPERATION_INPUT_INVALID' as const;
}

/** The price rules one Generate charges drafts, in a release that prepares them. */
export function preparedRules(view: RequestRuntimeView, generate: string) {
  const surface = view.projections.surface.payload;
  const rules = billingPlansIn(surface).filter(
    (plan) => plan.bindings?.drafts?.generateOperationId === generate,
  );
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === generate);
  // SEVERAL-UNITS-1: a record billed with its lines is asked as a whole, by its
  // Generate itself, and is the one record the run lists.
  const lines = rules.filter(billedWithin);
  const quote =
    rules[0] &&
    registeredSemanticQueryFromPinnedView(
      view,
      lines.length && operation
        ? operation.readBackQueryId
        : rules[0].bindings!.quoteQueryId,
    );
  if (
    !operation ||
    operation.lifecycle !== 'active' ||
    !quote ||
    !preparedGenerates(surface).includes(generate)
  )
    throw new PreparedBillsRefusal(
      'The invoices of this record type are no longer prepared by themselves.',
    );
  return {
    rules,
    operation,
    quoteQueryId: lines.length ? generate : quote.queryId,
    entityId: quote.sourceEntityId,
    lines,
    invoice: receivableIssue(
      view,
      rules[0]!.bindings!.drafts!.documentEntityId,
    ),
  };
}

/** CLOSED-WORDS-1: at the start or the end of a period, as the rule says it. */
export function billedWhen(
  rules: ReturnType<typeof preparedRules>['rules'],
  { plan, component }: { readonly plan: string; readonly component: string },
): 'start' | 'end' | null {
  const priced = rules
    .find((rule) => rule.id === plan)
    ?.components.find((one) => one.id === component);
  if (
    !priced ||
    (priced.kind !== 'time' &&
      !(priced.kind === 'fixed' && priced.occurrence.kind === 'recurring'))
  )
    return null;
  return priced.timing?.when === 'advance' ? 'start' : 'end';
}

const generateOf = (payload: unknown) => {
  const generate = (payload as { generateOperationId?: unknown } | null)
    ?.generateOperationId;
  if (typeof generate !== 'string')
    throw new PreparedBillsRefusal('This daily run names no price rule.');
  return generate;
};

/** What makes it due, in the record's own terms: what stands, and since when. */
const causeOf = (revision: number, charge: Charge) =>
  `revision ${String(revision)}, charges ${charge.due!.coverage}, since ${charge.due!.since ?? 'its start'}, ${charge.currency} ${charge.unbilled}`;
const NOTHING = /^0+\.0+$/u;
const isDue = (charge: ChargeSoFar): charge is Charge =>
  charge.status === 'charge' && !NOTHING.test(charge.unbilled);
/** BATCH-268: nothing is due, and a person still has something to do there: a
 * hire put right after its bills is never passed over as settled. */
class ToDoByHand extends PreparedBillsRefusal {}
/** What such an item's reason begins with: the list shows what is left to do
 * now, never the amount of the day it was tried. */
const BY_HAND = 'To do by hand: ';
const byHandOf = (charge: ChargeSoFar | undefined) =>
  charge?.status === 'charge' ? charge.due?.toDo : undefined;

/** The most one page of the day's list may take. After a page that took longer
 * its records are looked at one by one, each for its own time and none begun
 * later than `ONE_BY_ONE_MS`; what is left is the next page. A page begins in
 * the first 20 seconds of a turn, so all of it, and one more look at what is in
 * a stage that is not billed, fits into the turn (`DAILY_LIST_LIMIT_MS`). */
const PAGE_LIMIT_MS = 10_000;
const RECORD_LIMIT_MS = 12_000;
const ONE_BY_ONE_MS = 14_000;
class TooSlow extends Error {}
const LATER: ChargeSoFar = {
  status: 'refused',
  kind: 'later',
  reason: 'It is looked at with the next page.',
};
/** `read` with a time of its own inside the one of the run; what it asks the
 * database ends with it. */
async function withinLimit<T>(ms: number, read: () => Promise<T>): Promise<T> {
  const outer = requestDeadline.getStore();
  const until = performance.now() + ms;
  let over = false;
  try {
    return await requestDeadline.run(() => {
      const whole = outer?.() ?? Infinity;
      const left = Math.ceil(until - performance.now());
      if (left <= 0) {
        over = true;
        throw new TooSlow('This takes too long.');
      }
      return Math.min(whole, left);
    }, read);
  } catch (error) {
    if (over || performance.now() >= until) throw new TooSlow('Too long.');
    throw error;
  }
}

export function preparedBillsWork(
  pool: Pool,
  charges: ChargesReader,
): DailyWork {
  const recordsOf = async (
    { view, companyId, payload }: Omit<DueQuestion, 'after' | 'limit'>,
    where: { readonly after: string | null } | { readonly only: string },
    limit: number,
  ) => {
    const { entityId, quoteQueryId } = preparedRules(view, generateOf(payload));
    const entity = (await storageOf(pool, view)).entities.find(
      (e) => e.entityId === entityId,
    )!;
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, () =>
          client.query<{ recordId: string; revision: string }>(
            `SELECT record_id::text AS "recordId", revision::text FROM ${fulfillmentTable(entity)}
              WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(entity.legalEntity!.column)}=$3 AND archived_at IS NULL
                AND ${'only' in where ? 'record_id=$4' : '($4::uuid IS NULL OR record_id>$4)'}
              ORDER BY record_id LIMIT $5`,
            [
              view.tenantId,
              view.environmentId,
              companyId,
              'only' in where ? where.only : where.after,
              limit,
            ],
          ),
        ),
    );
    return {
      quoteQueryId,
      records: rows.map((row) => ({
        recordId: row.recordId,
        revision: Number(row.revision),
      })),
    };
  };
  const chargesOf = async (
    view: RequestRuntimeView,
    company: string,
    quoteQueryId: string,
    records: readonly {
      readonly recordId: string;
      readonly revision: number;
    }[],
    anyStage = false,
  ): Promise<Record<string, ChargeSoFar>> => {
    if (!records.length) return {};
    const read: ChargesSoFar = await charges.read(view, {
      quoteQueryId,
      records,
      company,
      due: true,
      ...(anyStage && { anyStage }),
    });
    if (read.status !== 'read')
      throw new PreparedBillsRefusal(
        'The person this runs for may no longer read its prices or invoices.',
      );
    return { ...read.cells };
  };
  /** Turns of which a page took too long, until the slow record is found. */
  const slowAhead = new WeakSet<RequestRuntimeView>();
  return {
    kind: PREPARED_BILLS_KIND,
    due: {
      async read({ after, limit, ...question }) {
        const most = Math.min(limit, RUNNING_CHARGE_PAGE_LIMIT);
        const { view, companyId } = question;
        const { quoteQueryId, records } = await recordsOf(
          question,
          { after },
          most,
        );
        const tooSlow = (record: (typeof records)[number]): DueRecord => ({
          recordId: record.recordId,
          because: `revision ${String(record.revision)}, takes too long to work out, ${question.day}`,
        });
        const began = performance.now();
        const unknown = new Set<string>();
        let cells: Record<string, ChargeSoFar> = {};
        try {
          if (slowAhead.has(view)) throw new TooSlow('One by one.');
          cells = await withinLimit(PAGE_LIMIT_MS, () =>
            chargesOf(view, companyId, quoteQueryId, records),
          );
        } catch (error) {
          if (!(error instanceof TooSlow)) throw error;
          slowAhead.add(view);
          // SEVERAL-UNITS-1: one of them takes long. It is listed by name: its
          // own step has a time of its own, and those behind it go on. The day
          // is part of the cause, so tomorrow it is looked at again.
          for (const [k, record] of records.entries()) {
            const { recordId } = record;
            cells[recordId] = LATER;
            if (k > 0 && performance.now() - began > ONE_BY_ONE_MS) continue;
            try {
              Object.assign(
                cells,
                await withinLimit(RECORD_LIMIT_MS, () =>
                  chargesOf(view, companyId, quoteQueryId, [record]),
                ),
              );
            } catch (again) {
              if (!(again instanceof TooSlow)) throw again;
              unknown.add(recordId);
              // Found; what is left of the turn goes page by page again.
              slowAhead.delete(view);
            }
          }
        }
        // What a record in a stage that is not billed still has open.
        const stopped = records.filter(({ recordId }) => {
          const cell = cells[recordId];
          return cell?.status === 'refused' && cell.kind === 'stopped';
        });
        let open: Readonly<Record<string, ChargeSoFar>> = {};
        try {
          open = await withinLimit(RECORD_LIMIT_MS, () =>
            chargesOf(view, companyId, quoteQueryId, stopped, true),
          );
        } catch (error) {
          if (!(error instanceof TooSlow)) throw error;
          for (const { recordId } of stopped) unknown.add(recordId);
        }
        const due: DueRecord[] = [];
        let looked: string | null = null;
        for (const record of records) {
          if (unknown.has(record.recordId)) {
            looked = record.recordId;
            due.push(tooSlow(record));
            continue;
          }
          let charge = cells[record.recordId];
          // The page's time was used up: the next page begins here. The first
          // record is worked out by itself, so the place always moves on.
          if (charge?.status === 'refused' && charge.kind === 'later') {
            if (looked !== null) return { due, next: looked };
            charge = (await chargesOf(view, companyId, quoteQueryId, [record]))[
              record.recordId
            ];
          }
          looked = record.recordId;
          const because = whyListed(
            record.revision,
            charge,
            open[record.recordId],
          );
          if (because !== null)
            due.push({ recordId: record.recordId, because });
        }
        return { due, next: records.length === most ? looked : null };
      },
    },
    step: {
      operationId: (payload) => generateOf(payload),
      async prepare({ recordId, ...question }) {
        const { view, companyId } = question;
        const { quoteQueryId, records } = await recordsOf(
          question,
          { only: recordId },
          1,
        );
        const [record] = records;
        if (!record) return { nothing: 'The record was archived.' };
        const charge = (
          await chargesOf(view, companyId, quoteQueryId, records)
        )[recordId];
        const byHand = byHandOf(charge);
        if (charge?.status === 'charge' && !isDue(charge)) {
          if (byHand) throw new ToDoByHand(BY_HAND + byHand.join(' '));
          return { nothing: 'It was billed already, or nothing is due.' };
        }
        return {
          input: { recordId, expectedRevision: record.revision },
        };
      },
    },
    refusal: billingRefusalWords,
  };
}

/**
 * Why a record is on the day's list, or null. One whose time has not begun is
 * not. One held after a void, one whose draft a person changed and one whose
 * charge cannot be worked out are listed: their step is refused in words, and a
 * person reads them on "Ready to check". So is one that was billed before and
 * moved to a stage that is not billed while something was still open: `open` is
 * its charge whatever the stage. One never billed waits for its stage unnamed.
 * So is one on which nothing is due and a person has something to do by hand.
 */
export function whyListed(
  revision: number,
  charge: ChargeSoFar | undefined,
  open?: ChargeSoFar,
): string | null {
  if (!charge) return null;
  if (charge.status === 'charge')
    return byHandOf(charge) || isDue(charge) ? causeOf(revision, charge) : null;
  if (charge.kind === 'stopped')
    return open?.status === 'charge' &&
      (byHandOf(open) || isDue(open)) &&
      !NOTHING.test(open.billed)
      ? causeOf(revision, open)
      : null;
  return charge.reason.toLowerCase().includes(NOT_BEGUN)
    ? null
    : `revision ${String(revision)}, cannot be worked out`;
}

/** Everything one daily run may ask and do, and no more: the reads its price
 * rules make, the invoice they draft, and their one Generate charges. */
export function preparedBillsRights(
  view: RequestRuntimeView,
  generate: string,
): readonly StandingAuthorityEntry[] {
  const { rules, operation, invoice, lines } = preparedRules(view, generate);
  // What a line of an invoice names: the things its lines book.
  const booked = new Set(
    lines.flatMap(({ bindings }) => {
      const slot = billingEvidenceQuery(bindings!.arrearsSource)?.subjectId;
      return parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).flatMap((op) =>
        'booking' in op && op.booking?.slotId === slot && slot !== undefined
          ? [op.booking.resourceEntity]
          : [],
      );
    }),
  );
  const query = (queryId: string | undefined) => {
    const read =
      queryId === undefined
        ? undefined
        : registeredSemanticQueryFromPinnedView(view, queryId);
    if (!read) throw new PreparedBillsRefusal('A price rule cannot be read.');
    return read;
  };
  const queries = [
    ...rules.flatMap(({ bindings }) => {
      const quote = query(bindings!.quoteQueryId);
      const use = billingEvidenceQuery(bindings!.arrearsSource);
      return [
        quote,
        query(bindings!.evidenceQueryId),
        ...('readModel' in quote
          ? Object.values(quote.readModel?.queries ?? {}).flatMap((q) =>
              q ? [query(q.targetId)] : [],
            )
          : []),
        ...(use ? [query(use.queryId)] : []),
      ];
    }),
    ...[
      invoice.item.entityId,
      invoice.item.lines!.entityId,
      ...(lines.length ? booked : []),
    ].map((entityId) => query(pinnedRecordReadQuery(view, entityId)?.queryId)),
  ];
  const entries: StandingAuthorityEntry[] = [
    ...CURRENT_POLICY_RUNTIME_BINDINGS.map(({ permissionId, resourceId }) => ({
      operation: null,
      permission: permissionId,
      resource: resourceId,
    })),
    ...queries.map((read) => ({
      operation: null,
      permission: read.permissionId,
      resource: read.sourceEntityId,
    })),
    {
      operation: operation.operationId,
      permission: operation.permissionId,
      resource: invoice.item.entityId,
    },
  ];
  return [
    ...new Map(entries.map((entry) => [JSON.stringify(entry), entry])).values(),
  ];
}

/**
 * An owner's own setup: one schedule a day in one company, and the permission it
 * needs, prepared for that owner to sign (`STANDING_AUTHORITY_DECISION`). Until
 * they have signed it nothing runs. Nothing offers this in the signed-in app.
 */
export async function setUpPreparedBills(
  pool: Pool,
  owner: TrustedRequestContext,
  view: RequestRuntimeView,
  input: {
    readonly companyId: string;
    readonly generateOperationId: string;
    readonly scheduleId: string;
    /** The company's wall clock, `HH:MM`. */
    readonly at: string;
    /** The first day, `YYYY-MM-DD`. */
    readonly start: string;
  },
): Promise<string> {
  const allowed = preparedBillsRights(view, input.generateOperationId);
  return setUpDailyRun(pool, owner, {
    ...input,
    kind: PREPARED_BILLS_KIND,
    payload: { generateOperationId: input.generateOperationId },
    allowed,
  });
}

/** The run's host, in the local demo. A signed-in store refuses it. */
export function startPreparingBills(
  config: {
    readonly workerDatabaseUrl: string;
    readonly runtimeDatabaseUrl: string;
  },
  app: {
    readonly queryGateway: SemanticQueryGateway;
    readonly operationGateway: Pick<SemanticOperationGateway, 'invoke'>;
    readonly operationMediation: Pick<
      SemanticOperationMediationAuthority,
      'issueInvocation'
    >;
    readonly repeatingJournals: JournalsForRun;
  },
  reportFailure: () => void,
): Promise<{ close(): Promise<void> }> {
  return startDailyRun(
    { ...config, signInItem1Closed: false },
    (runtimePool) => ({
      works: [
        preparedBillsWork(
          runtimePool,
          chargesSoFar(runtimePool, app.queryGateway),
        ),
        repeatingJournalsWork(app.repeatingJournals),
      ],
      act: dailyAct(app.operationGateway, app.operationMediation),
      policy: new PostgresCurrentPolicyGateway(runtimePool, []),
      recurrence: calendarDays,
    }),
    reportFailure,
  );
}

/** One charge on a prepared draft, and which record and price rule made it. */
export interface PreparedCharge {
  readonly entityId: string;
  readonly recordId: string;
  readonly rule: string;
  readonly from: string;
  readonly to: string;
  readonly cents: string;
  readonly currency: string;
  /** The last day it is earned by: an invoice dated before it is refused. */
  readonly earnedThrough: string | null;
  readonly draftedAt: string;
  /** When its price rule bills a period, as the rule says it; null when the
   * rule is gone, or bills this once and not by periods. */
  readonly billed: 'start' | 'end' | null;
  /** Prepared, by the run or by "Prepare what is due"; else a person's own. */
  readonly prepared: boolean;
}
export interface PreparedDraft {
  readonly documentId: string;
  readonly charges: readonly PreparedCharge[];
  /** For whom the run that prepared it acted, or who pressed. */
  readonly person: string | null;
  readonly byRun: boolean;
  readonly draftedAt: string;
  /** The zone its price rule counts its days in. */
  readonly zone: string;
  /** A person changed it since: its amount is read in its own review. */
  readonly changed: boolean;
  /** Its record changed since, so it cannot be issued as it stands. */
  readonly stale: boolean;
  /** What of it was credited before and is charged again, in words. */
  readonly chargedAgain?: string | undefined;
}
export interface PreparedBillsPage {
  /** The company's own day. */
  readonly today: string;
  readonly drafts: readonly PreparedDraft[];
  readonly total: number;
  readonly runs: readonly ScheduleRun[];
  readonly left: readonly {
    readonly recordId: string;
    readonly reason: string;
    readonly day: string;
    /** A person does it, no run and no charge. */
    readonly byHand?: true;
    /** The credits it calls drafted, not issued yet. */
    readonly creditDrafts?: readonly {
      readonly entityId: string;
      readonly recordId: string;
    }[];
  }[];
}

/** Why a daily run stopped, for the people who read its drafts. */
const STOPPED: Readonly<Record<string, string>> = {
  account:
    'The person it ran for is no longer active here. An owner has to switch it on again in their own name.',
  seat: 'The person it ran for is no longer an owner. An owner has to switch it on again in their own name.',
  company:
    'The person it ran for lost their rights in this company. An owner has to switch it on again in their own name.',
  right:
    'The person it ran for lost a right it needs. An owner has to switch it on again in their own name.',
  owner: 'An owner stopped it.',
  replaced: 'Another owner took it over.',
};
export const NOT_SIGNED =
  'No owner has given it their own permission yet, so nothing is prepared.';

export const PREPARED_PAGE = 25;

export function preparedBills(pool: Pool, queryGateway: SemanticQueryGateway) {
  const charges = chargesSoFar(pool, queryGateway);
  const work = preparedBillsWork(pool, charges);
  const question = (
    view: RequestRuntimeView,
    generateOperationId: string,
    companyId: string,
  ) => ({ view, companyId, day: '', payload: { generateOperationId } });
  return {
    /** These drafts, each compared with what its record comes to now. */
    compared: async (
      view: RequestRuntimeView,
      generate: string,
      company: string,
      drafts: readonly PreparedDraft[],
    ): Promise<readonly PreparedDraft[]> =>
      comparedDrafts(
        drafts,
        await chargesNow(
          view,
          generate,
          company,
          drafts.flatMap(({ charges: own }) =>
            own.map(({ recordId }) => recordId),
          ),
        ),
      ),
    /** The next records something is due on, for a person who prepares them now:
     * the run's own reader, under that person's own rights. */
    due: (
      view: RequestRuntimeView,
      generate: string,
      company: string,
      after: string | null,
    ) =>
      work.due.read({
        ...question(view, generate, company),
        after,
        limit: RUNNING_CHARGE_PAGE_LIMIT,
      }),
    /** One record's input for Generate charges, or why there is none. */
    input: async (
      view: RequestRuntimeView,
      generate: string,
      company: string,
      due: DueRecord,
    ) => {
      try {
        return await work.step.prepare({
          ...question(view, generate, company),
          ...due,
        });
      } catch (error) {
        if (error instanceof ToDoByHand) return { refused: error.message };
        throw error;
      }
    },
    pressed: <T>(generate: () => Promise<T>) =>
      pressedOnList({ again: false, prepare: true }, generate),
    /** The record type an invoice type is addressed to, by its ID. */
    async customerType(
      view: RequestRuntimeView,
      relationId: string,
    ): Promise<string | undefined> {
      return (await storageOf(pool, view)).relations.find(
        (relation) => relation.relationId === relationId,
      )?.targetEntityId;
    },
    /** The Generate charges whose drafts of this invoice type are prepared. */
    generatesFor(
      view: RequestRuntimeView,
      entityId: string,
    ): readonly string[] {
      const surface = view.projections.surface.payload;
      return preparedGenerates(surface).filter((generate) =>
        billingPlansIn(surface).some(
          (plan) =>
            plan.bindings?.drafts?.generateOperationId === generate &&
            plan.bindings.drafts.documentEntityId === entityId,
        ),
      );
    },
    /** One Generate's prepared drafts in one company; null for a viewer who may
     * not read its prices or its invoices. */
    async read(
      view: RequestRuntimeView,
      generate: string,
      company: string,
      /** Which of them, those made first on top; and whether each is compared
       * with what its record comes to now, which costs a read for each. */
      {
        size = PREPARED_PAGE,
        skip = 0,
        compare = true,
      }: {
        readonly size?: number;
        readonly skip?: number;
        readonly compare?: boolean;
      } = {},
    ): Promise<PreparedBillsPage | null> {
      for (const { permission, resource, operation } of preparedBillsRights(
        view,
        generate,
      ))
        if (
          operation === null &&
          !(await mayRead(view, permission, resource, company))
        )
          return null;
      const { rules, invoice, entityId, lines } = preparedRules(view, generate);
      const storage = await storageOf(pool, view);
      const found = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          const { rows } = await client.query<LineRow>(
            'SELECT * FROM platform.billing_prepared_lines($1,$2,$3,NULL,$4,$5)',
            [view.release.releaseId, company, generate, size, skip],
          );
          const runs = (
            await client.query<{ runs: RunsRow }>(
              'SELECT platform.billing_prepare_runs($1,$2,$3) AS runs',
              [view.release.releaseId, company, generate],
            )
          ).rows[0]!.runs;
          const documents = await draftDocumentStates(
            client,
            storage,
            invoice,
            {
              tenantId: view.tenantId,
              environmentId: view.environmentId,
              company,
            },
            [...new Set(rows.map((row) => row.document))],
            false,
          );
          const facts = new Map<string, PageFact>();
          for (const type of new Set(rows.map((row) => row.service_entity))) {
            const ids = [
              ...new Set(
                rows
                  .filter((row) => row.service_entity === type)
                  .map((row) => row.service_record),
              ),
            ];
            for (let k = 0; k < ids.length; k += 50)
              for (const [id, fact] of await billingPageFacts(
                client,
                view,
                storage,
                invoice,
                { tenantId: view.tenantId, environmentId: view.environmentId },
                {
                  company,
                  entityId: type,
                  records: ids.slice(k, k + 50),
                  zone: rules[0]!.bindings!.agreedInterval!.zone,
                },
              ))
                facts.set(id, fact);
          }
          // SEVERAL-UNITS-1: a charge of a line is its record's.
          const holderOf = new Map<string, string>();
          for (const plan of lines) {
            const table = lineTableOf(storage, plan)!;
            const { rows: held } = await withModuleRuntimeRole(client, () =>
              client.query<{ line: string; record: string }>(
                `SELECT record_id::text AS line, ${identifier(table.parent)}::text AS record FROM ${fulfillmentTable(table.entity)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[])`,
                [
                  view.tenantId,
                  view.environmentId,
                  rows
                    .filter((r) => r.service_entity === table.entity.entityId)
                    .map((r) => r.service_record),
                ],
              ),
            );
            for (const { line, record } of held) holderOf.set(line, record);
          }
          const drafts = new Map<string, LineRow[]>();
          for (const row of rows) {
            const document = documents.get(row.document);
            if (document?.draft && !document.archived)
              drafts.set(row.document, [
                ...(drafts.get(row.document) ?? []),
                row,
              ]);
          }
          return {
            today: runs.today ?? runs.now.slice(0, 10),
            total: Number(rows[0]?.total ?? 0),
            drafts: [...drafts].map(([documentId, lines]) => ({
              documentId,
              person: lines.find((line) => line.prepared)?.person ?? null,
              byRun: lines.some((line) => line.by_run),
              draftedAt: lines
                .filter((line) => line.prepared)
                .map((line) => line.drafted_at.toISOString())
                .sort()[0]!,
              zone: rules[0]!.bindings!.agreedInterval!.zone,
              // What Generate asks: corrected words are no such change.
              changed:
                changedByHand(documents.get(documentId)!, lines) &&
                lines.some(
                  (line) => facts.get(line.service_record)?.touched != null,
                ),
              stale: false,
              charges: lines.map((line) => ({
                entityId: holderOf.has(line.service_record)
                  ? entityId
                  : line.service_entity,
                recordId:
                  holderOf.get(line.service_record) ?? line.service_record,
                rule: line.plan,
                from: line.period_start.toISOString(),
                to: line.period_end.toISOString(),
                cents: line.cents,
                currency: line.currency,
                earnedThrough: line.earned,
                draftedAt: line.drafted_at.toISOString(),
                billed: billedWhen(rules, line),
                prepared: line.prepared,
              })),
            })),
            runs: scheduleRuns(runs.schedules, runs.now),
            left: runs.left.map(({ recordId, reason, day }) => ({
              recordId,
              reason,
              day,
            })),
          };
        },
      );
      if (!compare) return found;
      const now = await chargesNow(view, generate, company, [
        ...found.drafts.flatMap((draft) =>
          draft.charges.map(({ recordId }) => recordId),
        ),
        ...found.left.map(({ recordId }) => recordId),
      ]);
      return {
        ...found,
        drafts: comparedDrafts(found.drafts, now),
        left: found.left.flatMap((one) => stillLeft(one, now)),
      };
    },
  };

  /** What each of these records comes to now, by the charge so far. */
  async function chargesNow(
    view: RequestRuntimeView,
    generate: string,
    company: string,
    records: readonly string[],
  ): Promise<ReadonlyMap<string, ChargeSoFar>> {
    const { entityId, quoteQueryId } = preparedRules(view, generate);
    const ids = [...new Set(records)];
    const cells = new Map<string, ChargeSoFar>();
    if (!ids.length) return cells;
    const entity = (await storageOf(pool, view)).entities.find(
      (e) => e.entityId === entityId,
    )!;
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, () =>
          client.query<{ recordId: string; revision: string }>(
            `SELECT record_id::text AS "recordId", revision::text FROM ${fulfillmentTable(entity)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(entity.legalEntity!.column)}=$3
                    AND record_id=ANY($4::uuid[]) AND archived_at IS NULL ORDER BY record_id`,
            [view.tenantId, view.environmentId, company, ids],
          ),
        ),
    );
    for (let k = 0; k < rows.length; k += RUNNING_CHARGE_PAGE_LIMIT) {
      const read = await charges.read(view, {
        quoteQueryId,
        records: rows.slice(k, k + RUNNING_CHARGE_PAGE_LIMIT).map((row) => ({
          recordId: row.recordId,
          revision: Number(row.revision),
        })),
        company,
        due: true,
      });
      if (read.status === 'read')
        for (const [id, cell] of Object.entries(read.cells))
          cells.set(id, cell);
    }
    return cells;
  }

  async function mayRead(
    view: RequestRuntimeView,
    permission: string,
    resource: string,
    company: string,
  ): Promise<boolean> {
    const read = [
      ...new Set(
        preparedQueries(view).filter(
          (query) =>
            query.permissionId === permission &&
            query.sourceEntityId === resource,
        ),
      ),
    ][0];
    return (
      !read ||
      (await queryGateway.previewEligibility(view, read.queryId, company)) ===
        'eligible'
    );
  }
}

/** Whether what a draft bills is still what is owed, and what of it was credited
 * before. */
function comparedDrafts(
  drafts: readonly PreparedDraft[],
  now: ReadonlyMap<string, ChargeSoFar>,
): readonly PreparedDraft[] {
  const dues = [...now.values()].flatMap((charge) =>
    charge.status === 'charge' && charge.due ? [charge.due] : [],
  );
  const stale = new Set(dues.flatMap((due) => due.stale ?? []));
  const again = new Map(
    dues.flatMap((due) => Object.entries(due.chargedAgain ?? {})),
  );
  return drafts.map((draft) => ({
    ...draft,
    stale: stale.has(draft.documentId),
    chargedAgain: again.get(draft.documentId),
  }));
}

/** What a record that was left out still waits for, asked anew: a credit that
 * was given since is not asked for a second time, and a part of it lowers what
 * is asked. One on which nothing is due and nothing is to do is settled. What
 * cannot be worked out just now stays, without the amount of another day. */
export function stillLeft(
  one: PreparedBillsPage['left'][number],
  now: ReadonlyMap<string, ChargeSoFar>,
): PreparedBillsPage['left'] {
  const charge = now.get(one.recordId);
  const wasByHand = one.reason.startsWith(BY_HAND);
  if (charge?.status !== 'charge')
    return [
      wasByHand
        ? {
            ...one,
            reason:
              'What is left to do here could not be worked out just now. Open the record.',
            byHand: true,
          }
        : // Never handed over: what it asks to credit is of the day it was tried.
          charge?.kind === undefined &&
            charge &&
            one.reason.includes('give a credit')
          ? { ...one, reason: charge.reason }
          : one,
    ];
  const toDo = byHandOf(charge);
  if (toDo && (wasByHand || !isDue(charge)))
    return [
      {
        ...one,
        reason: toDo.join(' '),
        byHand: true,
        ...(charge.creditDrafts && { creditDrafts: charge.creditDrafts }),
      },
    ];
  // Done by hand, whatever else is due now; or nothing is left at all.
  return wasByHand || !isDue(charge) ? [] : [one];
}

/** Whether anything on a draft is no longer as it was drafted. */
function changedByHand(
  document: {
    readonly revision: number;
    readonly lines: readonly {
      readonly lineId: string;
      readonly revision: number;
      readonly archived: boolean;
    }[];
  },
  drafted: readonly LineRow[],
): boolean {
  const now = new Map(document.lines.map((line) => [line.lineId, line]));
  const ours = new Set(drafted.map((row) => row.line));
  return (
    document.revision !== 1 ||
    drafted.some((row) => {
      const line = now.get(row.line);
      return !line || line.archived || line.revision !== 1;
    }) ||
    document.lines.some((line) => !line.archived && !ours.has(line.lineId))
  );
}

/** Every query the prepared price rules of a release read through. */
function preparedQueries(view: RequestRuntimeView) {
  return preparedGenerates(view.projections.surface.payload).flatMap(
    (generate) => {
      const { rules, invoice, operation, lines } = preparedRules(
        view,
        generate,
      );
      return [
        ...(lines.length ? [operation.readBackQueryId] : []),
        ...rules.flatMap(({ bindings }) => [
          bindings!.quoteQueryId,
          bindings!.evidenceQueryId,
          billingEvidenceQuery(bindings!.arrearsSource)?.queryId,
        ]),
        pinnedRecordReadQuery(view, invoice.item.entityId)?.queryId,
        pinnedRecordReadQuery(view, invoice.item.lines!.entityId)?.queryId,
      ].flatMap((queryId) => {
        const query =
          queryId && registeredSemanticQueryFromPinnedView(view, queryId);
        return query ? [query] : [];
      });
    },
  );
}

interface LineRow {
  readonly line: string;
  readonly document: string;
  readonly total: string;
  readonly service_entity: string;
  readonly service_record: string;
  readonly plan: string;
  readonly component: string;
  readonly period_start: Date;
  readonly period_end: Date;
  readonly cents: string;
  readonly currency: string;
  readonly earned: string | null;
  readonly drafted_at: Date;
  readonly prepared: boolean;
  readonly by_run: boolean;
  readonly person: string | null;
}
export interface ScheduleRow {
  readonly state: 'active' | 'paused' | 'ended' | 'suspended';
  readonly nextKey: string | null;
  readonly nextDueAt: string | null;
  readonly holder: string | null;
  readonly authority: {
    readonly state: 'live' | 'suspended' | 'ended';
    readonly reason: string | null;
    readonly current: boolean;
  } | null;
  readonly days: readonly {
    readonly occurrenceKey: string;
    readonly state: string;
    readonly skipReason: string | null;
    readonly outcome: unknown;
  }[];
}
/** One schedule of a daily run, as the people read it who read its drafts. */
export interface ScheduleRun {
  readonly holder: string | null;
  readonly stopped: string | null;
  readonly days: readonly DailyRunLine[];
}
export const scheduleRuns = (
  schedules: readonly ScheduleRow[],
  now: string,
): ScheduleRun[] =>
  schedules.map((schedule) => ({
    holder: schedule.holder,
    stopped: stoppedWords(schedule),
    days: dailyRunLines(
      {
        state: schedule.state,
        nextKey: schedule.nextKey,
        nextDueAt:
          schedule.nextDueAt === null ? null : new Date(schedule.nextDueAt),
      },
      schedule.days,
      new Date(now),
    ),
  }));
interface RunsRow {
  readonly now: string;
  readonly today: string | null;
  readonly schedules: readonly ScheduleRow[];
  readonly left: readonly {
    readonly recordId: string;
    readonly reason: string;
    readonly day: string;
  }[];
}
function stoppedWords({ state, authority }: ScheduleRow): string | null {
  if (state === 'ended') return 'It was ended.';
  if (!authority) return NOT_SIGNED;
  if (authority.state !== 'live')
    return STOPPED[authority.reason ?? ''] ?? STOPPED.right!;
  if (!authority.current)
    return 'It was changed after an owner gave their permission, so it waits for a new one.';
  return state === 'active' ? null : 'It is paused.';
}
