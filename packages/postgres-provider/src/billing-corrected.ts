/**
 * HIRE-CORRECT-1: what a corrected hand-over or return means for charges that
 * are stored already. What was billed and credited for one booking belongs to
 * that booking; what stands of it is added up here, whenever each part was made
 * (`charge-balance.ts` says what it comes to), and a person does what no charge
 * does.
 */
import { createHash } from 'node:crypto';

import { BookingOwnerLiveSchema } from '../../canonical-model/src/booking-binding-schema.js';
import {
  billingEvidenceQuery,
  type BillingPlan,
} from '../../canonical-model/src/billing.js';
import {
  ofEarlierBooking,
  type BillingCoverageLine,
} from '../../canonical-model/src/billing-charge-set.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import {
  creditWords,
  owedOf,
  type ChargeBalance,
} from '../../canonical-model/src/charge-balance.js';
import type { LetGoLine } from '../../canonical-model/src/let-go.js';
import type { SurfaceComposition } from '../../canonical-model/src/schemas.js';
import { centsText } from '../../canonical-model/src/taken-billing-words.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  creditNotesOn,
  creditsFromButton,
  suppliedPapers,
  looseCreditsOn,
  unusedTimeCreditsOnPage,
  type CreditReads,
  type LineCredits,
  type OnClient,
} from './billing-credited.js';
import { pageBatchedRead, pageSetRead } from './charge-page.js';
import type { LetGoLines } from './let-go.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  OpenItemStorage,
  type OpenItemIssueBinding,
} from './open-item-capability-executor.js';

type View = Parameters<SemanticQueryGateway['invoke']>[0];

export interface CorrectedUse {
  /** Every hand-over of the role was taken back. */
  readonly undone: boolean;
  /** The bookings whose every hand-over was taken back. */
  readonly earlier: readonly string[];
  /** What was billed before this change of the record was for one of those. */
  readonly since: string | undefined;
  /** What was billed before this change was for a hand-over of the booking that
   * stands which was taken back. */
  readonly again: string | undefined;
  /** The booking whose use stands, when something of it was put right. */
  readonly corrected: string | undefined;
  /** Its agreed time, whether its unit is still out, and whether that came by
   * an exchange. */
  readonly booked: { readonly start: string; readonly end: string } | undefined;
  readonly out: boolean;
  readonly exchanged: boolean;
}

/** What stands booked on a record now, by the read a rule bills its use by. */
export async function liveBookings(
  {
    view,
    queryGateway,
    company,
    recordId,
  }: {
    readonly view: View;
    readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
    readonly company: string;
    readonly recordId: string;
  },
  queryId: string,
) {
  const query = registeredSemanticQueryFromPinnedView(view, queryId);
  const field =
    query && 'readModel' in query
      ? query.readModel?.resultFields.usage
      : undefined;
  if (!query || !field) return null;
  const { records } = await queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: query.queryId,
    arguments: {
      recordId,
      usage: { live: true },
      ...(query.legalEntityScope && {
        [query.legalEntityScope.operand.parameterId]:
          query.legalEntityScope.cardinality === 'exactlyOne'
            ? company
            : [company],
      }),
    },
  });
  return BookingOwnerLiveSchema.parse(records[0]?.values[field]);
}

/**
 * How the use a rule bills by was put right since it was recorded, under the
 * same read that rule makes of it; null where the owner does not let it be
 * corrected, and nothing is asked there.
 */
export async function correctedUse(
  reads: Parameters<typeof liveBookings>[0],
  plan: { readonly bindings?: BillingPlan['bindings'] | undefined },
): Promise<CorrectedUse | null> {
  const source = billingEvidenceQuery(plan.bindings?.arrearsSource);
  if (
    !source ||
    !parsePinnedOperationCatalog(reads.view.projections.operation.payload).some(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking?.slotId === source.subjectId &&
        op.booking.operation === 'correctActuals' &&
        op.booking.records !== 'pauses' &&
        op.booking.records !== 'moments',
    )
  )
    return null;
  const answer = await liveBookings(reads, source.queryId);
  if (!answer) return null;
  const ofRole = <T extends { readonly slotId: string }>(
    rows: readonly T[] | undefined,
  ) => rows?.find((row) => row.slotId === source.subjectId);
  const told = ofRole(answer.corrected);
  // LOST-UNIT-1B: a use that ended because the unit is lost is one put right:
  // what is billed for the days after it is said, with its invoice.
  const lost = ofRole(answer.lost);
  const last =
    ofRole(answer.corrections) ??
    (lost && {
      agreed: lost.agreed,
      returned: lost.until,
      // One use, whichever unit it went on with: only a price that differs by
      // the unit cannot be told from an invoice line.
      exchanged:
        lost.exchanged &&
        plan.bindings?.pricedBy?.item?.source.kind === 'booked',
    });
  const iso = (instant: string) => new Date(instant).toISOString();
  return {
    undone: answer.undone?.includes(source.subjectId) ?? false,
    earlier: told?.earlier ?? [],
    since: told?.since,
    again: told?.again,
    corrected: told?.changed ? told.booking : lost?.bookingId,
    booked: last && {
      start: iso(last.agreed.start),
      end: iso(last.agreed.end),
    },
    // RENT-STOPS-1: once it is collected no later bill takes anything off.
    out:
      last?.returned === null &&
      !ofRole(answer.pauses)?.times.some(
        (time) => time.reason === 'collected' && time.end === null,
      ),
    exchanged: last?.exchanged ?? false,
  };
}

/** Why no amount can be told, in words of its own. */
export class CannotTell extends Error {}
/** OUTSIDE-1: which bills count no more once a record that is not out goes out:
 * Generate tells them by the change that begins the use, and that one is still
 * to come. All that was billed was for hand-overs that were taken back: of other
 * bookings (`since`) or of the one that stands (`again`). */
export function takenBack(
  earlier: readonly string[],
  {
    bookingId,
    neverOut,
  }: {
    readonly bookingId?: string | undefined;
    readonly neverOut: { readonly snapshot: { readonly cursor: string } };
  },
): Pick<CorrectedUse, 'since' | 'again'> | null {
  if (!earlier.length) return null;
  const next = String(BigInt(neverOut.snapshot.cursor) + 1n);
  if (bookingId === undefined || !earlier.includes(bookingId))
    return { since: next, again: undefined };
  if (earlier.length > 1)
    throw new CannotTell(
      'It has more than one hand-over that was taken back, so what its next charge keeps cannot be told.',
    );
  return { since: undefined, again: next };
}

/** One of the asked records had one of these date fields changed: a constant,
 * never a value of the change document. */
const DATE_CHANGED = `SELECT 1 FROM platform.trust_business_change_documents d
      WHERE (d.tenant_id,d.environment_id,d.record_type)=($1,$2,$3) AND d.record_id=asked.record AND d.invocation_outcome='SUCCEEDED'
        AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) c WHERE c->>'fieldId'=ANY($5::text[])
          AND c#>>'{oldState,state}'='VALUE' AND c->'oldState' IS DISTINCT FROM c->'newState')`;

/**
 * Whether the agreed dates a rule bills by were changed since they were first
 * entered. Asked only where the owner lets a person change them with the
 * booking; a rule that bills by the use is not changed by them.
 */
export async function datesCorrected(
  onClient: OnClient,
  view: View,
  scope: CreditReads['scope'],
  record: { readonly entityId: string; readonly recordId: string },
  plan: { readonly bindings?: BillingPlan['bindings'] | undefined },
): Promise<boolean> {
  const agreed = plan.bindings?.agreedInterval;
  if (!agreed || billingEvidenceQuery(plan.bindings?.arrearsSource))
    return false;
  const fields = [agreed.startFieldId, agreed.endFieldId];
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly {
      readonly composition?: Pick<SurfaceComposition, 'actions'> | null;
    }[];
  };
  const offered = surfaces?.some((surface) =>
    surface.composition?.actions.some((action) =>
      action.inputs.some(
        ({ periodOf }) =>
          periodOf?.record?.start === fields[0] &&
          periodOf?.record?.end === fields[1],
      ),
    ),
  );
  if (!offered) return false;
  const changed = await pageSetRead(
    `dates-corrected:${record.entityId}:${fields.join(' ')}`,
    [record.recordId],
    async (records) => {
      const { rows } = await onClient((client) =>
        client.query<{ record: string }>(
          `SELECT asked.record FROM unnest($4::text[]) asked(record) WHERE EXISTS (${DATE_CHANGED})`,
          [
            scope.tenantId,
            scope.environmentId,
            record.entityId,
            [...records],
            fields.map(auditFieldId),
          ],
        ),
      );
      return new Map(rows.map((row) => [row.record, true]));
    },
  );
  return changed.has(record.recordId);
}

/** What an invoice line made by hand carries in its text to be counted for one
 * booking (or, under a rule that bills by the agreed dates, for one record) and
 * the rule that bills it. */
export const handMark = (bookingId: string, planId: string) =>
  createHash('sha256')
    .update(JSON.stringify([bookingId, planId]))
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();

/** What of some bookings stands on issued invoices: the lines of the charges,
 * the lines made by hand that carry their marks, and every credit on either. */
export type Standing = Pick<
  ChargeBalance,
  'issued' | 'byHand' | 'credits' | 'invoices' | 'loose' | 'drafted' | 'taxed'
> & {
  /** LOST-UNIT-2: each line with its invoice, less its credits. */
  readonly lines?: readonly {
    readonly lineId: string;
    readonly number: string;
    readonly cents: string;
  }[];
};
/** Every line and every credit once, whenever each was made. */
export function addedUp(
  lines: readonly {
    readonly line: string;
    readonly number: string;
    readonly cents: string;
  }[],
  credited: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly number: string;
    readonly lineId: string;
    readonly cents: bigint;
  }[],
  /** The lines of the charges; any other was made by hand. */
  own: ReadonlySet<string>,
): Omit<Standing, 'loose' | 'drafted' | 'taxed'> {
  const invoiceOf = new Map(lines.map((row) => [row.line, row.number]));
  const total = (rows: readonly { readonly cents: string }[]) =>
    String(rows.reduce((sum, row) => sum + BigInt(row.cents), 0n));
  const byNumber = (
    rows: readonly (readonly [number: string, cents: bigint])[],
  ) => {
    const found = new Map<string, bigint>();
    for (const [number, cents] of rows)
      found.set(number, (found.get(number) ?? 0n) + cents);
    return [...found].map(([number, cents]) => ({
      number,
      cents: String(cents),
    }));
  };
  const credits = new Map<string, { number: string; cents: bigint }>();
  for (const note of credited) {
    const id = JSON.stringify([note.entityId, note.recordId]);
    const amount = credits.get(id) ?? { number: note.number, cents: 0n };
    amount.cents += note.cents;
    credits.set(id, amount);
  }
  return {
    issued: total(lines.filter((row) => own.has(row.line))),
    byHand: total(lines.filter((row) => !own.has(row.line))),
    credits: [...credits.values()].map(({ number, cents }) => ({
      number,
      cents: String(cents),
    })),
    // Those a person made first: a credit there changes nothing the charges bill.
    invoices: byNumber([
      ...[...lines]
        .sort((a, b) => Number(own.has(a.line)) - Number(own.has(b.line)))
        .map((row) => [row.number, BigInt(row.cents)] as const),
      ...credited.map(
        (one) => [invoiceOf.get(one.lineId)!, -one.cents] as const,
      ),
    ]),
  };
}
interface StandingLine {
  readonly line: string;
  readonly id: string;
  readonly number: string;
  readonly cents: string;
  readonly taxed: boolean;
  readonly party: string | null;
  /** The marks its text carries, of those that were asked. */
  readonly marks: readonly string[];
}
interface StandingAsk {
  readonly counterparties: readonly string[];
  readonly own: readonly string[];
  readonly marks: readonly string[];
}
export async function standingOf(
  onClient: OnClient,
  reads: CreditReads,
  { item }: OpenItemIssueBinding,
  lines: readonly { readonly lineId: string }[],
  marks: readonly string[],
  counterparties: readonly string[],
  /** The billed record: what its own button drafted (CREDIT-AHEAD-1) is counted
   * where that button's credits are, not among those a person drafted. */
  billed: { readonly entityId: string; readonly recordId: string },
): Promise<Standing> {
  const nothing = {
    issued: '0',
    byHand: '0',
    credits: [],
    invoices: [],
    loose: [],
  };
  if (!item.lines || !counterparties.length) return nothing;
  const storage = new OpenItemStorage(reads.storage);
  const target = storage.item(item);
  const lineCompany = storage.company(storage.entity(item.lines.entityId));
  const { open, partiallySettled, settled } = item.states;
  const own = new Set(lines.map((line) => line.lineId));
  const read = async (asked: readonly StandingAsk[]) => {
    const all = (of: keyof StandingAsk) => [
      ...new Set(asked.flatMap((one) => one[of])),
    ];
    const { rows } = await onClient((client) =>
      withModuleRuntimeRole(client, () =>
        client.query<StandingLine>(
          `SELECT l.record_id::text AS line, h.record_id::text AS id, h.${target.column(item.numberFieldId)}::text AS number,
              coalesce(round(l.${target.lines!.amount}*100),0)::text AS cents,
              h.${target.column(item.totalFieldId)} IS DISTINCT FROM (SELECT sum(x.${target.lines!.amount}) FROM ${target.lines!.table} x
                WHERE (x.tenant_id,x.environment_id,x.${lineCompany},x.${target.lines!.parent})=(h.tenant_id,h.environment_id,h.${target.company},h.record_id) AND x.archived_at IS NULL) AS taxed,
              h.${target.counterparty}::text AS party,
              ARRAY(SELECT mark FROM unnest($7::text[]) mark WHERE strpos(upper(to_jsonb(l)::text),mark)>0) AS marks
         FROM ${target.table} h JOIN ${target.lines!.table} l
           ON (l.tenant_id,l.environment_id,l.${lineCompany},l.${target.lines!.parent})=(h.tenant_id,h.environment_id,h.${target.company},h.record_id)
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${target.company}=$3
          AND h.${target.counterparty}=ANY($4::uuid[]) AND h.${target.column(item.stateFieldId)}=ANY($5)
          AND h.archived_at IS NULL AND l.archived_at IS NULL
          AND (l.record_id=ANY($6::uuid[]) OR EXISTS (SELECT FROM unnest($7::text[]) mark WHERE strpos(upper(to_jsonb(l)::text),mark)>0))
        ORDER BY 3,1`,
          [
            reads.scope.tenantId,
            reads.scope.environmentId,
            reads.scope.company,
            all('counterparties'),
            [open, partiallySettled, settled],
            all('own'),
            all('marks'),
          ],
        ),
      ),
    );
    return rows;
  };
  const ask: StandingAsk = { counterparties, own: [...own], marks };
  // The rows of a page of charges ask together; each keeps its own lines alone.
  const rows = await pageBatchedRead<readonly StandingLine[]>(
    `standing:${reads.scope.company}:${item.entityId}`,
    JSON.stringify(ask),
    async (keys) => {
      const asked = keys.map((key) => JSON.parse(key) as StandingAsk);
      const found = await read(asked);
      return new Map(
        keys.map((key, k) => [
          key,
          found.filter(
            (row) =>
              row.party !== null &&
              asked[k]!.counterparties.includes(row.party) &&
              (asked[k]!.own.includes(row.line) ||
                row.marks.some((mark) => asked[k]!.marks.includes(mark))),
          ),
        ]),
      );
    },
    () => read([ask]),
  );
  // A line of a charge says its rule in words; only a person's is by hand.
  const marked = rows.filter((row) => !own.has(row.line));
  const supplied = await suppliedPapers(
    onClient,
    reads,
    marked.map((row) => row.line),
  );
  const standing = rows.filter((row) => {
    const paper = supplied.get(row.line);
    return paper?.entityId !== item.entityId || paper.recordId !== row.id;
  });
  if (!standing.length) return nothing;
  const credited = await creditNotesOn(
    onClient,
    reads,
    item.entityId,
    standing.map((row) => row.line),
  );
  const drafts = await creditNotesOn(
    onClient,
    reads,
    item.entityId,
    standing.map((row) => row.line),
    true,
  );
  const button = await creditsFromButton(
    onClient,
    reads,
    drafts,
    drafts.length
      ? await unusedTimeCreditsOnPage(
          onClient,
          reads.scope.company,
          billed.entityId,
          billed.recordId,
        )
      : [],
  );
  return {
    ...addedUp(standing, credited, own),
    lines: standing.map(({ line, number, cents }) => ({
      lineId: line,
      number,
      cents: String(
        credited.reduce(
          (left, one) => (one.lineId === line ? left - one.cents : left),
          BigInt(cents),
        ),
      ),
    })),
    // An issued total above its own lines is the tax it was issued with.
    ...(standing.some((row) => row.taxed) && { taxed: true as const }),
    drafted: drafts
      .filter((one) => !button.has(one))
      .map(({ entityId, recordId, cents }) => ({
        entityId,
        recordId,
        cents: String(cents),
      })),
    loose: await looseCreditsOn(onClient, reads, item.entityId, [
      ...new Set(standing.map((row) => row.id)),
    ]),
  };
}

/** What of it still stands billed, less every credit. */
export const leftOf = (one: Standing): bigint =>
  one.credits.reduce(
    (left, { cents }) => left - BigInt(cents),
    BigInt(one.issued) + BigInt(one.byHand),
  );

/** DATES-CREDIT-1: what of the earlier bookings of a record, whose hand-overs
 * were all taken back, still stands billed, and the sentence that says it: for
 * Generate and for a form that says the price before anything is saved. */
export async function billedForEarlier(
  onClient: OnClient,
  reads: CreditReads,
  issue: OpenItemIssueBinding,
  billed: Parameters<typeof standingOf>[6],
  plan: { readonly id: string; readonly currency: string },
  /** Every stored line of the rule on this record. */
  lines: readonly (Pick<
    BillingCoverageLine,
    'lineId' | 'issued' | 'released' | 'fence'
  > & { readonly counterpartyId: string })[],
  { earlier, since }: Pick<CorrectedUse, 'earlier' | 'since'>,
): Promise<{ readonly standing: Standing; readonly words: string } | null> {
  if (!earlier.length || !lines.length) return null;
  const standing = await standingOf(
    onClient,
    reads,
    issue,
    lines.filter((line) => ofEarlierBooking(line, since)),
    earlier.map((id) => handMark(id, plan.id)),
    [...new Set(lines.map((line) => line.counterpartyId))],
    billed,
  );
  const left = leftOf(standing);
  if (left <= 0n) return null;
  return {
    standing,
    words: `${plan.currency} ${centsText(left)} is billed for an earlier booking of this record whose hand-over was taken back: ${creditWords(left, standing, plan.currency)}`,
  };
}

/**
 * LOST-UNIT-2: what is billed too much, by invoice and days. Each part of the
 * rule by itself: what its lines ask above its cost lies on its latest days.
 * Null where the lines do not add up to the sum, because a line made by hand or
 * one that was let go counts too: the sum is then said without them.
 */
export function overOn(
  tooMuch: bigint,
  lines: readonly {
    readonly lineId: string;
    readonly componentId: string;
    readonly periodStart: string;
    readonly periodEnd: string;
    readonly number: string;
    readonly cents: string;
  }[],
  costs: Readonly<Record<string, string>>,
  days: (period: { periodStart: string; periodEnd: string }) => string,
): NonNullable<ChargeBalance['over']> | null {
  const found: { number: string; days: string; cents: string; at: string }[] =
    [];
  for (const part of new Set(lines.map(({ componentId }) => componentId))) {
    const own = lines
      .filter(({ componentId }) => componentId === part)
      .sort((a, b) => Date.parse(b.periodEnd) - Date.parse(a.periodEnd));
    let above =
      own.reduce((sum, { cents }) => sum + BigInt(cents), 0n) -
      BigInt(costs[part] ?? '0');
    for (const line of own) {
      const cents = BigInt(line.cents);
      if (above <= 0n) break;
      if (cents <= 0n) continue;
      const here = cents < above ? cents : above;
      above -= here;
      found.push({
        number: line.number,
        days: days(line),
        cents: String(here),
        at: line.periodEnd,
      });
    }
  }
  if (
    !found.length ||
    found.reduce((sum, { cents }) => sum + BigInt(cents), 0n) !== tooMuch
  )
    return null;
  return found
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map(({ number, days: on, cents }) => ({ number, days: on, cents }));
}

interface NetLine {
  readonly lineId?: string;
  readonly componentId: string;
  /** Without what the charges bill again (`own`). */
  readonly cents: string;
  readonly other: bigint;
  /** MONEY-ASKS-1: kept as billed on a voided invoice. */
  readonly letGo?: LetGoLine | undefined;
}
/** The issued lines as the charges count them. */
export const notBilledAgain = (
  lines: readonly {
    readonly lineId: string;
    readonly componentId: string;
    readonly cents: string;
    readonly periodStart?: string;
    readonly periodEnd?: string;
  }[],
  credits: LineCredits,
  letGo: LetGoLines,
) =>
  lines.map(({ lineId, componentId, cents, periodStart, periodEnd }) => {
    const { own, other } = credits.get(lineId) ?? { own: 0n, other: 0n };
    return {
      lineId,
      componentId,
      cents: String(BigInt(cents) - own),
      other,
      letGo: letGo.get(lineId),
      ...(periodStart && periodEnd ? { periodStart, periodEnd } : {}),
    };
  });
const WAIVED_UNTOLD_WHY =
  'some of it was billed on an invoice that was voided and is not to be billed, and what those days cost now cannot be told.';

/** What one rule is owed for the booking that stands, from what stands of it
 * and what its use costs. */
export async function chargeBalance(
  told: Pick<ChargeBalance, 'currency' | 'mark' | 'goesOn'> & {
    readonly exchanged: boolean;
    /** The rule drafts a credit for time not used itself (CREDIT-AHEAD-1). */
    readonly givesBack: boolean;
  },
  standing: Standing,
  /** What of the issued lines counts as billed (`notBilledAgain`). */
  lines: readonly (NetLine & {
    readonly periodStart?: string;
    readonly periodEnd?: string;
  })[],
  price: () => Promise<{
    readonly cents: string;
    readonly parts: Readonly<Record<string, string>>;
    /** What the lines that were let go count as billed under that price. */
    readonly waived?: ReadonlyMap<string, bigint | null>;
  }>,
  /** LOST-UNIT-2: how the days of a line are said, to name them. */
  days?: Parameters<typeof overOn>[3],
): Promise<ChargeBalance> {
  const { exchanged, givesBack, ...rest } = told;
  const { lines: net = [], ...stands } = standing;
  const known = { ...rest, ...stands };
  const unknown = (why: string) => ({
    ...known,
    cost: '0',
    next: '0',
    unknown: why,
  });
  if (exchanged)
    return unknown(
      'the booked one was exchanged for another, and an invoice line does not say for which it was.',
    );
  try {
    const { cents, parts, waived } = await price();
    const issued = new Map<string, bigint>();
    // MONEY-ASKS-1: a line that was let go is settled for what its own days
    // cost now, and nothing above that is anybody's to give back.
    const free: LetGoLine[] = [];
    let letGo = 0n;
    let untold = false;
    for (const line of lines) {
      let billed = BigInt(line.cents);
      if (line.letGo) {
        const counts = waived?.get(line.lineId ?? '');
        // Not told: as nothing, so that only what is surely too much is said.
        untold ||= counts === null;
        if (counts !== undefined) billed = counts ?? 0n;
        letGo += billed;
        free.push(line.letGo);
      }
      issued.set(
        line.componentId,
        (issued.get(line.componentId) ?? 0n) + billed,
      );
    }
    // A charge bills what a part of its rule costs above its own lines.
    let next = 0n;
    // Its own draft gives back what is above, less what other credits gave.
    let above = -lines.reduce((sum, { other }) => sum + other, 0n);
    for (const part of new Set([...Object.keys(parts), ...issued.keys()])) {
      const more = BigInt(parts[part] ?? '0') - (issued.get(part) ?? 0n);
      if (more > 0n) next += more;
      else above -= more;
    }
    const balance = {
      ...known,
      cost: cents,
      next: String(next),
      ...(free.length && { letGo: { cents: String(letGo), lines: free } }),
      ...(givesBack && { drafts: String(above > 0n ? above : 0n) }),
    };
    if (untold && owedOf(balance).owed >= 0n) return unknown(WAIVED_UNTOLD_WHY);
    const byLine = new Map(net.map((line) => [line.lineId, line]));
    const { byHand } = owedOf(balance);
    const over =
      days && byHand < 0n
        ? overOn(
            -byHand,
            lines.flatMap(({ lineId, componentId, periodStart, periodEnd }) => {
              const line = byLine.get(lineId ?? '');
              return line && periodStart && periodEnd
                ? [{ ...line, componentId, periodStart, periodEnd }]
                : [];
            }),
            parts,
            days,
          )
        : null;
    return over ? { ...balance, over } : balance;
  } catch (error) {
    return unknown(
      error instanceof BillingReviewRefusal
        ? (error.sentence ?? 'its price could not be worked out.')
        : 'its price could not be worked out.',
    );
  }
}
