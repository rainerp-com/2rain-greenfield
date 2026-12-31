/**
 * RETURN-CREDIT-1: what came back of one record's lines, which invoices billed
 * them, what is credited already, and so what a credit note would say. One
 * reading for the page, the review, the press (again under its locks) and the
 * Issue of such a credit. It names no record type: every name comes from the
 * compiled bindings, every column from the active storage.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  documentGenerationSchemas,
  returnCreditTerms,
  type DocumentGenerationCreditTarget,
  type DocumentGenerationDeclaration,
  type ReturnCreditTerms,
} from '../../canonical-model/src/document-generation.js';
import {
  countsAsCredit,
  creditUsedFor,
  isOpenItemIssue,
  isOpenItemIssueApply,
  isOpenItemTargetIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import {
  decimalUnits,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import {
  draftableNow,
  goodsOfAmount,
  goodsOfUsedAmount,
  loweredCredits,
  openAmounts,
  returnedCredits,
  unplacedCredits,
  type LoweredCredit,
  type LineCreditTaken,
  type UnplacedCredit,
} from '../../canonical-model/src/return-credit.js';
import {
  amountCreditSentence,
  usedAmountSentence,
  unplacedCreditSentence,
} from '../../canonical-model/src/taken-billing-words.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import type { PressSentence } from '../../runtime/src/press-notes.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  LineStockStorage,
  lineStockMachines,
  type LineStockMachines,
} from './line-stock-guard.js';
import { billKeyPrefix } from './docgen-bill.js';
import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { slipLinesOf } from './line-stock-hold.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readMinor, centsText } from '../../canonical-model/src/money-text.js';

/** The newest credits of the customer that are named; the rest is counted. */
const NAMED_CREDITS = 5;

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();
type CreditGeneration = DocumentGenerationDeclaration & {
  readonly target: DocumentGenerationCreditTarget;
};

/** What reading the credits of an invoice needs, whatever button asks. */
export interface CreditBooks {
  readonly credit: ReturnCreditTerms['credit'];
  /** What each credit type of the invoice stores as "came back". */
  readonly quantityOf: ReadonlyMap<string, string>;
  /** Every item type and every way one is used on another. */
  readonly items: ReadonlyMap<string, OpenItemTypeBinding>;
  readonly uses: readonly CreditUse[];
}

export interface ReturnCreditBinding extends ReturnCreditTerms, CreditBooks {
  readonly generation: CreditGeneration;
  readonly machines: LineStockMachines;
  readonly slipLineEntityId: string;
  /** The slip line's item and its lot or serial number, when it has one. */
  readonly slipItem: string;
  readonly slipNumber: string | undefined;
  /** BILL-TAKEN-1: how the claims of one record start; absent where its lines
   * are billed as ordered. */
  readonly claimsOf: ((recordId: string) => string) | undefined;
  /** The invoice line's own copy of the ordered quantity, when it has one. */
  readonly billedQuantityFieldId: string | undefined;
  /** What each credit type of the invoice stores as "came back". */
  readonly quantityOf: ReadonlyMap<string, string>;
  /** The operations that issue a credit of each type. */
  readonly issues: ReadonlyMap<string, readonly string[]>;
  /** Every item type and every way one is used on another. */
  readonly items: ReadonlyMap<string, OpenItemTypeBinding>;
  readonly uses: readonly CreditUse[];
  readonly catalog: unknown;
}
interface CreditUse {
  readonly application: {
    readonly entityId: string;
    readonly sourceRelationId: string;
    readonly targetRelationId: string;
    readonly amountFieldId: string;
  };
  readonly source: OpenItemTypeBinding;
  readonly target: OpenItemTypeBinding;
}

interface Projections {
  readonly operation: { readonly payload: unknown };
  readonly surface: { readonly payload: unknown };
}

/** One reading per pinned surface payload (the same for a whole release). */
const bound = new WeakMap<object, readonly ReturnCreditBinding[]>();

/** Every `credit` generation of the release, with all it names resolved. */
export function returnCreditBindings(
  projections: Projections,
): readonly ReturnCreditBinding[] {
  const { payload } = projections.surface;
  if (!payload || typeof payload !== 'object') return [];
  const known = bound.get(payload);
  if (known) return known;
  const read = readBindings(projections);
  bound.set(payload, read);
  return read;
}

/** Every item type of the release, how it is issued and used on another. */
export function creditBooks(catalog: unknown) {
  const items = new Map<string, OpenItemTypeBinding>();
  const issues = new Map<string, string[]>();
  const uses = new Map<string, CreditUse>();
  for (const op of parsePinnedOperationCatalog(catalog)) {
    const binding = 'openItem' in op ? op.openItem : undefined;
    if (!binding) continue;
    if (isOpenItemIssue(binding)) {
      items.set(binding.item.entityId, binding.item);
      issues.set(binding.item.entityId, [
        ...(issues.get(binding.item.entityId) ?? []),
        op.operationId,
      ]);
    }
    const apply =
      isOpenItemIssueApply(binding) || isOpenItemTargetIssue(binding)
        ? binding.apply
        : binding.bindingVersion === 'openItem.apply/v1'
          ? binding
          : undefined;
    if (apply) uses.set(apply.application.entityId, apply);
  }
  return {
    items,
    issues,
    uses: [...uses.values()],
    quantityOf: new Map<string, string>(),
  };
}

function readBindings(
  projections: Projections,
): readonly ReturnCreditBinding[] {
  const declared = (
    projections.surface.payload as { documentGenerations?: unknown } | null
  )?.documentGenerations;
  if (
    !Array.isArray(declared) ||
    !declared.some(
      (g) => (g as { target?: { kind?: string } }).target?.kind === 'credit',
    )
  )
    return [];
  const generations = GenerationsSchema.parse(declared);
  const catalog = projections.operation.payload;
  const operations = parsePinnedOperationCatalog(catalog);
  const { items, issues, uses } = creditBooks(catalog);
  const credits = generations.filter(
    (g): g is CreditGeneration => g.target.kind === 'credit',
  );
  return credits.map((generation) => {
    const take = operations.find(
      (o) => o.operationId === generation.target.takeOperationId,
    );
    const stock = (take as { lineStock?: LineStockBinding } | undefined)
      ?.lineStock;
    const terms = returnCreditTerms(
      items.values(),
      stock,
      generation.target,
      generation.sourceEntityId,
      generations,
    );
    if (typeof terms === 'string') throw new Error(terms);
    const issue = (
      operations.find(
        (o) => o.operationId === terms.stock.slip.issueOperation,
      ) as
        | {
            documentPosting?: {
              lines: { relation: string };
              roles: Record<string, string>;
            };
          }
        | undefined
    )?.documentPosting;
    if (!issue?.roles.item) throw new Error('credit for returns: no slip');
    const bill = generations.find(
      (g) =>
        g.target.kind === 'bill' &&
        (g.target.lines.kind === 'relation' ||
          g.target.lines.kind === 'taken') &&
        g.target.lines.relationId === terms.stock.host.lines &&
        g.target.documentEntityId === terms.credit.credits.invoice.entityId,
    );
    const copies =
      bill?.target.kind === 'bill' && bill.target.lines.kind === 'relation'
        ? (bill.target.lines.copy ?? [])
        : [];
    const billing = bill?.target.kind === 'bill' ? bill.target : undefined;
    return {
      ...terms,
      generation,
      claimsOf:
        bill && billing?.lines.kind === 'taken'
          ? (recordId) => billKeyPrefix(bill, billing, recordId)
          : undefined,
      machines: lineStockMachines(
        catalog,
        generation.target.takeOperationId,
        terms.stock,
      ),
      slipLineEntityId: issue.lines.relation
        .replace(':relation.', ':entity.')
        .replace(/_parent$/u, ''),
      slipItem: issue.roles.item,
      slipNumber: issue.roles.trackingNumber,
      billedQuantityFieldId: copies.find(
        (m) => m.from === terms.stock.host.quantity,
      )?.to,
      quantityOf: new Map(
        credits.map((g) => [
          g.target.documentEntityId,
          g.target.quantityFieldId,
        ]),
      ),
      issues,
      items,
      uses,
      catalog,
    };
  });
}

/** What one credit of the invoice's lines says, as it is stored. */
interface StoredCredit extends LineCreditTaken {
  readonly entityId: string;
  readonly recordId: string;
  readonly lineId: string;
  readonly invoiceLineId: string;
  readonly draft: boolean;
  /** Its number once it is issued. */
  readonly number: string;
  readonly issued: string;
}

export interface CreditDraftLine {
  readonly invoiceLineId: string;
  /** Null: an amount of money, for no goods (CREDIT-AHEAD-1). */
  readonly quantity: string | null;
  readonly cents: bigint;
  /** "2 EA of Seal kit came back": the item, and its numbers when it has any. */
  readonly words: string;
  /** TIME-PRICE-1: the part of a line that was worked out from the others. */
  readonly worked?: true;
}
export interface CreditDraft {
  readonly invoiceId: string;
  readonly number: string;
  readonly partyId: string;
  readonly currency: string;
  readonly invoiceDay: string;
  readonly lines: readonly CreditDraftLine[];
}
export interface ReturnCreditPlan {
  /** Null: there is no such record in this company. */
  readonly revision: number | null;
  readonly state: string | null;
  readonly recordName: string;
  /** Something of a line is back, credited or not. */
  readonly anythingBack: boolean;
  /** Goods came back that no credit names, and money was given back without
   * saying for what, or a draft is open: then nothing is said to be settled. */
  readonly unstated: boolean;
  readonly drafts: readonly CreditDraft[];
  /** What a customer is still to be given for these goods: the drafts, and
   * what their own bill cannot give (`UnplacedCredit`). */
  readonly owed: readonly {
    readonly partyId: string;
    readonly currency: string;
    readonly cents: bigint;
  }[];
  /** Every invoice the sentences and drafts are about. */
  readonly invoices: readonly {
    readonly recordId: string;
    readonly lineId: string;
  }[];
  readonly notes: readonly PressSentence[];
}

type Row = Record<string, string | null>;

/** Empty is nothing; what cannot be read in cents stops the press. */
const cents = (value: string | null): bigint => {
  const units = readMinor((value ?? '0').trim(), 2);
  if (units === null)
    throw new Error('credit for returns: not an amount in cents');
  return units;
};
export const amountCents = cents;
export { centsText };
const brief = (name: string) =>
  [...name].length > 60 ? `${[...name].slice(0, 59).join('')}…` : name;
const list = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
const are = (count: string) => (count === '1' ? 'is' : 'are');

class Reading<Books extends CreditBooks = ReturnCreditBinding> {
  readonly storage: LineStockStorage;
  readonly scope: readonly [string, string];
  constructor(
    readonly client: PoolClient,
    readonly target: StorageTargetPayloadV1,
    readonly binding: Books,
    context: { readonly tenantId: string; readonly environmentId: string },
    readonly company: string,
  ) {
    this.storage = new LineStockStorage(target);
    this.scope = [context.tenantId, context.environmentId];
  }

  /** Rows of one stored type of this company, its columns by short name. */
  async rows(
    entityId: string,
    cells: Readonly<Record<string, string>>,
    where: (at: (key: string) => string) => string,
    values: readonly unknown[],
    more = '',
  ): Promise<readonly Row[]> {
    const { storage: s } = this;
    const entity = s.entity(entityId);
    const at = (key: string) =>
      key.includes(':relation.')
        ? s.relation(entity, key)
        : s.column(entity, key);
    return (
      await this.client.query<Row>(
        `SELECT ${s.id(entity)}::text AS id, ${s.revision(entity)}::text AS revision,
                (${s.archived(entity)} IS NOT NULL)::text AS archived
                ${Object.entries(cells)
                  .map(([name, key]) => `, ${at(key)}::text AS ${name}`)
                  .join('')}
           FROM ${s.table(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${s.company(entity)}=$3::uuid
            AND ${where(at)} ${more}`,
        [...this.scope, this.company, ...values],
      )
    ).rows;
  }

  /** The text that names a record of a type an owner built. */
  nameOf(entityId: string): Readonly<Record<string, string>> {
    const name = `${entityId.replace(':entity.', ':field.')}_name`;
    return this.storage
      .entity(entityId)
      .columns.some((c) => c.canonicalFieldId === name)
      ? { name }
      : {};
  }
}

export const creditReading = (
  client: PoolClient,
  target: StorageTargetPayloadV1,
  books: CreditBooks,
  context: { readonly tenantId: string; readonly environmentId: string },
  company: string,
) => new Reading<CreditBooks>(client, target, books, context, company);

const liveOf = (item: OpenItemTypeBinding) => [
  item.states.open,
  item.states.partiallySettled,
  item.states.settled,
];

/**
 * The credits of these invoice lines, issued and drafted, of every credit
 * type of the invoice. `own` is left out.
 */
export async function lineCredits(
  r: Reading<CreditBooks>,
  invoiceLineIds: readonly string[],
  own?: string,
): Promise<readonly Omit<StoredCredit, 'issued'>[]> {
  const found: Omit<StoredCredit, 'issued'>[] = [];
  for (const creditor of r.binding.credit.credits.creditors) {
    const item = r.binding.items.get(creditor.entityId);
    if (!item) throw new Error('credit for returns: unknown credit type');
    const quantity = r.binding.quantityOf.get(creditor.entityId);
    const lines = await r.rows(
      creditor.lines.entityId,
      {
        header: creditor.lines.relationId,
        invoice_line: creditor.lineRelationId,
        amount: creditor.lines.amountFieldId,
        ...(quantity && { quantity }),
      },
      (at) => `${at(creditor.lineRelationId)} = ANY($4::uuid[])`,
      [invoiceLineIds],
    );
    const headers = new Map(
      (
        await r.rows(
          creditor.entityId,
          { state: creditor.stateFieldId, number: item.numberFieldId },
          () => 'record_id = ANY($4::uuid[])',
          [[...new Set(lines.map((l) => l.header))]],
        )
      ).map((h) => [h.id, h]),
    );
    for (const line of lines) {
      const header = headers.get(line.header!);
      if (line.archived === 'true' || !header || header.archived === 'true')
        continue;
      const draft = header.state === item.states.draft;
      if (
        line.header === own ||
        (!draft && !creditor.live.includes(header.state ?? ''))
      )
        continue;
      found.push({
        entityId: creditor.entityId,
        recordId: line.header!,
        lineId: line.id!,
        invoiceLineId: line.invoice_line!,
        draft,
        number: header.number ?? '',
        quantity:
          line.quantity === null || line.quantity === undefined
            ? null
            : decimalUnits(plain(line.quantity)),
        cents: cents(line.amount ?? null),
      });
    }
  }
  return found;
}

/** The same, with when each was issued: by its own change document (0097's
 * index), read as the ERP login, never as the module role. */
async function datedCredits(
  r: Reading,
  invoiceLineIds: readonly string[],
  own?: string,
): Promise<readonly StoredCredit[]> {
  const found = await withModuleRuntimeRole(r.client, () =>
    lineCredits(r, invoiceLineIds, own),
  );
  const issued = found.filter((c) => !c.draft);
  const at = new Map<string, string>();
  if (issued.length) {
    const { rows } = await r.client.query<{ id: string; at: string }>(
      `SELECT d.record_id AS id,
              to_char(min(d.recorded_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS at
         FROM platform.trust_business_change_documents d
        WHERE (d.tenant_id, d.environment_id) = ($1, $2)
          AND d.record_type = ANY($3::text[]) AND d.record_id = ANY($4::text[])
          AND d.action_id = ANY($5::text[])
        GROUP BY d.record_id`,
      [
        ...r.scope,
        [...new Set(issued.map((c) => c.entityId))],
        [...new Set(issued.map((c) => c.recordId))],
        [
          ...new Set(
            issued.flatMap((c) => r.binding.issues.get(c.entityId) ?? []),
          ),
        ],
      ],
    );
    for (const row of rows) at.set(row.id, row.at);
  }
  // One whose issue left no such document comes after every dated one, and
  // before the open drafts: only those are without a time.
  return found.map((c) => ({
    ...c,
    issued: c.draft ? '' : (at.get(c.recordId) ?? '}'),
  }));
}
/** A stored decimal arrives at its column's scale; its value is kept. */
const plain = (value: string) =>
  value.includes('.') ? value.replace(/\.?0+$/u, '') : value;

interface LineBack {
  readonly lineId: string;
  readonly number: string;
  readonly returned: bigint;
  readonly sentAgain: bigint;
  /** What the customer has of it now. */
  readonly out: bigint;
}

/** What confirmed returns put back, by line of the record. */
async function backOf(
  r: Reading,
  hostId: string,
): Promise<readonly LineBack[]> {
  const { stock, machines, catalog, generation } = r.binding;
  const slipLines = await slipLinesOf(
    r.client,
    r.target,
    r.storage,
    catalog,
    generation.target.takeOperationId,
    stock,
    machines,
    hostId,
    r.company,
  );
  const totals = new Map<string, Omit<LineBack, 'lineId' | 'number'>>();
  for (const line of slipLines) {
    if (line.slipState !== 'taken') continue;
    const taken = decimalUnits(line.quantity);
    const returned = line.returned
      ? taken
      : decimalUnits(line.returnedQuantity ?? '0');
    const had = totals.get(line.hostLineId);
    totals.set(line.hostLineId, {
      returned: (had?.returned ?? 0n) + returned,
      sentAgain:
        (had?.sentAgain ?? 0n) + returned - decimalUnits(line.notAgain ?? '0'),
      out: (had?.out ?? 0n) + taken - returned,
    });
  }
  for (const [line, { returned }] of totals)
    if (returned <= 0n) totals.delete(line);
  if (!totals.size) return [];
  const number = `${stock.host.lineEntity.replace(':entity.', ':field.')}_line_number`;
  return (
    await r.rows(
      stock.host.lineEntity,
      { number },
      () => 'record_id = ANY($4::uuid[])',
      [[...totals.keys()]],
      `ORDER BY ${r.storage.column(r.storage.entity(stock.host.lineEntity), number)}, record_id`,
    )
  ).map((line) => ({
    lineId: line.id!,
    number: line.number ?? '',
    ...totals.get(line.id!)!,
  }));
}

interface UnitBack {
  readonly slipLineId: string;
  readonly item: string;
  readonly unit: string;
  readonly number: string | null;
  readonly quantity: bigint;
}

/** Each part that came back of one line, the first return first. */
async function partsBack(
  r: Reading,
  hostLineId: string,
): Promise<readonly UnitBack[]> {
  const { storage: s, binding } = r;
  const { machines, stock, slipLineEntityId } = binding;
  const slipLine = s.entity(slipLineEntityId);
  const slip = s.entity(machines.slip.entityId);
  const back = s.entity(machines.back.entityId);
  const own = machines.back.lines;
  const ownLine = own && s.entity(own.entityId);
  const ns = stock.host.entity.split(':')[0]!;
  const item = r.target.entities.find(
    (e) => e.entityId === `${ns}:entity.item`,
  );
  const itemColumn = (suffix: string) =>
    `"${item!.columns.find((c) => c.canonicalFieldId === `${ns}:field.item_${suffix}`)!.physicalName}"`;
  const slipParent = r.target.relations.find(
    (x) =>
      x.sourceEntityId === slipLineEntityId &&
      x.targetEntityId === machines.slip.entityId,
  )!.relationId;
  const quantityField = (
    parsePinnedOperationCatalog(binding.catalog).find(
      (o) => o.operationId === stock.slip.issueOperation,
    ) as { documentPosting?: { roles: Record<string, string> } }
  ).documentPosting!.roles.quantity!;
  const returnedAt = `${machines.back.entityId.replace(':entity.', ':field.')}_returned_at`;
  const { rows } = await r.client.query<{
    slipLineId: string;
    item: string;
    unit: string;
    number: string | null;
    part: string | null;
    whole: string;
  }>(
    `SELECT sl.${s.id(slipLine)}::text AS "slipLineId", i.${itemColumn('name')}::text AS item, i.${itemColumn('base_unit')}::text AS unit,
            ${binding.slipNumber ? `sl.${s.column(slipLine, binding.slipNumber)}::text` : 'NULL::text'} AS number,
            ${
              own && ownLine
                ? `(SELECT trim_scale(sum(rl.${s.column(ownLine, own.quantityFieldId)}))::text
                      FROM ${s.table(ownLine)} rl
                     WHERE rl.${s.relation(ownLine, own.relationId)} = b.${s.id(back)}
                       AND rl.${s.relation(ownLine, own.originalLineId)} = sl.${s.id(slipLine)}
                       AND rl.${s.archived(ownLine)} IS NULL)`
                : 'NULL::text'
            } AS part,
            CASE WHEN ${
              own && ownLine
                ? `EXISTS (SELECT FROM ${s.table(ownLine)} rl WHERE rl.${s.relation(ownLine, own.relationId)} = b.${s.id(back)} AND rl.${s.archived(ownLine)} IS NULL)`
                : 'false'
            } THEN '0' ELSE trim_scale(sl.${s.column(slipLine, quantityField)})::text END AS whole
       FROM ${s.table(slipLine)} sl
       JOIN ${s.table(slip)} p ON p.${s.id(slip)} = sl.${s.relation(slipLine, slipParent)}
        AND p.${s.company(slip)} = sl.${s.company(slipLine)}
       JOIN ${s.table(back)} b ON b.${s.relation(back, machines.back.slipRelationId)} = p.${s.id(slip)}
        AND b.${s.company(back)} = p.${s.company(slip)}
       JOIN north_star_module."${item!.physicalTableName}" i
         ON i.tenant_id = sl.tenant_id AND i.environment_id = sl.environment_id
        AND i.record_id = sl.${s.relation(slipLine, binding.slipItem)}
      WHERE sl.tenant_id=$1 AND sl.environment_id=$2 AND sl.${s.company(slipLine)}=$3::uuid
        AND sl.${s.relation(slipLine, stock.slip.hostLine)} = $4::uuid
        AND p.${s.column(slip, machines.slip.stateFieldId)} = $5
        AND b.${s.column(back, machines.back.stateFieldId)} = $6
      ORDER BY b.${s.column(back, returnedAt)}, b.${s.id(back)}, 4, sl.${s.id(slipLine)}`,
    [
      ...r.scope,
      r.company,
      hostLineId,
      machines.slip.taken,
      machines.back.returned,
    ],
  );
  return rows.flatMap((row) => {
    const quantity = decimalUnits(row.part ?? row.whole);
    return quantity > 0n ? [{ ...row, quantity }] : [];
  });
}

/** "2 EA of Seal kit came back (number S1, S3)": the ones after `before`. */
function wordsBack(
  parts: readonly UnitBack[],
  before: bigint,
  quantity: bigint,
): string {
  let skip = before;
  let need = quantity;
  const numbers: string[] = [];
  for (const part of parts) {
    const passed = skip < part.quantity ? skip : part.quantity;
    skip -= passed;
    const here = part.quantity - passed;
    if (here <= 0n || need <= 0n) continue;
    need -= here < need ? here : need;
    if (part.number && !numbers.includes(part.number))
      numbers.push(part.number);
  }
  const [first] = parts;
  const said = `${unitsDecimal(quantity)} ${first?.unit ?? ''} of ${brief(first?.item ?? 'this line')} came back`;
  const named = numbers.length
    ? ` (number ${numbers.slice(0, 12).join(', ')}${numbers.length > 12 ? ` and ${String(numbers.length - 12)} more` : ''})`
    : '';
  return said.replace('  ', ' ') + named;
}

interface InvoiceRow {
  readonly id: string;
  readonly number: string;
  readonly state: string;
  readonly day: string;
  readonly party: string;
  readonly currency: string;
  readonly total: bigint;
  readonly archived: boolean;
}

/** The live invoice lines that bill these lines of these records. */
async function billedOn(
  r: Reading,
  hostLineIds: readonly string[],
  recordIds: readonly string[],
) {
  const { stock, credit, billedQuantityFieldId } = r.binding;
  const { invoice } = credit.credits;
  const issuedType = r.binding.items.get(invoice.entityId);
  if (!issuedType) throw new Error('credit for returns: unknown invoice type');
  // The core's own readers run as the ERP login, never as the module role.
  const claims = (
    await r.client.query<{
      host: string;
      line: string;
      source: string | null;
      quantity: string | null;
      slip_line: string | null;
      out: string | null;
    }>(
      `SELECT l.id::text AS host, b.line_id::text AS line,
              (SELECT x->>'revision' FROM jsonb_array_elements(s.sources) x
                WHERE x->>'recordId' = l.id::text LIMIT 1) AS source,
              NULL::text AS quantity, NULL::text AS slip_line, NULL::text AS out
         FROM unnest($1::uuid[]) l(id)
        CROSS JOIN LATERAL platform.open_item_supplied_by_source($2, l.id) b
        CROSS JOIN LATERAL platform.open_item_supplied_state(ARRAY[b.line_id]) s`,
      [hostLineIds, stock.host.lineEntity],
    )
  ).rows;
  // A line billed by what one slip took: its own quantity, and what of that
  // slip line is out by the stock movements themselves.
  if (r.binding.claimsOf)
    for (const recordId of recordIds) {
      const { rows } = await r.client.query<{
        line: string;
        quantity: string;
        slip_line: string;
        out: string;
      }>(
        `SELECT s.line_id::text AS line, trim_scale(s.quantity)::text AS quantity,
                s.quantity_line_id::text AS slip_line, trim_scale(o.quantity_out)::text AS out
           FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
          CROSS JOIN LATERAL north_star_internal.stock_line_out($2, ARRAY[s.quantity_line_id]) o
          WHERE NOT s.released AND s.quantity_line_id IS NOT NULL`,
        [DOCGEN_CAPABILITY, r.company, r.binding.claimsOf(recordId)],
      );
      for (const row of rows) {
        const claim = claims.find((one) => one.line === row.line);
        if (claim) Object.assign(claim, row);
      }
    }
  return withModuleRuntimeRole(r.client, async () => {
    const lines = await r.rows(
      invoice.lines.entityId,
      {
        header: invoice.lines.relationId,
        amount: invoice.lines.amountFieldId,
        ...(billedQuantityFieldId && { quantity: billedQuantityFieldId }),
      },
      () => 'record_id = ANY($4::uuid[])',
      [claims.map((c) => c.line)],
    );
    const invoices = (
      await r.rows(
        invoice.entityId,
        {
          number: issuedType.numberFieldId,
          state: invoice.stateFieldId,
          day: invoice.documentDateFieldId,
          party: invoice.counterpartyRelationId,
          currency: invoice.currencyFieldId,
          total: invoice.totalFieldId,
        },
        () => 'record_id = ANY($4::uuid[])',
        [[...new Set(lines.map((l) => l.header))]],
      )
    )
      .map((row): InvoiceRow => ({
        id: row.id!,
        number: row.number ?? '',
        state: row.state ?? '',
        day: row.day ?? '',
        party: row.party ?? '',
        currency: row.currency ?? '',
        total: cents(row.total ?? null),
        archived: row.archived === 'true',
      }))
      // The newest first: by its date, then by its number.
      .sort(
        (a, b) =>
          b.day.localeCompare(a.day) ||
          b.number.length - a.number.length ||
          b.number.localeCompare(a.number) ||
          a.id.localeCompare(b.id),
      );
    const hosts = new Map(
      (
        await r.rows(
          stock.host.lineEntity,
          { quantity: stock.host.quantity },
          () => 'record_id = ANY($4::uuid[])',
          [hostLineIds],
        )
      ).map((row) => [row.id!, row]),
    );
    const byId = new Map(lines.map((l) => [l.id!, l]));
    return {
      draftState: issuedType.states.draft,
      invoices,
      lines: claims.flatMap((claim) => {
        const line = byId.get(claim.line);
        if (!line || line.archived === 'true') return [];
        const host = hosts.get(claim.host)!;
        // What it billed: the claim's own quantity, the copy on the invoice
        // line, or the line itself while it is the one that was billed.
        const quantity =
          claim.quantity ??
          (billedQuantityFieldId
            ? line.quantity
            : claim.source === host.revision
              ? host.quantity
              : null);
        return [
          {
            hostLineId: claim.host,
            lineId: line.id!,
            invoiceId: line.header!,
            quantity:
              quantity === null || quantity === undefined
                ? null
                : decimalUnits(plain(quantity)),
            cents: cents(line.amount ?? null),
            slipLineId: claim.slip_line ?? undefined,
            // More can be out than this line still bills, never less than 0.
            ...(claim.out !== null && { out: above0(decimalUnits(claim.out)) }),
          },
        ];
      }),
    };
  });
}

/** What other credit notes took off one invoice, and what its lines gave. */
async function takenOffInvoice(r: Reading, invoiceId: string): Promise<bigint> {
  let taken = 0n;
  for (const creditor of r.binding.credit.credits.creditors) {
    const headers = await r.rows(
      creditor.entityId,
      { state: creditor.stateFieldId },
      (at) =>
        `${at(creditor.invoiceRelationId)} = $4::uuid AND archived_at IS NULL AND ${at(creditor.stateFieldId)} = ANY($5::text[])`,
      [invoiceId, creditor.live],
    );
    for (const line of await r.rows(
      creditor.lines.entityId,
      { amount: creditor.lines.amountFieldId },
      (at) =>
        `${at(creditor.lines.relationId)} = ANY($4::uuid[]) AND archived_at IS NULL`,
      [headers.map((h) => h.id)],
    ))
      taken += cents(line.amount ?? null);
  }
  const lined = new Set(
    r.binding.credit.credits.creditors.map((c) => c.entityId),
  );
  for (const { application, credit } of r.binding.credit.credits.uses) {
    if (lined.has(credit.entityId)) continue;
    for (const use of await r.rows(
      application.entityId,
      { amount: application.amountFieldId },
      (at) =>
        `${at(application.targetRelationId)} = $4::uuid AND archived_at IS NULL`,
      [invoiceId],
    ))
      taken += cents(use.amount ?? null);
  }
  return taken;
}

/** How much of these lines a credit can take back with its tax, or null for an
 * invoice issued without tax. `room` counts line credits by their lines. */
async function fitWithTax(
  r: Reading,
  invoiceId: string,
  room: bigint,
  lines: readonly { readonly invoiceLineId: string; readonly cents: bigint }[],
) {
  const { rows } = await r.client.query<{
    fit: {
      readonly room: string;
      readonly whole: string;
      readonly tax: string;
      readonly total: string;
      readonly amounts: readonly string[];
    } | null;
  }>('SELECT north_star_internal.tax_credit_fit($1,$2,$3,$4,$5) AS fit', [
    r.company,
    r.binding.credit.credits.invoice.entityId,
    invoiceId,
    centsText(above0(room)),
    JSON.stringify(
      lines.map((l) => ({
        line: l.invoiceLineId,
        amount: centsText(l.cents),
      })),
    ),
  ]);
  const fit = rows[0]?.fit;
  return fit
    ? {
        room: cents(fit.room),
        whole: cents(fit.whole),
        tax: cents(fit.tax),
        total: cents(fit.total),
        amounts: fit.amounts.map((amount) => cents(amount)),
      }
    : null;
}

/**
 * CREDIT-USED-ELSEWHERE-1: the customer's credit notes with typed lines, which
 * name no invoice line, wherever they were used. Any of them may be for these
 * goods already. Nothing ties them to the goods, so they warn and never
 * count. One dated before the invoices is named only while some is left.
 */
export async function typedCredits(
  r: Reading<CreditBooks>,
  drafts: readonly CreditDraft[],
): Promise<readonly PressSentence[]> {
  const found: {
    readonly day: string;
    readonly item: OpenItemTypeBinding;
    readonly currency: string;
    readonly note: Row;
  }[] = [];
  const invoiceType = r.binding.credit.credits.invoice.entityId;
  const asked = new Map<
    string,
    { party: string; currency: string; day: string }
  >();
  for (const d of drafts) {
    const key = `${d.partyId} ${d.currency}`;
    const had = asked.get(key);
    if (!had || d.invoiceDay < had.day)
      asked.set(key, {
        party: d.partyId,
        currency: d.currency,
        day: d.invoiceDay,
      });
  }
  for (const item of r.binding.items.values()) {
    if (
      item.direction !== 'receivable' ||
      item.side !== 'credit' ||
      !item.posting ||
      !countsAsCredit(item) ||
      item.credits
    )
      continue;
    for (const { party, currency, day } of asked.values()) {
      const notes = await r.rows(
        item.entityId,
        {
          number: item.numberFieldId,
          total: item.totalFieldId,
          state: item.stateFieldId,
          day: item.posting.documentDateFieldId,
        },
        (at) =>
          `${at(item.counterpartyRelationId)} = $4::uuid AND ${at(item.currencyFieldId)} = $5
           AND ${at(item.stateFieldId)} = ANY($6::text[]) AND archived_at IS NULL
           AND (${at(item.stateFieldId)} <> $7 OR ${at(item.posting!.documentDateFieldId)} >= $8::date)`,
        [party, currency, liveOf(item), item.states.settled, day],
      );
      for (const note of notes)
        found.push({ day: note.day ?? '', item, currency, note });
    }
  }
  found.sort(
    (a, b) =>
      b.day.localeCompare(a.day) || a.note.id!.localeCompare(b.note.id!),
  );
  // Where each was used is read only for those that are named.
  const named: { readonly words: string; readonly about: readonly string[] }[] =
    [];
  for (const { item, currency, note } of found.slice(0, NAMED_CREDITS)) {
    const used: string[] = [];
    const about = new Set([item.entityId]);
    for (const use of r.binding.uses) {
      if (use.source.entityId !== item.entityId) continue;
      const rows = await r.rows(
        use.application.entityId,
        { target: use.application.targetRelationId },
        (at) =>
          `${at(use.application.sourceRelationId)} = $4::uuid AND archived_at IS NULL`,
        [note.id],
      );
      if (!rows.length) continue;
      const how = creditUsedFor(use.target);
      if (how !== 'invoice') {
        used.push(
          how === 'paidBack' ? 'was paid back' : 'is held for a record',
        );
        continue;
      }
      about.add(use.target.entityId);
      const targets = await r.rows(
        use.target.entityId,
        { number: use.target.numberFieldId },
        () => 'record_id = ANY($4::uuid[])',
        [rows.map((row) => row.target)],
        'ORDER BY 1',
      );
      const own = (id: string | null) =>
        use.target.entityId === invoiceType &&
        drafts.some((d) => d.invoiceId === id);
      used.push(
        `was used on ${list(targets.map((t) => `${t.number ?? 'an invoice'}${own(t.id ?? null) ? ' itself' : ''}`))}`,
      );
    }
    named.push({
      words: `${note.number ?? 'A credit note'} of ${currency} ${centsText(cents(note.total ?? null))}, ${note.day ?? 'no date'}, ${used.length ? list(used) : 'is not used yet'}. It may already be for these goods.`,
      about: [...about],
    });
  }
  const plain =
    'This customer has another credit note that you may not read. It may already be for these goods: ask someone who may read it.';
  return [
    ...named.map((one) => ({
      text: one.words,
      plain,
      about: one.about,
    })),
    ...(found.length > NAMED_CREDITS
      ? [
          {
            text: `This customer has ${String(found.length - NAMED_CREDITS)} older credit notes that are not named here.`,
            plain,
            about: [...new Set(found.map((one) => one.item.entityId))],
          },
        ]
      : []),
  ];
}

/** The names of open drafts, as a person finds them. */
export async function draftNames(
  r: Reading<CreditBooks>,
  drafts: readonly { readonly entityId: string; readonly recordId: string }[],
): Promise<string> {
  const names: string[] = [];
  for (const entityId of new Set(drafts.map((d) => d.entityId)))
    for (const row of await r.rows(
      entityId,
      r.nameOf(entityId),
      () => 'record_id = ANY($4::uuid[])',
      [drafts.filter((d) => d.entityId === entityId).map((d) => d.recordId)],
      'ORDER BY 1',
    ))
      names.push(row.name ? `“${brief(row.name)}”` : 'one without a name');
  return list(names);
}

interface DraftCredit {
  readonly entityId: string;
  readonly recordId: string;
}

/** Drafts that name the invoice already, whichever lines they have so far. */
async function openDrafts(
  r: Reading,
  invoiceId: string,
): Promise<readonly DraftCredit[]> {
  const found: DraftCredit[] = [];
  for (const creditor of r.binding.credit.credits.creditors) {
    const draft = r.binding.items.get(creditor.entityId)!.states.draft;
    for (const row of await r.rows(
      creditor.entityId,
      {},
      (at) =>
        `${at(creditor.invoiceRelationId)} = $4::uuid AND ${at(creditor.stateFieldId)} = $5 AND archived_at IS NULL`,
      [invoiceId, draft],
    ))
      found.push({ entityId: creditor.entityId, recordId: row.id! });
  }
  return found;
}

const above0 = (value: bigint) => (value > 0n ? value : 0n);

/** The lines of invoices that are issued and not void. */
const liveLines = (
  r: Reading,
  billed: Awaited<ReturnType<typeof billedOn>>,
) => {
  const live = new Set(
    billed.invoices
      .filter(
        (i) =>
          !i.archived &&
          r.binding.credit.credits.invoice.live.includes(i.state),
      )
      .map((i) => i.id),
  );
  return billed.lines.filter((line) => live.has(line.invoiceId));
};

/** "CN-2 was lowered by 36.00 because CN-1 had already given that back." */
async function loweredWords(
  r: Reading,
  { lowered, by, cents: amount }: LoweredCredit<StoredCredit>,
): Promise<string> {
  const which = lowered.draft
    ? `The open draft ${await draftNames(r, [lowered])}`
    : lowered.number;
  return `${which} was lowered by ${centsText(amount)} because ${by.number} had already given that back.`;
}

type Billed = Awaited<ReturnType<typeof billedOn>>;

/** What a bill cannot give back of its own goods, and the way that works; it
 * names credits by number, so it is told only to who may read those. */
function unplacedNote(
  { invoices, lines }: Billed,
  {
    lineId,
    cents: left,
    given,
    because,
    on,
  }: Omit<UnplacedCredit<StoredCredit>, 'credit'>,
  about: readonly string[],
): PressSentence {
  const invoiceOf = (id: string) =>
    invoices.find(
      (i) => i.id === lines.find((l) => l.lineId === id)!.invoiceId,
    )!;
  const bill = (id: string) => invoiceOf(id).number;
  return {
    text: unplacedCreditSentence({
      currency: invoiceOf(lineId).currency,
      bill: bill(lineId),
      cents: left,
      given: given.map(({ by, cents: amount }) => ({
        number: by.number,
        cents: amount,
      })),
      because: because.map((b) => ({
        number: b.by.number,
        cents: b.cents,
        bill: bill(b.lineId),
      })),
      on: on.map((o) => ({ bill: bill(o.lineId), cents: o.cents })),
    }),
    plain:
      'Some of these goods cannot be credited on their own invoice, because of a credit note that you may not read. Ask someone who may read credit notes.',
    about: [
      ...new Set([
        ...about,
        ...[...given, ...because].map(({ by }) => by.entityId),
      ]),
    ],
  };
}

export async function lockRow(
  r: Reading<CreditBooks>,
  entityId: string,
  id: string,
  mode: 'NO KEY UPDATE' | 'SHARE' = 'NO KEY UPDATE',
) {
  const entity = r.storage.entity(entityId);
  await r.client.query(
    `SELECT 1 FROM ${r.storage.table(entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND ${r.storage.company(entity)}=$3::uuid
        AND ${r.storage.id(entity)}=$4::uuid FOR ${mode}`,
    [...r.scope, r.company, id],
  );
}

export interface PlanRequest {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly context: {
    readonly tenantId: string;
    readonly environmentId: string;
  };
  readonly binding: ReturnCreditBinding;
  readonly company: string;
  readonly recordId: string;
  /** Lock the record and these invoices first, in the order an Issue does. */
  readonly lock?: readonly string[];
}

export async function planReturnCredit(
  request: PlanRequest,
): Promise<ReturnCreditPlan> {
  const { client, storage, context, binding, company, recordId } = request;
  const r = new Reading(client, storage, binding, context, company);
  const { stock, credit, generation } = binding;
  const { invoice } = credit.credits;
  const state = (
    parsePinnedOperationCatalog(binding.catalog).find(
      (op) =>
        op.effect.kind === 'transitionStateEffect' &&
        op.effect.entity.targetId === stock.host.entity,
    )?.effect as { stateFieldId?: string } | undefined
  )?.stateFieldId;
  const [head, back] = await withModuleRuntimeRole(client, async () => {
    // The record first (a return being confirmed holds it), then the
    // invoices in record order (an Issue of a credit holds its invoice).
    if (request.lock) {
      await lockRow(r, stock.host.entity, recordId);
      for (const id of [...request.lock].sort())
        await lockRow(r, invoice.entityId, id);
    }
    const [row] = await r.rows(
      stock.host.entity,
      { ...r.nameOf(stock.host.entity), ...(state && { state }) },
      () => 'record_id = $4::uuid AND archived_at IS NULL',
      [recordId],
    );
    return [row, row ? await backOf(r, recordId) : []] as const;
  });
  const recordName = brief(head?.name ?? generation.label);
  const nothing = {
    revision: head ? Number(head.revision) : null,
    state: head?.state ?? null,
    recordName,
    anythingBack: back.length > 0,
    unstated: false,
    drafts: [],
    owed: [],
    invoices: [],
    notes: [],
  };
  if (!head || !back.length) return nothing;
  const billed = await billedOn(
    r,
    back.map((line) => line.lineId),
    [recordId],
  );
  const numberOf = new Map(billed.invoices.map((i) => [i.id, i]));
  const live = liveLines(r, billed);
  const credits = await datedCredits(
    r,
    live.map((line) => line.lineId),
  );
  return withModuleRuntimeRole(client, async () => {
    const about = [invoice.entityId, invoice.lines.entityId];
    const ofInvoice = (text: string, plainly: string): PressSentence => ({
      text,
      plain: plainly,
      about,
    });
    /** A sentence that tells about credits: only for who may read those too. */
    const ofCredits = (
      text: string,
      plainly: string,
      of: readonly { readonly entityId: string }[],
    ): PressSentence => ({
      text,
      plain: plainly,
      about: [...new Set([...about, ...of.map((c) => c.entityId)])],
    });
    const notes: PressSentence[] = [];
    const onDraft = billed.lines.filter((line) => {
      const on = numberOf.get(line.invoiceId);
      return on && !on.archived && on.state === billed.draftState;
    });
    const blocked = new Map<
      string,
      { readonly names: string; readonly drafts: readonly DraftCredit[] }
    >();
    for (const id of new Set(live.map((line) => line.invoiceId))) {
      const drafts = await openDrafts(r, id);
      if (drafts.length)
        blocked.set(id, { names: await draftNames(r, drafts), drafts });
    }
    const lines = new Map<string, CreditDraftLine[]>();
    const again = new Set<'bySlip' | 'whole'>();
    let open = false;
    const owed = new Map<string, ReturnCreditPlan['owed'][number]>();
    const owe = (partyId: string, currency: string, more: bigint) => {
      const key = `${partyId} ${currency}`;
      if (more > 0n)
        owed.set(key, {
          partyId,
          currency,
          cents: (owed.get(key)?.cents ?? 0n) + more,
        });
    };
    const held = new Set<string>();
    for (const line of back) {
      const name = `Line ${line.number}`;
      const on = billed.invoices.flatMap((i) =>
        live.filter(
          (b) => b.invoiceId === i.id && b.hostLineId === line.lineId,
        ),
      );
      const asked = on.map((b) => ({
        ...b,
        credits: credits.filter((c) => c.invoiceLineId === b.lineId),
      }));
      const worked = returnedCredits(line, asked);
      if (worked.status === 'unknown') {
        notes.push(
          ofInvoice(
            `${name} was changed after ${list(on.map((b) => numberOf.get(b.invoiceId)!.number))} billed it, so how many were billed is not known. Nothing is drafted for it: enter its credit by hand.`,
            'A line was changed after it was billed. Nothing is drafted for it.',
          ),
        );
        continue;
      }
      if (worked.unbilled > 0n) {
        const count = unitsDecimal(worked.unbilled);
        const waiting = onDraft.some((b) => b.hostLineId === line.lineId);
        notes.push(
          ofInvoice(
            waiting
              ? `${name}: ${count} that came back ${are(count)} on an invoice that is still a draft. Nothing was billed for ${count === '1' ? 'it' : 'them'}: correct that draft instead.`
              : `${name}: nothing was billed for ${count} that came back, so there is nothing to credit for ${count === '1' ? 'it' : 'them'}.`,
            'Nothing was billed for some of what came back.',
          ),
        );
      }
      if (worked.outAgain > 0n) {
        const count = unitsDecimal(worked.outAgain);
        notes.push(
          ofInvoice(
            `${name}: ${count} that came back ${count === '1' ? 'was' : 'were'} sent again and ${are(count)} with the customer on the same bill, so ${count === '1' ? 'it is' : 'they are'} not credited.`,
            'Some of what came back was sent again and is not credited.',
          ),
        );
      }
      const counted = unitsDecimal(
        worked.credited < line.returned ? worked.credited : line.returned,
      );
      const mine = asked.flatMap((b) => b.credits);
      if (worked.credited > 0n)
        notes.push(
          ofCredits(
            `${name}: ${counted} of ${unitsDecimal(line.returned)} that came back ${are(counted)} on a credit note already.`,
            'Some of what came back is on a credit note already.',
            mine,
          ),
        );
      const currency = numberOf.get(on[0]?.invoiceId ?? '')?.currency ?? '';
      // An amount that lowered a credit already is used: its way out is gone,
      // and voiding it now would take the same money off twice.
      const lowered = loweredCredits(asked);
      const said = new Set<string>();
      for (const pair of lowered) {
        const words = await loweredWords(r, pair);
        if (said.has(words)) continue;
        said.add(words);
        notes.push(
          ofCredits(
            words,
            'A credit note was lowered because an earlier one had already given some of it back.',
            [pair.lowered, pair.by],
          ),
        );
      }
      if (worked.credited > 0n && worked.taken < worked.worth) {
        const count = unitsDecimal(worked.credited);
        notes.push(
          ofCredits(
            `${name}: ${count} ${are(count)} credited for ${currency} ${centsText(worked.taken)}; ${count === '1' ? 'it was' : 'they were'} billed at ${currency} ${centsText(worked.worth)}.`,
            'Some of what came back is credited for less than it was billed at.',
            mine,
          ),
        );
      }
      const parts = worked.due.length ? await partsBack(r, line.lineId) : [];
      const bySlip = on.some((b) => b.out !== undefined);
      if (
        !bySlip &&
        new Set(on.map((b) => b.invoiceId)).size > 1 &&
        worked.due.length
      )
        notes.push(
          ofInvoice(
            `${name} is on ${list(on.map((b) => numberOf.get(b.invoiceId)!.number))}. The newest is credited first, up to what it billed.`,
            'A line is on several invoices. The newest is credited first.',
          ),
        );
      // An open draft of an amount may still be removed, and one that was
      // lowered keeps its cents whatever is issued before it: nothing of the
      // line is drafted beside either, on any invoice.
      const now = draftableNow(worked, (id) => blocked.has(id));
      if (now.held) {
        for (const c of worked.waits)
          held.add(live.find((b) => b.lineId === c.invoiceLineId)!.invoiceId);
        for (const due of worked.due)
          if (blocked.has(due.invoiceId)) held.add(due.invoiceId);
        continue;
      }
      const drafted = now.due;
      // Too low because the bill itself has no more: said before the yes.
      const limited = worked.rest.filter((one) =>
        one.credit
          ? one.cents > 0n
          : drafted.some((due) => due.lineId === one.lineId),
      );
      const proposed = limited.filter((one) => one.credit === null);
      for (const one of limited) {
        const bill = numberOf.get(
          on.find((b) => b.lineId === one.lineId)!.invoiceId,
        )!;
        owe(bill.party, bill.currency, one.cents);
        notes.push(
          unplacedNote(billed, one, [...about, ...mine.map((c) => c.entityId)]),
        );
      }
      open ||= limited.some((one) => one.cents > 0n);
      const lower =
        drafted.reduce((sum, due) => sum + due.full - due.cents, 0n) -
        proposed.reduce((sum, one) => sum + one.cents, 0n);
      for (const due of worked.due)
        if (blocked.has(due.invoiceId)) held.add(due.invoiceId);
      if (lower > 0n) {
        open = true;
        const amounts = openAmounts(asked).filter((c) => !c.credit.draft);
        let left = lower;
        const makes = drafted.some((due) => due.cents > 0n);
        for (const { credit: c, left: unused, used } of amounts) {
          const taken = unused < left ? unused : left;
          if (taken <= 0n) continue;
          left -= taken;
          // It gave what the bill could not: named above, to be left alone.
          const gave = proposed
            .flatMap((one) => one.given)
            .reduce((sum, g) => sum + (g.by === c ? g.cents : 0n), 0n);
          if (gave >= taken) continue;
          const goods = goodsOfAmount(c.invoiceLineId, drafted, asked);
          const quantity = goods.reduce(
            (sum, due) => sum + (due.taken ? due.quantity : 0n),
            0n,
          );
          const amount = `${currency} ${centsText(taken)} of ${c.number}`;
          notes.push(
            ofCredits(
              [
                ...(used
                  ? []
                  : [
                      amountCreditSentence(
                        [{ number: c.number, cents: c.cents }],
                        unitsDecimal(quantity),
                        goods.some((due) => due.left),
                        goods.every((due) => due.lineId === c.invoiceLineId)
                          ? []
                          : goods.map((due) => ({
                              bill: numberOf.get(due.invoiceId)!.number,
                              quantity: unitsDecimal(due.quantity),
                              taken: due.taken,
                              left: due.left,
                            })),
                      ),
                    ]),
                makes
                  ? `${amount} is taken off the draft.${used ? '' : ` Either void ${c.number} first, or issue the draft and leave ${c.number} as it is.`}`
                  : `${amount} is taken off, and then nothing is left to give back for ${unitsDecimal(quantity)}.`,
              ].join(' ') +
                (used
                  ? usedAmountSentence(
                      c.number,
                      goodsOfUsedAmount(c.invoiceLineId, drafted, asked).map(
                        (due) => ({
                          bill: numberOf.get(due.invoiceId)!.number,
                          quantity: unitsDecimal(due.quantity),
                        }),
                      ),
                    )
                  : ''),
              'A credit note that you may not read took back an amount of a line without saying how many came back. Ask someone who may read credit notes.',
              [c],
            ),
          );
        }
        if (left > 0n)
          notes.push(
            ofCredits(
              `${name}: earlier credits took back ${currency} ${centsText(left)} more than their goods were billed at. It is taken off.`,
              'An earlier credit is taken off.',
              mine,
            ),
          );
      }
      // Counted from the first return on, across the line's invoices.
      let before = worked.credited;
      for (const due of worked.due) {
        const at = before;
        before += due.quantity;
        if (blocked.has(due.invoiceId) || due.cents <= 0n) continue;
        if (due.cents > due.full)
          notes.push(
            ofInvoice(
              `${name}: ${unitsDecimal(due.quantity)} on ${numberOf.get(due.invoiceId)!.number} ${are(unitsDecimal(due.quantity))} drafted for ${currency} ${centsText(due.cents)}, above the ${currency} ${centsText(due.full)} billed for ${unitsDecimal(due.quantity) === '1' ? 'it' : 'them'}, because another invoice of the line has no more left to credit.`,
              'One invoice is credited for more because another has no more left to credit.',
            ),
          );
        if (line.sentAgain > 0n) again.add(bySlip ? 'bySlip' : 'whole');
        lines.set(due.invoiceId, [
          ...(lines.get(due.invoiceId) ?? []),
          {
            invoiceLineId: due.lineId,
            quantity: unitsDecimal(due.quantity),
            cents: due.cents,
            words: bySlip
              ? wordsBack(
                  parts.filter(
                    (part) =>
                      part.slipLineId ===
                      on.find((b) => b.lineId === due.lineId)!.slipLineId,
                  ),
                  due.before,
                  due.quantity,
                )
              : wordsBack(parts, at, due.quantity),
          },
        ]);
      }
    }
    for (const [id, { names, drafts: found }] of blocked)
      if (
        held.has(id) ||
        credits.some(
          (c) =>
            c.draft &&
            live.some(
              (b) => b.lineId === c.invoiceLineId && b.invoiceId === id,
            ),
        )
      )
        notes.push(
          ofCredits(
            `${numberOf.get(id)!.number} has an open draft credit already: ${names}. Issue or remove it first; no second one is made.`,
            'An open draft credit for these goods exists already.',
            found,
          ),
        );
    const drafts: CreditDraft[] = [];
    for (const one of billed.invoices) {
      const wanted = lines.get(one.id);
      if (!wanted) continue;
      // Every credit of the invoice counts, of any kind (CREDIT-PART-1).
      let room = one.total - (await takenOffInvoice(r, one.id));
      const total = wanted.reduce((sum, l) => sum + l.cents, 0n);
      // SALES-TAX-T3A: what is left holds tax and the lines do not, so the
      // database says how much of them fits with their own tax.
      const taxed = await fitWithTax(r, one.id, room, wanted);
      if (taxed && taxed.whole > taxed.room)
        notes.push(
          ofInvoice(
            `Only ${one.currency} ${centsText(taxed.room)} of ${one.number} is left to credit, sales tax included; the goods were billed at ${one.currency} ${centsText(taxed.whole)} with tax.${
              taxed.total > 0n
                ? ` The draft takes back ${one.currency} ${centsText(taxed.total - taxed.tax)} before tax, ${one.currency} ${centsText(taxed.total)} with it${taxed.total < taxed.room ? ': one cent more would not fit' : ''}.`
                : ''
            }`,
            'An invoice has less left to credit than the goods were billed at.',
          ),
        );
      else if (!taxed && total > room)
        notes.push(
          ofInvoice(
            `Only ${one.currency} ${centsText(room > 0n ? room : 0n)} of ${one.number} is left to credit; the goods were billed at ${one.currency} ${centsText(total)}.`,
            'An invoice has less left to credit than the goods were billed at.',
          ),
        );
      const fitted = wanted.flatMap((l, at) => {
        const most = taxed ? taxed.amounts[at]! : room;
        const taken = l.cents < most ? l.cents : most;
        if (taken <= 0n) return [];
        room -= taken;
        return [{ ...l, cents: taken }];
      });
      owe(
        one.party,
        one.currency,
        taxed?.total ?? fitted.reduce((sum, l) => sum + l.cents, 0n),
      );
      if (fitted.length)
        drafts.push({
          invoiceId: one.id,
          number: one.number,
          partyId: one.party,
          currency: one.currency,
          invoiceDay: one.day,
          lines: fitted,
        });
    }
    if (again.has('whole') && drafts.length)
      notes.push(
        ofInvoice(
          'Some of these goods are to be sent again. Sending them again bills nothing by itself: the line stays billed. To charge for them, add a new line.',
          'Goods that are sent again are not billed again by themselves.',
        ),
      );
    if (again.has('bySlip') && drafts.length)
      notes.push(
        ofInvoice(
          'Some of these goods are to be sent again. They leave on a new slip, and that slip is billed for them by the billing button.',
          'Goods that are sent again are billed by their new slip.',
        ),
      );
    // Said to a person; the reading under the locks only compares the drafts.
    if (drafts.length && !request.lock)
      notes.push(...(await typedCredits(r, drafts)));
    return {
      ...nothing,
      unstated: open || held.size > 0,
      drafts,
      owed: [...owed.values()],
      invoices: billed.invoices.flatMap((i) => {
        const line = billed.lines.find((l) => l.invoiceId === i.id);
        return line ? [{ recordId: i.id, lineId: line.lineId }] : [];
      }),
      notes,
    };
  });
}

type CreditRequest = Omit<PlanRequest, 'recordId' | 'lock'> & {
  readonly creditId: string;
};

/** The lines of one credit that are not archived, and the record's lines that
 * their invoice lines bill. */
async function ownLines(r: Reading, creditId: string) {
  const { stock, credit, generation } = r.binding;
  const lines = await withModuleRuntimeRole(r.client, () =>
    r.rows(
      credit.lines.entityId,
      {
        invoice_line: credit.credits.lineRelationId,
        quantity: generation.target.quantityFieldId,
      },
      (at) =>
        `${at(credit.lines.relationId)} = $4::uuid AND archived_at IS NULL`,
      [creditId],
    ),
  );
  const { rows } = await r.client.query<{ host: string }>(
    `SELECT DISTINCT x->>'recordId' AS host
       FROM platform.open_item_supplied_state($1::uuid[]) s
      CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
      WHERE NOT s.released AND x->>'entityId' = $2 ORDER BY 1`,
    [lines.map((line) => line.invoice_line), stock.host.lineEntity],
  );
  return { lines, hosts: rows.map((row) => row.host) };
}

/**
 * The lines the button made. It writes them together with the credit; a line
 * that a person or an import adds is an operation of its own and has its own
 * first change document.
 */
async function madeByButton(
  r: Reading,
  lineIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const { rows } = await r.client.query<{ id: string }>(
    `SELECT l.id FROM unnest($4::text[]) l(id)
      WHERE NOT EXISTS (
        SELECT FROM platform.trust_business_change_documents d
         WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id, d.revision)
             = ($1::uuid, $2::uuid, $3, l.id, 1))`,
    [...r.scope, r.binding.credit.lines.entityId, lineIds],
  );
  return new Set(rows.map((row) => row.id));
}

/** The record each of these lines stands on. */
const recordsOf = async (r: Reading, hosts: readonly string[]) =>
  withModuleRuntimeRole(r.client, () =>
    r.rows(
      r.binding.stock.host.lineEntity,
      { header: r.binding.stock.host.lines },
      () => 'record_id = ANY($4::uuid[])',
      [hosts],
    ),
  );

/** What the review of a credit says beside its lines, or why it is refused. */
export type ReturnedQuantity =
  | { readonly problem: string }
  | { readonly problem: null; readonly notes: readonly PressSentence[] };

/**
 * At the review of a credit and again at its Issue, under the locks of the
 * credit and its invoice. A line the button drafted never says more than came
 * back and is not on another credit note. A person may credit goods that are
 * still with the customer (lost, broken, "keep it"): that is said, not
 * refused. Nobody credits more than was billed.
 */
export async function returnedQuantity(
  request: CreditRequest,
): Promise<ReturnedQuantity> {
  const { client, storage, context, binding, company, creditId } = request;
  const r = new Reading(client, storage, binding, context, company);
  const { invoice } = binding.credit.credits;
  const { lines: own, hosts } = await ownLines(r, creditId);
  const stated = own.filter((line) => line.quantity !== null);
  if (stated.some((line) => decimalUnits(plain(line.quantity!)) <= 0n))
    return {
      problem:
        'The quantity that came back cannot be below zero, or zero. Leave it empty if this credit is only a price reduction.',
    };
  if (!hosts.length) return { problem: null, notes: [] };
  const button = await madeByButton(
    r,
    stated.map((line) => line.id!),
  );
  const records = await recordsOf(r, hosts);
  const billed = await billedOn(r, hosts, [
    ...new Set(records.map((row) => row.header!)),
  ]);
  const live = liveLines(r, billed);
  const credits = await datedCredits(
    r,
    live.map((line) => line.lineId),
  );
  return withModuleRuntimeRole(client, async () => {
    const notes: PressSentence[] = [];
    for (const recordId of new Set(records.map((row) => row.header!))) {
      const back = new Map(
        (await backOf(r, recordId)).map((line) => [line.lineId, line]),
      );
      for (const { id: host } of records.filter((x) => x.header === recordId)) {
        const mine = live.filter((l) => l.hostLineId === host);
        const ids = new Set(mine.map((l) => l.lineId));
        const said = (of: typeof stated) =>
          of
            .filter((line) => ids.has(line.invoice_line!))
            .reduce(
              (sum, line) => sum + decimalUnits(plain(line.quantity!)),
              0n,
            );
        const says = said(stated);
        const others = credits.filter(
          (c) => ids.has(c.invoiceLineId) && !c.draft,
        );
        const before = others.reduce((sum, c) => sum + (c.quantity ?? 0n), 0n);
        const left = above0((back.get(host!)?.returned ?? 0n) - before);
        // By slip: what came back of the very slip a line bills.
        const settled = (line: (typeof mine)[number]) =>
          others
            .filter((c) => c.invoiceLineId === line.lineId)
            .reduce((sum, c) => sum + (c.quantity ?? 0n), 0n);
        const ofSlip = (line: (typeof mine)[number]) =>
          above0(line.quantity! - settled(line) - line.out!);
        const bySlip = mine.filter((line) => line.out !== undefined);
        const byButton = stated.filter((line) => button.has(line.id!));
        const [drafted, count] = bySlip
          .map(
            (line) =>
              [
                said(byButton.filter((x) => x.invoice_line === line.lineId)),
                unitsDecimal(ofSlip(line)),
              ] as const,
          )
          .find(([asked], k) => asked > ofSlip(bySlip[k]!)) ?? [
          bySlip.length ? 0n : said(byButton),
          unitsDecimal(left),
        ];
        if (drafted > (bySlip.length ? 0n : left)) {
          return {
            problem: `This draft says that ${unitsDecimal(drafted)} of a line came back, and only ${count} came back and ${are(count)} not on another credit note. Lower the quantity and the amount, or empty the quantity if this credit is not for goods that came back, or remove this draft.`,
          };
        }
        for (const line of mine) {
          if (line.quantity === null) continue;
          const room = above0(line.quantity - settled(line));
          const here = stated
            .filter((x) => x.invoice_line === line.lineId)
            .reduce((sum, x) => sum + decimalUnits(plain(x.quantity!)), 0n);
          if (here > room)
            return {
              problem: `This credit takes back ${unitsDecimal(here)} of a line, and only ${unitsDecimal(room)} of it ${are(unitsDecimal(room))} billed and not credited yet. Lower the quantity and the amount, or empty the quantity if this credit is only a price reduction.`,
            };
        }
        const kept = bySlip.length
          ? bySlip.reduce(
              (sum, line) =>
                sum +
                above0(
                  said(stated.filter((x) => x.invoice_line === line.lineId)) -
                    ofSlip(line),
                ),
              0n,
            )
          : above0(says - left);
        if (kept > 0n) {
          const out = unitsDecimal(kept);
          const text = `This credit takes back ${unitsDecimal(says)} of a line, and ${out} of them ${are(out)} still with the customer. If they come back later, nothing more is credited for them.`;
          notes.push({ text, plain: text, about: [] });
        }
        // The credit being issued is read as it stands: a draft, the last.
        const asked = mine.map((l) => ({
          ...l,
          credits: credits.filter(
            (c) =>
              c.invoiceLineId === l.lineId &&
              (!c.draft || c.recordId === creditId),
          ),
        }));
        const lowered = loweredCredits(asked);
        const about = [invoice.entityId];
        for (const { by, cents: amount } of lowered.filter(
          (pair) => pair.lowered.recordId === creditId,
        ))
          notes.push({
            text: `This credit was lowered by ${centsText(amount)} because ${by.number} had already given that back. Leave ${by.number} as it is once this one is issued.`,
            plain:
              'This credit was lowered because an earlier one that you may not read had already given some of it back.',
            about: [...about, by.entityId],
          });
        // As drafted it is too low, and no draft beside it gives the rest.
        for (const one of unplacedCredits(
          mine.map((l) => ({
            ...l,
            credits: credits.filter((c) => c.invoiceLineId === l.lineId),
          })),
        ))
          if (one.credit.recordId === creditId && one.cents > 0n)
            notes.push(unplacedNote(billed, one, about));
        // An amount on ANOTHER invoice of the line is not on this review's
        // own list of earlier credits, so it is named here.
        const invoices = new Set(
          mine
            .filter((l) => own.some((x) => x.invoice_line === l.lineId))
            .map((l) => l.invoiceId),
        );
        for (const { credit: c, left: unused } of openAmounts(asked)) {
          if (c.draft) continue;
          const on = mine.find((l) => l.lineId === c.invoiceLineId)!;
          if (says <= 0n || unused <= 0n || invoices.has(on.invoiceId))
            continue;
          notes.push({
            text: `${c.number} gave back ${centsText(c.cents)} of the same line on another invoice, without saying for how many. ${centsText(unused)} of it is not taken off this credit.`,
            plain:
              'Another credit note that you may not read gave back an amount of the same line on another invoice.',
            about: [...about, c.entityId],
          });
        }
      }
    }
    return { problem: null, notes };
  });
}

/**
 * Whether an issued credit may be voided, in words when not: an amount without
 * a quantity that lowered another live credit, or an open draft, stays until
 * that one is gone, or the customer would be given back less than the goods
 * were billed at. The record is locked first, as a press locks it, so a draft
 * made at the same moment is seen or sees the void.
 */
export async function lockCreditedRecords(
  request: CreditRequest,
): Promise<void> {
  const { client, storage, context, binding, company, creditId } = request;
  const r = new Reading(client, storage, binding, context, company);
  const { lines, hosts } = await ownLines(r, creditId);
  if (!hosts.length || lines.every((line) => line.quantity !== null)) return;
  const records = await recordsOf(r, hosts);
  await withModuleRuntimeRole(client, async () => {
    for (const id of [...new Set(records.map((x) => x.header!))].sort())
      await lockRow(r, binding.stock.host.entity, id);
  });
}

export async function creditVoidProblem(
  request: CreditRequest,
): Promise<PressSentence | null> {
  const { client, storage, context, binding, company, creditId } = request;
  const r = new Reading(client, storage, binding, context, company);
  const { lines, hosts } = await ownLines(r, creditId);
  if (!hosts.length || lines.every((line) => line.quantity !== null))
    return null;
  const records = await recordsOf(r, hosts);
  const live = liveLines(
    r,
    await billedOn(r, hosts, [...new Set(records.map((x) => x.header!))]),
  );
  const credits = await datedCredits(
    r,
    live.map((line) => line.lineId),
  );
  return withModuleRuntimeRole(client, async () => {
    for (const host of hosts) {
      const pair = loweredCredits(
        live
          .filter((l) => l.hostLineId === host)
          .map((l) => ({
            ...l,
            credits: credits.filter((c) => c.invoiceLineId === l.lineId),
          })),
      ).find(({ by }) => by.recordId === creditId);
      if (!pair) continue;
      const { lowered, by } = pair;
      const which = lowered.draft
        ? 'an open draft credit'
        : 'another credit note';
      return {
        text: `${await loweredWords(r, pair)} ${
          lowered.draft
            ? `Remove that draft first, then void ${by.number}, and then draft the credit again.`
            : `Void ${lowered.number} first, then ${by.number}, and then draft the credit again.`
        }`,
        plain: `This credit cannot be voided yet: ${which} that you may not read was lowered because of it. Ask someone who may read credit notes to ${lowered.draft ? 'remove' : 'void'} that one first.`,
        about: binding.credit.credits.creditors.flatMap((c) =>
          c.entityId === lowered.entityId ? [c.entityId, c.lines.entityId] : [],
        ),
      };
    }
    return null;
  });
}
