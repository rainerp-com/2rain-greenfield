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
  creditWithoutQuantityWords,
  returnedCredits,
  type BilledLine,
  type LineCreditTaken,
} from '../../canonical-model/src/return-credit.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import type { PressSentence } from '../../runtime/src/press-notes.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  LineStockStorage,
  lineStockMachines,
  type LineStockMachines,
} from './line-stock-guard.js';
import { slipLinesOf } from './line-stock-hold.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

/** The newest credits of the customer that are named; the rest is counted. */
const NAMED_CREDITS = 5;

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();
type CreditGeneration = DocumentGenerationDeclaration & {
  readonly target: DocumentGenerationCreditTarget;
};

export interface ReturnCreditBinding extends ReturnCreditTerms {
  readonly generation: CreditGeneration;
  readonly machines: LineStockMachines;
  readonly slipLineEntityId: string;
  /** The slip line's item and its lot or serial number, when it has one. */
  readonly slipItem: string;
  readonly slipNumber: string | undefined;
  /** The invoice line's own copy of the ordered quantity, when it has one. */
  readonly billedQuantityFieldId: string | undefined;
  /** What each credit type of the invoice stores as "came back". */
  readonly quantityOf: ReadonlyMap<string, string>;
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

/** One reading per pinned surface payload (it never changes per release). */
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
  const items = new Map<string, OpenItemTypeBinding>();
  const uses = new Map<string, CreditUse>();
  for (const op of operations) {
    const binding = 'openItem' in op ? op.openItem : undefined;
    if (!binding) continue;
    if (isOpenItemIssue(binding))
      items.set(binding.item.entityId, binding.item);
    const apply =
      isOpenItemIssueApply(binding) || isOpenItemTargetIssue(binding)
        ? binding.apply
        : binding.bindingVersion === 'openItem.apply/v1'
          ? binding
          : undefined;
    if (apply) uses.set(apply.application.entityId, apply);
  }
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
        g.target.lines.kind === 'relation' &&
        g.target.lines.relationId === terms.stock.host.lines &&
        g.target.documentEntityId === terms.credit.credits.invoice.entityId,
    );
    const copies =
      bill?.target.kind === 'bill' && bill.target.lines.kind === 'relation'
        ? (bill.target.lines.copy ?? [])
        : [];
    return {
      ...terms,
      generation,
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
      items,
      uses: [...uses.values()],
      catalog,
    };
  });
}

/** What one credit of the invoice's lines says, as it is stored. */
interface StoredCredit extends LineCreditTaken {
  readonly entityId: string;
  readonly recordId: string;
  readonly invoiceLineId: string;
  readonly draft: boolean;
  /** Its number once it is issued. */
  readonly number: string;
}

export interface CreditDraftLine {
  readonly invoiceLineId: string;
  readonly quantity: string;
  readonly cents: bigint;
  /** "2 EA of Seal kit came back": the item, and its numbers when it has any. */
  readonly words: string;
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
   * saying for what: then nothing is said to be settled. */
  readonly unstated: boolean;
  readonly drafts: readonly CreditDraft[];
  /** Every invoice the sentences and drafts are about. */
  readonly invoices: readonly {
    readonly recordId: string;
    readonly lineId: string;
  }[];
  readonly notes: readonly PressSentence[];
}

type Row = Record<string, string | null>;

const cents = (value: string | null): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/u.exec((value ?? '0').trim());
  if (!match) throw new Error('credit for returns: not an amount in cents');
  const units =
    BigInt(match[2]!) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -units : units;
};
export const centsText = (value: bigint): string =>
  `${(value / 100n).toString()}.${(value % 100n).toString().padStart(2, '0')}`;
const brief = (name: string) =>
  [...name].length > 60 ? `${[...name].slice(0, 59).join('')}…` : name;
const list = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
const are = (count: string) => (count === '1' ? 'is' : 'are');

class Reading {
  readonly storage: LineStockStorage;
  readonly scope: readonly [string, string];
  constructor(
    readonly client: PoolClient,
    readonly target: StorageTargetPayloadV1,
    readonly binding: ReturnCreditBinding,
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

const liveOf = (item: OpenItemTypeBinding) => [
  item.states.open,
  item.states.partiallySettled,
  item.states.settled,
];

/**
 * The credits of these invoice lines, issued and drafted, of every credit
 * type of the invoice. `own` is a credit being issued, left out.
 */
async function lineCredits(
  r: Reading,
  invoiceLineIds: readonly string[],
  own?: string,
): Promise<readonly StoredCredit[]> {
  const found: StoredCredit[] = [];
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
    item: string;
    unit: string;
    number: string | null;
    part: string | null;
    whole: string;
  }>(
    `SELECT i.${itemColumn('name')}::text AS item, i.${itemColumn('base_unit')}::text AS unit,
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
      ORDER BY b.${s.column(back, returnedAt)}, b.${s.id(back)}, 3, sl.${s.id(slipLine)}`,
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

/** The live invoice lines that bill these lines of the record. */
async function billedOn(r: Reading, hostLineIds: readonly string[]) {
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
    }>(
      `SELECT l.id::text AS host, b.line_id::text AS line,
              (SELECT x->>'revision' FROM jsonb_array_elements(s.sources) x
                WHERE x->>'recordId' = l.id::text LIMIT 1) AS source,
              trim_scale((to_jsonb(s)->>'quantity')::numeric)::text AS quantity
         FROM unnest($1::uuid[]) l(id)
        CROSS JOIN LATERAL platform.open_item_supplied_by_source($2, l.id) b
        CROSS JOIN LATERAL platform.open_item_supplied_state(ARRAY[b.line_id]) s`,
      [hostLineIds, stock.host.lineEntity],
    )
  ).rows;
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

/**
 * CREDIT-USED-ELSEWHERE-1: the customer's credit notes with typed lines, which
 * name no invoice line, wherever they were used. Any of them may be for these
 * goods already. Nothing ties them to the goods, so they warn and never
 * count. One dated before the invoices is named only while some is left.
 */
async function typedCredits(
  r: Reading,
  drafts: readonly CreditDraft[],
): Promise<readonly PressSentence[]> {
  const found: {
    readonly day: string;
    readonly id: string;
    readonly words: string;
    readonly about: readonly string[];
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
      for (const note of notes) {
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
        found.push({
          day: note.day ?? '',
          id: note.id!,
          words: `${note.number ?? 'A credit note'} of ${currency} ${centsText(cents(note.total ?? null))}, ${note.day ?? 'no date'}, ${used.length ? list(used) : 'is not used yet'}. It may already be for these goods.`,
          about: [...about],
        });
      }
    }
  }
  found.sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
  const plain =
    'This customer has another credit note that you may not read. It may already be for these goods: ask someone who may read it.';
  return [
    ...found.slice(0, NAMED_CREDITS).map((one) => ({
      text: one.words,
      plain,
      about: one.about,
    })),
    ...(found.length > NAMED_CREDITS
      ? [
          {
            text: `This customer has ${String(found.length - NAMED_CREDITS)} older credit notes that are not named here.`,
            plain,
            about: [...new Set(found.flatMap((one) => one.about))],
          },
        ]
      : []),
  ];
}

/** The names of open drafts, as a person finds them. */
async function draftNames(
  r: Reading,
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

/** Drafts that name the invoice already, whichever lines they have so far. */
async function openDrafts(r: Reading, invoiceId: string) {
  const found: { entityId: string; recordId: string }[] = [];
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
  const lock = async (entityId: string, id: string) => {
    const entity = r.storage.entity(entityId);
    await client.query(
      `SELECT 1 FROM ${r.storage.table(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${r.storage.company(entity)}=$3::uuid
          AND ${r.storage.id(entity)}=$4::uuid FOR NO KEY UPDATE`,
      [...r.scope, company, id],
    );
  };
  const [head, back] = await withModuleRuntimeRole(client, async () => {
    // The record first (a return being confirmed holds it), then the
    // invoices in record order (an Issue of a credit holds its invoice).
    if (request.lock) {
      await lock(stock.host.entity, recordId);
      for (const id of [...request.lock].sort())
        await lock(invoice.entityId, id);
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
    invoices: [],
    notes: [],
  };
  if (!head || !back.length) return nothing;
  const billed = await billedOn(
    r,
    back.map((line) => line.lineId),
  );
  return withModuleRuntimeRole(client, async () => {
    const about = [invoice.entityId, invoice.lines.entityId];
    const ofInvoice = (text: string, plainly: string): PressSentence => ({
      text,
      plain: plainly,
      about,
    });
    const notes: PressSentence[] = [];
    const numberOf = new Map(billed.invoices.map((i) => [i.id, i]));
    const live = billed.lines.filter((line) => {
      const on = numberOf.get(line.invoiceId);
      return on && !on.archived && invoice.live.includes(on.state);
    });
    const onDraft = billed.lines.filter((line) => {
      const on = numberOf.get(line.invoiceId);
      return on && !on.archived && on.state === billed.draftState;
    });
    const credits = await lineCredits(
      r,
      live.map((line) => line.lineId),
    );
    const blocked = new Map<string, string>();
    for (const id of new Set(live.map((line) => line.invoiceId))) {
      const drafts = await openDrafts(r, id);
      if (drafts.length) blocked.set(id, await draftNames(r, drafts));
    }
    const lines = new Map<string, CreditDraftLine[]>();
    let again = false;
    let open = false;
    const held = new Set<string>();
    for (const line of back) {
      const name = `Line ${line.number}`;
      const on = billed.invoices.flatMap((i) =>
        live.filter(
          (b) => b.invoiceId === i.id && b.hostLineId === line.lineId,
        ),
      );
      const asked = on.map((b): BilledLine => ({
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
      if (worked.credited > 0n)
        notes.push(
          ofInvoice(
            `${name}: ${counted} of ${unitsDecimal(line.returned)} that came back ${are(counted)} on a credit note already.`,
            'Some of what came back is on a credit note already.',
          ),
        );
      const parts = worked.due.length ? await partsBack(r, line.lineId) : [];
      if (new Set(on.map((b) => b.invoiceId)).size > 1 && worked.due.length)
        notes.push(
          ofInvoice(
            `${name} is on ${list(on.map((b) => numberOf.get(b.invoiceId)!.number))}. The newest is credited first, up to what it billed.`,
            'A line is on several invoices. The newest is credited first.',
          ),
        );
      // Counted from the first return on, across the line's invoices.
      let before = worked.credited;
      for (const due of worked.due) {
        const at = before;
        before += due.quantity;
        if (blocked.has(due.invoiceId)) {
          held.add(due.invoiceId);
          continue;
        }
        const number = numberOf.get(due.invoiceId)!;
        // Money given back whose goods nobody stated: taken off once, and said.
        const unstated = credits.filter(
          (c) =>
            c.invoiceLineId === due.lineId && c.quantity === null && !c.draft,
        );
        open ||= unstated.length > 0;
        for (const c of unstated)
          notes.push({
            text: creditWithoutQuantityWords({
              number: c.number,
              amount: centsText(c.cents),
              quantity: unitsDecimal(due.quantity),
            }),
            plain:
              'A credit note that you may not read took back an amount of a line without saying how many came back. Ask someone who may read credit notes.',
            about: [...about, c.entityId],
          });
        if (due.cents < due.full && !unstated.length)
          notes.push(
            ofInvoice(
              `${name}: ${number.currency} ${centsText(due.full - due.cents)} of ${number.currency} ${centsText(due.full)} was credited on ${number.number} before and is taken off.`,
              'An earlier credit is taken off.',
            ),
          );
        if (due.cents <= 0n) continue;
        if (line.sentAgain > 0n) again = true;
        lines.set(due.invoiceId, [
          ...(lines.get(due.invoiceId) ?? []),
          {
            invoiceLineId: due.lineId,
            quantity: unitsDecimal(due.quantity),
            cents: due.cents,
            words: wordsBack(parts, at, due.quantity),
          },
        ]);
      }
    }
    for (const [id, names] of blocked)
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
          ofInvoice(
            `${numberOf.get(id)!.number} has an open draft credit already: ${names}. Issue or remove it first; no second one is made.`,
            'An open draft credit for these goods exists already.',
          ),
        );
    const drafts: CreditDraft[] = [];
    for (const one of billed.invoices) {
      const wanted = lines.get(one.id);
      if (!wanted) continue;
      // Every credit of the invoice counts, of any kind (CREDIT-PART-1).
      let room = one.total - (await takenOffInvoice(r, one.id));
      const total = wanted.reduce((sum, l) => sum + l.cents, 0n);
      if (total > room)
        notes.push(
          ofInvoice(
            `Only ${one.currency} ${centsText(room > 0n ? room : 0n)} of ${one.number} is left to credit; the goods were billed at ${one.currency} ${centsText(total)}.`,
            'An invoice has less left to credit than the goods were billed at.',
          ),
        );
      const fitted = wanted.flatMap((l) => {
        const taken = l.cents < room ? l.cents : room;
        if (taken <= 0n) return [];
        room -= taken;
        return [{ ...l, cents: taken }];
      });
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
    if (again && drafts.length)
      notes.push(
        ofInvoice(
          'Some of these goods are to be sent again. Sending them again bills nothing by itself: the line stays billed. To charge for them, add a new line.',
          'Goods that are sent again are not billed again by themselves.',
        ),
      );
    if (drafts.length) notes.push(...(await typedCredits(r, drafts)));
    return {
      ...nothing,
      unstated: open,
      drafts,
      invoices: billed.invoices.flatMap((i) => {
        const line = billed.lines.find((l) => l.invoiceId === i.id);
        return line ? [{ recordId: i.id, lineId: line.lineId }] : [];
      }),
      notes,
    };
  });
}

/**
 * At Issue, under the locks of the credit and its invoice: a credit that says
 * how many came back never says more than came back and is not on another
 * credit note. Null when it does not; else what is left, in words.
 */
export async function returnedQuantityProblem(
  request: Omit<PlanRequest, 'recordId' | 'lock'> & {
    readonly creditId: string;
  },
): Promise<string | null> {
  const { client, storage, context, binding, company, creditId } = request;
  const r = new Reading(client, storage, binding, context, company);
  const { stock, credit, generation } = binding;
  const own = await withModuleRuntimeRole(client, () =>
    r.rows(
      credit.lines.entityId,
      {
        invoice_line: credit.credits.lineRelationId,
        quantity: generation.target.quantityFieldId,
      },
      (at) =>
        `${at(credit.lines.relationId)} = $4::uuid AND archived_at IS NULL AND ${at(generation.target.quantityFieldId)} IS NOT NULL`,
      [creditId],
    ),
  );
  if (!own.length) return null;
  // The record's lines these invoice lines bill.
  const sources = (
    await client.query<{ line: string; host: string }>(
      `SELECT DISTINCT s.line_id::text AS line, x->>'recordId' AS host
         FROM platform.open_item_supplied_state($1::uuid[]) s
        CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
        WHERE NOT s.released AND x->>'entityId' = $2`,
      [own.map((line) => line.invoice_line), stock.host.lineEntity],
    )
  ).rows;
  const hosts = [...new Set(sources.map((s) => s.host))];
  if (!hosts.length) return null;
  const records = await withModuleRuntimeRole(client, () =>
    r.rows(
      stock.host.lineEntity,
      { header: stock.host.lines },
      () => 'record_id = ANY($4::uuid[])',
      [hosts],
    ),
  );
  const billed = await billedOn(r, hosts);
  return withModuleRuntimeRole(client, async () => {
    for (const recordId of new Set(records.map((row) => row.header!))) {
      const back = new Map(
        (await backOf(r, recordId)).map((line) => [line.lineId, line]),
      );
      for (const { id: host } of records.filter((x) => x.header === recordId)) {
        const mine = billed.lines.filter((l) => l.hostLineId === host);
        const ids = new Set(mine.map((l) => l.lineId));
        const says = own
          .filter((line) => ids.has(line.invoice_line!))
          .reduce((sum, line) => sum + decimalUnits(plain(line.quantity!)), 0n);
        if (says <= 0n) continue;
        const line = back.get(host!);
        const returned = line?.returned ?? 0n;
        const issued = (await lineCredits(r, [...ids], creditId)).filter(
          (c) => !c.draft,
        );
        const worked = returnedCredits(
          { returned, out: 0n },
          mine.map((l) => ({
            ...l,
            credits: issued.filter((c) => c.invoiceLineId === l.lineId),
          })),
        );
        const credited =
          worked.status === 'known'
            ? worked.credited
            : issued.reduce((sum, c) => sum + (c.quantity ?? 0n), 0n);
        const left = returned > credited ? returned - credited : 0n;
        if (says > left)
          return `This credit says that ${unitsDecimal(says)} of a line came back, and only ${unitsDecimal(left)} came back and ${are(unitsDecimal(left))} not on another credit note. Lower the quantity and the amount, or empty the quantity if this credit is not for goods that came back.`;
      }
    }
    return null;
  });
}
