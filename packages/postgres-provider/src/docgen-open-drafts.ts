import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { DOCGEN_CAPABILITY } from '../../canonical-model/src/document-generation.js';
import { dueAnswerKey } from '../../canonical-model/src/due-terms.js';
import { decimalUnits } from '../../canonical-model/src/line-stock.js';
import {
  loweredCredits,
  openAmounts,
  partOfLine,
} from '../../canonical-model/src/return-credit.js';
import {
  plainDecimal,
  type AmountCredit,
} from '../../canonical-model/src/taken-billing-words.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { draftAnswer, dueAnswers, type DueRecord } from './due-terms.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { listCharges } from './record-writer-transaction.js';
import { LineStockStorage } from './line-stock-guard.js';
import { recordsAbove } from './record-above.js';
import {
  asTrustedRuntimeLogin,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  suppliedClaims,
  suppliedLineStates,
  type OpenItemIssueBinding,
  type SuppliedClaims,
} from './open-item-capability-executor.js';

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}

/**
 * One Issue per invoice type of the release with lines, the button's own type
 * first. What one record was billed for may stand on any of them: a button
 * can be moved to another type.
 */
export function invoiceTypesOf(
  operationPayload: unknown,
  documentEntityId: string,
): readonly OpenItemIssueBinding[] {
  const issues = parsePinnedOperationCatalog(operationPayload)
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .filter(isOpenItemIssue)
    .filter((binding) => binding.item.lines !== undefined);
  const types = new Map(
    [...issues].reverse().map((issue) => [issue.item.entityId, issue]),
  );
  const own = types.get(documentEntityId);
  return [
    ...(own ? [own] : []),
    ...issues.filter(
      (issue) =>
        issue.item.entityId !== documentEntityId &&
        types.get(issue.item.entityId) === issue,
    ),
  ];
}

export interface LineElsewhere {
  readonly binding: OpenItemIssueBinding;
  /** Its line and its draft are both still there. */
  readonly live: boolean;
}

/** Older supplies name a company, header and line, but no table. A credit
 * line can have the same ID as a bill line. If even the header agrees in
 * two types, neither may be named, credited or removed on that evidence. */
export async function suppliedBills(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  types: readonly OpenItemIssueBinding[],
  company: string,
  lineIds: readonly string[],
) {
  const found = new Map<string, (LineElsewhere & { itemId: string }) | null>();
  if (!lineIds.length) return found;
  const { rows: pairs } = await asTrustedRuntimeLogin(client, () =>
    client.query<{ line: string; bill: string }>(
      `SELECT line_id::text AS line, item_id::text AS bill
         FROM platform.open_item_supplied_state($1::uuid[]) WHERE legal_entity_id=$2`,
      [lineIds, company],
    ),
  );
  if (!pairs.length) return found;
  const headers = new Map(pairs.map(({ line, bill }) => [line, bill]));
  for (const binding of types) {
    const { item } = binding;
    const header = storage.entities.find((e) => e.entityId === item.entityId)!;
    const lines = storage.entities.find(
      (e) => e.entityId === item.lines!.entityId,
    )!;
    const [relation, more] = storage.relations.filter(
      (r) =>
        r.relationId === item.lines!.relationId &&
        r.sourceEntityId === lines.entityId &&
        r.targetEntityId === header.entityId,
    );
    if (!relation || more)
      throw new Error('A supplied line needs one matching parent link.');
    const parent = identifier(relation.relationColumn.physicalName);
    const { rows } = await client.query<{
      id: string;
      bill: string;
      live: boolean;
    }>(
      `SELECT l.record_id::text AS id, h.record_id::text AS bill,
              l.archived_at IS NULL AND h.archived_at IS NULL AS live
         FROM ${fulfillmentTable(lines)} l
         JOIN ${fulfillmentTable(header)} h
           ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
            = (l.tenant_id,l.environment_id,l.legal_entity_id,l.${parent})
        WHERE l.tenant_id=north_star_internal.trusted_tenant_id()
          AND l.environment_id=north_star_internal.trusted_environment_id()
          AND l.legal_entity_id=$2 AND l.record_id=ANY($1::uuid[])`,
      [[...headers.keys()], company],
    );
    for (const { id, bill, live } of rows) {
      if (headers.get(id) !== bill) continue;
      found.set(id, found.has(id) ? null : { binding, itemId: bill, live });
    }
  }
  return found;
}

/**
 * Draft lines the button's own invoice type does not hold, looked up in every
 * other type: on a live draft they stay billed there; on a removed one, or as
 * a removed line, they are free again. A line found nowhere is left out.
 */
export async function draftedElsewhere(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  others: readonly OpenItemIssueBinding[],
  scope: Scope,
  lineIds: readonly string[],
  claims: SuppliedClaims,
): Promise<ReadonlyMap<string, LineElsewhere>> {
  const found = new Map<string, LineElsewhere>();
  for (const binding of others) {
    const asked = lineIds.filter((id) => !found.has(id));
    if (!asked.length) break;
    for (const [id, at] of await suppliedLineStates(
      client,
      storage,
      binding,
      scope,
      asked,
      claims,
    ))
      found.set(id, {
        binding,
        live: at.documentDraft && !at.documentArchived && !at.archived,
      });
  }
  return found;
}

/** This application has a credit note of these bills that takes back a quantity. */
export const creditsByQuantity = (
  operationPayload: unknown,
  documentEntityId: string,
): boolean =>
  invoiceTypesOf(operationPayload, '').some(
    ({ item: { credits } }) =>
      credits?.quantityFieldId !== undefined &&
      credits.invoice.entityId === documentEntityId,
  );

/** The credit notes that take back lines of bills, of any kind of bill. */
export const creditTypesOf = (operationPayload: unknown) =>
  invoiceTypesOf(operationPayload, '').filter(
    ({ item }) => item.credits !== undefined,
  );

/** One live credit of a bill line, as `open_item_supplied_by_key_prefix` has it. */
export interface ClaimCredit {
  readonly credit: string;
  readonly amountMinor: string;
  /** Null: an amount whose goods nobody stated. */
  readonly quantity: string | null;
  /** When it was issued, as text that sorts. */
  readonly at: string;
}

/** The claims of ONE record line as the lines of its bills, for the one rule
 * about credits without a quantity (`loweredCredits`). */
const billedLines = (claims: readonly CreditedRow[]) =>
  claims.map(({ line_id, quantity, amount_minor, credits }) => ({
    lineId: line_id,
    invoiceId: '',
    quantity: quantity === null ? null : decimalUnits(plainDecimal(quantity)),
    cents: BigInt(amount_minor ?? '0'),
    credits: credits.map((c) => ({
      stored: c,
      quantity:
        c.quantity === null ? null : decimalUnits(plainDecimal(c.quantity)),
      cents: BigInt(c.amountMinor),
      issued: c.at,
    })),
  }));
export interface CreditedRow {
  readonly line_id: string;
  readonly quantity: string | null;
  readonly amount_minor: string | null;
  readonly credits: readonly ClaimCredit[];
}

/**
 * The amounts without a quantity on one bill line that are still open: `open`
 * lowered no credit yet, `partly` lowered one and has the rest left. `claims`:
 * every live claim on the same record line, because an amount counts for that.
 */
export function openCredits(
  row: CreditedRow,
  claims: readonly CreditedRow[],
  /** What came back of this bill line and is not credited. */
  back = 0n,
): {
  readonly open: readonly ClaimCredit[];
  readonly partly: readonly ClaimCredit[];
  /** To void, in this order, before `back` can be credited by quantity: the
   * line has nothing left, or what is open there covers it. Else empty. */
  readonly voids: readonly ClaimCredit[];
  /** Open on another bill of the record line. */
  readonly elsewhere: readonly ClaimCredit[];
} {
  const lines = billedLines(claims);
  const amounts = openAmounts(lines);
  const isHere = (credit: (typeof amounts)[number]['credit']) =>
    row.credits.includes(credit.stored);
  const here = amounts.filter(({ credit }) => isHere(credit));
  const own = lines.find((line) => line.lineId === row.line_id);
  const total = (of: readonly bigint[]) => of.reduce((n, one) => n + one, 0n);
  const stuck =
    back > 0n &&
    !!own?.quantity &&
    (total(own.credits.map((c) => c.cents)) >= own.cents ||
      total(here.map((c) => c.left)) >=
        partOfLine(
          own.cents,
          own.quantity,
          total(own.credits.map((c) => c.quantity ?? 0n)),
          back,
        ));
  // One that was lowered goes before the amount that lowered it; where none
  // was, the credits of the line themselves took too much.
  const pairs = loweredCredits(lines).filter(({ by }) => isHere(by));
  const voids = pairs.length
    ? [
        ...pairs.map(({ lowered }) => lowered.stored).reverse(),
        ...pairs.map(({ by }) => by.stored),
      ]
    : [...row.credits].reverse();
  return {
    voids: stuck
      ? voids.filter(
          (one, k) => voids.findIndex((v) => v.credit === one.credit) === k,
        )
      : [],
    elsewhere: amounts
      .filter((c) => !c.used && !isHere(c.credit))
      .map(({ credit }) => credit.stored),
    open: here.filter((c) => !c.used).map(({ credit }) => credit.stored),
    partly: here
      .filter((c) => c.used && c.left > 0n)
      .map(({ credit, left }) => ({
        ...credit.stored,
        amountMinor: left.toString(),
      })),
  };
}

/** Those of them that name no quantity. */
export const unmeasuredOf = ({ credits }: Pick<CreditedRow, 'credits'>) =>
  credits.filter((c) => c.quantity === null);

/**
 * A claim has the credit ID but no type. Check uniqueness among all credit
 * types, and read a number only where the person may read the note and lines.
 */
export const creditNumbers = (
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  types: readonly OpenItemIssueBinding[],
  scope: Scope & { readonly company: string },
  credits: readonly Pick<ClaimCredit, 'credit'>[],
  readable: readonly OpenItemIssueBinding[],
): Promise<ReadonlyMap<string, string>> =>
  recordNumbers(
    client,
    storage,
    types,
    scope,
    credits.map(({ credit }) => credit),
    new Set(readable.map(({ item }) => item.entityId)),
  );

/** The same for any kind of numbered bill or credit note in `types`. */
export async function recordNumbers(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  types: readonly OpenItemIssueBinding[],
  scope: Scope & { readonly company: string },
  records: readonly string[],
  readable?: ReadonlySet<string>,
): Promise<ReadonlyMap<string, string>> {
  const numbers = new Map<string, string>();
  if (!records.length || readable?.size === 0) return numbers;
  const seen = new Set<string>();
  for (const item of new Map(
    types.map(({ item }) => [item.entityId, item]),
  ).values()) {
    const entity = storage.entities.find((e) => e.entityId === item.entityId);
    const number = entity?.columns.find(
      (c) => c.canonicalFieldId === item.numberFieldId,
    )?.physicalName;
    if (!entity?.legalEntity || !number)
      throw new Error(`credits: storage is missing ${item.entityId}`);
    const owner = identifier(entity.legalEntity.column);
    const value =
      readable && !readable.has(item.entityId) ? 'NULL' : identifier(number);
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string; number: string | null }>(
        `SELECT record_id::text AS id, ${value}::text AS number
           FROM ${fulfillmentTable(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[]) AND ${owner}=$4`,
        [scope.tenantId, scope.environmentId, records, scope.company],
      ),
    );
    for (const row of rows) {
      if (seen.has(row.id)) numbers.delete(row.id);
      else if (row.number) numbers.set(row.id, row.number);
      seen.add(row.id);
    }
  }
  return numbers;
}

/** The source lookup predates company filters. Match its active claim to
 * the stored company before either the stock or credit figures use it. */
export async function stockBillLines(
  client: PoolClient,
  company: string,
  source: string,
  lineIds: readonly string[],
  except: readonly string[] = [],
) {
  const { rows } = await client.query<{ line: string; bill: string }>(
    `WITH linked AS (
       SELECT l.id, s.line_id, s.item_id FROM unnest($1::uuid[]) l(id)
         CROSS JOIN LATERAL platform.open_item_supplied_by_source($2, l.id) s
        WHERE s.line_id <> ALL ($3::uuid[])
     )
     SELECT id::text AS line, line_id::text AS bill FROM linked
       JOIN platform.open_item_supplied_state(ARRAY(SELECT line_id FROM linked)) s
         USING (line_id,item_id)
      WHERE s.legal_entity_id=$4 AND NOT s.released`,
    [lineIds, source, except, company],
  );
  return rows;
}

/** Match a number to the actual invoice type via its supplied line. A
 * second type may have a header with the very same ID. */
export async function suppliedNumbers(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  types: readonly OpenItemIssueBinding[],
  scope: Scope & { readonly company: string },
  claims: readonly { readonly id: string; readonly item: string }[],
  readable?: ReadonlySet<string>,
  numbered: ReadonlySet<string> | undefined = readable,
) {
  const found = new Map<
    string,
    { entityId: string; number: string | undefined }
  >();
  if (!claims.length) return found;
  const papers = await withModuleRuntimeRole(client, () =>
    suppliedBills(
      client,
      storage,
      types,
      scope.company,
      claims.map(({ id }) => id),
    ),
  );
  for (const type of types) {
    const entityId = type.item.entityId;
    if (readable && !readable.has(entityId)) continue;
    const matching = claims.filter(({ id, item }) => {
      const paper = papers.get(id);
      return (
        paper?.live &&
        paper.itemId === item &&
        paper.binding.item.entityId === entityId
      );
    });
    if (!matching.length) continue;
    const numbers =
      numbered && !numbered.has(entityId)
        ? undefined
        : await recordNumbers(
            client,
            storage,
            [type],
            scope,
            matching.map(({ item }) => item),
          );
    for (const { id, item } of matching)
      found.set(id, { entityId, number: numbers?.get(item) });
  }
  return found;
}

/** Of these bill lines, those a live credit note takes something back of. */
export async function creditedBillLines(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  types: readonly OpenItemIssueBinding[],
  scope: Scope,
  company: string,
  papers: Awaited<ReturnType<typeof suppliedBills>>,
): Promise<ReadonlySet<string>> {
  const found = new Set<string>();
  const at = new LineStockStorage(storage);
  for (const { item } of types) {
    if (!item.credits || !item.lines) continue;
    const invoice = item.credits.invoice;
    const lineIds = [...papers].flatMap(([id, paper]) =>
      paper?.live &&
      paper.binding.item.entityId === invoice.entityId &&
      paper.binding.item.lines?.entityId === invoice.lines.entityId
        ? [id]
        : [],
    );
    if (!lineIds.length) continue;
    const head = at.entity(item.entityId);
    const line = at.entity(item.lines.entityId);
    const bill = at.relation(
      line,
      item.credits.lineRelationId,
      invoice.lines.entityId,
    );
    const header = at.relation(
      head,
      item.credits.invoiceRelationId,
      invoice.entityId,
    );
    const parent = at.relation(line, item.lines.relationId, item.entityId);
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ bill: string; invoice: string }>(
        `SELECT DISTINCT l.${bill}::text AS bill, h.${header}::text AS invoice
           FROM ${at.table(line)} l JOIN ${at.table(head)} h
             ON (h.tenant_id, h.environment_id, h.${at.id(head)})
              = (l.tenant_id, l.environment_id, l.${parent})
            AND l.${at.company(line)} = h.${at.company(head)}
          WHERE l.tenant_id=$1 AND l.environment_id=$2 AND h.${at.company(head)}=$3::uuid
            AND l.${bill} = ANY($4::uuid[]) AND h.${at.column(head, item.stateFieldId)} = ANY($5)
            AND l.${at.archived(line)} IS NULL AND h.${at.archived(head)} IS NULL`,
        [
          scope.tenantId,
          scope.environmentId,
          company,
          lineIds,
          [item.states.open, item.states.partiallySettled, item.states.settled],
        ],
      ),
    );
    for (const row of rows)
      if (papers.get(row.bill)?.itemId === row.invoice) found.add(row.bill);
  }
  return found;
}

/** The credits of one bill line, in the words of `amountCreditSentence`. */
export const amountsOf = (
  credits: readonly ClaimCredit[],
  numbers: ReadonlyMap<string, string>,
): readonly AmountCredit[] => {
  const sums = new Map<string, bigint>();
  for (const { credit, amountMinor } of credits)
    sums.set(credit, (sums.get(credit) ?? 0n) + BigInt(amountMinor));
  return [...sums].map(([credit, cents]) => {
    const number = numbers.get(credit);
    return number === undefined
      ? { number: null, cents: null }
      : { number, cents };
  });
};

/** What a person must be able to read to be told what a draft comes to. */
export const draftReads = ({ item }: OpenItemIssueBinding) => [
  item.entityId,
  ...(item.lines ? [item.lines.entityId] : []),
];

/** A live draft, as a person finds it in its list: kind, number and total. */
export async function draftWords(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { item }: OpenItemIssueBinding,
  scope: Scope & { readonly company: string },
  draftId: string,
): Promise<string> {
  const missing = (id: string): never => {
    throw new Error(`open drafts: storage is missing ${id}`);
  };
  const at = new LineStockStorage(storage);
  const document = at.entity(item.entityId);
  const lines = item.lines ?? missing(item.entityId);
  const lineEntity = at.entity(lines.entityId);
  const parent = at.relation(lineEntity, lines.relationId, item.entityId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      number: string | null;
      currency: string | null;
      total: string;
    }>(
      `SELECT h.${at.column(document, item.numberFieldId)}::text AS number,
              h.${at.column(document, item.currencyFieldId)}::text AS currency,
              (SELECT coalesce(sum(l.${at.column(lineEntity, lines.amountFieldId)}),0)::numeric(38,2)::text
                 FROM ${fulfillmentTable(lineEntity)} l
                WHERE l.tenant_id=h.tenant_id AND l.environment_id=h.environment_id
                  AND l.${at.company(lineEntity)}=h.${at.company(document)}
                  AND l.${parent}=h.record_id AND l.archived_at IS NULL) AS total
         FROM ${fulfillmentTable(document)} h
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.record_id=$3
          AND h.${at.company(document)}=$4 AND h.archived_at IS NULL`,
      [scope.tenantId, scope.environmentId, draftId, scope.company],
    ),
  );
  const row = rows[0];
  if (!row) return 'another draft';
  const named = row.number || null;
  const kind = item.entityId
    .slice(item.entityId.indexOf(':entity.') + 8)
    .replace(/^custom_/u, '')
    .replace(/_/gu, ' ');
  return `the draft ${kind} ${named ? `“${named}” ` : ''}of ${row.currency ?? ''} ${row.total}${named ? '' : ' (it has no number yet)'}`;
}

/** The supplied lines of one record that no Issue has taken yet, by any of its
 * buttons, on whatever draft they stand. */
export async function draftedRows(
  client: PoolClient,
  asked: {
    readonly company: string;
    readonly entityId: string;
    readonly recordId: string;
  },
): Promise<
  readonly {
    readonly line_id: string;
    readonly item_id: string;
    readonly line_revision: string;
  }[]
> {
  const { rows } = await client.query<{
    line_id: string;
    item_id: string;
    line_revision: string;
  }>(
    `SELECT line_id::text, item_id::text, line_revision::text
       FROM unnest($3::text[]) k(prefix)
      CROSS JOIN LATERAL platform.open_item_drafted_by_key_prefix($1,$2,k.prefix)
      WHERE supply_key::jsonb->>3 = $4`,
    [
      DOCGEN_CAPABILITY,
      asked.company,
      [
        [asked.entityId],
        ['$taken', asked.entityId],
        ['$time', asked.entityId],
      ].map((start) => `${JSON.stringify(start).slice(0, -1)},`),
      asked.recordId,
    ],
  );
  return rows;
}

/**
 * MANY-MAKERS-1: the bill buttons of one record have a key each, so two of
 * them pressed together would each find no draft and make one. This key is
 * taken after a button's own, before it looks; a list takes it with its others
 * (step-locks.ts).
 */
export const recordDraftKey = (
  scope: readonly string[],
  company: string,
  entityId: string,
  documentEntityId: string,
  recordId: string,
): string =>
  `northstar.docgen.draft:${JSON.stringify([...scope, company, entityId, documentEntityId, recordId])}`;
export const lockRecordDraft = (
  client: PoolClient,
  ...key: Parameters<typeof recordDraftKey>
) =>
  client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    recordDraftKey(...key),
  ]);

/**
 * SECTIONS-ONE-BILL-1: what is billed in shares of records that belong to one
 * and the same record (the sections of one job, `record-above.ts`) stands on
 * one draft for each customer, currency and kind of bill. Two people who bill
 * two of those records take this key after the records' own ones and before
 * either looks for that draft; a list of steps takes it with its other keys
 * (step-locks.ts). `above` names that record.
 */
export const shareDraftKey = (
  scope: readonly string[],
  company: string,
  documentEntityId: string,
  counterpartyId: string,
  currency: string,
  above: string,
): string =>
  `northstar.docgen.shares:${JSON.stringify([...scope, company, documentEntityId, counterpartyId, currency, above])}`;
export const lockShareDraft = (
  client: PoolClient,
  ...key: Parameters<typeof shareDraftKey>
) =>
  client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    shareDraftKey(...key),
  ]);

/** One live share on a draft, and the record it was billed from. */
export interface DraftShare {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
  readonly entity_id: string;
  readonly record_id: string;
  readonly minor: string;
}
/**
 * The shares that stand on these drafts now, in the order they were billed. A
 * bill line keeps the record it was billed from beside it (its header fence).
 */
export async function sharesOnDrafts(
  client: PoolClient,
  asked: Scope & {
    readonly storage: StorageTargetPayloadV1;
    readonly issue: OpenItemIssueBinding;
    readonly view: SuppliedClaims['view'];
    readonly company: string;
  },
  drafts: readonly string[],
): Promise<readonly DraftShare[]> {
  if (!drafts.length) return [];
  const { rows } = await client.query<DraftShare>(
    `WITH held AS (
       SELECT d.id, s.line_id, s.line_revision, (x->>'recordId')::uuid AS source,
              f.header_fence->0->>'entityId' AS entity_id, f.header_fence->0->>'recordId' AS record_id
         FROM unnest($2::uuid[]) d(id)
        CROSS JOIN LATERAL platform.open_item_supplied_of(d.id) s
         JOIN LATERAL platform.open_item_supplied_fences(d.id) f ON f.line_id = s.line_id
        CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
        WHERE NOT s.released AND NOT s.issued AND s.legal_entity_id=$1::uuid)
     SELECT h.line_id::text, h.id::text AS item_id, h.line_revision::text, h.entity_id, h.record_id, p.share_minor::text AS minor
       FROM held h
       JOIN platform.open_item_shares_of($1::uuid, ARRAY(SELECT DISTINCT source FROM held))
            WITH ORDINALITY p(line_id, item_id, line_revision, share_line_id, issued, share_percent,
              share_agreed_minor, share_minor, share_deposit_agreed_minor, share_deposit_minor,
              currency, counterparty_now, at)
         ON p.line_id = h.line_id AND p.share_line_id = h.source
      ORDER BY p.at`,
    [asked.company, [...drafts]],
  );
  const states = await suppliedLineStates(
    client,
    asked.storage,
    asked.issue,
    asked,
    rows.map((row) => row.line_id),
    suppliedClaims(asked.view, rows),
  );
  return rows.filter((row) => {
    const now = states.get(row.line_id);
    return now?.documentDraft && !now.documentArchived && !now.archived;
  });
}

/**
 * The draft of this customer that bills shares of records which ALL belong to
 * the same one, the oldest first. One that holds no share (typed by hand,
 * whole lines, time, a price rule), or one of another job too, is never
 * joined. Asked under `lockShareDraft`.
 */
export async function openShareDraft(
  client: PoolClient,
  asked: Parameters<typeof sharesOnDrafts>[1] & {
    readonly counterpartyId: string;
    readonly currency: string;
    /** What the pressed record belongs to (`recordsAbove`). */
    readonly above: string;
    /** The record that is billed: a draft with other days to pay does not
     * take it (CUSTOMER-TERMS-1), and `onApart` is told of each one. */
    readonly pressed: DueRecord;
    readonly onApart?: () => void;
  },
): Promise<string | undefined> {
  const { storage, company } = asked;
  const { item } = asked.issue;
  const at = new LineStockStorage(storage);
  const document = at.entity(item.entityId);
  const { rows: drafts } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string }>(
      `SELECT ${at.id(document)}::text AS id FROM ${at.table(document)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${at.company(document)}=$3::uuid
          AND ${at.relation(document, item.counterpartyRelationId)}=$4::uuid
          AND ${at.column(document, item.currencyFieldId)}=$5
          AND ${at.column(document, item.stateFieldId)}=$6
          AND ${at.archived(document)} IS NULL`,
      [
        asked.tenantId,
        asked.environmentId,
        company,
        asked.counterpartyId,
        asked.currency,
        item.states.draft,
      ],
    ),
  );
  const shares = await sharesOnDrafts(
    client,
    asked,
    drafts.map(({ id }) => id),
  );
  const together = await sharesTogether(client, asked, shares, asked.above);
  const fits = shares
    .map((row) => row.item_id)
    .filter((id) =>
      shares.every((row) => row.item_id !== id || together.has(row.record_id)),
    );
  const { dueTerms } = asked.issue;
  if (!dueTerms || !fits.length) return fits[0];
  const draft = { ...asked, item, due: dueTerms };
  const mine = [
    ...(
      await dueAnswers(client, draft, {
        counterpartyId: asked.counterpartyId,
        lines: [{ key: '', records: [asked.pressed] }],
        linked: [],
      })
    ).values(),
  ][0]!;
  for (const id of new Set(fits)) {
    const its = await draftAnswer(client, draft, id);
    if (its && ('typed' in its || its.key === dueAnswerKey(mine.answer)))
      return id;
    asked.onApart?.();
  }
  return undefined;
}

/** Of the records of these shares, those that belong to `above` now. */
export async function sharesTogether(
  client: PoolClient,
  asked: Parameters<typeof sharesOnDrafts>[1],
  shares: readonly DraftShare[],
  above: string | undefined,
): Promise<ReadonlySet<string>> {
  const together = new Set<string>();
  for (const entityId of new Set(shares.map((row) => row.entity_id)))
    for (const [recordId, its] of await withModuleRuntimeRole(client, () =>
      recordsAbove(
        client,
        asked.storage,
        asked.view,
        asked,
        entityId,
        shares
          .filter((row) => row.entity_id === entityId)
          .map((row) => row.record_id),
        billLinkOf(asked.view, entityId, asked.issue.item.entityId),
      ),
    ))
      if (its === above) together.add(recordId);
  return together;
}

/** The link to the customer by which this type is billed onto that kind. */
const billLinkOf = (
  view: SuppliedClaims['view'],
  entityId: string,
  documentEntityId: string,
): string | undefined =>
  (
    view.projections.surface.payload as {
      readonly documentGenerations?: readonly {
        readonly sourceEntityId?: string;
        readonly target?: {
          readonly kind?: string;
          readonly documentEntityId?: string;
          readonly counterpartyRelationId?: string;
        };
      }[];
    }
  ).documentGenerations?.find(
    ({ sourceEntityId, target }) =>
      sourceEntityId === entityId &&
      target?.kind === 'bill' &&
      target.documentEntityId === documentEntityId,
  )?.target?.counterpartyRelationId;

/** A whole line of a record that a bill of another type holds. */
export interface OtherTypeClaim {
  readonly recordId: string;
  readonly line_id: string;
  readonly line_revision: string;
  /** The type of that bill; undefined when this application has it no more. */
  readonly binding: OpenItemIssueBinding | undefined;
  /** EVERY-LINKED-1: it bills a share of the line, not all of it. */
  readonly share: boolean;
  /** It is issued, or on a draft that is still there. */
  readonly live: boolean;
  /** That bill as a person knows it, and what it takes to be told. */
  readonly name: string;
  readonly reads: readonly string[];
}

/**
 * MANY-MAKERS-1: which of these lines a bill of another type holds, whole or
 * (EVERY-LINKED-1) a share of it. The database refuses to bill them again
 * (0275, 0280); this says where they are, and which of those drafts are gone.
 * `mine` are the button's own bill lines.
 */
export async function heldByOtherTypes(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  others: readonly OpenItemIssueBinding[],
  scope: Scope,
  view: SuppliedClaims['view'],
  company: string,
  lineIds: readonly string[],
  mine: readonly string[],
): Promise<readonly OtherTypeClaim[]> {
  const { rows } = await client.query<{
    record: string;
    line_id: string;
    line_revision: string;
    item_id: string;
    issued: boolean;
    share: boolean;
  }>(
    `SELECT s.record_id::text AS record, s.line_id::text, s.line_revision::text, s.item_id::text, s.issued, s.share
       FROM (SELECT w.record_id, w.line_id, w.line_revision, w.item_id, w.issued, false AS share
               FROM platform.open_item_billed_whole($1,$2::text[]) w
             UNION ALL SELECT p.share_line_id, p.line_id, p.line_revision, p.item_id, p.issued, true
               FROM platform.open_item_shares_of($1,$2::uuid[]) p) s
      WHERE s.line_id <> ALL($3::uuid[]) ORDER BY s.issued DESC, s.line_id`,
    [company, [...lineIds], [...mine]],
  );
  if (!rows.length) return [];
  const places = new Map<
    string,
    { binding: OpenItemIssueBinding; draft: boolean }
  >();
  for (const binding of others)
    for (const [id, now] of await suppliedLineStates(
      client,
      storage,
      binding,
      scope,
      rows.map((row) => row.line_id),
      suppliedClaims(view, rows),
    ))
      places.set(id, {
        binding,
        draft: now.documentDraft && !now.documentArchived && !now.archived,
      });
  const held: OtherTypeClaim[] = [];
  for (const row of rows) {
    const { binding, draft } = places.get(row.line_id) ?? {};
    const number =
      binding && row.issued
        ? (
            await recordNumbers(
              client,
              storage,
              [binding],
              { ...scope, company },
              [row.item_id],
            )
          ).get(row.item_id)
        : undefined;
    held.push({
      recordId: row.record,
      line_id: row.line_id,
      line_revision: row.line_revision,
      binding,
      share: row.share,
      // Never taken for gone on a guess.
      live: row.issued || draft !== false,
      name: !binding
        ? 'a kind of bill this application no longer has (bring that kind back in Customize to issue it or to remove the line)'
        : row.issued
          ? (number ?? 'another bill')
          : await draftWords(
              client,
              storage,
              binding,
              { ...scope, company },
              row.item_id,
            ),
      reads: binding ? draftReads(binding) : [],
    });
  }
  return held;
}

/**
 * HOURS-TO-BILL-1: the open draft invoice another button of the same record
 * already filled, so a record billed by two buttons gets one invoice. Same
 * invoice type, customer, currency and company; the record is the fourth part
 * of the supply key. Every kind of line is asked for, whichever button asks:
 * `[type]` its lines, `['$taken', type]` what they took (BILL-TAKEN-1),
 * `['$time', type]` its clocked time.
 */
export async function openDraftsOf(
  client: PoolClient,
  asked: {
    readonly storage: StorageTargetPayloadV1;
    readonly issue: OpenItemIssueBinding;
    readonly view: SuppliedClaims['view'];
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly counterpartyId: string;
    readonly currency: string;
    /** STAGE-BILLS-1: also a draft of its charges that stands there already. */
    readonly besideCharges?: boolean;
  },
): Promise<string | undefined> {
  // LOST-UNIT-1B: before any other, what this very list charged for its time.
  const charged = listCharges(asked.recordId);
  const rows = [
    ...charged,
    ...(await draftedRows(client, asked)),
    ...(asked.besideCharges
      ? (
          await client.query<(typeof charged)[number]>(
            `SELECT s.line_id::text, s.item_id::text, t.line_revision::text
               FROM platform.open_item_supplied_by_source($1,$2::uuid) s
              CROSS JOIN LATERAL platform.open_item_supplied_of(s.item_id) t
              WHERE NOT s.issued AND t.line_id = s.line_id`,
            [asked.entityId, asked.recordId],
          )
        ).rows
      : []),
  ];
  const states = await suppliedLineStates(
    client,
    asked.storage,
    asked.issue,
    asked,
    rows.map((row) => row.line_id),
    suppliedClaims(asked.view, rows),
  );
  const own = new Set(charged.map(({ item_id }) => item_id));
  const open = rows
    .filter((row) => {
      const now = states.get(row.line_id);
      return (
        now?.documentDraft &&
        !now.documentArchived &&
        !now.archived &&
        now.counterpartyId === asked.counterpartyId &&
        now.currency === asked.currency &&
        now.company === asked.company
      );
    })
    .map((row) => row.item_id)
    .sort();
  return open.find((id) => own.has(id)) ?? open[0];
}
