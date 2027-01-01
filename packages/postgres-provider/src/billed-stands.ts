/**
 * BILLED-STANDS-1: the one question every move of billed work asks. What is
 * issued and not credited from these records?
 *
 * Issued, not voided lines of an invoice whose source is the record itself,
 * one of its lines or its clocked time, whoever billed them, as the record's
 * page finds them (`record-invoiced-read.ts`). A line stands while issued
 * credit notes that name it take back less than its amount. What a credit is
 * worth beyond that is not decided here: one that names no line lets nothing
 * go.
 *
 * Asked by a move and an archive (`refuseBilledMove`), by the bill buttons and
 * Issue (`workGone`) and by Void (`laterShares`). All of it runs in the
 * transaction of the write, under the module role unless it says otherwise.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  BILLED_STANDS,
  billedMove,
  isCancelled,
  isFinished,
  restKept,
  restsOn,
  toldMove,
  type BilledRestYes,
  type RestAsked,
  type StageBook,
  type UnbilledRest,
  type WaitsFor,
} from '../../canonical-model/src/billed-moves.js';
import {
  chosenBillStages,
  hasStageMeaning,
} from '../../canonical-model/src/bill-stages.js';
import {
  percentText,
  percentUnits,
  shareMoney,
} from '../../canonical-model/src/bill-share.js';
import {
  agreedOptions,
  BILL_RULE_WORDS,
} from '../../canonical-model/src/bill-rules.js';
import type { DocumentGenerationDeclaration } from '../../canonical-model/src/document-generation-schema.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import { billButtonsOf } from '../../runtime/src/bill-stages.js';
import type { PressSentence } from '../../runtime/src/press-notes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { invoiceNamed, type InvoiceReader } from './docgen-invoiced-guard.js';
import { firstStageOf } from './first-stage.js';
import { billingPlansIn } from './billing-quote.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { minorOf } from './billed-shares-read.js';
import {
  creditTypesOf,
  invoiceTypesOf,
  suppliedBills,
} from './docgen-open-drafts.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { belongingLinks } from './record-above.js';
import { asRuntime } from './record-facts.js';
import { rulesAsked } from './asked-when-read.js';
import { totalsOf } from './module-runtime-interpreter.js';

type View = Pick<RequestRuntimeView, 'projections' | 'release'>;
type Entity = StorageTargetPayloadV1['entities'][number];
export interface StandsScope {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly view: View;
  readonly company: string;
}
interface Records {
  readonly entityId: string;
  readonly ids: readonly string[];
}
/** One issued line, and what of it stands. */
export interface BilledLine {
  readonly lineId: string;
  readonly itemId: string;
  /** The type of bill it stands on; null for one the application lost. */
  readonly typeId: string | null;
  /** The line it bills a share of, and how much; null for a whole one. */
  readonly share: {
    readonly of: string;
    readonly entityId: string;
    readonly percent: bigint;
    readonly minor: bigint;
    readonly agreed: bigint;
    readonly currency: string;
  } | null;
  readonly stands: boolean;
}

export const HERE = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;

/** Bind an owned record to the company of the move. A shared record has
 * no such column. Leave the parameters the query already has in order. */
export function billedRowsIn(
  entity: Entity,
  company: string,
  ...values: unknown[]
) {
  if (!entity.legalEntity) return { where: HERE, values };
  const owner = identifier(entity.legalEntity.column);
  return {
    where: `${HERE} AND ${owner}=$${String(values.length + 1)}`,
    values: [...values, company],
  };
}

export const entityOf = (
  storage: StorageTargetPayloadV1,
  id: string,
): Entity => {
  const entity = storage.entities.find((e) => e.entityId === id);
  if (!entity) throw new Error(`billed: storage is missing ${id}`);
  return entity;
};
/** A field, a stage or a link of a type, as a column. */
export function columnOf(
  storage: StorageTargetPayloadV1,
  entity: Entity,
  id: string,
): string {
  const name =
    entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
    entity.derivedStateFields.find((d) => d.fieldId === id)?.physicalName ??
    storage.relations.find(
      (r) => r.relationId === id && r.sourceEntityId === entity.entityId,
    )?.relationColumn.physicalName;
  if (name === undefined) throw new Error(`billed: storage is missing ${id}`);
  return identifier(name);
}

/** The text a line is known by: its first one. */
export const nameColumnOf = (entity: Entity): string | undefined => {
  const text = entity.columns.find(
    (c) =>
      c.fieldContract.fieldKind === 'textFieldType' &&
      !c.canonicalFieldId.endsWith('_line_number'),
  );
  return text && identifier(text.physicalName);
};

const operationsOf = (view: View) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).filter(
    (one) => one.lifecycle !== 'retired',
  );
const actionsOf = (view: View, entityId: string) =>
  operationsOf(view).flatMap(({ effect }) =>
    effect.kind === 'transitionStateEffect' &&
    effect.entity.targetId === entityId
      ? [effect]
      : [],
  );
/** What an action waits for of the records that link to its own. */
const waitsOf = (effect: { readonly conditions?: unknown }) =>
  ((effect.conditions ?? []) as readonly CompiledMoveCondition[]).flatMap(
    (one) =>
      one.kind === 'linkedHereIn' &&
      !one.throughLines &&
      one.otherwise === 'refuse'
        ? [one]
        : [],
  );

const collectStages = (view: View, entityId: string) =>
  (
    (
      view.projections.surface.payload as {
        readonly documentGenerations?: readonly DocumentGenerationDeclaration[];
      }
    ).documentGenerations ?? []
  ).flatMap(({ target }) =>
    target.kind === 'collect'
      ? target.sources
          .filter((source) => source.entityId === entityId)
          .map((source) => source.billableStateIds)
      : [],
  );

/** The lines a button bills in shares: an agreed price; else null. */
const sharesOfTarget = (target: DocumentGenerationDeclaration['target']) =>
  target.kind === 'bill' &&
  target.lines.kind === 'relation' &&
  target.lines.share
    ? target.lines
    : null;

/** The stages of a record type as the released design has them; null for a
 * type without any. */
export function stageBook(
  view: View,
  storage: StorageTargetPayloadV1,
  entityId: string,
): (StageBook & { readonly stateFieldId: string }) | null {
  const actions = actionsOf(view, entityId);
  const stateFieldId = actions[0]?.stateFieldId;
  if (stateFieldId === undefined) return null;
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: unknown;
  };
  return {
    stateFieldId,
    initial: firstStageOf(entityOf(storage, entityId), stateFieldId) ?? null,
    moves: actions.map((effect) => ({
      from: effect.fromStateId,
      to: effect.toStateId,
      cancels: effect.cancels === true,
      waitsFor: waitsOf(effect)
        .filter((one) => one.whenNone !== 'allow')
        .map((one) => ({
          relationId: one.relationId,
          entityId: one.sourceEntityId,
          stateFieldId: one.sourceStateFieldId,
          ...(one.askedWhen && { askedWhen: one.askedWhen }),
        })),
    })),
    means: (state, meaning) => hasStageMeaning(surfaces, state, meaning),
    buttons: [
      ...billButtonsOf(view, entityId).map(chosenBillStages),
      ...collectStages(view, entityId),
    ],
    agreed: billButtonsOf(view, entityId)
      .filter(({ target }) => sharesOfTarget(target) !== null)
      .map(chosenBillStages),
  };
}

/**
 * OUTSIDE-1-A1: the same stages as one record knows them: a wait that is asked
 * only of some is left out where it is plainly not asked of this one, as it
 * stands now. By the one reader of the action itself, so what cannot be told
 * was waited for.
 */
async function bookOfRecord<Book extends StageBook>(
  { client, storage, view, company }: StandsScope,
  book: Book,
  {
    entityId,
    recordId,
  }: { readonly entityId: string; readonly recordId: string },
): Promise<Book> {
  const some = book.moves
    .flatMap(({ waitsFor }) => waitsFor)
    .filter(({ askedWhen }) => askedWhen);
  if (!some.length) return book;
  const of = {
    entityId,
    company: entityOf(storage, entityId).legalEntity ? company : null,
    releaseId: view.release.releaseId,
  };
  const { left } = await rulesAsked(
    client,
    storage,
    of,
    recordId,
    some,
    totalsOf(client, storage, view as RequestRuntimeView, entityId, of.company),
  );
  return {
    ...book,
    moves: book.moves.map((move) => ({
      ...move,
      waitsFor: move.waitsFor.filter((one) => !left.includes(one)),
    })),
  };
}

/**
 * The links of a rule that is content with none ("every job is closed, or there
 * is none"): it says when this record is free, not that the work is a part of
 * it. What belongs to it, `belongingLinks` says. None for a customer.
 */
function looseLinks(
  view: View,
  storage: StorageTargetPayloadV1,
  entityId: string,
) {
  const bills = invoiceTypesOf(view.projections.operation.payload, '');
  if (
    !bills.length ||
    bills.some(
      ({ item }) =>
        storage.relations.find(
          (r) => r.relationId === item.counterpartyRelationId,
        )?.targetEntityId === entityId,
    )
  )
    return [];
  const links = new Map<string, string>();
  for (const effect of actionsOf(view, entityId))
    for (const one of waitsOf(effect))
      if (one.whenNone === 'allow')
        links.set(one.relationId, one.sourceEntityId);
  return [...links].map(([relationId, source]) => ({
    relationId,
    entityId: source,
  }));
}

/** More steps down than this are not walked. */
const DEEPEST = 3;
/**
 * The record and what belongs to it, the latter held still. It never waits: a
 * step of one of those records' own action holds that one and waits for this.
 * Issue holds the records it bills until it commits, so a bill that is issued
 * at this moment is either seen or this says "Try again".
 */
async function withWhatBelongs(
  { client, storage, view, company }: StandsScope,
  record: { readonly entityId: string; readonly recordId: string },
  hold = true,
): Promise<readonly Records[]> {
  const found: Records[] = [
    { entityId: record.entityId, ids: [record.recordId] },
  ];
  const seen = new Set([record.entityId]);
  const belongs = belongingLinks(view, storage);
  let level: readonly Records[] = found;
  for (let depth = 0; depth < DEEPEST && level.length; depth += 1) {
    const next: Records[] = [];
    for (const parent of level)
      for (const link of belongs) {
        if (link.aboveEntityId !== parent.entityId || seen.has(link.entityId))
          continue;
        const child = entityOf(storage, link.entityId);
        const here = billedRowsIn(child, company, parent.ids);
        const { rows } = await client.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${fulfillmentTable(child)}
            WHERE ${here.where} AND ${columnOf(storage, child, link.relationId)} = ANY($1::uuid[])
            ORDER BY record_id${hold ? ' FOR NO KEY UPDATE NOWAIT' : ''}`,
          here.values,
        );
        if (rows.length)
          next.push({
            entityId: link.entityId,
            ids: rows.map(({ id }) => id),
          });
      }
    for (const { entityId } of next) seen.add(entityId);
    found.push(...next);
    level = next;
  }
  return found;
}

/** Of these issued bill lines, whatever record they bill: the type of the bill
 * each stands on, those that bill nobody, and whether anything of a line
 * stands. One that is not found stands. */
export async function whatStandsOf(
  { client, storage, view, company }: StandsScope,
  lineIds: readonly string[],
) {
  const catalog = view.projections.operation.payload;
  const types = invoiceTypesOf(catalog, '');
  const bills = await suppliedBills(client, storage, types, company, lineIds);
  const left = new Map<string, bigint>();
  const typeOf = new Map<string, string>();
  /** Lines of a credit note or of what is paid out bill nobody. */
  const others = new Set<string>();
  for (const binding of types) {
    const { item } = binding;
    const mine = lineIds.filter((id) => bills.get(id)?.binding === binding);
    if (!mine.length) continue;
    const header = entityOf(storage, item.entityId);
    const lines = entityOf(storage, item.lines!.entityId);
    const { rows: found } = await client.query<{
      id: string;
      amount: string | null;
      void: boolean;
    }>(
      `SELECT l.record_id::text AS id, l.${columnOf(storage, lines, item.lines!.amountFieldId)}::text AS amount,
              h.${columnOf(storage, header, item.stateFieldId)}::text IS NOT DISTINCT FROM $2 AS void
         FROM ${fulfillmentTable(lines)} l
         JOIN ${fulfillmentTable(header)} h
           ON (h.tenant_id, h.environment_id, h.record_id)
            = (l.tenant_id, l.environment_id, l.${columnOf(storage, lines, item.lines!.relationId)})
        WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
          AND l.environment_id = north_star_internal.trusted_environment_id()
          AND l.legal_entity_id=$3 AND h.legal_entity_id=$3
          AND (l.record_id,h.record_id) IN (SELECT * FROM unnest($1::uuid[],$4::uuid[]))`,
      [
        mine,
        item.states.void,
        company,
        mine.map((id) => bills.get(id)!.itemId),
      ],
    );
    for (const { id } of found) typeOf.set(id, item.entityId);
    for (const { id, amount, void: isVoid } of found)
      if (item.side === 'debit' && !item.credits)
        // A line of a void bill may keep its claim, when it is never to be
        // billed again: it is settled, and nothing of it stands.
        left.set(id, isVoid ? 0n : decimalUnits(amount ?? '0'));
      else others.add(id);
  }
  for (const { item } of creditTypesOf(catalog)) {
    const mine = lineIds.filter(
      (id) => typeOf.get(id) === item.credits!.invoice.entityId,
    );
    if (!mine.length) continue;
    const header = entityOf(storage, item.entityId);
    const lines = entityOf(storage, item.lines!.entityId);
    const names = columnOf(storage, lines, item.credits!.lineRelationId);
    const invoice = columnOf(storage, header, item.credits!.invoiceRelationId);
    const { rows: found } = await client.query<{ id: string; amount: string }>(
      `SELECT l.${names}::text AS id, sum(coalesce(l.${columnOf(storage, lines, item.lines!.amountFieldId)}, 0))::text AS amount
         FROM ${fulfillmentTable(lines)} l
         JOIN ${fulfillmentTable(header)} h
           ON (h.tenant_id, h.environment_id, h.record_id)
            = (l.tenant_id, l.environment_id, l.${columnOf(storage, lines, item.lines!.relationId)})
        WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
          AND l.environment_id = north_star_internal.trusted_environment_id()
          AND l.archived_at IS NULL AND h.archived_at IS NULL
          AND h.legal_entity_id=$3 AND l.legal_entity_id=$3
          AND (l.${names},h.${invoice}) IN (SELECT * FROM unnest($1::uuid[],$4::uuid[]))
          AND h.${columnOf(storage, header, item.stateFieldId)}::text <> ALL($2::text[])
        GROUP BY 1`,
      [
        mine,
        [item.states.draft, item.states.void],
        company,
        mine.map((id) => bills.get(id)!.itemId),
      ],
    );
    for (const { id, amount } of found)
      if (left.has(id)) left.set(id, left.get(id)! - decimalUnits(amount));
  }
  return {
    others,
    typeOf,
    stands: (lineId: string): boolean => (left.get(lineId) ?? 1n) > 0n,
    /** Its amount less its issued credits, in nine places; undefined: not
     * known. Nothing is left of a line on a void bill. */
    left: (lineId: string): bigint | undefined => left.get(lineId),
  };
}

/** Every invoice line made from these records that was issued and keeps its
 * claim, and whether anything of it stands. */
export async function billedLines(
  { client, storage, view, company }: StandsScope,
  records: readonly Records[],
): Promise<readonly BilledLine[]> {
  const catalog = view.projections.operation.payload;
  const types = invoiceTypesOf(catalog, '');
  if (!types.length) return [];
  const rows = new Map<
    string,
    {
      item_id: string;
      share: {
        of: string;
        entityId: string;
        percent: string;
        minor: string;
        agreed: string;
        currency: string;
      } | null;
    }
  >();
  // By the record and by each of its lines, removed ones too: an index leads
  // to exactly their claims, however many the company has.
  const sources: { entity: string; id: string }[] = [];
  for (const { entityId, ids } of records) {
    if (!ids.length) continue;
    for (const id of ids) sources.push({ entity: entityId, id });
    for (const link of storage.relations) {
      if (
        link.targetEntityId !== entityId ||
        !link.relationId.endsWith('_parent')
      )
        continue;
      const lines = entityOf(storage, link.sourceEntityId);
      const here = billedRowsIn(lines, company, ids);
      const { rows: own } = await client.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${fulfillmentTable(lines)}
          WHERE ${here.where} AND ${identifier(link.relationColumn.physicalName)} = ANY($1::uuid[])`,
        here.values,
      );
      for (const { id } of own)
        sources.push({ entity: link.sourceEntityId, id });
    }
  }
  const found = await asRuntime(client, () =>
    client.query<{
      line_id: string;
      item_id: string;
      share: NonNullable<ReturnType<typeof rows.get>>['share'];
    }>(
      `WITH asked AS (SELECT DISTINCT * FROM unnest($2::text[], $3::uuid[]) a(entity, id))
       SELECT DISTINCT ON (s.line_id) s.line_id::text, s.item_id::text,
              CASE WHEN h.line_id IS NOT NULL THEN jsonb_build_object(
                'of', h.share_line_id, 'entityId', origin.sources#>>'{0,entityId}',
                'percent', h.share_percent::text, 'minor', h.share_minor::text,
                'agreed', h.share_agreed_minor::text, 'currency', h.currency) END AS share
         FROM asked a
        CROSS JOIN LATERAL platform.open_item_supplied_by_source(a.entity, a.id) s
        JOIN LATERAL platform.open_item_supplied_state(ARRAY[s.line_id]) origin ON origin.legal_entity_id=$1
         LEFT JOIN platform.open_item_shares_of($1, $3::uuid[]) h ON h.line_id = s.line_id
        WHERE s.issued`,
      [
        company,
        sources.map(({ entity }) => entity),
        sources.map(({ id }) => id),
      ],
    ),
  );
  for (const row of found.rows) rows.set(row.line_id, row);
  if (!rows.size) return [];
  const lineIds = [...rows.keys()];
  const { others, typeOf, stands } = await whatStandsOf(
    { client, storage, view, company },
    lineIds,
  );
  return lineIds.flatMap((lineId) => {
    if (others.has(lineId)) return [];
    const { item_id, share } = rows.get(lineId)!;
    return [
      {
        lineId,
        itemId: item_id,
        typeId: typeOf.get(lineId) ?? null,
        share: share && {
          ...share,
          percent: percentUnits(share.percent) ?? 0n,
          minor: BigInt(share.minor),
          agreed: BigInt(share.agreed),
        },
        // One of a kind the application no longer has stands: not known is
        // never "taken back".
        stands: stands(lineId),
      },
    ];
  });
}

/** Whether this application has a credit note that takes back these lines. */
const creditsLines = (view: View, lines: readonly BilledLine[]): boolean => {
  const kinds = new Set(
    creditTypesOf(view.projections.operation.payload).map(
      ({ item }) => item.credits!.invoice.entityId,
    ),
  );
  return lines.every(({ typeId }) => typeId !== null && kinds.has(typeId));
};

/** A price rule bills this type, or a line of it, in advance and gives no time
 * back. */
const billedAhead = (
  view: View,
  storage: StorageTargetPayloadV1,
  entityId: string,
): boolean =>
  billingPlansIn(view.projections.surface.payload).some((plan) => {
    const query = plan.bindings?.quoteQueryId;
    const parent = storage.relations.find(
      ({ relationId }) => relationId === billedWithin(plan)?.relationId,
    );
    return (
      query !== undefined &&
      [
        parent?.targetEntityId,
        registeredSemanticQueryFromPinnedView(view as never, query)
          ?.sourceEntityId,
      ].includes(entityId) &&
      plan.components.some(
        (c) =>
          'timing' in c &&
          c.timing?.when === 'advance' &&
          c.timing.earlyEnd !== 'prorateAndRefund',
      )
    );
  });

/**
 * What of the agreed prices of these records is not billed, line by line: of
 * each that is billed in part and stands, and each of which nothing is issued.
 * The latter count on `whole`, the record that is moved, and on one whose stage
 * the design says was taken up: a button of the agreed price names it, or it is
 * marked Success. An offer that waits or was declined is owed by nobody.
 */
async function restOf(
  scope: StandsScope,
  lines: readonly BilledLine[],
  records: readonly Records[],
  whole: { entityId: string; recordId: string } | null,
) {
  const { client, storage, view, company } = scope;
  const found: (UnbilledRest & {
    readonly lineId: string;
    readonly entityId: string;
    readonly typeIds: readonly string[];
    readonly leftMinor: string;
  })[] = [];
  const shares = new Map<string, BilledLine[]>();
  const key = (type: string, id: string) => `${type} ${id}`;
  for (const line of lines)
    if (line.share) {
      const id = key(line.share.entityId, line.share.of);
      shares.set(id, [...(shares.get(id) ?? []), line]);
    }
  for (const bills of shares.values()) {
    const { of, agreed, currency, entityId } = bills.at(-1)!.share!;
    const billed = bills.reduce((sum, one) => sum + one.share!.minor, 0n);
    if (billed >= agreed || !bills.some((one) => one.stands)) continue;
    const entity = entityOf(storage, entityId);
    const text = nameColumnOf(entity);
    const here = billedRowsIn(entity, company, of);
    const { rows } = await client.query<{ name: string | null }>(
      `SELECT ${text ? `${text}::text` : 'NULL::text'} AS name
         FROM ${fulfillmentTable(entity)} WHERE ${here.where} AND record_id = $1`,
      here.values,
    );
    found.push({
      lineId: of,
      entityId,
      typeIds: bills.flatMap((one) => one.typeId ?? []),
      name: rows[0]?.name?.trim() || 'a line',
      percent: percentText(
        bills.reduce((sum, one) => sum + one.share!.percent, 0n),
      ),
      leftMinor: String(agreed - billed),
      left: `${currency} ${shareMoney(agreed - billed)}`,
    });
  }
  for (const { entityId, ids } of records) {
    const book = stageBook(view, storage, entityId);
    const header = entityOf(storage, entityId);
    const agreed = new Map(
      agreedLines(view, storage, entityId).flatMap((one) =>
        // A marked total is billed whole, and never asks for a rest.
        one.marked
          ? []
          : [[`${one.relationId} ${one.amountFieldId}`, one] as const],
      ),
    );
    for (const one of ids.length ? agreed.values() : []) {
      const text = nameColumnOf(one.lines);
      const { rows } = await client.query<{
        id: string;
        parent: string;
        name: string | null;
        amount: string;
        state: string | null;
        currency: string | null;
      }>(
        `SELECT l.record_id::text AS id, h.record_id::text AS parent,
                ${text ? `l.${text}::text` : 'NULL::text'} AS name,
                l.${columnOf(storage, one.lines, one.amountFieldId)}::text AS amount,
                ${book ? `h.${columnOf(storage, header, book.stateFieldId)}::text` : 'NULL::text'} AS state,
                ${'code' in one.currency ? 'NULL::text' : `h.${columnOf(storage, header, one.currency.fieldId)}::text`} AS currency
           FROM ${fulfillmentTable(one.lines)} l
           JOIN ${fulfillmentTable(header)} h
             ON (h.tenant_id, h.environment_id, h.record_id)
              = (l.tenant_id, l.environment_id, l.${columnOf(storage, one.lines, one.relationId)})
          WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
            AND l.environment_id = north_star_internal.trusted_environment_id()
            AND l.archived_at IS NULL AND h.archived_at IS NULL
            AND h.record_id = ANY($1::uuid[])
            AND l.legal_entity_id=$2 AND h.legal_entity_id=$2
            AND l.${columnOf(storage, one.lines, one.amountFieldId)} > 0`,
        [ids, company],
      );
      const open = rows.filter(
        ({ id, parent, state }) =>
          !shares.has(key(one.lines.entityId, id)) &&
          ((entityId === whole?.entityId && parent === whole.recordId) ||
            (!!book &&
              state !== null &&
              !isCancelled(book, state) &&
              !book.means(state, 'blocked') &&
              (book.agreed.some((at) => at?.includes(state)) ||
                book.means(state, 'success')))),
      );
      if (!open.length) continue;
      // One billed whole, from before it was billed in shares, is billed.
      const settled = new Set(
        (
          await asRuntime(client, () =>
            client.query<{ source: string }>(
              `SELECT record_id::text AS source
                 FROM platform.open_item_billed_whole($1,$2::text[]) WHERE issued AND entity_id=$3`,
              [company, open.map(({ id }) => id), one.lines.entityId],
            ),
          )
        ).rows.map(({ source }) => source),
      );
      for (const { id, name, amount, currency } of open) {
        if (settled.has(id)) continue;
        const left = minorOf(amount);
        const of = 'code' in one.currency ? one.currency.code : currency;
        found.push({
          lineId: id,
          entityId: one.lines.entityId,
          typeIds: [one.documentEntityId],
          name: name?.trim() || 'a line',
          percent: '0',
          leftMinor: String(left),
          left: `${of ? `${of} ` : ''}${shareMoney(left)}`,
        });
      }
    }
  }
  return found.sort((a, b) => {
    const one = key(a.entityId, a.lineId);
    const other = key(b.entityId, b.lineId);
    return one === other ? 0 : one < other ? -1 : 1;
  });
}
type Rest = Awaited<ReturnType<typeof restOf>>;
/** One name for the lines and amounts a person was shown. */
const seenOf = (rest: Rest) =>
  createHash('sha256')
    .update(
      JSON.stringify(
        rest.map((one) => [one.entityId, one.lineId, one.leftMinor]),
      ),
    )
    .digest('hex');
/** Every type the figures of the rest are told from: these lines and the kinds
 * of bill that hold them, no other. One list of each has to be open. */
const restReads = (view: View, rest: Rest): readonly (readonly string[])[] =>
  [...new Set(rest.flatMap((one) => [one.entityId, ...one.typeIds]))].map(
    (type) => plainListsOf(view, new Set([type])),
  );
/** Whether one list of each type is open to this person. */
export async function opensEach(
  reads: readonly (readonly string[])[],
  mayOpen: (queryId: string) => Promise<boolean>,
): Promise<boolean> {
  for (const lists of reads) {
    let opens = false;
    for (const queryId of lists) opens ||= await mayOpen(queryId);
    if (!opens) return false;
  }
  return true;
}

/** What a page asks before the yes to a move that closes a record: read only,
 * nothing is held. The write asks again under its locks. */
export async function restAsked(
  scope: StandsScope,
  record: { readonly entityId: string; readonly recordId: string },
  move: BilledWrite['move'] & object,
): Promise<{
  readonly asked: RestAsked;
  /** What a person has to be able to read to be told: one list of each. */
  readonly reads: readonly (readonly string[])[];
}> {
  const own = stageBook(scope.view, scope.storage, record.entityId);
  if (!own || billedMove(own, move) !== 'closes')
    return { asked: { status: 'none' }, reads: [] };
  const records = await withWhatBelongs(scope, record, false);
  const lines = await billedLines(scope, records);
  // Of work of which nothing is billed it is told, not asked (`toldBefore`).
  const rest = lines.some((line) => line.stands)
    ? await restOf(scope, lines, records, record)
    : [];
  if (!rest.length) return { asked: { status: 'none' }, reads: [] };
  return {
    asked: {
      status: 'open',
      lines: rest.map(({ name, percent, left }) => ({ name, percent, left })),
      seen: seenOf(rest),
    },
    reads: restReads(scope.view, rest),
  };
}

/** The lists whose types those words are told from. */
export const toldReads = (
  view: View,
  storage: StorageTargetPayloadV1,
): readonly string[] => [
  ...billListsOf(view),
  ...plainListsOf(
    view,
    new Set(
      storage.relations.flatMap((r) =>
        agreedParents(view).has(r.relationId) ? [r.sourceEntityId] : [],
      ),
    ),
  ),
];
/** Whether this move is one a person is told of before the yes. */
export function toldOf(
  view: View,
  storage: StorageTargetPayloadV1,
  entityId: string,
  move: BilledWrite['move'] & object,
) {
  const own = stageBook(view, storage, entityId);
  return own && toldMove(own, move);
}
/** What a person reads before the yes to a move that is let go although work
 * is billed: this design does not say that it closes it or takes it back.
 * Read only; null when nothing is billed. */
export async function toldBefore(
  scope: StandsScope,
  record: { readonly entityId: string; readonly recordId: string },
  told: NonNullable<ReturnType<typeof toldMove>>,
  reader: InvoiceReader,
): Promise<string | null> {
  const { client, storage, view, company } = scope;
  const records = await withWhatBelongs(scope, record, false);
  const lines = await billedLines(scope, records);
  let stands = lines.filter((line) => line.stands);
  // Then it is asked, or refused.
  if (told !== 'rest' && told !== 'stands' && stands.length) return null;
  if (told === 'rest' || told === 'closes') {
    const rest = await restOf(
      scope,
      lines,
      records,
      told === 'closes' || stands.length ? record : null,
    );
    if (!rest.length) return null;
    return (await opensEach(restReads(view, rest), (queryId) =>
      reader.mayOpen(queryId, company),
    ))
      ? BILLED_STANDS.rest(rest)
      : BILLED_STANDS.restHidden;
  }
  if (told === 'cancels') {
    const linked: Records[] = [];
    for (const link of looseLinks(view, storage, record.entityId)) {
      const child = entityOf(storage, link.entityId);
      const here = billedRowsIn(child, company, record.recordId);
      const { rows } = await client.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${fulfillmentTable(child)}
          WHERE ${here.where} AND ${columnOf(storage, child, link.relationId)} = $1`,
        here.values,
      );
      linked.push({ entityId: link.entityId, ids: rows.map(({ id }) => id) });
    }
    stands = (await billedLines(scope, linked)).filter((line) => line.stands);
  }
  if (!stands.length) return null;
  return BILLED_STANDS.stays(
    await invoiceNamed(
      client,
      storage,
      {
        operation: view.projections.operation.payload,
        query: view.projections.query.payload,
      },
      stands.map((line) => line.lineId),
      reader,
    ),
    told === 'cancels',
  );
}

/** The record types that an action of theirs let on because of this link. */
function boundBy(
  view: View,
  storage: StorageTargetPayloadV1,
  entityId: string,
) {
  const targets = new Set(
    operationsOf(view).flatMap(({ effect }) =>
      effect.kind === 'transitionStateEffect' &&
      waitsOf(effect).some(
        (one) => one.sourceEntityId === entityId && one.whenNone !== 'allow',
      )
        ? [effect.entity.targetId]
        : [],
    ),
  );
  return [...targets].flatMap((target) => {
    const book = stageBook(view, storage, target);
    return book ? [{ entityId: target, book }] : [];
  });
}

const typeWords = (entityId: string) =>
  entityId
    .slice(entityId.indexOf(':entity.') + 8)
    .replace(/^custom_/u, '')
    .replace(/_/gu, ' ');

/** A record that still stands behind another one: not called off by its own
 * design, and not put away unfinished. */
async function standing(
  { client, storage, view, company }: StandsScope,
  waits: WaitsFor,
  parentId: string,
  but: string | null,
): Promise<{ readonly any: boolean; readonly cancelled: boolean }> {
  const linked = entityOf(storage, waits.entityId);
  const here = billedRowsIn(linked, company, parentId, but);
  const book = stageBook(view, storage, waits.entityId);
  const { rows } = await client.query<{
    state: string | null;
    archived: boolean;
  }>(
    `SELECT DISTINCT ${columnOf(storage, linked, waits.stateFieldId)}::text AS state,
            archived_at IS NOT NULL AS archived
       FROM ${fulfillmentTable(linked)}
      WHERE ${here.where} AND ${columnOf(storage, linked, waits.relationId)} = $1
        AND ($2::uuid IS NULL OR record_id <> $2)`,
    here.values,
  );
  return {
    any: rows.some(
      ({ state, archived }) =>
        state !== null &&
        !(book && isCancelled(book, state)) &&
        (!archived || !book || isFinished(book, state)),
    ),
    cancelled: rows.some(({ state }) =>
      state !== null && book ? isCancelled(book, state) : false,
    ),
  };
}

export interface BilledWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string;
  /** The move it makes, if it is one. */
  readonly move:
    | { readonly from: string; readonly to: string; readonly cancels: boolean }
    | undefined;
  /** Links it writes: another record, or none. */
  readonly links: Readonly<Record<string, unknown>>;
  /** A person's yes to never billing the rest, given on a page. */
  readonly rest: BilledRestYes | null;
}

/** What a write of billed work comes to: a refusal in words, a rest that a
 * person said will never be billed (to be kept), or neither. */
export type BilledAnswer =
  /** Said at once: the transaction can read nothing more. */
  | { readonly busy: string }
  | { readonly refused: string }
  | { readonly kept: string }
  | null;

/** A move, an archive or a change of a link that would leave something issued
 * and not credited without its work, or closes work billed in part. */
export async function refuseBilledMove(
  scope: StandsScope,
  write: BilledWrite,
  reader: InvoiceReader,
): Promise<BilledAnswer> {
  const { client, storage, view, company } = scope;
  const { move, label } = write;
  const archives = write.effectKind === 'archiveRecordEffect';
  const own = stageBook(view, storage, write.entityId);
  if (!own) return null;
  const kind = move ? billedMove(own, move) : null;
  /** What a record of another type rested on, and no longer would. */
  const bound =
    kind === 'cancels' || archives || !move
      ? boundBy(view, storage, write.entityId)
      : [];
  if (!kind && !bound.length) return null;
  const say = async (
    why: Parameters<typeof BILLED_STANDS.refused>[1],
    lines: readonly BilledLine[],
  ) => ({
    refused: BILLED_STANDS.refused(
      label,
      why,
      await invoiceNamed(
        client,
        storage,
        {
          operation: view.projections.operation.payload,
          query: view.projections.query.payload,
        },
        lines.map((line) => line.lineId),
        reader,
      ),
      // CANCELLED-CHARGES-1: a credit frees no charge that was billed ahead, so
      // the days before would never be billed: there only a void does.
      creditsLines(view, lines) && !billedAhead(view, storage, write.entityId),
    ),
  });
  let kept: string | null = null;
  try {
    if (kind) {
      // Issue holds the record it bills until it commits: it is seen here, or
      // waits for this move.
      const subject = entityOf(storage, write.entityId);
      const here = billedRowsIn(subject, company, write.recordId);
      await client.query(
        `SELECT 1 FROM ${fulfillmentTable(subject)}
          WHERE ${here.where} AND record_id = $1 FOR NO KEY UPDATE`,
        here.values,
      );
      const records = await withWhatBelongs(scope, write);
      const lines = await billedLines(scope, records);
      if (kind === 'closes') {
        // Work of which nothing is billed is closed as before: it is told.
        const rest = lines.some((line) => line.stands)
          ? await restOf(scope, lines, records, write)
          : [];
        if (rest.length) {
          if (
            !(await opensEach(restReads(view, rest), (queryId) =>
              reader.mayOpen(queryId, company),
            ))
          )
            return { refused: BILLED_STANDS.restWithheld(label) };
          if (!write.rest)
            return { refused: BILLED_STANDS.restRefused(label, rest) };
          if (write.rest.seen !== seenOf(rest))
            return { refused: BILLED_STANDS.restMoved(label, rest) };
          kept = restKept(
            rest.map(({ name, percent, left }) => ({ name, percent, left })),
            write.rest.reason,
          );
        }
      } else {
        const stands = lines.filter((line) => line.stands);
        if (stands.length) return await say('stands', stands);
      }
    }
    if (!bound.length) return kept === null ? null : { kept };
    const type = entityOf(storage, write.entityId);
    for (const { entityId, book } of bound) {
      const target = entityOf(storage, entityId);
      for (const one of new Map(
        book.moves
          .flatMap(({ waitsFor }) => waitsFor)
          .filter((waits) => waits.entityId === write.entityId)
          .map((waits) => [waits.relationId, waits]),
      ).values()) {
        const relinked = Object.hasOwn(write.links, one.relationId);
        if (!move && !archives && !relinked) continue;
        const link = columnOf(storage, type, one.relationId);
        const here = billedRowsIn(type, company, write.recordId);
        const { rows } = await client.query<{
          state: string | null;
          parent: string | null;
        }>(
          `SELECT ${columnOf(storage, type, one.stateFieldId)}::text AS state, ${link}::text AS parent
             FROM ${fulfillmentTable(type)} WHERE ${here.where} AND record_id = $1
              FOR NO KEY UPDATE`,
          here.values,
        );
        const { state, parent } = rows[0] ?? {};
        // One that was called off stands behind nothing.
        if (!state || !parent || isCancelled(own, state)) continue;
        // A finished one that is put away stands as before.
        if (archives && isFinished(own, state)) continue;
        if (!move && !archives && write.links[one.relationId] === parent)
          continue;
        const above = billedRowsIn(target, company, parent);
        const held = await client.query<{ state: string | null }>(
          `SELECT ${columnOf(storage, target, book.stateFieldId)}::text AS state
             FROM ${fulfillmentTable(target)} WHERE ${above.where} AND record_id = $1
              FOR NO KEY UPDATE NOWAIT`,
          above.values,
        );
        const at = held.rows[0]?.state;
        const waits = at
          ? restsOn(
              await bookOfRecord(scope, book, { entityId, recordId: parent }),
              at,
            ).find((x) => x.relationId === one.relationId)
          : undefined;
        if (
          !waits ||
          (await standing(scope, waits, parent, write.recordId)).any
        )
          continue;
        const lines = (
          await billedLines(scope, [{ entityId, ids: [parent] }])
        ).filter((line) => line.stands);
        if (lines.length)
          return await say(
            {
              behind: typeWords(entityId),
              work: typeWords(write.entityId),
            },
            lines,
          );
      }
    }
    return null;
  } catch (error) {
    if ((error as { code?: unknown }).code === '55P03')
      return { busy: BILLED_STANDS.busy(label) };
    throw error;
  }
}

/**
 * What a record was started for and no longer has: every record its stage
 * waited for was cancelled. The words for its type, or null. One that never
 * had any, from before its owner made the rule, is billed as before.
 */
export async function workGone(
  scope: StandsScope,
  record: { readonly entityId: string; readonly recordId: string },
  state: string | null,
): Promise<{ readonly entityId: string; readonly words: string } | null> {
  const book = stageBook(scope.view, scope.storage, record.entityId);
  if (!book || state === null) return null;
  for (const waits of restsOn(await bookOfRecord(scope, book, record), state)) {
    const left = await standing(scope, waits, record.recordId, null);
    if (!left.any && left.cancelled)
      return { entityId: waits.entityId, words: typeWords(waits.entityId) };
  }
  return null;
}

/** What a record is called, by its first text. */
export async function recordName(
  { client, storage, company }: StandsScope,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<string | null> {
  const entity = entityOf(storage, record.entityId);
  const text = nameColumnOf(entity);
  if (!text) return null;
  const here = billedRowsIn(entity, company, record.recordId);
  const { rows } = await client.query<{ name: string | null }>(
    `SELECT ${text}::text AS name FROM ${fulfillmentTable(entity)}
      WHERE ${here.where} AND record_id = $1`,
    here.values,
  );
  return rows[0]?.name?.trim() || null;
}

/** An amount of a line table that is an agreed price, and the button that
 * bills it. */
export interface AgreedLines {
  readonly relationId: string;
  readonly amountFieldId: string;
  readonly currency: Extract<
    DocumentGenerationDeclaration['target'],
    { readonly kind: 'bill' }
  >['currency'];
  readonly documentEntityId: string;
  readonly button: string;
  readonly lines: StorageTargetPayloadV1['entities'][number];
  /** Where only a marked line is one: the field, and the marks that count. */
  readonly marked: {
    readonly fieldId: string;
    readonly options: readonly string[];
  } | null;
}
/** The line tables whose amount is an agreed price: billed in shares, or
 * (STAGE-BILLS-1) where its owner marks a line as the agreed total. */
export const agreedLines = (
  view: View,
  storage: StorageTargetPayloadV1,
  entityId: string,
): readonly AgreedLines[] =>
  billButtonsOf(view, entityId).flatMap(({ target, label, rules }) => {
    const options = agreedOptions(rules);
    const billed =
      sharesOfTarget(target) ??
      (options.length &&
      target.kind === 'bill' &&
      target.lines.kind === 'relation'
        ? target.lines
        : null);
    if (!billed || target.kind !== 'bill') return [];
    const { relationId, amountFieldId } = billed;
    const from = storage.relations.find((r) => r.relationId === relationId);
    return [
      {
        relationId,
        amountFieldId,
        currency: target.currency,
        documentEntityId: target.documentEntityId,
        button: label,
        lines: entityOf(storage, from?.sourceEntityId ?? ''),
        marked: options.length
          ? { fieldId: rules!.marks!.fieldId, options }
          : null,
      },
    ];
  });

/** The line that holds an agreed price of this record, billed in shares by
 * another button than one that bills `except`; null when there is none. */
export async function agreedPriceOf(
  { client, storage, view, company }: StandsScope,
  record: { readonly entityId: string; readonly recordId: string },
  except: string | null,
  /** Only a total that is marked as one. */
  onlyMarked = false,
): Promise<{
  readonly entityId: string;
  readonly name: string;
  /** STAGE-BILLS-1: marked as the agreed total, and billed whole. */
  readonly total: boolean;
  /** Such a total of exactly 0.00: there is nothing to bill for it. */
  readonly nothing: boolean;
  readonly button: string;
  /** A part of it is on an issued bill. */
  readonly billed: boolean;
  /** Every line with such a price. */
  readonly lineIds: readonly string[];
} | null> {
  for (const agreed of agreedLines(view, storage, record.entityId)) {
    const { relationId, amountFieldId, lines, marked } = agreed;
    if (relationId === except || (onlyMarked && !marked)) continue;
    const here = billedRowsIn(
      lines,
      company,
      record.recordId,
      ...(marked ? [marked.options] : []),
    );
    const text = nameColumnOf(lines);
    const { rows } = await client.query<{
      id: string;
      name: string | null;
      nothing: boolean;
    }>(
      `SELECT record_id::text AS id, ${text ? `${text}::text` : 'NULL::text'} AS name,
              coalesce(${columnOf(storage, lines, amountFieldId)} = 0, false) AS nothing
         FROM ${fulfillmentTable(lines)}
        WHERE ${here.where} AND ${columnOf(storage, lines, relationId)} = $1
          AND archived_at IS NULL
          AND ${
            // A total of 0.00, or one not filled in, stands for the work too.
            marked
              ? `${columnOf(storage, lines, marked.fieldId)}::text = ANY($2::text[])`
              : `${columnOf(storage, lines, amountFieldId)} > 0`
          }
        ORDER BY record_id`,
      here.values,
    );
    if (rows[0])
      return {
        total: marked !== null,
        nothing: marked !== null && rows.every((row) => row.nothing),
        entityId: lines.entityId,
        name: rows[0].name?.trim() || 'a line of it',
        button: agreed.button,
        lineIds: rows.map(({ id }) => id),
        billed: (
          await asRuntime(client, () =>
            client.query<{ issued: boolean }>(
              marked
                ? `SELECT s.issued FROM unnest($2::uuid[]) l(id)
                    CROSS JOIN LATERAL platform.open_item_supplied_by_source($1, l.id) s
                    JOIN LATERAL platform.open_item_supplied_state(ARRAY[s.line_id]) origin ON origin.legal_entity_id=$3`
                : `SELECT s.issued FROM platform.open_item_shares_of($1,$2::uuid[]) s
                    JOIN LATERAL platform.open_item_supplied_state(ARRAY[s.line_id]) origin ON origin.sources#>>'{0,entityId}'=$3`,
              [
                marked ? lines.entityId : company,
                rows.map(({ id }) => id),
                marked ? company : lines.entityId,
              ],
            ),
          )
        ).rows.some(({ issued }) => issued),
      };
  }
  return null;
}

/** The record types `pressStop` tells of. */
export const pressStopReads = (
  view: View,
  storage: StorageTargetPayloadV1,
  entityId: string,
): readonly string[] => [
  ...actionsOf(view, entityId).flatMap((effect) =>
    waitsOf(effect).map((one) => one.sourceEntityId),
  ),
  ...agreedLines(view, storage, entityId).map(({ lines }) => lines.entityId),
];

/** Why a bill button bills nothing of a record that is in a stage it bills
 * in: the work it was started for is gone, or an agreed price covers it. */
export async function pressStop(
  scope: StandsScope,
  record: { readonly entityId: string; readonly recordId: string },
  { state, name }: { readonly state: string | null; readonly name: string },
  /** The table this button bills, none for clocked time; `agreed` for the
   * button of the agreed price itself. */
  bills: string | null,
  /** STAGE-BILLS-1: a button that marks extras works out for itself which of its
   * lines a marked total covers. */
  marksExtras = false,
): Promise<PressSentence | null> {
  const gone = await workGone(scope, record, state);
  if (gone)
    return {
      text: BILLED_STANDS.noWork(name, gone.words),
      plain:
        'This record is not billed: the work it was started for was cancelled.',
      about: [record.entityId, gone.entityId],
    };
  const agreed =
    bills === 'agreed' ? null : await agreedPriceOf(scope, record, bills);
  if (agreed?.total)
    return marksExtras
      ? null
      : {
          text: BILL_RULE_WORDS.allCovered(name, agreed.name),
          plain: BILL_RULE_WORDS.allCoveredPlain,
          about: [record.entityId, agreed.entityId],
        };
  return (
    agreed && {
      text: BILLED_STANDS.agreed(
        name,
        agreed.name,
        agreed.button,
        agreed.billed,
      ),
      plain: 'This record has an agreed price, so nothing is billed beside it.',
      about: [record.entityId, agreed.entityId],
    }
  );
}

/** The links of every table of agreed prices to its record. */
const agreedParents = (view: View): ReadonlySet<string> =>
  new Set(
    (
      (
        view.projections.surface.payload as {
          readonly documentGenerations?: readonly DocumentGenerationDeclaration[];
        }
      ).documentGenerations ?? []
    ).flatMap(({ target }) => sharesOfTarget(target)?.relationId ?? []),
  );
/** What Void may name: bills, and the records an agreed price belongs to. */
export const voidReadsOf = (
  view: View,
  storage: StorageTargetPayloadV1,
): readonly string[] => [
  ...billListsOf(view),
  ...plainListsOf(
    view,
    new Set(
      storage.relations.flatMap((r) =>
        agreedParents(view).has(r.relationId) ? [r.targetEntityId] : [],
      ),
    ),
  ),
];

/** The plain lists of every type of bill, by which one is named. */
export const billListsOf = (view: View): readonly string[] =>
  plainListsOf(
    view,
    new Set(
      invoiceTypesOf(view.projections.operation.payload, '').map(
        ({ item }) => item.entityId,
      ),
    ),
  );
function plainListsOf(
  view: View,
  types: ReadonlySet<string>,
): readonly string[] {
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly queryType?: string;
      readonly lifecycle?: string;
      readonly sourceEntityId?: string;
      readonly readModel?: unknown;
    }[];
  };
  return (queries ?? []).flatMap((q) =>
    q.queryType === 'list' &&
    q.lifecycle === 'active' &&
    !q.readModel &&
    types.has(q.sourceEntityId ?? '')
      ? [q.queryId]
      : [],
  );
}

/**
 * Why a bill with a share of an agreed price is not voided yet, in words: a
 * later share of the same line is issued on another bill and stands. Shares
 * start where the ones before them end, so they are taken back last first.
 * Null for every other bill. `inTurn` waits for the customer's turn, as an
 * Issue does, and is asked only where there are shares.
 */
export async function laterSharesStand(
  scope: StandsScope,
  itemId: string,
  itemType: string,
  inTurn: () => Promise<unknown>,
  reader: InvoiceReader,
  /** What the words say waits, when it is not the void of this bill. */
  waits?: string,
  /** CREDIT-FREES-1: only these lines of the bill are taken back. */
  only: readonly string[] | null = null,
): Promise<string | null> {
  const { client, storage, view, company } = scope;
  const types = invoiceTypesOf(view.projections.operation.payload, '');
  const unmatched =
    'The lines on this bill could not be matched. Check the bill before trying again.';
  const read = async () => {
    // A credit may take back one line. Check every line on the header
    // before assuming that another share on that ID is on this same bill.
    const { rows: supplied } = await asRuntime(client, () =>
      client.query<{ id: string; line: string; entity: string }>(
        `SELECT s.line_id::text AS id, s.sources#>>'{0,recordId}' AS line, s.sources#>>'{0,entityId}' AS entity
           FROM platform.open_item_supplied_of($1) s
          WHERE NOT s.released AND s.legal_entity_id=$2`,
        [itemId, company],
      ),
    );
    const bills = await suppliedBills(
      client,
      storage,
      types,
      company,
      supplied.map(({ id }) => id),
    );
    const mine = only
      ? supplied.filter(({ id }) => only.includes(id))
      : supplied;
    if (
      supplied.some(
        ({ id }) => bills.get(id)?.binding.item.entityId !== itemType,
      )
    )
      return null;
    if (!mine.length) return { mine, all: [] };
    const all = (
      await asRuntime(client, () =>
        // In the order they were supplied.
        client.query<{
          line_id: string;
          item_id: string;
          of: string;
          entity: string;
          issued: boolean;
        }>(
          `SELECT s.line_id::text, s.item_id::text, s.share_line_id::text AS of, s.issued,
                  origin.sources#>>'{0,entityId}' AS entity
             FROM platform.open_item_shares_of($1, $2::uuid[]) WITH ORDINALITY s
             JOIN LATERAL platform.open_item_supplied_state(ARRAY[s.line_id]) origin ON origin.item_id=s.item_id AND origin.legal_entity_id=$1
            ORDER BY s.ordinality`,
          [company, mine.map(({ line }) => line)],
        ),
      )
    ).rows;

    return { mine, all };
  };
  const before = await read();
  if (!before) return unmatched;
  if (!before.all.length) return null;
  await inTurn();
  const held = await read();
  if (!held || !held.mine.length) return unmatched;
  const { mine, all } = held;
  const own = new Set(mine.map(({ id }) => id));
  const later = new Map(
    all
      .filter(
        (row, at) =>
          row.issued &&
          row.item_id !== itemId &&
          all
            .slice(0, at)
            .some(
              (one) =>
                own.has(one.line_id) &&
                one.of === row.of &&
                one.entity === row.entity,
            ),
      )
      .map((row) => [row.line_id, row]),
  );
  if (!later.size) return null;
  const lines = await billedLines(
    scope,
    [...new Set(mine.map(({ entity }) => entity))].map((entityId) => ({
      entityId,
      ids: mine.flatMap((one) => (one.entity === entityId ? [one.line] : [])),
    })),
  );
  const stand = lines.filter((line) => line.stands && later.has(line.lineId));
  if (!stand.length) return null;
  // Shares of several records may stand on one bill, so the record is named.
  const names = new Set<string>();
  let told = true;
  for (const { of, entity: lineType } of stand.map((line) =>
    later.get(line.lineId)!,
  )) {
    const parent = storage.relations.find(
      (r) =>
        agreedParents(view).has(r.relationId) && r.sourceEntityId === lineType,
    );
    const header = parent && entityOf(storage, parent.targetEntityId);
    const text = header && nameColumnOf(header);
    if (!parent || !header || !text) {
      told = false;
      continue;
    }
    told &&= await opensEach(
      [plainListsOf(view, new Set([header.entityId]))],
      (queryId) => reader.mayOpen(queryId, company),
    );
    const { rows } = await client.query<{ name: string | null }>(
      `SELECT h.${text}::text AS name FROM ${fulfillmentTable(header)} h
         JOIN ${fulfillmentTable(entityOf(storage, lineType))} l
           ON (l.tenant_id, l.environment_id) = (h.tenant_id, h.environment_id)
          AND l.${columnOf(storage, entityOf(storage, lineType), parent.relationId)} = h.record_id
        WHERE h.tenant_id = north_star_internal.trusted_tenant_id()
          AND h.environment_id = north_star_internal.trusted_environment_id()
          AND h.legal_entity_id=$2 AND l.legal_entity_id=$2 AND l.record_id = $1`,
      [of, company],
    );
    const name = rows[0]?.name?.trim();
    if (name) names.add(name);
    else told = false;
  }
  return BILLED_STANDS.laterShares(
    told ? [...names] : null,
    await invoiceNamed(
      client,
      storage,
      {
        operation: view.projections.operation.payload,
        query: view.projections.query.payload,
      },
      stand.map((line) => line.lineId),
      reader,
    ),
    creditsLines(view, stand),
    waits,
  );
}
