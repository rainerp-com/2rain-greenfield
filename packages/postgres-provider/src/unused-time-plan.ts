/**
 * CREDIT-AHEAD-1: what a credit note for time billed ahead and not used would
 * say, for the page, the review and the press (again under its locks). How
 * much is billed too much is the answer of the review Generate charges runs
 * (`reviewChargeBinding`): there is one calculation and no second formula.
 * Here it only becomes one draft per invoice.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  DOCGEN_CAPABILITY,
  documentGenerationSchemas,
  timeInvoices,
  unusedTimeCreditOf,
  unusedTimeInvoices,
  type DocumentGenerationDeclaration,
  type DocumentGenerationUnusedTimeTarget,
  type ReturnCreditTerms,
} from '../../canonical-model/src/document-generation.js';
import { givesTimeBack } from '../../canonical-model/src/document-generation-schema.js';
import {
  timeBackKey,
  type BilledTimeTerms,
} from '../../canonical-model/src/time-corrected.js';
import { countsAsCredit } from '../../canonical-model/src/open-item.js';
import { mayGiveTimeBack } from '../../canonical-model/src/billing.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import { sayFor, type PressSentence } from '../../runtime/src/press-notes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationExecutionRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { planCorrectedTime } from './corrected-time-plan.js';
import { unusedTimeCreditLines, unusedTimeKey } from './billing-credited.js';
import {
  bindingRefusal,
  chargeGroup,
  quoteBindings,
  receivableIssue,
  refuseChargedBefore,
  reviewChargeBinding,
  storedCharges,
  timeEnded,
  type ChargeReviewReads,
  type CoverageRow,
  type StoredCoverage,
} from './billing-generate.js';
import { billingPlansIn } from './billing-quote.js';
import { unknownCoveragePlans } from '../../canonical-model/src/billing-charge-set.js';
import { nothingToCredit } from '../../canonical-model/src/let-go.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readsOnHeldConnection } from './request-context.js';
import {
  amountCents,
  centsText,
  creditBooks,
  creditReading,
  draftNames,
  lineCredits,
  lockRow,
  typedCredits,
  type CreditBooks,
  type CreditDraft,
  type ReturnCreditPlan,
} from './return-credit-plan.js';

type UnusedTimeGeneration = DocumentGenerationDeclaration & {
  readonly target: DocumentGenerationUnusedTimeTarget;
};
export interface UnusedTimeBinding extends CreditBooks {
  readonly credit: ReturnCreditTerms['credit'];
  readonly generation: UnusedTimeGeneration;
}

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();
const bound = new WeakMap<object, readonly UnusedTimeBinding[]>();

/** Every `unusedTime` generation of the release, with all it names resolved. */
export function unusedTimeBindings(
  view: Pick<RequestRuntimeView, 'projections'>,
): readonly UnusedTimeBinding[] {
  const payload = view.projections.surface.payload as {
    readonly documentGenerations?: readonly {
      readonly target?: { readonly kind?: string };
    }[];
  } | null;
  if (
    !payload?.documentGenerations?.some(
      (g) =>
        g.target?.kind !== undefined && givesTimeBack({ kind: g.target.kind }),
    )
  )
    return [];
  const known = bound.get(payload);
  if (known) return known;
  const books = creditBooks(view.projections.operation.payload);
  const sources = new Map(
    (
      view.projections.query.payload as {
        readonly queries?: readonly {
          readonly queryId: string;
          readonly sourceEntityId?: string;
          readonly sourceEntity?: { readonly targetId: string };
        }[];
      }
    ).queries?.map((q) => [
      q.queryId,
      q.sourceEntityId ?? q.sourceEntity?.targetId,
    ]) ?? [],
  );
  const all = GenerationsSchema.parse(payload.documentGenerations);
  const read = all
    .filter((g): g is UnusedTimeGeneration => givesTimeBack(g.target))
    .map((generation) => {
      const credit = unusedTimeCreditOf(
        books.items.values(),
        generation.target,
        generation.target.kind === 'correctedTime'
          ? timeInvoices(all, generation.sourceEntityId)
          : unusedTimeInvoices(
              billingPlansIn(payload),
              (queryId) => sources.get(queryId),
              generation.sourceEntityId,
            ),
      );
      if (typeof credit === 'string') throw new Error(credit);
      return { ...books, credit, generation };
    });
  bound.set(payload, read);
  return read;
}

/** CLOCK-FIX-1: what a credit for corrected time was worked out from. */
export interface CreditedTime extends BilledTimeTerms {
  readonly entityId: string;
  readonly recordId: string;
  readonly entries: Readonly<Record<string, object>>;
}

/** A plan of this button, and what its drafts are fenced on. */
export interface UnusedTimePlan extends ReturnCreditPlan {
  readonly fence: {
    readonly sources: readonly {
      readonly entityId: string;
      readonly recordId: string;
      readonly revision: number;
    }[];
    readonly useFences: readonly {
      readonly binding: string;
      readonly queryId: string;
      readonly entityId: string;
      readonly recordId: string;
      readonly cursor: string;
    }[];
  };
  /** Per invoice line: the number of the button's next credit of it. */
  readonly counts: ReadonlyMap<string, number>;
  /** What each invoice line still gives back, whatever is drafted already. */
  readonly due: ReadonlyMap<string, bigint>;
  readonly currency: string | undefined;
  /** What other credits gave back of these charges, in cents. */
  readonly given: bigint;
  /** By invoice, the credits without lines that were used on it, in words. */
  readonly typed: ReadonlyMap<string, PressSentence>;
  /** This person may not read what the time costs, so nothing was worked out. */
  readonly unread: boolean;
  /** CLOCK-FIX-1: per invoice line, the clocked entries its credit rests on. */
  readonly sourcesOf?: ReadonlyMap<string, readonly CreditedTime[]>;
  /** Credit lines of the button on drafts that were removed since. */
  readonly withdrawn: readonly string[];
}

export const NO_FENCE = { sources: [], useFences: [] };
export const said = (
  about: readonly string[],
  text: string,
): PressSentence => ({
  text,
  plain:
    'Something is said here about an invoice or a credit note that you may not read. Ask someone who may read it.',
  about,
});

export interface UnusedTimeRequest {
  readonly ctx: Pick<
    PostgresCapabilityOperationExecutorContext,
    'pool' | 'queryGateway'
  >;
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly context: RegisteredCapabilityOperationExecutionRequest['context'];
  readonly view: RequestRuntimeView;
  readonly binding: UnusedTimeBinding;
  readonly company: string;
  readonly recordId: string;
  /** The press: the record's charges are locked, as Generate locks them, then
   * the record, then these invoices, the order of a credit for goods. */
  readonly lock?: readonly string[];
}

export async function planUnusedTime(
  request: UnusedTimeRequest,
): Promise<UnusedTimePlan> {
  const { ctx, client, storage, context, view, binding, company, recordId } =
    request;
  const { credit, generation } = binding;
  if (generation.target.kind === 'correctedTime')
    return planCorrectedTime(request);
  const { invoice } = credit.credits;
  const source = generation.sourceEntityId;
  const plans = billingPlansIn(view.projections.surface.payload);
  const quoted = plans.find(
    (plan) =>
      plan.bindings?.drafts?.documentEntityId === invoice.entityId &&
      mayGiveTimeBack(plan) &&
      registeredSemanticQueryFromPinnedView(view, plan.bindings.quoteQueryId)
        ?.sourceEntityId === source,
  )?.bindings;
  if (!quoted?.drafts) throw new Error('credit for time: no price rule');
  const { group, entity } = chargeGroup(
    plans,
    storage,
    quoted.drafts.generateOperationId,
    quoted.quoteQueryId,
    source,
  );
  const planIds = group.map(({ plan }) => plan.id);
  if (request.lock)
    for (const planId of planIds)
      await client.query('SELECT platform.billing_coverage_lock($1,$2,$3,$4)', [
        company,
        source,
        recordId,
        planId,
      ]);
  const r = creditReading(client, storage, binding, context, company);
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const state = (
    catalog.find(
      (op) =>
        op.effect.kind === 'transitionStateEffect' &&
        op.effect.entity.targetId === source,
    )?.effect as { stateFieldId?: string } | undefined
  )?.stateFieldId;
  const head = await withModuleRuntimeRole(client, async () => {
    if (request.lock) {
      await lockRow(r, source, recordId);
      for (const id of [...request.lock].sort())
        await lockRow(r, invoice.entityId, id);
    }
    return (
      await r.rows(
        source,
        { ...r.nameOf(source), ...(state && { state }) },
        () => 'record_id = $4::uuid AND archived_at IS NULL',
        [recordId],
      )
    )[0];
  });
  const nothing: UnusedTimePlan = {
    revision: head ? Number(head.revision) : null,
    state: head?.state ?? null,
    recordName: head?.name ?? generation.label,
    anythingBack: false,
    unstated: false,
    drafts: [],
    owed: [],
    invoices: [],
    notes: [],
    fence: NO_FENCE,
    counts: new Map(),
    due: new Map(),
    currency: undefined,
    given: 0n,
    typed: new Map(),
    unread: false,
    withdrawn: [],
  };
  if (!head) return nothing;
  const about = [invoice.entityId, invoice.lines.entityId];
  const refusedBecause = (text: string): UnusedTimePlan => ({
    ...nothing,
    anythingBack: true,
    unstated: true,
    notes: [said(about, text)],
  });
  const charges = async (ids: readonly string[]) =>
    (
      await client.query<CoverageRow & { plan: string; state: StoredCoverage }>(
        'SELECT * FROM platform.billing_charges_page($1,$2,$3,$4)',
        [company, source, [recordId], ids],
      )
    ).rows;
  const held = new Map((await charges(planIds)).map((row) => [row.plan, row]));
  const others = unknownCoveragePlans(
    held.get(planIds[0]!)?.state.livePlans ?? [],
    new Set(planIds),
  );
  const allCharges = [
    ...held.values(),
    ...(others.length ? await charges(others) : []),
  ].flatMap((row) => storedCharges(row.state, row.plan));
  if (!allCharges.some((line) => !line.released)) return nothing;
  const reads: ChargeReviewReads = {
    pool: ctx.pool,
    queryGateway: ctx.queryGateway,
    view,
    storage,
    issued: receivableIssue(view, invoice.entityId),
    entity,
    company,
    recordId,
    expectedRevision: Number(head.revision),
    tenantScope: {
      tenantId: context.tenantId,
      environmentId: context.environmentId,
    },
    days: false,
    precondition: undefined,
    // Each note says what it takes to read it (`about`), and is judged by that.
    invoicesSeen: true,
    // What was billed ahead is owed back in whatever stage the record is.
    anyStage: true,
    onClient: (run) => run(client),
  };
  const reviews: Awaited<ReturnType<typeof reviewChargeBinding>>[] = [];
  try {
    await refuseChargedBefore(
      reads,
      allCharges,
      group.map(({ plan }) => plan),
    );
    await readsOnHeldConnection(ctx.pool, context, client, async () => {
      for (const one of quoteBindings(view, group, recordId, company))
        if (mayGiveTimeBack(one.plan)) {
          const row = held.get(one.plan.id)!;
          reviews.push(await reviewChargeBinding(reads, one, row, row.state));
        }
    });
  } catch (error) {
    const why = bindingRefusal(error);
    if (why !== null)
      return {
        ...refusedBecause(
          `Nothing can be credited: ${why.replace(/\.$/u, '')}.`,
        ),
        unread: error instanceof SemanticQueryPolicyDeniedError,
      };
    if (error instanceof Error && 'sentence' in error && error.sentence)
      return refusedBecause(
        String(error.sentence).replace(/^Nothing was drafted\. /u, ''),
      );
    throw error;
  }
  const unused = reviews.flatMap((review) =>
    review.unused ? [{ review, ...review.unused }] : [],
  );
  // MONEY-ASKS-1: what was too much on invoices that were let go.
  const waived = reviews.flatMap((review) => review.waivedLess);
  const freed: UnusedTimePlan['notes'] = waived.length
    ? [
        said(
          about,
          `What was billed ahead and not used was ${nothingToCredit(waived)}.`,
        ),
      ]
    : [];
  if (!unused.length && freed.length)
    return { ...nothing, anythingBack: true, notes: freed };
  if (!unused.length) {
    // An invoice nobody issued yet is made anew, and nothing is given back.
    const sum = (lines: readonly { readonly cents: string }[]) =>
      lines.reduce((total, line) => total + BigInt(line.cents), 0n);
    const [was, now] = reviews.reduce(
      ([before, after], { set, storedLines, reviewed }) =>
        set.status === 'draft' && timeEnded(reviewed.evidence)
          ? [
              before +
                sum(storedLines.filter((l) => set.withdraw.includes(l.lineId))),
              after + sum(set.lines),
            ]
          : [before, after],
      [0n, 0n],
    );
    return was > now
      ? refusedBecause(
          `The invoice for this time is still a draft, so nothing is credited. “Generate charges” makes it ${reviews[0]!.plan.currency} ${centsText(now)} instead of ${centsText(was)}.`,
        )
      : nothing;
  }
  if (unused.some((one) => !one.ended))
    return refusedBecause(
      'The time has not ended yet. What was billed ahead can be credited once it has.',
    );
  if (unused.some((one) => !one.sameQuantity))
    return refusedBecause(
      'This record has another quantity now than the one that was billed, and nothing says since when. Credit it by hand.',
    );
  const credits = unused.flatMap((one) => one.credits);
  const own = await unusedTimeCreditLines(client, company, source, recordId);
  // HIRE-CORRECT-1: what was billed for an earlier booking of this record,
  // whose hand-over was taken back, is that booking's.
  const earlier = new Set(reviews.flatMap((one) => [...one.earlier]));
  const stored = allCharges.filter(
    (line) => line.issued && !line.released && !earlier.has(line.lineId),
  );
  return withModuleRuntimeRole(client, async () => {
    const standing = await lineCredits(
      r,
      stored.map((line) => line.lineId),
    );
    const onDraft = standing.filter((one) => one.draft);
    const live = new Set(standing.map((one) => one.lineId));
    const invoices = await r.rows(
      invoice.entityId,
      {
        number: binding.items.get(invoice.entityId)!.numberFieldId,
        state: invoice.stateFieldId,
        day: invoice.documentDateFieldId,
        party: invoice.counterpartyRelationId,
        currency: invoice.currencyFieldId,
      },
      () => 'record_id = ANY($4::uuid[]) AND archived_at IS NULL',
      [[...new Set(credits.map((one) => one.documentId))]],
      'ORDER BY 1',
    );
    const customer = reviews[0]!.customerId;
    const drafts: CreditDraft[] = invoices.flatMap((row) =>
      invoice.live.includes(row.state ?? '') && row.party === customer
        ? [
            {
              invoiceId: row.id!,
              number: row.number ?? '',
              partyId: row.party,
              currency: row.currency ?? '',
              invoiceDay: row.day ?? '',
              lines: credits
                .filter((one) => one.documentId === row.id)
                .map((one) => ({
                  invoiceLineId: one.lineId,
                  quantity: null,
                  cents: one.cents,
                  words: 'Billed ahead and not used',
                })),
            },
          ]
        : [],
    );
    const notes: PressSentence[] = [...freed];
    const given = unused.reduce((sum, one) => sum + one.given, 0n);
    const beyond = unused.reduce((sum, one) => sum + one.beyond, 0n);
    const currency = reviews[0]!.plan.currency;
    if (given > 0n)
      notes.push(
        said(
          [...about, credit.entityId, credit.lines.entityId],
          `${currency} ${centsText(given)} was credited on these invoice lines by hand already and is taken off.${beyond > 0n ? ` ${currency} ${centsText(beyond)} of it is more than its own line was billed too much, so that counts for the other lines of this time.` : ''} Generate charges never bills it again: if the time turns out longer, or the credit was for something else, settle that by hand.`,
        ),
      );
    const used = await usedOnInvoices(
      r,
      drafts.map((draft) => draft.invoiceId),
    );
    // A note on one invoice says nothing of another one of the record.
    const typed = new Map(
      drafts.flatMap(({ invoiceId, number }) => {
        const on = used.filter((one) => one.invoiceId === invoiceId);
        return on.length
          ? [
              [
                invoiceId,
                said(
                  [...about, ...new Set(on.map((one) => one.entityId))],
                  `${on.map((one) => `${one.number} (${currency} ${centsText(one.cents)})`).join(' and ')} ${on.length === 1 ? 'is a credit note' : 'are credit notes'} used on invoice ${number} already, and ${on.length === 1 ? 'it names' : 'they name'} no line. If that was for this time, only the rest is due; if it was for something else, all of it is. Credit it by hand on the invoice’s lines, so nothing is given back twice.`,
                ),
              ] as const,
            ]
          : [];
      }),
    );
    notes.push(...typed.values());
    const free = drafts.filter((draft) => !typed.has(draft.invoiceId));
    if (onDraft.length)
      notes.push(
        said(
          [credit.entityId, ...about],
          `The open draft credit ${await draftNames(r, onDraft)} takes these invoice lines back already. Issue it or remove it first, then press again.`,
        ),
      );
    else if (free.length && !request.lock)
      notes.push(...(await typedCredits(r, free)));
    const sources = [
      ...new Map(
        unused.flatMap(({ review }) =>
          [
            review.reviewed.source,
            ...(review.reviewed.source.parent
              ? [review.reviewed.source.parent]
              : []),
          ].map(
            (one) =>
              [
                one.recordId,
                {
                  entityId: one.entityId,
                  recordId: one.recordId,
                  revision: one.revision,
                },
              ] as const,
          ),
        ),
      ).values(),
    ];
    return {
      ...nothing,
      anythingBack: credits.length > 0 || given > 0n,
      unstated: onDraft.length > 0 || used.length > 0,
      drafts: onDraft.length ? [] : free,
      invoices: drafts.map((draft) => ({
        recordId: draft.invoiceId,
        lineId: draft.lines[0]!.invoiceLineId,
      })),
      notes,
      fence: {
        sources,
        useFences: [
          ...new Map(
            unused.flatMap(({ review }) =>
              review.reviewed.use
                ? [[review.reviewed.use.binding, review.reviewed.use] as const]
                : [],
            ),
          ).values(),
        ],
      },
      counts: new Map(
        credits.map((one) => [
          one.lineId,
          // One after the last issued one that stands. A live draft keeps its
          // number, so the database refuses a second one beside it.
          Math.max(
            -1,
            ...own
              .filter((c) => c.issued && c.invoiceLineId === one.lineId)
              .map((c) => c.count),
          ) + 1,
        ]),
      ),
      due: new Map(credits.map((one) => [one.lineId, one.cents])),
      currency,
      given,
      typed,
      withdrawn: own.flatMap((line) =>
        !line.issued && !live.has(line.creditLineId) ? [line.creditLineId] : [],
      ),
    };
  });
}

/** Credit notes with typed lines that were used on these invoices: they name
 * no line, so nobody can say whether they gave this time back already. */
export async function usedOnInvoices(
  r: ReturnType<typeof creditReading>,
  invoiceIds: readonly string[],
) {
  const found: {
    readonly invoiceId: string;
    readonly entityId: string;
    readonly number: string;
    readonly cents: bigint;
  }[] = [];
  const invoiceType = r.binding.credit.credits.invoice.entityId;
  for (const { application, source, target } of r.binding.uses) {
    if (
      target.entityId !== invoiceType ||
      source.credits ||
      !countsAsCredit(source)
    )
      continue;
    const uses = await r.rows(
      application.entityId,
      {
        credit: application.sourceRelationId,
        invoice: application.targetRelationId,
        amount: application.amountFieldId,
      },
      (at) =>
        `${at(application.targetRelationId)} = ANY($4::uuid[]) AND archived_at IS NULL`,
      [invoiceIds],
    );
    const notes = await r.rows(
      source.entityId,
      { number: source.numberFieldId },
      () => 'record_id = ANY($4::uuid[])',
      [uses.map((use) => use.credit)],
      'ORDER BY 1',
    );
    for (const note of notes)
      for (const invoiceId of invoiceIds) {
        const here = uses.filter(
          (use) => use.credit === note.id && use.invoice === invoiceId,
        );
        if (here.length)
          found.push({
            invoiceId,
            entityId: source.entityId,
            number: note.number ?? 'A credit note',
            cents: here.reduce(
              (sum, use) => sum + amountCents(use.amount ?? null),
              0n,
            ),
          });
      }
  }
  return found;
}

/** The supplied rows of a press's drafts, read back from the lines it made. */
export async function unusedTimeRows(
  request: Omit<UnusedTimeRequest, 'lock'>,
  plan: UnusedTimePlan,
  drafts: readonly { readonly recordId: string; readonly draft: CreditDraft }[],
  earnedThrough: string,
) {
  const { client, storage, binding, context, company, recordId } = request;
  const { credit, generation } = binding;
  const r = creditReading(client, storage, binding, context, company);
  const lines = await withModuleRuntimeRole(client, () =>
    r.rows(
      credit.lines.entityId,
      {
        header: credit.lines.relationId,
        invoice_line: credit.credits.lineRelationId,
      },
      (at) => `${at(credit.lines.relationId)} = ANY($4::uuid[])`,
      [drafts.map((one) => one.recordId)],
    ),
  );
  return lines.flatMap((line) => {
    const { draft } = drafts.find((one) => one.recordId === line.header)!;
    // TIME-PRICE-1: money that follows the other lines is no time given back.
    if (
      draft.lines.some(
        (one) => one.worked && one.invoiceLineId === line.invoice_line,
      )
    )
      return [];
    return {
      legalEntityId: company,
      itemId: line.header!,
      lineId: line.id!,
      lineRevision: Number(line.revision),
      earnedThrough,
      counterpartyId: draft.partyId,
      currency: draft.currency,
      supplyKey: (generation.target.kind === 'correctedTime'
        ? timeBackKey
        : unusedTimeKey)(
        generation.sourceEntityId,
        recordId,
        line.invoice_line!,
        plan.counts.get(line.invoice_line!) ?? 0,
      ),
      sources: plan.sourcesOf?.get(line.invoice_line!) ?? plan.fence.sources,
      useFences: plan.fence.useFences,
      // One live credit per key: the database refuses a second beside it.
      consumeOnce: true,
    };
  });
}

/** One credit note, at its review and at its Issue. */
type UnusedTimeIssue = Omit<UnusedTimeRequest, 'recordId' | 'lock'> & {
  readonly creditId: string;
};
/** The live lines this button wrote on one credit note, and of which record. */
async function buttonLines({
  client,
  storage,
  context,
  binding,
  company,
  creditId,
}: Omit<UnusedTimeIssue, 'ctx' | 'view'>) {
  const { credit, generation } = binding;
  const r = creditReading(client, storage, binding, context, company);
  const [[header], lines] = await withModuleRuntimeRole(
    client,
    async () =>
      [
        await r.rows(
          credit.entityId,
          { invoice: credit.credits.invoiceRelationId },
          () => 'record_id = $4::uuid',
          [creditId],
        ),
        await r.rows(
          credit.lines.entityId,
          {
            invoice_line: credit.credits.lineRelationId,
            amount: credit.lines.amountFieldId,
          },
          (at) =>
            `${at(credit.lines.relationId)} = $4::uuid AND archived_at IS NULL`,
          [creditId],
        ),
      ] as const,
  );
  if (!header?.invoice) return [];
  const { invoice } = header;
  if (!lines.length) return [];
  const { rows } = await client.query<{ line: string; record: string }>(
    `SELECT s.line_id::text AS line, x->>'recordId' AS record
       FROM platform.open_item_supplied_state($1::uuid[]) s
      CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
      WHERE s.supplier = $2 AND NOT s.released AND x->>'entityId' = $3
        AND (x ? 'entries') = $4`,
    [
      lines.map((line) => line.id),
      DOCGEN_CAPABILITY,
      generation.sourceEntityId,
      generation.target.kind === 'correctedTime',
    ],
  );
  const recordOf = new Map(rows.map((row) => [row.line, row.record]));
  return lines.flatMap((line) => {
    const recordId = recordOf.get(line.id!);
    return recordId && line.invoice_line
      ? [
          {
            recordId,
            invoiceId: invoice,
            invoiceLineId: line.invoice_line,
            cents: amountCents(line.amount ?? null),
          },
        ]
      : [];
  });
}

/** Before an Issue locks the credit and its invoice: the record, as a press
 * and a credit for goods take it first. Shared, as every Issue holds the
 * records its lines came from: two of them never wait for each other. */
export async function lockUnusedTimeRecord(
  request: Omit<UnusedTimeIssue, 'ctx' | 'view'>,
): Promise<void> {
  const { client, storage, context, binding, company } = request;
  const records = new Set(
    (await buttonLines(request)).map((line) => line.recordId),
  );
  const r = creditReading(client, storage, binding, context, company);
  await withModuleRuntimeRole(client, async () => {
    for (const id of [...records].sort())
      await lockRow(r, binding.generation.sourceEntityId, id, 'SHARE');
  });
}

/** The record types a refusal of such an Issue may tell about. */
export const unusedTimeTells = ({
  credit,
  items,
}: UnusedTimeBinding): readonly string[] => [
  credit.entityId,
  credit.lines.entityId,
  credit.credits.invoice.entityId,
  credit.credits.invoice.lines.entityId,
  ...[...items.values()].filter(countsAsCredit).map((item) => item.entityId),
];

/**
 * Whether a draft of this button may still be issued, in words when not. Its
 * lines are held to the record's dates; a credit by hand changes none of them,
 * so what is due now is worked out again under the lock of the invoice, which
 * every other credit of it takes too. `told` is what the person may read:
 * nothing else is named.
 */
export async function unusedTimeProblem(
  request: UnusedTimeIssue & { readonly told: ReadonlySet<string> },
): Promise<string | null> {
  const lines = await buttonLines(request);
  const [first] = lines;
  if (!first) return null;
  const now = await planUnusedTime({ ...request, recordId: first.recordId });
  const words = (sentence: PressSentence) =>
    sayFor([sentence], request.told)[0]!.text;
  // Asked of the invoice this credit names, never of another one.
  const typed = now.typed.get(first.invoiceId);
  if (typed)
    return `This draft cannot be issued. ${words(typed)} Remove this draft and credit by hand what is still due.`;
  if (now.unread)
    return 'What is still due for this time could not be worked out for you, because you may not read what the record costs by its price rule. The draft may be right: ask someone who may read those charges to issue it.';
  if (now.unstated && !now.due.size && now.notes[0])
    return `This draft cannot be issued now. ${words(now.notes[0])}`;
  const due = lines.map((line) => now.due.get(line.invoiceLineId) ?? 0n);
  if (lines.every((line, k) => line.cents <= due[k]!)) return null;
  const sum = (all: readonly bigint[]) =>
    `${now.currency ?? ''} ${centsText(all.reduce((total, one) => total + one, 0n))}`.trim();
  const corrected = request.binding.generation.target.kind === 'correctedTime';
  const again = `Remove this draft and press “${request.binding.generation.label}” again.`;
  return words({
    text: [
      `This draft gives back ${sum(lines.map((line) => line.cents))} for ${corrected ? 'corrected time' : 'time not used'}.`,
      now.given > 0n
        ? `${sum([now.given])} was credited on these invoice lines by hand by now, so`
        : 'By now',
      due.some((cents) => cents > 0n)
        ? `at most ${sum(due)} is still due.`
        : 'nothing is due any more.',
      again,
    ].join(' '),
    plain: `This draft gives back more than is still due for this time. ${again}`,
    about: unusedTimeTells(request.binding).slice(0, 4),
  });
}
