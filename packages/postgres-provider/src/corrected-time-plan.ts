/**
 * CLOCK-FIX-1: what a credit note for clocked time that was corrected after it
 * was invoiced would say, for the page, the review and the press (again under
 * its locks), and whether such a draft may still be issued. One line per
 * invoice line. The issued invoice never changes.
 */
import type { PoolClient } from 'pg';

import {
  DOCGEN_CAPABILITY,
  documentGenerationSchemas,
} from '../../canonical-model/src/document-generation.js';
import { nothingToCredit } from '../../canonical-model/src/let-go.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import {
  daysWords,
  durationWords,
  timeSupplyKeyPrefix,
} from '../../canonical-model/src/time-billing.js';
import { TIME_ENTRIES_READ_BINDING } from '../../canonical-model/src/time-clock.js';
import {
  timeBackKey,
  timeCents,
  settleTime,
  stands,
  type BilledTimeTerms,
} from '../../canonical-model/src/time-corrected.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { PressSentence } from '../../runtime/src/press-notes.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { letGoLines } from './let-go.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  centsText,
  creditReading,
  draftNames,
  lineCredits,
  lockRow,
  typedCredits,
  type CreditDraft,
} from './return-credit-plan.js';
import {
  NO_FENCE,
  said,
  usedOnInvoices,
  type CreditedTime,
  type UnusedTimePlan,
  type UnusedTimeRequest,
} from './unused-time-plan.js';

export interface ClockedNow {
  readonly entryId: string;
  readonly revision: number;
  readonly seconds: number | null;
  readonly workDay: string;
}
export interface BilledEntryKept {
  readonly revision: number;
  readonly seconds: number;
  readonly day: string;
}
export interface TimeSource extends BilledTimeTerms {
  readonly entityId?: string;
  readonly recordId?: string;
  readonly entries?: Readonly<Record<string, BilledEntryKept>>;
}

/** The Time list's query and block of one record type, from the release. */
export function clockedTimeOf(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
) {
  const blockId = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )
    .flatMap((o) =>
      o.lifecycle === 'active' && 'timeClock' in o && o.timeClock
        ? [o.timeClock]
        : [],
    )
    .find((clock) => clock.entityId === entityId)?.blockId;
  const query = (
    view.projections.query.payload as {
      readonly queries?: readonly {
        readonly queryId: string;
        readonly permissionId?: string;
        readonly sourceEntityId?: string;
        readonly readModel?: { readonly binding?: string };
      }[];
    }
  ).queries?.find(
    (q) =>
      q.sourceEntityId === entityId &&
      q.readModel?.binding === TIME_ENTRIES_READ_BINDING,
  );
  return blockId && query?.permissionId
    ? { blockId, queryId: query.queryId, permissionId: query.permissionId }
    : null;
}

/** What each entry an issued line billed is now, in the order it was billed:
 * a removed one is no time at all. */
export const nowOf = (
  entries: Readonly<Record<string, BilledEntryKept>>,
  current: ReadonlyMap<string, ClockedNow>,
) =>
  Object.entries(entries).map(([entryId, billed]) => ({
    entryId,
    billed,
    now: current.get(entryId),
    seconds: current.get(entryId)?.seconds ?? 0,
  }));

/** One supplied line of a record's time, as the open-item core keeps it. */
export interface TimeLineRow {
  readonly line_id: string;
  readonly item_id: string;
  readonly supply_key: string;
  readonly counterparty_id: string;
  readonly currency: string;
  readonly sources: readonly TimeSource[];
}

/** The live lines that billed the same time: the one that billed it first, or
 * those that billed what a correction added to it, oldest first. The line that
 * billed it first names them also once its invoice was voided. */
export interface TimeChain {
  readonly baseId: string;
  /** None on lines billed before their terms were kept. */
  readonly terms: BilledTimeTerms | null;
  readonly entries: Readonly<Record<string, BilledEntryKept>>;
  readonly lines: readonly {
    readonly lineId: string;
    readonly itemId: string;
    readonly cents: bigint;
    readonly entries: Readonly<Record<string, BilledEntryKept>>;
  }[];
  readonly partyId: string;
  readonly currency: string;
  /** The number of the next line that bills a difference: after the highest
   * live one, never the count of them, so a voided one's is not taken twice. */
  readonly next: number;
}

/** From the issued, unreleased lines of one record's time. */
export function timeChains(rows: readonly TimeLineRow[]): TimeChain[] {
  const chains = new Map<string, (TimeLineRow & { number: number })[]>();
  for (const row of rows) {
    const [source] = row.sources;
    const number =
      source?.corrects === undefined
        ? -1
        : Number((JSON.parse(row.supply_key) as unknown[]).at(-1));
    const baseId = source?.corrects ?? row.line_id;
    chains.set(baseId, [...(chains.get(baseId) ?? []), { ...row, number }]);
  }
  return [...chains].map(([baseId, unordered]) => {
    const of = unordered.toSorted((a, b) => a.number - b.number);
    const { rate, rounding, cents } = of[0]!.sources[0] ?? {};
    return {
      baseId,
      terms:
        rate === undefined || rounding === undefined || cents === undefined
          ? null
          : { rate, rounding },
      entries: Object.assign(
        {},
        ...of.map((row) => row.sources[0]?.entries ?? {}),
      ) as Record<string, BilledEntryKept>,
      lines: of.map((row) => ({
        lineId: row.line_id,
        itemId: row.item_id,
        cents: BigInt(row.sources[0]?.cents ?? '0'),
        entries: row.sources[0]?.entries ?? {},
      })),
      partyId: of[0]!.counterparty_id,
      currency: of[0]!.currency,
      next: of.at(-1)!.number + 1,
    };
  });
}

/** What stood for a chain's time, credits of the button taken off. */
export const chainStands = (
  chain: TimeChain,
  backs: Awaited<ReturnType<typeof timeBackLines>>,
) =>
  stands(
    chain.lines.map((line) => ({
      cents: line.cents,
      back: backOf(backs, line.lineId),
    })),
  );
/** What the button's issued credits gave back of one line. */
export const backOf = (
  backs: Awaited<ReturnType<typeof timeBackLines>>,
  lineId: string,
) =>
  backs.reduce(
    (sum, one) =>
      one.issued && one.invoiceLineId === lineId ? sum + one.cents : sum,
    0n,
  );

/** The issued, unreleased lines of one record's clocked time. */
export const standingTimeLines = async (
  client: PoolClient,
  company: string,
  entityId: string,
  blockId: string,
  recordId: string,
) =>
  (
    await client.query<TimeLineRow>(
      `SELECT line_id::text, item_id::text, supply_key, counterparty_id::text, currency, sources
         FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)
        WHERE issued AND NOT released`,
      [
        DOCGEN_CAPABILITY,
        company,
        timeSupplyKeyPrefix(entityId, blockId, recordId),
      ],
    )
  ).rows;

/** The credits the button for corrected time made for one record. */
export async function timeBackLines(
  client: PoolClient,
  company: string,
  entityId: string,
  recordId: string,
) {
  const { rows } = await client.query<{
    credit_line: string;
    invoice_line: string;
    count: number;
    issued: boolean;
    cents: string | null;
  }>(
    `SELECT s.line_id::text AS credit_line, s.supply_key::jsonb->>3 AS invoice_line,
            (s.supply_key::jsonb->>4)::int AS count, s.issued, s.sources#>>'{0,cents}' AS cents
       FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s WHERE NOT s.released`,
    [
      DOCGEN_CAPABILITY,
      company,
      `${timeBackKey(entityId, recordId).slice(0, -1)},`,
    ],
  );
  return rows.map((row) => ({
    creditLineId: row.credit_line,
    invoiceLineId: row.invoice_line,
    count: row.count,
    issued: row.issued,
    cents: BigInt(row.cents ?? '0'),
  }));
}

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();
/** The label of the button that gives corrected time of a record type back. */
export function timeBackButton(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  invoiceTypeOf: (creditEntityId: string) => string | undefined,
  invoiceEntityId: string,
): string | undefined {
  const { documentGenerations } = view.projections.surface.payload as {
    readonly documentGenerations?: unknown;
  };
  if (!documentGenerations) return undefined;
  return GenerationsSchema.parse(documentGenerations).find(
    (g) =>
      g.sourceEntityId === entityId &&
      g.target.kind === 'correctedTime' &&
      invoiceTypeOf(g.target.documentEntityId) === invoiceEntityId,
  )?.label;
}

export async function planCorrectedTime(
  request: UnusedTimeRequest,
): Promise<UnusedTimePlan> {
  const { client, storage, context, view, binding, company, recordId } =
    request;
  const { credit, generation } = binding;
  const { invoice } = credit.credits;
  const source = generation.sourceEntityId;
  const time = clockedTimeOf(view, source);
  if (!time) throw new Error('credit for corrected time: no time entries');
  const r = creditReading(client, storage, binding, context, company);
  const state = (
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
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
  const chains = timeChains(
    await standingTimeLines(client, company, source, time.blockId, recordId),
  ).filter((chain) => chain.terms !== null);
  if (!chains.length) return nothing;
  const current = await client
    .query<{ entries: readonly ClockedNow[] }>(
      'SELECT platform.time_entries_for_record($1,$2,$3,$4,$5) AS entries',
      [view.release.releaseId, time.permissionId, source, recordId, company],
    )
    .then(
      (read) => new Map(read.rows[0]!.entries.map((one) => [one.entryId, one])),
      (error: unknown) => {
        if (error instanceof Error && error.message === 'timeClock.readRefused')
          return null;
        throw error;
      },
    );
  if (!current)
    return {
      ...nothing,
      anythingBack: true,
      unstated: true,
      unread: true,
      notes: [
        said(
          [source, time.queryId],
          'You may not see the time on this record, so nothing was worked out.',
        ),
      ],
    };
  const own = await timeBackLines(client, company, source, recordId);
  const letGo = await letGoLines(
    client,
    chains.flatMap((chain) => chain.lines.map((line) => line.lineId)),
  );
  return withModuleRuntimeRole(client, async () => {
    const standing = await lineCredits(
      r,
      chains.flatMap((chain) => chain.lines.map((line) => line.lineId)),
    );
    const mine = new Set(own.map((one) => one.creditLineId));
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
      [
        [
          ...new Set(
            chains.flatMap((chain) => chain.lines.map((one) => one.itemId)),
          ),
        ],
      ],
      'ORDER BY 1',
    );
    const onType = new Set(
      invoices.flatMap((row) =>
        invoice.live.includes(row.state ?? '') && row.party ? [row.id!] : [],
      ),
    );
    /** Billed on another type of invoice, which this button cannot credit. */
    let elsewhere = 0n;
    /** MONEY-ASKS-1: on a voided invoice, and not to be billed again. */
    const freed: string[] = [];
    const found = chains.flatMap((chain) => {
      const now = nowOf(chain.entries, current);
      const owed = timeCents(
        now.map((one) => one.seconds),
        chain.terms!,
      );
      if (owed === undefined) return [];
      const settled = settleTime(
        owed,
        chain.lines.map((line) => ({
          lineId: line.lineId,
          cents: line.cents,
          back: backOf(own, line.lineId),
          other: standing.reduce(
            (sum, one) =>
              one.invoiceLineId === line.lineId &&
              !one.draft &&
              !mine.has(one.lineId)
                ? sum + one.cents
                : sum,
            0n,
          ),
        })),
      );
      return settled.before > 0n
        ? [
            {
              chain,
              now,
              given: settled.before - settled.toBack,
              takes: settled.takes.flatMap(({ lineId, cents }) => {
                const line = chain.lines.find((one) => one.lineId === lineId)!;
                if (letGo.has(lineId)) {
                  freed.push(lineId);
                  return [];
                }
                if (onType.has(line.itemId))
                  return [{ line, toBack: cents, chain, now }];
                elsewhere += cents;
                return [];
              }),
            },
          ]
        : [];
    });
    if (!found.length) return nothing;
    const due = found.flatMap((one) => one.takes);
    const words = ({ chain, now }: (typeof due)[number]) => {
      // As the newest of these lines billed it.
      const last = chain.lines.at(-1)!.entries;
      const of = now.filter((one) => one.entryId in last);
      const days = of.map(({ billed }) => billed.day);
      const seconds = (of: readonly number[]) =>
        durationWords(of.reduce((total, s) => total + s, 0));
      return `Corrected time of ${daysWords(days)}: ${seconds(of.map(({ entryId }) => last[entryId]!.seconds))} was invoiced, it is ${seconds(of.map((x) => x.seconds))}`;
    };
    const drafts: CreditDraft[] = invoices.flatMap((row) => {
      const of = due.filter((one) => one.line.itemId === row.id);
      return of.length && row.party
        ? [
            {
              invoiceId: row.id!,
              number: row.number ?? '',
              partyId: row.party,
              currency: row.currency ?? '',
              invoiceDay: row.day ?? '',
              lines: of.map((one) => ({
                invoiceLineId: one.line.lineId,
                quantity: null,
                cents: one.toBack,
                words: words(one),
              })),
            },
          ]
        : [];
    });
    const currency = drafts[0]?.currency ?? invoices[0]?.currency ?? undefined;
    const given = found.reduce((total, one) => total + one.given, 0n);
    const notes: PressSentence[] = [];
    if (given > 0n)
      notes.push(
        said(
          [...about, credit.entityId, credit.lines.entityId],
          `${currency ?? ''} ${centsText(given)} was credited on these invoice lines by hand already and is taken off.`.trim(),
        ),
      );
    if (freed.length)
      notes.push(
        said(
          about,
          `What was billed too much for time that was corrected since was ${nothingToCredit(freed.map((lineId) => letGo.get(lineId)!))}.`,
        ),
      );
    if (elsewhere > 0n)
      notes.push(
        said(
          about,
          `${currency ?? ''} ${centsText(elsewhere)} was billed on another type of invoice and is not credited here. Credit it by hand there.`.trim(),
        ),
      );
    const used = await usedOnInvoices(
      r,
      drafts.map((draft) => draft.invoiceId),
    );
    const typed = new Map(
      drafts.flatMap(({ invoiceId, number }) => {
        const on = used.filter((one) => one.invoiceId === invoiceId);
        return on.length
          ? [
              [
                invoiceId,
                said(
                  [...about, ...new Set(on.map((one) => one.entityId))],
                  `${on.map((one) => `${one.number} (${currency ?? ''} ${centsText(one.cents)})`).join(' and ')} ${on.length === 1 ? 'is a credit note' : 'are credit notes'} used on invoice ${number} already, and ${on.length === 1 ? 'it names' : 'they name'} no line. Nobody can tell whether that was for this time, so credit what is still due by hand on the invoice’s lines.`,
                ),
              ] as const,
            ]
          : [];
      }),
    );
    notes.push(...typed.values());
    const free = drafts.filter((draft) => !typed.has(draft.invoiceId));
    const dueLines = new Set(due.map((one) => one.line.lineId));
    const onDraft = standing.filter(
      (one) => one.draft && dueLines.has(one.invoiceLineId),
    );
    if (onDraft.length)
      notes.push(
        said(
          [credit.entityId, ...about],
          `The open draft credit ${await draftNames(r, onDraft)} takes these invoice lines back already. Issue it or remove it first, then press again.`,
        ),
      );
    else if (free.length && !request.lock)
      notes.push(...(await typedCredits(r, free)));
    return {
      ...nothing,
      anythingBack: true,
      unstated: onDraft.length > 0 || used.length > 0,
      drafts: onDraft.length ? [] : free,
      invoices: drafts.map((draft) => ({
        recordId: draft.invoiceId,
        lineId: draft.lines[0]!.invoiceLineId,
      })),
      notes,
      counts: new Map(
        due.map(({ line }) => [
          line.lineId,
          // One after the last issued one. A live draft keeps its number, so
          // the database refuses a second one beside it.
          Math.max(
            -1,
            ...own
              .filter((one) => one.issued && one.invoiceLineId === line.lineId)
              .map((one) => one.count),
          ) + 1,
        ]),
      ),
      due: new Map(due.map((one) => [one.line.lineId, one.toBack])),
      sourcesOf: new Map(
        due.map(({ line, now, toBack }) => [
          line.lineId,
          [
            {
              entityId: source,
              recordId,
              corrects: line.lineId,
              cents: toBack.toString(),
              // A removed entry stays removed, so only the others can move.
              entries: Object.fromEntries(
                now.flatMap((one) =>
                  one.now
                    ? [
                        [
                          one.entryId,
                          {
                            revision: one.now.revision,
                            seconds: one.seconds,
                            day: one.now.workDay,
                          },
                        ],
                      ]
                    : [],
                ),
              ),
            } satisfies CreditedTime,
          ],
        ]),
      ),
      currency,
      given,
      typed,
      withdrawn: own.flatMap((one) =>
        !one.issued && !live.has(one.creditLineId) ? [one.creditLineId] : [],
      ),
    };
  });
}

/** Which of these supplied lines billed time that is no longer as it was, or a
 * difference to lines that no longer stand as they did. The entries stay
 * locked, so a correction comes before this or after it. */
export async function linesOfMovedTime(
  client: PoolClient,
  view: Pick<RequestRuntimeView, 'projections'>,
  company: string,
  rows: readonly {
    readonly line_id: string;
    readonly sources: readonly object[];
  }[],
): Promise<ReadonlySet<string>> {
  const billed = rows.flatMap((row) => {
    const sources = row.sources as readonly TimeSource[];
    const entries = sources.flatMap((source) =>
      Object.entries(source.entries ?? {}).map(
        ([entryId, { revision }]) => [entryId, String(revision)] as const,
      ),
    );
    return entries.length
      ? [{ lineId: row.line_id, source: sources[0]!, entries }]
      : [];
  });
  if (!billed.length) return new Set();
  const { rows: asked } = await client.query<{ moved: readonly string[] }>(
    'SELECT platform.time_entries_moved($1::jsonb) AS moved',
    [JSON.stringify(Object.fromEntries(billed.flatMap((one) => one.entries)))],
  );
  const moved = new Set(asked[0]!.moved);
  const gone = new Set(
    billed.flatMap(({ lineId, entries }) =>
      entries.some(([entryId]) => moved.has(entryId)) ? [lineId] : [],
    ),
  );
  for (const { lineId, source } of billed) {
    if (source.stands === undefined || gone.has(lineId)) continue;
    const { entityId, recordId } = source;
    const time = entityId ? clockedTimeOf(view, entityId) : undefined;
    const chain =
      time && recordId
        ? timeChains(
            await standingTimeLines(
              client,
              company,
              entityId!,
              time.blockId,
              recordId,
            ),
          ).find((one) => one.baseId === source.corrects)
        : undefined;
    const now =
      chain &&
      chainStands(
        chain,
        await timeBackLines(client, company, entityId!, recordId!),
      );
    if (now?.toString() !== source.stands) gone.add(lineId);
  }
  return gone;
}
