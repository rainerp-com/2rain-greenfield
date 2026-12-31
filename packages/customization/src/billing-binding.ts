import { CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

import { lengthPeriods } from '../../canonical-model/src/billing.js';
import { ownerBookingsIds } from './booking-slot.js';

/**
 * BILLING-BINDINGS slice 1a: the Customize member that binds a rate plan to a
 * record type the owner built (`docs/design-notes/BILLING-BINDINGS.md`).
 *
 * The owner makes five choices: which plan version, on which record type, who
 * and when (customer, currency, agreed start and end, an optional quantity,
 * the zone), what is measured (slice 1a: the agreed dates), and where charges
 * go (an invoice type, and a posting role and tax code per charge). Applying
 * it writes exactly the release members the hand-written test fixtures wrote:
 * a dedicated quote grant and query, a terms grant and three person-confirmed
 * price actions, the terms field, the plan's bindings, and with `drafts` a
 * dedicated Generate grant and a person-confirmed Generate charges action.
 * The compiler's checks stay the authority; apply only says, in a sentence,
 * what the compiler would refuse.
 *
 * The member names no query, operation or permission ID: those are derived
 * from the billed type and recorded once, before the change is saved
 * (`ids`, a one-way door). It names no price: prices are published through
 * the price actions it adds.
 */
const id = CanonicalIdSchema;
/** A plan, version, component, role or tax code key, as the plan spells it. */
const key = z.string().min(1).max(160);
const tax = z.union([
  z.strictObject({ code: key }),
  z.strictObject({ fieldId: id }),
]);

export const RecordedBindingIdsSchema = z.strictObject({
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),
  quoteQueryId: id,
  quotePermissionId: id,
  termsPermissionId: id,
  publishOperationId: id,
  overrideOperationId: id,
  assignmentOperationId: id,
  termsFieldId: id,
  // Slice 1b (booking possession) and slice 4 (line plans) fill these.
  usageQueryId: id.optional(),
  generateOperationId: id.optional(),
  generatePermissionId: id.optional(),
  parentQueryId: id.optional(),
});
export type RecordedBindingIds = z.infer<typeof RecordedBindingIdsSchema>;

/**
 * BILLING-MANY-1: a binding's name on its record type. A record type may
 * carry several named bindings (a time-based rate plan and line charges,
 * say), each its own plan, quote and prices; the record type's ONE Generate
 * charges drafts all of them onto one invoice. Absent is the record type's
 * first binding, whose bytes and IDs are unchanged. Lower case words joined
 * by underscores. At most 23 characters: "<name> billing proposal" is the
 * terms field's label, and a field ID keeps 40 characters of a label.
 */
export const BindingNameSchema = z
  .string()
  .max(23)
  .regex(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u);

export const BindRatePlanSchema = z.strictObject({
  kind: z.literal('bindRatePlan'),
  schemaVersion: z.literal('v6'),
  /** BILLING-MANY-1: this binding's name, when the type has another. */
  binding: BindingNameSchema.optional(),
  /** A rate plan version added earlier (addRatePlanVersion). */
  plan: z.strictObject({ id: key, version: key }),
  /** A company-owned record type the owner built (not a line table). */
  billedType: id,
  roles: z.strictObject({
    /** A required link (relation ID) or a required text field. */
    customer: id,
    /** A currency field. */
    currency: id,
    /** Date-time fields (stored or ADR-0087 logical). */
    start: id,
    end: id,
    /** A required number: the commercial quantity (interval source only). */
    quantity: id.optional(),
    /** The IANA zone the agreed dates are read in. */
    zone: z.string().min(1).max(100),
  }),
  // Slice 1b: bill the booking's actual possession (hand-over to return) on
  // a tracked slot the billed type owns, read through the owner's bookings
  // read the slot member made. `earlyReturn` holds the service end at the
  // agreed end (or a minimum term) after an early return.
  source: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('agreedInterval') }),
    z.strictObject({
      kind: z.literal('bookingPossession'),
      slotId: id,
      earlyReturn: z
        .strictObject({
          bill: z.enum(['agreedEnd', 'actualEnd']),
          minimumTerm: z
            .strictObject({
              period: z.enum(lengthPeriods),
              count: z.number().int().min(1).max(744),
            })
            .optional(),
        })
        .optional(),
      /** EARLY-OUT-1: what a hand-over before the agreed start charges from.
       * Absent: no charge until the start is changed. */
      earlyHandOver: z.enum(['agreedStart', 'handOver']).optional(),
    }),
  ]),
  /** PRICE-KIND-1: what its prices may differ by: what a tracked role hands
   * over or a link of the billed type (`item`), and a link of that item, or
   * of the billed type itself (`group`). Absent: one set for everything. */
  pricedBy: z
    .strictObject({
      item: z
        .union([z.strictObject({ slotId: id }), z.strictObject({ link: id })])
        .optional(),
      group: id.optional(),
      /** A price a set leaves out comes from the list instead. */
      gaps: z.literal('fromList').optional(),
    })
    .optional(),
  /** RHYTHM-CUSTOMER-1: how often it is billed is asked of the billed record,
   * the one it belongs to and the customer before the plan's own schedule; the
   * fields it is said in are made where missing. `ahead`: each of them may also
   * ask to be billed ahead. Absent: the plan's own schedule for everybody. */
  rhythm: z.strictObject({ ahead: z.literal(true).optional() }).optional(),
  /** TIME-PRICE-1: what ends the amounts that repeat, for a plan of nothing
   * else that is billed by the agreed dates: a date of the billed record, whose
   * day is the last one charged, or that the first or the last thing handed
   * over for the record or its lines is back. Absent: the agreed end. */
  serviceEnds: z
    .discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('onDay'), fieldId: id }),
      z.strictObject({ kind: z.literal('firstBack') }),
      z.strictObject({ kind: z.literal('allBack') }),
    ])
    .optional(),
  /** Component timing, only while the plan version is unbound. */
  timing: z
    .record(
      key,
      z.strictObject({
        when: z.enum(['advance', 'arrears']),
        earlyEnd: z.enum(['keepPaidPeriod', 'prorateAndRefund']).optional(),
      }),
    )
    .optional(),
  /** Generate charges: drafts lines on a receivable invoice type. */
  drafts: z
    .strictObject({
      documentType: id,
      lines: z
        .array(
          z.strictObject({
            componentId: key,
            roleId: key.optional(),
            taxCode: tax.optional(),
          }),
        )
        .min(1)
        .max(32)
        .optional(),
      /** RATE-CARD-1: a text field of the invoice's lines that takes which
       * rates a time charge used and why. */
      wordsField: id.optional(),
    })
    .optional(),
  /** BOOKED-STAGES-1: the stages of the billed record in which Generate
   * charges works; worked out from the record's booking limit, never typed. */
  stages: z
    .strictObject({ stateField: id, states: z.array(id).min(1).max(50) })
    .optional(),
  /** SEVERAL-UNITS-1: the billed type is a line, drafted together with the
   * record it belongs to: that record, the line's link to it, and the stages
   * of the record in which Generate charges works (`stages` are the line's).
   * Worked out from the design, never typed. */
  within: z
    .strictObject({
      record: id,
      relation: id,
      stages: z
        .strictObject({ stateField: id, states: z.array(id).min(1).max(50) })
        .optional(),
    })
    .optional(),
  /** Recorded once before the change is saved; never authored. */
  ids: RecordedBindingIdsSchema.optional(),
});
export type BindRatePlan = z.infer<typeof BindRatePlanSchema>;

/** R16: the IDs are the server's, assigned when the change is saved. */
export const BILLING_IDS_ASSIGNED =
  'Billing IDs are assigned when the change is saved.';

function parts(entityId: string) {
  const [namespace = '', rest = ''] = entityId.split(':');
  const local = rest.split('.').slice(1).join('.');
  return { namespace, local };
}

/**
 * The stem every derived ID carries: the billed type's local, unprefixed,
 * and with a named binding (BILLING-MANY-1) its name after it.
 */
export function bindingStem(billedType: string, binding?: string): string {
  const stem = parts(billedType).local.replace(/^custom_/u, '');
  return binding === undefined ? stem : `${stem}_${binding}`;
}

/** The words a named binding shows the owner: "line_fees" is "Line fees". */
export function bindingWords(binding: string): string {
  const words = binding.replace(/_/gu, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The name a bound plan carries on its record type, read back from the quote
 * query ID its name derived ('' is the unnamed, first binding).
 */
export function bindingNameOf(entityId: string, quoteQueryId: string): string {
  const stem = `.custom_${bindingStem(entityId)}`;
  const at = quoteQueryId.indexOf(stem);
  const rest = at < 0 ? '' : quoteQueryId.slice(at + stem.length);
  return rest.startsWith('_') ? rest.slice(1, -'_billing_quote'.length) : '';
}

/** What one binding of a record type bills, for the double-billing check. */
export interface BilledWork {
  readonly planId: string;
  /** It has a time component. */
  readonly time: boolean;
  /** The meter streams its components rate. */
  readonly streams: readonly string[];
  /** The component IDs of its fixed fees, recurring and one-off. */
  readonly fees: readonly string[];
}

/** The work of an authored plan, by its components. */
export function billedWork(plan: {
  readonly id?: unknown;
  readonly components?: unknown;
}): BilledWork {
  const components = (
    Array.isArray(plan.components) ? plan.components : []
  ) as readonly {
    readonly id?: unknown;
    readonly kind?: unknown;
    readonly streamId?: unknown;
  }[];
  return {
    planId: String(plan.id),
    time: components.some((c) => c.kind === 'time'),
    streams: [
      ...new Set(
        components
          .filter((c) => c.kind === 'meter')
          .map((c) => String(c.streamId)),
      ),
    ].sort(),
    fees: components
      .filter((c) => c.kind === 'fixed')
      .map((c) => String(c.id))
      .sort(),
  };
}

/**
 * BILLING-MANY-1 fix round 1 (D1; ADR-0083, "Which service is billable"):
 * two bindings of one record type must never rate the same time, the same
 * meter or the same fixed fee. Coverage and the "never twice" key are kept
 * per plan, so nothing later would catch it. Time beside time is refused
 * whatever each reads, possession of two different tracked slots included
 * (fix round 2, B2). A fee is the same when its component ID is (N1): two
 * bindings of one service and charge component are one entitlement, one-off
 * or recurring. Apply and the drafter the screen and the AI share both ask
 * here.
 */
export function billedTwiceProblem(
  label: string,
  next: BilledWork,
  others: readonly BilledWork[],
): string | null {
  for (const other of others) {
    if (next.time && other.time)
      return `${label}'s time is already billed by rate plan ${other.planId}; a second time charge would bill the same days twice. Put both rates in one plan.`;
    const stream = next.streams.find((s) => other.streams.includes(s));
    if (stream !== undefined)
      return `${label}'s meter ${stream} is already billed by rate plan ${other.planId}; a second charge on it would bill the same readings twice.`;
    const fee = next.fees.find((id) => other.fees.includes(id));
    if (fee !== undefined)
      return `${label}'s fee ${fee} is already billed by rate plan ${other.planId}; a second fee with the same ID would bill it twice. If it is a different fee, give it its own ID in the plan.`;
  }
  return null;
}

/** One Generate drafts every binding onto one invoice, which has one currency. */
export const otherCurrency = (label: string, currency: string) =>
  `Every binding on ${label} drafts onto one invoice in one currency; its other binding charges in ${currency}.`;

/**
 * The IDs a binding derives from its stem. With drafts, Generate's IDs carry
 * the record type's own stem, never the binding's name: a record type has ONE
 * Generate charges (and one grant), which drafts every binding.
 */
export function deriveBindingIds(
  patch: Pick<BindRatePlan, 'billedType' | 'drafts'> & {
    readonly within?: BindRatePlan['within'];
    readonly source?: BindRatePlan['source'];
    readonly binding?: string | undefined;
  },
  stem: string = bindingStem(patch.billedType, patch.binding),
): RecordedBindingIds {
  const { namespace } = parts(patch.billedType);
  const ns = (kind: string, suffix: string, of: string = stem) =>
    `${namespace}:${kind}.custom_${of}_${suffix}`;
  // A line is drafted by the Generate of its record.
  const typeStem = patch.within
    ? bindingStem(patch.within.record)
    : patch.binding === undefined
      ? stem
      : bindingStem(patch.billedType);
  return RecordedBindingIdsSchema.parse({
    stem,
    quoteQueryId: ns('query', 'billing_quote'),
    quotePermissionId: ns('permission', 'billing_quote'),
    termsPermissionId: ns('permission', 'billing_publish'),
    publishOperationId: ns('operation', 'billing_publish'),
    overrideOperationId: ns('operation', 'billing_override'),
    assignmentOperationId: ns('operation', 'billing_assign'),
    termsFieldId: ns('field', 'billing_proposal'),
    // Possession reads the owner's bookings read (BOOKING-SLOT §3.2.1), the
    // one usage query every role on the billed type shares.
    ...(patch.source?.kind === 'bookingPossession' && {
      usageQueryId: ownerBookingsIds(patch.billedType).queryId,
    }),
    ...(patch.drafts && {
      generateOperationId: ns('operation', 'billing_generate', typeStem),
      generatePermissionId: ns('permission', 'billing_generate', typeStem),
    }),
  });
}

/** Bind the IDs once, before persistence (replay parses them verbatim). */
export function recordBindingIds(patch: BindRatePlan): BindRatePlan {
  return patch.ids ? patch : { ...patch, ids: deriveBindingIds(patch) };
}

/** R16: an authored member (drafter, screen, HTTP) never carries `ids`. */
export function authoredBindingIdsProblem(patch: {
  readonly kind: string;
  readonly patches?: readonly { readonly kind: string }[];
}): string | null {
  const members = patch.kind === 'changeSet' ? (patch.patches ?? []) : [patch];
  return members.some(
    (member) =>
      member.kind === 'bindRatePlan' &&
      (member as { ids?: unknown }).ids !== undefined,
  )
    ? BILLING_IDS_ASSIGNED
    : null;
}
