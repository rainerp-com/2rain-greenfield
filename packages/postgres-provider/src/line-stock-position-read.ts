/**
 * LINE-OWED-1: what a record's stock lines ordered, took, got back and are
 * still owed, for the signed-in person. Every fact is read through that
 * person's own list queries, so their grants, company and withheld fields
 * decide; nothing here reads a table. The arithmetic is the Take step's own
 * (`lineStockPosition`). A read that is refused, withheld or incomplete makes
 * the whole table `withheld`: a figure is never guessed and never 0 instead.
 *
 * It decides nothing: Take reads and checks everything again under its lock.
 */
import { suppliedClaims } from './open-item-capability-executor.js';
import {
  lineAccounts,
  type AccountClaim,
  type AccountFacts,
  type AccountSlipLine,
} from '../../canonical-model/src/line-account.js';
import {
  decimalUnits,
  lineStockFigures,
  unitsDecimal,
  type LineStockBinding,
  type LineStockFigure,
  type LineStockFigures,
  type SlipStockFigures,
} from '../../canonical-model/src/line-stock.js';
import {
  comparedAmounts,
  type ComparedAmounts,
  type ByHand,
  type LineCredits,
  handTypedSentences,
  notFromStockSentence,
  lineTotalSentences,
} from '../../canonical-model/src/taken-billing-words.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  billButtonsOf,
  billStop,
  cancelledStagesOf,
  stageFieldOf,
} from '../../runtime/src/bill-stages.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { Pool } from 'pg';
import {
  DOCGEN_CAPABILITY,
  type DocumentGenerationBillTarget,
} from '../../canonical-model/src/document-generation.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { storageOf } from './charge-so-far.js';
import { firstStageOf } from './first-stage.js';
import { letGoLines, stillBilled } from './let-go.js';
import { handTypedBills, issueOf } from './docgen-hand-typed.js';
import {
  amountsOf,
  creditedBillLines,
  creditNumbers,
  stockBillLines,
  suppliedBills,
  suppliedNumbers,
  creditsByQuantity,
  creditTypesOf,
  draftedElsewhere,
  draftReads,
  invoiceTypesOf,
  openCredits,
  unmeasuredOf,
  type ClaimCredit,
} from './docgen-open-drafts.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
  type LineStockMachines,
} from './line-stock-guard.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';

/** More slips or lines than a page can read whole are not summed in part. */
const MAXIMUM_SLIPS = 100;
const MAXIMUM_ROWS = 1000;

const unavailable = (): never => {
  throw new Error('LINE_STOCK_FIGURES_UNAVAILABLE');
};
export const queryOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_list`;
export const getOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':query.')}_get`;
export const fieldOf = (entityId: string, suffix: string) =>
  `${entityId.replace(':entity.', ':field.')}_${suffix}`;

export function cell(row: SemanticRecordDto, fieldId: string): string | null {
  if (row.withheldFieldIds?.includes(fieldId) || !(fieldId in row.values))
    return unavailable();
  const value = row.values[fieldId];
  return value === null || value === undefined ? null : String(value);
}
/** A fact that is only words beside a figure: null when it is not readable. */
export const readable = (
  row: SemanticRecordDto,
  fieldId: string,
): string | null => {
  const value = row.withheldFieldIds?.includes(fieldId)
    ? null
    : row.values[fieldId];
  return typeof value === 'string' && value !== '' ? value : null;
};
const required = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? unavailable() : value;
/** A stored decimal arrives at its column's scale; its value is kept exactly. */
const exact = (value: string | null) =>
  value !== null && value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
const linked = (row: SemanticRecordDto, relationId: string) =>
  row.relationLabels?.[relationId];

/** A few reads at a time: a page never takes every pool connection at once. */
export async function inBatches<T, R>(
  values: readonly T[],
  read: (value: T) => Promise<R>,
): Promise<R[]> {
  const found: R[] = [];
  for (let at = 0; at < values.length; at += 4)
    found.push(...(await Promise.all(values.slice(at, at + 4).map(read))));
  return found;
}

export function lineStockPositionRead(
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
  pool?: Pool,
  /** The served storage; it says which stage a record starts in. */
  storageFor:
    | ((view: RequestRuntimeView) => Promise<StorageTargetPayloadV1>)
    | undefined = pool && ((view) => storageOf(pool, view)),
) {
  return async (
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<readonly LineStockFigures[]> => {
    const catalog = view.projections.operation.payload;
    const bindings = frozenLineStockBindings(catalog).filter(
      ({ binding }) => binding.host.entity === record.entityId,
    );
    return Promise.all(
      bindings.map(async ({ operationId, binding }) => {
        const base = { takeOperationId: operationId, noun: binding.noun };
        try {
          const buttons = takenButtons(view, binding, operationId);
          const { cautions, stock, stage, ...figures } = await figuresOf(
            queries,
            view,
            company,
            record.recordId,
            operationId,
            binding,
            await storageFor?.(view),
          );
          // CANCELLED-ASKS-1: no button bills it here, so none is said to.
          const billing =
            !stage.cancelled ||
            billButtonsOf(view, binding.host.entity).some(
              (button) =>
                buttons.some((b) => b.operationId === button.operationId) &&
                billStop(view, button, stage.id, stage.first) === null,
            );
          // A figure that cannot be read is left out, never shown as 0.
          const billed =
            pool &&
            (await billedQuantities(
              queries,
              pool,
              view,
              company,
              record.recordId,
              operationId,
              binding,
              stock,
              figures.lines.map((line) => line.lineId),
            ).catch(() => null));
          // Only when there is something to bill, as the press itself says it.
          const typed = new Map<string, readonly string[]>();
          if (
            pool &&
            billed &&
            billing &&
            [...billed.values()].some(
              ({ toBill }) => toBill !== null && toBill !== '0',
            )
          )
            for (const button of buttons)
              typed.set(
                button.operationId,
                await typedCautions(
                  queries,
                  pool,
                  view,
                  company,
                  record,
                  button,
                ).catch(() => [
                  'Bills typed by hand could not be checked; look for one that already charges for these goods.',
                ]),
              );
          // RETURN-PART-2: named only where something of a line billed whole
          // is back; a line billed by its slips has BILL-TAKEN-1's own words.
          const back = figures.lines
            .filter(
              (line) =>
                line.putBack !== '0' &&
                billed?.get(line.lineId)?.quantity === undefined,
            )
            .map((line) => line.lineId);
          const onBill =
            pool && back.length
              ? await billedLines(
                  queries,
                  pool,
                  view,
                  company,
                  binding,
                  back,
                ).catch(() => new Map<string, boolean>())
              : new Map<string, boolean>();
          const asOrdered = asOrderedButton(
            view.projections.surface.payload,
            binding,
          );
          return {
            ...base,
            status: 'ready' as const,
            ...figures,
            ...(stage.cancelled && {
              cancelled: { billing: billing && buttons.length > 0 },
            }),
            ...(asOrdered !== undefined && { billsAsOrdered: asOrdered }),
            ...(buttons.length && {
              billing: await inBatches(buttons, async (button) => {
                const compared = comparedAmounts(
                  view.projections.surface.payload,
                  button.label,
                  button.lines,
                );
                return {
                  operationId: button.operationId,
                  unnamedTotal: compared.unnamed,
                  cautions: [
                    ...(compared.unnamed ? [compared.unnamed] : []),
                    ...(await cautions(button, compared.amounts)),
                    ...(typed.get(button.operationId) ?? []),
                  ],
                };
              }),
            }),
            lines: figures.lines.map((line) => ({
              ...line,
              ...(billed && {
                billed: null,
                toBill: null,
                ...billed.get(line.lineId)?.figure,
              }),
              ...(onBill.has(line.lineId) && { onBill: true as const }),
              ...(onBill.get(line.lineId) && { onCredit: true as const }),
            })),
          };
        } catch {
          return { ...base, status: 'withheld' as const };
        }
      }),
    );
  };
}

/** RETURN-PART-2: the label of the released button that bills the lines of this
 * record as they are ordered, when there is one. */
export function asOrderedButton(
  surfaces: unknown,
  binding: LineStockBinding,
): string | undefined {
  return (
    (
      surfaces as {
        documentGenerations?: readonly {
          label: string;
          sourceEntityId: string;
          target: {
            kind: string;
            lines?: { kind?: string; relationId?: string };
          };
        }[];
      }
    ).documentGenerations ?? []
  ).find(
    ({ sourceEntityId, target }) =>
      sourceEntityId === binding.host.entity &&
      target.kind === 'bill' &&
      target.lines?.kind === 'relation' &&
      target.lines.relationId === binding.host.lines,
  )?.label;
}

/** The lines a live bill bills, and whether a live credit note takes back
 * something there, for a person who may read every bill type a
 * button of this record drafts; nobody else is told that a bill exists. */
async function billedLines(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  binding: LineStockBinding,
  lineIds: readonly string[],
): Promise<ReadonlyMap<string, boolean>> {
  const bills = new Set(
    (
      (
        view.projections.surface.payload as {
          documentGenerations?: readonly {
            sourceEntityId: string;
            target: { documentEntityId?: string };
          }[];
        }
      ).documentGenerations ?? []
    ).flatMap(({ sourceEntityId, target }) =>
      sourceEntityId === binding.host.entity && target.documentEntityId
        ? [target.documentEntityId]
        : [],
    ),
  );
  if (!bills.size) return new Map();
  for (const entityId of bills)
    if (
      (await queries.previewEligibility(view, getOf(entityId), company)) !==
      'eligible'
    )
      return new Map();
  // Before the read opens: one request never holds two connections.
  const storage = await storageOf(pool, view);
  const context = trustedContextForRequestRuntimeView(view);
  const earlier = new Set<string>();
  const figures = await withTrustedRequestRead(
    pool,
    context,
    async (client) => {
      const rows = await stockBillLines(
        client,
        company,
        binding.host.lineEntity,
        lineIds,
      );
      if (!rows.length) return new Map<string, boolean>();
      const papers = await withModuleRuntimeRole(client, () =>
        suppliedBills(
          client,
          storage,
          invoiceTypesOf(view.projections.operation.payload, ''),
          company,
          rows.map(({ bill }) => bill),
        ),
      );
      if (rows.some(({ bill }) => !papers.get(bill)))
        return new Map<string, boolean>();
      const credited = await creditedBillLines(
        client,
        storage,
        creditTypesOf(view.projections.operation.payload),
        context,
        company,
        papers,
      );
      // MONEY-ASKS-1: nobody is charged by a bill that was let go.
      const letGo = await letGoLines(
        client,
        rows.map((row) => row.bill),
      );
      const found = new Map<string, boolean>();
      for (const { line, bill } of rows) {
        const paper = papers.get(bill);
        if (paper?.live && !letGo.has(bill)) {
          if (!bills.has(paper.binding.item.entityId))
            earlier.add(paper.binding.item.entityId);
          found.set(line, !!found.get(line) || credited.has(bill));
        }
      }
      return found;
    },
  );
  for (const entityId of earlier)
    if (
      (await queries.previewEligibility(view, getOf(entityId), company)) !==
      'eligible'
    )
      return new Map();
  return figures;
}

/**
 * BILL-TAKEN-1: bills with lines typed by hand that may charge for the same
 * goods. Asked only after `billedQuantities` found that the person may read
 * every bill type of these buttons; an amount adds up the bill's lines, so it
 * is told only to a person who may read those too.
 */
async function typedCautions(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
  button: TakenButton,
): Promise<readonly string[]> {
  const issue = issueOf(
    view.projections.operation.payload,
    button.documentEntityId,
  );
  if (!issue?.item.lines) return unavailable();
  const amounts =
    (await queries.previewEligibility(
      view,
      getOf(issue.item.lines.entityId),
      company,
    )) === 'eligible';
  const storage = await storageOf(pool, view);
  return handTypedSentences(
    'this record',
    await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        handTypedBills(
          client,
          storage,
          issue,
          button,
          record.entityId,
          record.recordId,
          company,
        ),
    ),
    amounts,
  );
}

interface TakenButton {
  readonly operationId: string;
  readonly label: string;
  readonly documentEntityId: string;
  readonly counterpartyRelationId: string;
  readonly currency: DocumentGenerationBillTarget['currency'];
  readonly lines: {
    readonly priceFieldId: string;
    readonly totalFieldId?: string | undefined;
  };
}
/** The released buttons that bill what this Take took. */
function takenButtons(
  view: RequestRuntimeView,
  binding: LineStockBinding,
  takeOperationId: string,
): readonly TakenButton[] {
  return (
    (
      view.projections.surface.payload as {
        documentGenerations?: readonly {
          operationId: string;
          label: string;
          sourceEntityId: string;
          target: {
            documentEntityId?: string;
            counterpartyRelationId?: string;
            currency?: TakenButton['currency'];
            lines?: TakenButton['lines'] & {
              kind?: string;
              takeOperationId?: string;
            };
          };
        }[];
      }
    ).documentGenerations ?? []
  ).flatMap(({ operationId, label, sourceEntityId, target }) =>
    sourceEntityId === binding.host.entity &&
    target.documentEntityId &&
    target.counterpartyRelationId &&
    target.currency &&
    target.lines?.kind === 'taken' &&
    target.lines.takeOperationId === takeOperationId
      ? [
          {
            operationId,
            label,
            documentEntityId: target.documentEntityId,
            counterpartyRelationId: target.counterpartyRelationId,
            currency: target.currency,
            lines: target.lines,
          },
        ]
      : [],
  );
}

/**
 * What bills drafted by a button claim of each line, draft and issued, not
 * void. Only where a released button bills what this Take took (lane
 * BILL-TAKEN-1 declares it and stores the quantities) and only for a person
 * who may read every bill type it bills to; otherwise null and no column.
 */
async function billedQuantities(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  hostId: string,
  takeOperationId: string,
  binding: LineStockBinding,
  /** The lines and slips as this person read them. */
  stock: Pick<AccountFacts, 'lines' | 'slipLines'>,
  lineIds: readonly string[],
): Promise<ReadonlyMap<
  string,
  {
    readonly quantity: string;
    readonly toBill: string | null;
    readonly figure: Partial<LineStockFigure>;
  }
> | null> {
  const targets = takenButtons(view, binding, takeOperationId).map(
    (button) => button.documentEntityId,
  );
  if (!targets.length) return null;
  for (const entityId of new Set(targets))
    if (
      (await queries.previewEligibility(view, getOf(entityId), company)) !==
      'eligible'
    )
      return null;
  // The key every such claim of this record starts with (`billKeyPrefix`).
  const prefix = `${JSON.stringify([
    '$taken',
    binding.host.entity,
    binding.host.lines,
    hostId,
  ]).slice(0, -1)},`;
  // Before the read opens: one request never holds two connections. A credit
  // note is told by number and amount only to a person who may read it.
  const creditTypes = creditTypesOf(view.projections.operation.payload);
  const toldCredits: ReturnType<typeof creditTypesOf>[number][] = [];
  for (const type of creditTypes) {
    const answers: string[] = [];
    for (const entityId of draftReads(type))
      answers.push(
        await queries.previewEligibility(view, getOf(entityId), company),
      );
    if (answers.every((answer) => answer === 'eligible'))
      toldCredits.push(type);
  }
  const storage = await storageOf(pool, view);
  const earlier = new Set<string>();
  const figures = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const read = (
        await client.query<BilledClaim & { readonly revision: string }>(
          `SELECT s.line_id::text AS id, s.item_id::text AS item, s.line_revision::text AS revision, to_jsonb(s)->>'origin_line_id' AS line, s.quantity_line_id::text AS slip,
                  trim_scale((to_jsonb(s)->>'quantity')::numeric - s.credited)::text AS quantity, s.issued,
                  s.quantity::text AS claimed, trim_scale(s.credited)::text AS credited, s.credits, s.amount_minor::text, trim_scale(coalesce(o.quantity_out, 0))::text AS out
             FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
             LEFT JOIN LATERAL north_star_internal.stock_line_out($2, ARRAY[s.quantity_line_id]) o ON true
            WHERE NOT s.released`,
          [DOCGEN_CAPABILITY, company, prefix],
        )
      ).rows;
      // MONEY-ASKS-1: what came back of a bill that was let go is settled.
      const letGo = await letGoLines(
        client,
        read.flatMap((claim) => (claim.issued ? [claim.id] : [])),
      );
      const claims = read.map((claim) =>
        letGo.has(claim.id) && claim.quantity !== null && claim.claimed !== null
          ? {
              ...claim,
              quantity: stillBilled(claim.quantity, claim.out),
              claimed: stillBilled(claim.claimed, claim.out),
            }
          : claim,
      );
      // A live row of the line that claims no quantity bills all of it.
      const whole = await stockBillLines(
        client,
        company,
        binding.host.lineEntity,
        lineIds,
        claims.map((claim) => claim.id),
      );
      // On a removed draft, or as a removed line, the goods are free again:
      // the next press bills them, so they are not shown as billed.
      const drafted = claims.filter((claim) => !claim.issued);
      const at = drafted.length
        ? await draftedElsewhere(
            client,
            storage,
            invoiceTypesOf(view.projections.operation.payload, ''),
            trustedContextForRequestRuntimeView(view),
            drafted.map((claim) => claim.id),
            suppliedClaims(
              view,
              drafted.map(({ id, revision }) => ({
                line_id: id,
                line_revision: revision,
              })),
            ),
          )
        : undefined;
      const issued = claims.filter(({ issued }) => issued);
      const papers = await suppliedNumbers(
        client,
        storage,
        invoiceTypesOf(view.projections.operation.payload, ''),
        { ...trustedContextForRequestRuntimeView(view), company },
        issued,
        undefined,
        new Set(targets),
      );
      if (
        issued.some(({ id }) => !papers.has(id)) ||
        drafted.some(({ id }) => !at?.has(id))
      )
        return null;
      const bills = new Map<string, string>();
      const live = claims
        .filter((claim) => at?.get(claim.id)?.live !== false)
        .map((claim) => {
          const paper = papers.get(claim.id);
          const entityId =
            paper?.entityId ?? at!.get(claim.id)!.binding.item.entityId;
          if (!targets.includes(entityId)) earlier.add(entityId);
          // Distinct invoice types may use the same header ID. Keep the amount
          // grouped by the same paper as its printed number.
          const item = JSON.stringify([entityId, claim.item]);
          if (paper?.number) bills.set(item, paper.number);
          return { ...claim, item };
        });
      return {
        claims: live,
        whole: new Set(whole.map((row) => row.line)),
        numbers: await creditNumbers(
          client,
          storage,
          creditTypes,
          { ...trustedContextForRequestRuntimeView(view), company },
          claims.flatMap((claim) => claim.credits),
          toldCredits,
        ),
        bills,
      };
    },
  );
  if (!figures) return null;
  // If a button moved, its earlier bills still count for someone allowed
  // to read them. Check after the first connection has been returned.
  for (const entityId of earlier)
    if (
      (await queries.previewEligibility(view, getOf(entityId), company)) !==
      'eligible'
    )
      return null;
  const offered = targets.some((document) =>
    creditsByQuantity(view.projections.operation.payload, document),
  );
  return billedFigures({ stock, offered, ...figures }, lineIds);
}

/** One live bill line of a button, as `billedQuantities` reads it. */
export interface BilledClaim extends CreditedClaim {
  /** The bill it is on. */
  readonly item: string;
  readonly line: string | null;
  readonly slip: string | null;
  readonly issued: boolean;
}

/** What the page is told of each line, from the bills as they were read. */
export function billedFigures(
  {
    stock,
    claims,
    whole,
    offered,
    numbers,
    bills,
  }: {
    readonly stock: Pick<AccountFacts, 'lines' | 'slipLines'>;
    readonly claims: readonly BilledClaim[];
    /** Lines that a live bill bills whole. */
    readonly whole: ReadonlySet<string>;
    /** A credit note of these bills can name a quantity. */
    readonly offered: boolean;
    /** The numbers of the credit notes and of the issued bills. */
    readonly numbers: ReadonlyMap<string, string>;
    readonly bills: ReadonlyMap<string, string>;
  },
  lineIds: readonly string[],
): ReadonlyMap<
  string,
  {
    readonly quantity: string;
    readonly toBill: string | null;
    readonly figure: Partial<LineStockFigure>;
  }
> | null {
  // What credit notes took back by quantity is off `quantity` already.
  if (claims.some(({ line, quantity }) => line === null || quantity === null))
    return null;
  // Each bill's slip says for which item it was: what is said of credits is
  // kept apart as the figures are.
  const itemOf = new Map(stock.lines.map((l) => [l.lineId, l.itemId]));
  const before = new Set(
    stock.slipLines
      .filter((s) => itemOf.get(s.hostLineId) !== s.itemId)
      .map((s) => s.slipLineId),
  );
  const creditOf = (line: string, item: 'now' | 'before') => {
    const all = claims.filter((claim) => claim.line === line);
    return lineCredits(
      all.filter((c) => before.has(c.slip ?? '') === (item === 'before')),
      all,
      offered,
      numbers,
    );
  };
  /** What a person bills by hand once an item before is off its bill: a press
   * takes all of it off a draft, and a void all of it off the bill. */
  const byHandOf = (line: string): ByHand => {
    const own = claims.filter(
      (claim) => claim.line === line && before.has(claim.slip ?? ''),
    );
    const outOn = (of: typeof own) =>
      unitsDecimal(of.reduce((n, claim) => n + decimalUnits(claim.out), 0n));
    const tooHigh = own.filter(
      (claim) =>
        claim.issued && decimalUnits(claim.quantity!) > decimalUnits(claim.out),
    );
    return {
      drafted: outOn(own.filter((claim) => !claim.issued)),
      issued: [...new Set(tooHigh.map((claim) => claim.item))].map((item) => ({
        bill: bills.get(item) ?? null,
        out: outOn(own.filter((claim) => claim.item === item)),
      })),
    };
  };
  // QUANTITY-1: the figures themselves are the line's one account.
  const accounts = new Map(
    lineAccounts({
      ...stock,
      holds: null,
      claims: claims.map((claim): AccountClaim => ({
        billLineId: claim.id,
        lineId: claim.line!,
        slipLineId: claim.slip,
        quantity: claim.claimed,
        amountMinor: claim.amount_minor,
        issued: claim.issued,
        credits: claim.credits,
      })),
    }).map((account) => [account.lineId, account]),
  );
  return new Map(
    lineIds
      .filter((line) => !whole.has(line))
      .flatMap((line) => {
        const account = accounts.get(line);
        if (
          !account ||
          account.billed.quantity === null ||
          account.credited.quantity === null ||
          account.overBilled.quantity === null ||
          account.toBill.quantity === null
        )
          return [];
        const { apart } = account;
        const credit = creditOf(line, 'now');
        const creditBefore = creditOf(line, 'before');
        const quantity = unitsDecimal(
          decimalUnits(account.billed.quantity) -
            decimalUnits(account.credited.quantity),
        );
        const { unit, baseUnit } = stock.lines.find((l) => l.lineId === line)!;
        const left = account.toBill.quantity;
        const otherUnit =
          left !== '0' && unit && baseUnit && unit !== baseUnit
            ? { quantity: left, taken: baseUnit, now: unit }
            : undefined;
        const toBill = otherUnit ? null : left;
        const waits =
          left !== '0' &&
          claims.some(
            (claim) =>
              claim.line === line &&
              claim.issued &&
              decimalUnits(claim.quantity!) > decimalUnits(claim.out),
          );
        return [
          [
            line,
            {
              quantity,
              toBill,
              figure: {
                billed: quantity,
                toBill,
                overBilled: account.overBilled.quantity,
                ...(otherUnit && { otherUnit }),
                ...(waits && { waits }),
                ...(credit && { credit }),
                ...(creditBefore &&
                  apart.billed !== null &&
                  apart.overBilled !== null && {
                    apart: {
                      billed: apart.billed,
                      overBilled: apart.overBilled,
                      others:
                        decimalUnits(apart.out) >
                        decimalUnits(apart.billed) -
                          decimalUnits(apart.overBilled),
                      byHand: byHandOf(line),
                      credit: creditBefore,
                    },
                  }),
              },
            },
          ] as const,
        ];
      }),
  );
}

/** One live bill line as a page reads it, with its credits. */
export interface CreditedClaim {
  readonly id: string;
  /** What it billed; `quantity` is less what credits took back of it. */
  readonly claimed: string | null;
  readonly quantity: string | null;
  readonly amount_minor: string | null;
  readonly credited: string;
  readonly credits: readonly ClaimCredit[];
  /** What its slip still has out. */
  readonly out: string;
}

/**
 * What the record's page is told of the credits on `own`: the bill lines of one
 * item of a record's line. `all` are every bill line of that line, because an
 * amount without a quantity counts for the line, whichever bill it is on
 * (`loweredCredits`). Undefined where nothing of the item is billed.
 */
export function lineCredits(
  own: readonly CreditedClaim[],
  all: readonly CreditedClaim[],
  /** A credit note of these bills can name a quantity. */
  offered: boolean,
  numbers: Parameters<typeof amountsOf>[1],
): LineCredits | undefined {
  const rowOf = (claim: CreditedClaim) => ({
    ...claim,
    line_id: claim.id,
    quantity: claim.claimed,
  });
  const rows = new Map(all.map((claim) => [claim, rowOf(claim)]));
  let before: LineCredits | undefined;
  for (const claim of own) {
    const more = decimalUnits(claim.quantity ?? '0') - decimalUnits(claim.out);
    const amounts = amountsOf(unmeasuredOf(claim), numbers);
    // An amount that lowered a credit by quantity already is not to be voided.
    const still = openCredits(
      rows.get(claim) ?? rowOf(claim),
      [...rows.values()],
      more,
    );
    // What came back, where a credit without a quantity stands on that bill, or
    // where nothing is left on it.
    const back = more > 0n && amounts.length + still.voids.length ? more : 0n;
    const left = claim.credits.reduce(
      (n, c) => n - BigInt(c.amountMinor),
      BigInt(claim.amount_minor ?? '0'),
    );
    before = {
      credited:
        !!before?.credited || amounts.length > 0 || claim.credited !== '0',
      offered,
      // Those of bills whose goods came back; the rest only stand.
      amounts: [
        ...(before?.amounts ?? []),
        ...(back ? amountsOf(still.open, numbers) : []),
      ],
      partly: [
        ...(before?.partly ?? []),
        ...(more > 0n ? amountsOf(still.partly, numbers) : []),
      ],
      voids: [
        ...new Set([
          ...(before?.voids ?? []),
          ...still.voids.map((one) => numbers.get(one.credit) ?? null),
        ]),
      ],
      standing: [...(before?.standing ?? []), ...(back ? [] : amounts)],
      creditable: (before?.creditable ?? true) && (!back || left > 0n),
      back: unitsDecimal(decimalUnits(before?.back ?? '0') + back),
      // Credited by quantity, and never came back.
      stillOut: unitsDecimal(
        decimalUnits(before?.stillOut ?? '0') +
          (claim.credited !== '0' && more < 0n ? -more : 0n),
      ),
    };
  }
  return before;
}

/** The person's own reads these tables are made of. */
function listsOf(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  ns: string,
) {
  const item = `${ns}:entity.item`;
  /** Every live row of one list under one exact record, whole or not at all. */
  const rowsOf = async (
    entityId: string,
    scope: 'parentScope' | 'referenceScope',
    relationId: string,
    recordId: string,
    labels: readonly { relationId: string; of: string; fieldId: string }[],
  ): Promise<readonly SemanticRecordDto[]> => {
    const queryId = queryOf(entityId);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'list' ||
      definition.sourceEntityId !== entityId ||
      definition.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const rows: SemanticRecordDto[] = [];
    let cursor: string | null = null;
    do {
      const read: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult(
        await queries.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            [definition.legalEntityScope.operand.parameterId]: company,
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: definition.maximumResultCount,
              search: '',
              sort: [],
              relationLabels: labels.map((label) => ({
                relationId: label.relationId,
                queryId: queryOf(label.of),
                fieldId: label.fieldId,
              })),
              [scope]: { relationId, recordId },
            } as unknown as ImmutableJsonValue,
          },
        }),
      );
      const applied = read.listCoverage[scope];
      if (
        applied?.relationId !== relationId ||
        applied.recordId !== recordId ||
        read.records.some((row) => row.entityId !== entityId || row.archived)
      )
        return unavailable();
      rows.push(...read.records);
      const next = read.listCoverage.nextCursor;
      if (
        rows.length > MAXIMUM_ROWS ||
        (read.listCoverage.hasMore &&
          (!read.records.length || next === null || next === cursor))
      )
        return unavailable();
      cursor = next;
    } while (cursor !== null);
    return rows;
  };

  /** The items' own policy and base unit: a list label gives words, not values. */
  const itemFacts = async (itemIds: readonly string[]) => {
    const queryId = getOf(item);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      definition?.queryType !== 'get' ||
      definition.sourceEntityId !== item ||
      definition.legalEntityScope?.cardinality === 'nonEmptySet'
    )
      return unavailable();
    const found = await inBatches(itemIds, async (recordId) => {
      const read = await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId,
          includeArchived: true,
          ...(definition.legalEntityScope && {
            [definition.legalEntityScope.operand.parameterId]: company,
          }),
        },
      });
      const [row] = read.records;
      if (read.outcome !== 'exact' || row?.recordId !== recordId)
        return unavailable();
      const facts = {
        stocked:
          cell(row, `${ns}:field.item_inventory_policy`) ===
          `${ns}:option.item_inventory_policy_stocked`,
        baseUnit: readable(row, `${ns}:field.item_base_unit`),
      };
      return [recordId, facts] as const;
    });
    return new Map(found);
  };
  return { rowsOf, itemFacts };
}

/**
 * RETURN-PART-1: a return with lines of its own put back what they state; one
 * without lines put back everything still out (`whole`, by slip). RETURN-PART-2:
 * `notAgain` is what "not sent again" closed of what the order owed. As
 * `slipLineBackSql` counts.
 */
async function returnedOf(
  rowsOf: ReturnType<typeof listsOf>['rowsOf'],
  machines: LineStockMachines,
  slipLineEntity: string,
  returns: readonly SemanticRecordDto[],
) {
  const whole = new Set<string>();
  const back = new Map<string, bigint>();
  const notAgain = new Map<string, bigint>();
  const confirmed = returns.filter(
    (row) => cell(row, machines.back.stateFieldId) === machines.back.returned,
  );
  if (confirmed.length > MAXIMUM_SLIPS) return unavailable();
  const own = machines.back.lines;
  await inBatches(confirmed, async (row) => {
    const parts = own
      ? await rowsOf(
          own.entityId,
          'parentScope',
          own.relationId,
          row.recordId,
          [
            {
              relationId: own.originalLineId,
              of: slipLineEntity,
              fieldId: fieldOf(slipLineEntity, 'line_number'),
            },
          ],
        )
      : [];
    const closedField = machines.back.sendAgain?.closed;
    if (!parts.length)
      whole.add(required(linked(row, machines.back.slipRelationId)?.recordId));
    for (const part of parts) {
      const line = required(linked(part, own!.originalLineId)?.recordId);
      const quantity = decimalUnits(
        required(exact(cell(part, own!.quantityFieldId))),
      );
      back.set(line, (back.get(line) ?? 0n) + quantity);
      const closed = closedField && cell(part, closedField);
      if (closed)
        notAgain.set(
          line,
          (notAgain.get(line) ?? 0n) + decimalUnits(required(exact(closed))),
        );
    }
  });
  return { whole, back, notAgain };
}

async function figuresOf(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  hostId: string,
  takeOperationId: string,
  binding: LineStockBinding,
  /** Absent where a page has no database at hand: the first stage is then not
   * known, and `isCalledOff` says less. */
  storage: StorageTargetPayloadV1 | undefined,
) {
  const catalog = view.projections.operation.payload;
  const machines = lineStockMachines(catalog, takeOperationId, binding);
  const issue = (
    catalog as {
      operations: readonly {
        operationId: string;
        documentPosting?: {
          lines: { relation: string };
          roles: Record<string, string>;
        };
      }[];
    }
  ).operations.find(
    (o) => o.operationId === binding.slip.issueOperation,
  )?.documentPosting;
  if (!issue) return unavailable();
  const { host } = binding;
  const ns = host.entity.split(':')[0]!;
  const item = `${ns}:entity.item`;
  const slipLineEntity = issue.lines.relation
    .replace(':relation.', ':entity.')
    .replace(/_parent$/u, '');

  const { rowsOf, itemFacts } = listsOf(queries, view, company, ns);
  const slipEntity = machines.slip.entityId;
  const backEntity = machines.back.entityId;
  const itemName = (relationId: string) => ({
    relationId,
    of: item,
    fieldId: `${ns}:field.item_name`,
  });
  const [lines, slips, returns] = await Promise.all([
    rowsOf(host.lineEntity, 'parentScope', host.lines, hostId, [
      itemName(host.item),
    ]),
    rowsOf(slipEntity, 'referenceScope', binding.slip.host, hostId, []),
    rowsOf(backEntity, 'referenceScope', binding.return.host, hostId, [
      {
        relationId: machines.back.slipRelationId,
        of: slipEntity,
        fieldId: machines.slip.nameFieldId,
      },
    ]),
  ]);
  const {
    whole: returned,
    back: partBack,
    notAgain,
  } = await returnedOf(rowsOf, machines, slipLineEntity, returns);
  const taken = slips.filter(
    (row) => cell(row, machines.slip.stateFieldId) === machines.slip.taken,
  );
  if (taken.length > MAXIMUM_SLIPS) return unavailable();
  const slipLines = (
    await inBatches(taken, async (slip) => {
      const rows = await rowsOf(
        slipLineEntity,
        'parentScope',
        issue.lines.relation,
        slip.recordId,
        [
          {
            relationId: binding.slip.hostLine,
            of: host.lineEntity,
            fieldId: fieldOf(host.lineEntity, 'line_number'),
          },
          itemName(issue.roles.item!),
        ],
      );
      // A confirmed slip always has lines.
      if (!rows.length) return unavailable();
      return rows.map((row): AccountSlipLine => ({
        slipLineId: row.recordId,
        slipId: slip.recordId,
        slipName: cell(slip, machines.slip.nameFieldId) ?? '',
        slipState: 'taken',
        returned: returned.has(slip.recordId),
        ...(partBack.has(row.recordId) && {
          returnedQuantity: unitsDecimal(partBack.get(row.recordId)!),
        }),
        ...(notAgain.has(row.recordId) && {
          notAgain: unitsDecimal(notAgain.get(row.recordId)!),
        }),
        hostLineId: required(linked(row, binding.slip.hostLine)?.recordId),
        itemId: required(linked(row, issue.roles.item!)?.recordId),
        quantity: required(exact(cell(row, issue.roles.quantity!))),
      }));
    })
  ).flat();

  const linkOf = (row: SemanticRecordDto) =>
    linked(row, host.item) ?? unavailable();
  const items = await itemFacts([
    ...new Set(lines.flatMap((row) => linkOf(row).recordId ?? [])),
  ]);
  // SETS-1: the lines whose parts stand for them, as `linePartsSql` says it;
  // here by this person's own reads, and only where it can matter.
  const inParts = new Set(
    (
      await Promise.all(
        (storage && [...items.values()].some(({ stocked }) => stocked)
          ? new LineStockStorage(storage).partTables(host.lineEntity)
          : []
        ).map(async ({ entity: { entityId }, of }) =>
          (
            await rowsOf(
              entityId,
              'parentScope',
              `${entityId.replace(':entity.', ':relation.')}_parent`,
              hostId,
              [
                {
                  relationId: of,
                  of: host.lineEntity,
                  fieldId: fieldOf(host.lineEntity, 'line_number'),
                },
              ],
            )
          ).flatMap((row) => linked(row, of)?.recordId ?? []),
        ),
      )
    ).flat(),
  );
  const hostLines = lines
    .map((row) => {
      const { recordId: itemId, label } = linkOf(row);
      const facts = itemId === null ? undefined : items.get(itemId);
      return {
        lineId: row.recordId,
        lineNumber: Number(
          required(cell(row, fieldOf(host.lineEntity, 'line_number'))),
        ),
        itemId,
        item: label,
        baseUnit: facts?.baseUnit ?? null,
        lineUnit: host.unit ? readable(row, host.unit) : null,
        stocked: facts?.stocked === true && !inParts.has(row.recordId),
        ...(inParts.has(row.recordId) && { inParts: true as const }),
        direct:
          host.orderedOn?.direct !== undefined &&
          cell(row, host.orderedOn.direct.field) === 'true',
        quantity: exact(cell(row, host.quantity)),
        limit: host.limitPerSlip ? exact(cell(row, host.limitPerSlip)) : null,
        row,
      };
    })
    .sort((a, b) => a.lineNumber - b.lineNumber);
  const lineIds = new Map(hostLines.map((line) => [line.lineId, line.itemId]));
  const waiting = [
    ...slips
      .filter(
        (row) => cell(row, machines.slip.stateFieldId) === machines.slip.ready,
      )
      .map((row) => cell(row, machines.slip.nameFieldId)),
    ...returns
      .filter(
        (row) => cell(row, machines.back.stateFieldId) === machines.back.ready,
      )
      .map((row) => cell(row, fieldOf(backEntity, 'name'))),
  ];
  const figures = lineStockFigures(hostLines, slipLines);
  const fromStock = new Set(figures.map((line) => line.lineId));
  /** The record's own cells, as this person may read them. */
  const hostRow = async (): Promise<SemanticRecordDto | undefined> => {
    const definition = registeredSemanticQueryFromPinnedView(
      view,
      getOf(host.entity),
    );
    if (definition?.queryType !== 'get') return undefined;
    const read = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: getOf(host.entity),
      arguments: {
        recordId: hostId,
        includeArchived: false,
        ...(definition.legalEntityScope && {
          [definition.legalEntityScope.operand.parameterId]: company,
        }),
      },
    });
    return read.outcome === 'exact' ? read.records[0] : undefined;
  };
  /** CANCELLED-ASKS-1: the record's stage, read only where one is marked. */
  const stageOf = async () => {
    const field = stageFieldOf(view, host.entity);
    const first =
      storage &&
      firstStageOf(
        storage.entities.find((e) => e.entityId === host.entity),
        field,
      );
    const marked = cancelledStagesOf(view, host.entity, first);
    const row = field && marked.length ? await hostRow() : undefined;
    const id = row && field ? readable(row, field) : null;
    return { id, first, cancelled: id !== null && marked.includes(id) };
  };
  /** BILL-TAKEN-1: said before a press, from this person's own reads. */
  const cautions = async (
    { currency, lines: { priceFieldId } }: TakenButton,
    compared: ComparedAmounts['amounts'],
  ) => {
    // The record is read only when an amount may be in another currency.
    const record = compared.some((c) => c.currency)
      ? await hostRow().catch(() => undefined)
      : undefined;
    return hostLines.flatMap(
      ({ row, lineId, lineNumber, item: named, quantity }) => {
        const name = `Line ${String(lineNumber)}${named ? ` · ${named}` : ''}`;
        const cells = [
          ...[priceFieldId, ...compared.map((c) => c.fieldId)].map(
            (id) => [row, id] as const,
          ),
          ...compared.flatMap((c) => [
            ...(c.currency && 'fieldId' in c.currency
              ? [
                  [
                    c.currency.on === 'line' ? row : record,
                    c.currency.fieldId,
                  ] as const,
                ]
              : []),
            ...(c.currency && 'fieldId' in currency
              ? [[record, currency.fieldId] as const]
              : []),
          ]),
        ];
        const hidden = cells.some(
          ([from, id]) =>
            !from ||
            from.withheldFieldIds?.includes(id) ||
            !(id in from.values),
        );
        const words = {
          name,
          ordered: quantity,
          price: hidden ? null : cell(row, priceFieldId),
          currency:
            'code' in currency
              ? currency.code
              : record && !hidden
                ? cell(record, currency.fieldId)
                : null,
          totals: hidden
            ? []
            : compared.map(({ fieldId, label, currency: own }) => ({
                label,
                amount: cell(row, fieldId),
                ...(own && {
                  currency:
                    'code' in own
                      ? own.code
                      : cell(own.on === 'line' ? row : record!, own.fieldId),
                }),
              })),
        };
        if (!fromStock.has(lineId)) return [notFromStockSentence(words)];
        if (hidden)
          return [
            `${name}: its amounts are not shown to you, so its total was not compared.`,
          ];
        return lineTotalSentences(words);
      },
    );
  };
  return {
    cautions,
    stage: await stageOf(),
    stock: {
      lines: hostLines.map((line) => ({ ...line, unit: line.lineUnit })),
      slipLines,
    },
    lines: figures,
    waiting: waiting.length ? (waiting[0] ?? '') : null,
    strays: slipLines.some(
      (line) =>
        !line.returned &&
        decimalUnits(line.quantity) >
          decimalUnits(line.returnedQuantity ?? '0') &&
        lineIds.get(line.hostLineId) !== line.itemId,
    ),
  };
}

/**
 * RETURN-PART-2: what one confirmed slip took, what of it is back and what is
 * still out, read with the signed-in person's own rights as the record's table
 * is. Nothing for a record that is no slip, or a slip that took nothing yet.
 */
export function slipStockPositionRead(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
) {
  return async (
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<SlipStockFigures | null> => {
    const catalog = view.projections.operation.payload;
    for (const { operationId, binding } of frozenLineStockBindings(catalog)) {
      const machines = lineStockMachines(catalog, operationId, binding);
      if (machines.slip.entityId !== record.entityId) continue;
      const operations = parsePinnedOperationCatalog(catalog);
      const take = operations.find((o) => o.operationId === operationId);
      const putBack = operations.find(
        (o) =>
          o.lifecycle === 'active' &&
          o.permissionId === take?.permissionId &&
          o.effect.kind === 'registeredCapabilityEffect' &&
          (o.effect.moves ?? []).length === 1 &&
          o.effect.moves![0]!.entityId === machines.back.entityId,
      );
      if (!putBack) return null;
      const base = {
        putBackOperationId: putBack.operationId,
        noun: binding.noun,
        parts: machines.back.lines !== undefined,
        places: machines.back.placeRelationId
          ? queryOf(`${binding.host.entity.split(':')[0]!}:entity.location`)
          : null,
      };
      try {
        const figures = await slipFiguresOf(
          queries,
          view,
          company,
          record.recordId,
          binding,
          machines,
        );
        return figures && { ...base, status: 'ready', ...figures };
      } catch {
        return { ...base, status: 'withheld' };
      }
    }
    return null;
  };
}

async function slipFiguresOf(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  slipId: string,
  binding: LineStockBinding,
  machines: LineStockMachines,
) {
  const issue = (
    view.projections.operation.payload as {
      operations: readonly {
        operationId: string;
        documentPosting?: {
          lines: { relation: string };
          roles: Record<string, string>;
        };
      }[];
    }
  ).operations.find(
    (o) => o.operationId === binding.slip.issueOperation,
  )?.documentPosting;
  if (!issue) return unavailable();
  const ns = binding.host.entity.split(':')[0]!;
  const item = `${ns}:entity.item`;
  const slipEntity = machines.slip.entityId;
  const slipLineEntity = issue.lines.relation
    .replace(':relation.', ':entity.')
    .replace(/_parent$/u, '');
  const { rowsOf } = listsOf(queries, view, company, ns);
  const get = registeredSemanticQueryFromPinnedView(view, getOf(slipEntity));
  if (get?.legalEntityScope?.cardinality !== 'exactlyOne') return unavailable();
  const slip = (
    await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: get.queryId,
      arguments: {
        recordId: slipId,
        [get.legalEntityScope.operand.parameterId]: company,
      },
    })
  ).records.find((row) => row.recordId === slipId);
  if (!slip) return unavailable();
  if (cell(slip, machines.slip.stateFieldId) !== machines.slip.taken)
    return null;
  const [lines, returns] = await Promise.all([
    rowsOf(slipLineEntity, 'parentScope', issue.lines.relation, slipId, [
      {
        relationId: issue.roles.item!,
        of: item,
        fieldId: `${ns}:field.item_name`,
      },
    ]),
    rowsOf(
      machines.back.entityId,
      'referenceScope',
      machines.back.slipRelationId,
      slipId,
      [
        {
          relationId: machines.back.slipRelationId,
          of: slipEntity,
          fieldId: machines.slip.nameFieldId,
        },
      ],
    ),
  ]);
  const { whole, back, notAgain } = await returnedOf(
    rowsOf,
    machines,
    slipLineEntity,
    returns,
  );
  const ready = returns.find(
    (row) => cell(row, machines.back.stateFieldId) === machines.back.ready,
  );
  return {
    waiting: ready
      ? (cell(ready, fieldOf(machines.back.entityId, 'name')) ?? '')
      : null,
    lines: lines
      .map((row) => {
        const quantity = decimalUnits(
          required(exact(cell(row, issue.roles.quantity!))),
        );
        const returned = whole.size ? quantity : (back.get(row.recordId) ?? 0n);
        const closed = notAgain.get(row.recordId) ?? 0n;
        const number =
          issue.roles.trackingNumber &&
          readable(row, issue.roles.trackingNumber);
        return {
          lineId: row.recordId,
          lineNumber: Number(
            required(cell(row, fieldOf(slipLineEntity, 'line_number'))),
          ),
          item: linked(row, issue.roles.item!)?.label ?? null,
          ...(number && { trackingNumber: number }),
          unit: readable(row, issue.roles.unit!),
          taken: unitsDecimal(quantity),
          putBack: unitsDecimal(returned),
          ...(closed > 0n && { notAgain: unitsDecimal(closed) }),
          stillOut: unitsDecimal(quantity - returned),
        };
      })
      .sort((a, b) => a.lineNumber - b.lineNumber),
  };
}
