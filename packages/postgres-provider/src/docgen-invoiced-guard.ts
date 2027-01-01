import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  billedFromIds,
  collectedFromIds,
  documentGenerationSchemas,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { customerOfLines, isBilledLine } from './billed-line-removal.js';
import { invoiceTypesOf, suppliedBills } from './docgen-open-drafts.js';
import { letGoLines } from './let-go.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';

/**
 * X5-DOCGEN slice 2, the `invoiced` operand (design note §3.1, A7, W2b): a
 * line of a table a `bill` generation bills, with `lock` declared, cannot be
 * updated or archived while it is on an invoice (`notOnInvoice`: any live
 * supplied row) or on an issued one (`notIssued`). Read through the core's
 * reader by source record, inside the write's own transaction, beside
 * PARTS-FROM-STOCK's "nothing waiting" guard on the same line operations:
 * both run, both must pass (§9.1). The feeding rule (N7) leans on it: a block
 * that writes source lines adds a line for a difference instead of
 * restating an issued one.
 *
 * Fix round 1 (ruling i): `notOnInvoice` is liftable as its sentence says. A
 * draft row whose invoice line (or invoice) a person archived by hand no
 * longer holds the line; the next press withdraws it as stale.
 */
const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();

/** One parse per pinned surface payload (it is immutable per release). */
const parsed = new WeakMap<object, readonly DocumentGenerationDeclaration[]>();

export interface InvoicedWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
}

interface Locked {
  readonly lock: 'notOnInvoice' | 'notIssued';
  /** The invoice types the line table bills onto. */
  readonly documents: ReadonlySet<string>;
}

function generationsOf(
  surfacePayload: unknown,
): readonly DocumentGenerationDeclaration[] {
  if (
    !surfacePayload ||
    typeof surfacePayload !== 'object' ||
    !('documentGenerations' in surfacePayload)
  )
    return [];
  let generations = parsed.get(surfacePayload);
  if (!generations) {
    generations = GenerationsSchema.parse(surfacePayload.documentGenerations);
    parsed.set(surfacePayload, generations);
  }
  return generations;
}

function locksOf(
  surfacePayload: unknown,
  storage: StorageTargetPayloadV1,
  entityId: string,
): Locked | undefined {
  const generations = generationsOf(surfacePayload);
  let lock: 'notOnInvoice' | 'notIssued' | undefined;
  const documents = new Set<string>();
  for (const g of generations) {
    if (
      g.target.kind !== 'bill' ||
      g.target.lines.kind !== 'relation' ||
      !g.target.lines.lock
    )
      continue;
    const relationId = g.target.lines.relationId;
    const relation = storage.relations.find((r) => r.relationId === relationId);
    if (relation?.sourceEntityId !== entityId) continue;
    documents.add(g.target.documentEntityId);
    // The stricter lock wins when two generations bill one line table.
    lock =
      lock === 'notOnInvoice' || g.target.lines.lock === 'notOnInvoice'
        ? 'notOnInvoice'
        : 'notIssued';
  }
  return lock && { lock, documents };
}

/**
 * Whether any of the drafted invoice lines is still live on a live invoice
 * (read under the module role the write runs under). An invoice type whose
 * storage cannot be read counts as live: the guard never lifts by guess.
 */
async function liveOnInvoice(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  operationPayload: unknown,
  documents: ReadonlySet<string>,
  lineIds: readonly string[],
): Promise<boolean> {
  const issues = parsePinnedOperationCatalog(operationPayload)
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .filter(
      (b) =>
        isOpenItemIssue(b) && b.item.lines && documents.has(b.item.entityId),
    );
  if (issues.length !== documents.size) return true;
  for (const issue of issues) {
    if (!isOpenItemIssue(issue) || !issue.item.lines) return true;
    const header = storage.entities.find(
      (e) => e.entityId === issue.item.entityId,
    );
    const lines = storage.entities.find(
      (e) => e.entityId === issue.item.lines!.entityId,
    );
    const parent = storage.relations.find(
      (r) => r.relationId === issue.item.lines!.relationId,
    )?.relationColumn.physicalName;
    if (!header || !lines || !parent) return true;
    const found = await client.query(
      `SELECT 1 FROM ${fulfillmentTable(lines)} l
         JOIN ${fulfillmentTable(header)} h
           ON (h.tenant_id, h.environment_id, h.record_id) = (l.tenant_id, l.environment_id, l.${identifier(parent)})
        WHERE l.record_id = ANY($1::uuid[]) AND l.archived_at IS NULL AND h.archived_at IS NULL
        LIMIT 1`,
      [[...lineIds]],
    );
    if (found.rowCount) return true;
  }
  return false;
}

/**
 * The one read of both guards: the live invoice lines made from a record. It
 * runs inside the write's transaction, after the write locked the record's
 * row FOR NO KEY UPDATE (`readRecordCompany`, or the lines' parent lock).
 * Issue holds the same row FOR SHARE from before it marks its lines until it
 * commits, so a write either waits and then sees the invoice issued, or
 * commits first and Issue finds the record changed.
 */
const invoicedLines = async (
  client: PoolClient,
  entityId: string,
  recordId: string,
) =>
  (
    await client.query<{ line_id: string; issued: boolean }>(
      'SELECT line_id::text, issued FROM north_star_internal.open_item_line_invoiced($1,$2)',
      [entityId, recordId],
    )
  ).rows;

/** MONEY-ASKS-1: every one of these lines stands on a voided invoice that left
 * it as not to be billed. The record keeps them as billed, or it would be
 * billed again by the way round; the way out is another one. */
const allLetGo = async (
  client: PoolClient,
  lineIds: readonly string[],
): Promise<boolean> =>
  lineIds.length > 0 &&
  (await letGoLines(client, lineIds)).size === new Set(lineIds).size;
/** The same of records: they are billed, and only by voided invoices that left
 * them as not to be billed again. */
export const billedOnlyLetGo = async (
  client: PoolClient,
  records: readonly { readonly entityId: string; readonly recordId: string }[],
): Promise<boolean> => {
  const issued: string[] = [];
  for (const { entityId, recordId } of records)
    for (const row of await invoicedLines(client, entityId, recordId))
      if (row.issued) issued.push(row.line_id);
  return allLetGo(client, issued);
};
export const LET_GO_WAY_OUT =
  'Open that invoice and choose “Bill it again” first, or leave this as it is.';

/** LOOKUP-KEEP-1: whether a live invoice line, drafted or issued, was made
 * from this record or line. */
export const standsOnInvoice = async (
  client: PoolClient,
  entityId: string,
  recordId: string,
): Promise<boolean> =>
  (await invoicedLines(client, entityId, recordId)).length > 0;
/** MARKUP-1: whether one of them is issued. */
export const standsOnIssued = async (
  client: PoolClient,
  entityId: string,
  recordId: string,
): Promise<boolean> =>
  (await invoicedLines(client, entityId, recordId)).some((row) => row.issued);

export async function requireNotInvoiced(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  operationPayload: unknown,
  write: InvoicedWrite,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  if (
    write.effectKind !== 'updateRecordEffect' &&
    write.effectKind !== 'archiveRecordEffect'
  )
    return;
  const locked = locksOf(surfacePayload, storage, write.entityId);
  if (!locked) return;
  const rows = await invoicedLines(client, write.entityId, write.recordId);
  const issued = rows.some((row) => row.issued);
  const drafted =
    !issued &&
    locked.lock === 'notOnInvoice' &&
    rows.length > 0 &&
    (await liveOnInvoice(
      client,
      storage,
      operationPayload,
      locked.documents,
      rows.map((row) => row.line_id),
    ));
  const letGo =
    issued &&
    (await allLetGo(
      client,
      rows.flatMap((row) => (row.issued ? [row.line_id] : [])),
    ));
  const refusal = letGo
    ? `This line is marked as not to be billed again, by the void of its invoice. ${LET_GO_WAY_OUT}`
    : issued
      ? 'This line is on an issued invoice; void that invoice before changing it.'
      : drafted
        ? 'This line is on an open invoice; remove it from that invoice before changing it.'
        : null;
  if (refusal) throw refuse('DOCGEN_LINE_INVOICED', refusal);
}

/**
 * BILLED-CHARGE-1: a record a `collect` generation bills (a charge, a time
 * entry, a delivery) is itself one invoice line, so while that invoice is
 * issued and not voided the record keeps what the line was made from
 * (`collectedFromIds`) and its billable stage, and is not archived. Changed,
 * it would say another amount than the customer was asked for and nobody
 * would bill the rest; archived, the button that raised it would raise it
 * again and bill it twice. Every other field stays free. On a draft nothing is
 * refused: Issue refuses a draft whose record moved, and the next press takes
 * its line off or drafts it again.
 *
 * It is asked for the PREPARED write, whose calculated values and logic-block
 * values are final, inside `prepareMutationOnClient`, which every writer of a
 * record passes: a form, a list, an import, an action with its values, a
 * linked step, a set link, a merge, the assistant and a workflow. An engine
 * that moves a record's stage by itself meets `billedStageRefusal`. A void
 * writes the invoice, never the record, so nothing is let past.
 *
 * EVERY-LINKED-1: a line that "Bill lines" put on an issued invoice is held in
 * the same way, whether or not its design declares a lock: archived and typed
 * again it was billed twice, and nobody was told. A declared lock still
 * refuses every edit of it, as its approver read (`requireNotInvoiced`).
 */
interface StageMove {
  readonly fromStateId: string;
  readonly toStateId: string;
}

export interface CollectedWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly company: () => Promise<string>;
  /** Physical column to value, as the write will store them. */
  readonly columns: () => Readonly<Record<string, unknown>>;
  readonly relations: Readonly<Record<string, unknown>>;
  /** The link a set-link write changes. */
  readonly linkSet: string | undefined;
  /** The stages a move goes from and to. */
  readonly stage: StageMove | undefined;
  readonly label: (id: string) => string | undefined;
  /** Whether the person who writes may open this list in this company. */
  readonly mayOpen: (queryId: string, company: string) => Promise<boolean>;
}

/** Who is told: the company, and whether they may open a list there. */
export type InvoiceReader = Pick<CollectedWrite, 'company' | 'mayOpen'>;

interface Collected {
  readonly ids: ReadonlySet<string>;
  /** The stages Collect bills in; none for a line, which is billed in any. */
  readonly states: ReadonlySet<string>;
}
/** A record already past its billed stages (billed there before the design or
 * this rule changed) goes on freely: it leaves nothing. */
const leavesBilled = ({ states }: Collected, move: StageMove): boolean =>
  states.has(move.fromStateId) && !states.has(move.toStateId);
const collectedOf = new WeakMap<object, Map<string, Collected | null>>();

/** What Collect reads of a record type, over every button that collects it. */
function collectedFrom(
  surfacePayload: unknown,
  /** Null asks for collected records alone, which have billable stages. */
  storage: StorageTargetPayloadV1 | null,
  entityId: string,
): Collected | null {
  const generations = generationsOf(surfacePayload);
  if (!generations.length) return null;
  const known = collectedOf.get(generations) ?? new Map();
  collectedOf.set(generations, known);
  const asked = `${storage ? '' : 'stages '}${entityId}`;
  if (!known.has(asked)) {
    const sources = generations.flatMap(({ target }) =>
      target.kind === 'collect'
        ? target.sources.filter((source) => source.entityId === entityId)
        : [],
    );
    const lines = generations.flatMap(({ target, rules }) => {
      const billed =
        target.kind === 'bill' && target.lines.kind === 'relation'
          ? target.lines.relationId
          : undefined;
      return target.kind === 'bill' &&
        billed !== undefined &&
        storage?.relations.some(
          (r) => r.relationId === billed && r.sourceEntityId === entityId,
        )
        ? [billedFromIds(target, rules)]
        : [];
    });
    known.set(
      asked,
      sources.length || lines.length
        ? {
            ids: new Set([
              ...sources.flatMap(collectedFromIds),
              ...lines.flat(),
            ]),
            states: new Set(sources.flatMap((s) => s.billableStateIds)),
          }
        : null,
    );
  }
  return known.get(asked) ?? null;
}

/** The first thing this write would change of what the invoice was made from. */
async function changedOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  collected: Collected,
  write: CollectedWrite,
): Promise<string | null> {
  const entity = storage.entities.find((e) => e.entityId === write.entityId);
  // Never "nothing changed" for a type that cannot be looked at.
  if (!entity) throw new Error(`billed: storage is missing ${write.entityId}`);
  if (write.linkSet !== undefined)
    return collected.ids.has(write.linkSet) ? write.linkSet : null;
  const values: Record<string, unknown> = {};
  const compared: [string, string][] = [];
  const written = write.columns();
  for (const column of entity.columns)
    if (
      collected.ids.has(column.canonicalFieldId) &&
      Object.hasOwn(written, column.physicalName)
    ) {
      compared.push([column.canonicalFieldId, column.physicalName]);
      values[column.physicalName] = written[column.physicalName];
    }
  for (const relation of storage.relations)
    if (
      relation.sourceEntityId === entity.entityId &&
      collected.ids.has(relation.relationId) &&
      Object.hasOwn(write.relations, relation.relationId)
    ) {
      const name = relation.relationColumn.physicalName;
      compared.push([relation.relationId, name]);
      values[name] = write.relations[relation.relationId];
    }
  if (!compared.length) return null;
  // The database compares, in the column's own type: a form sends 150 for a
  // stored 150.00, and a day is a day in every time zone.
  const { rows } = await client.query<{ changed: boolean[] }>(
    `SELECT ARRAY[${compared.map(([, name]) => `r.${identifier(name)} IS DISTINCT FROM n.${identifier(name)}`).join(', ')}] AS changed
       FROM ${fulfillmentTable(entity)} r
      CROSS JOIN LATERAL jsonb_populate_record(r, $3::jsonb) n
      WHERE r.${identifier(entity.recordIdentity.column)} = $1
        AND ($2::uuid IS NULL OR ${entity.legalEntity ? `r.${identifier(entity.legalEntity.column)} = $2` : 'true'})`,
    [
      write.recordId,
      entity.legalEntity ? await write.company() : null,
      JSON.stringify(values),
    ],
  );
  if (!rows[0])
    throw new Error('billed: the record that is written was not found');
  const at = rows[0].changed.indexOf(true);
  return compared[at]?.[0] ?? null;
}

/** "issued invoice IN-000031" of every invoice it is on, for a person who may
 * open all of them: a person who voids one is not refused again for another. */
export async function invoiceNamed(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  payloads: { readonly operation: unknown; readonly query: unknown },
  lineIds: readonly string[],
  write: InvoiceReader,
): Promise<readonly string[] | null> {
  const company = await write.company();
  const named: string[] = [];
  const types = invoiceTypesOf(payloads.operation, '');
  const bills = await suppliedBills(client, storage, types, company, lineIds);
  if (lineIds.some((id) => !bills.get(id))) return null;
  for (const binding of types) {
    const { item } = binding;
    const mine = lineIds.filter((id) => bills.get(id)?.binding === binding);
    if (!mine.length) continue;
    const header = storage.entities.find((e) => e.entityId === item.entityId);
    const lines = storage.entities.find(
      (e) => e.entityId === item.lines!.entityId,
    );
    const parent = storage.relations.find(
      (r) => r.relationId === item.lines!.relationId,
    )?.relationColumn.physicalName;
    const number = header?.columns.find(
      (c) => c.canonicalFieldId === item.numberFieldId,
    )?.physicalName;
    if (!header?.legalEntity || !lines?.legalEntity || !parent || !number)
      continue;
    const { rows } = await client.query<{ number: string | null }>(
      `SELECT DISTINCT h.${identifier(number)}::text AS number
         FROM ${fulfillmentTable(lines)} l
         JOIN ${fulfillmentTable(header)} h
           ON (h.tenant_id, h.environment_id, h.record_id) = (l.tenant_id, l.environment_id, l.${identifier(parent)})
        WHERE (l.record_id,h.record_id) IN (SELECT * FROM unnest($1::uuid[],$3::uuid[]))
          AND h.${identifier(header.legalEntity.column)} = $2
          AND l.${identifier(lines.legalEntity.column)} = $2
        ORDER BY 1`,
      [mine, company, mine.map((id) => bills.get(id)!.itemId)],
    );
    const numbers = rows.flatMap((row) => row.number ?? []);
    if (!numbers.length) continue;
    const lists = (
      payloads.query as {
        readonly queries?: readonly {
          readonly queryId: string;
          readonly queryType?: string;
          readonly lifecycle?: string;
          readonly sourceEntityId?: string;
          readonly readModel?: unknown;
        }[];
      }
    ).queries?.filter(
      (q) =>
        q.sourceEntityId === item.entityId &&
        q.queryType === 'list' &&
        q.lifecycle === 'active' &&
        !q.readModel,
    );
    let opens = false;
    for (const list of lists ?? [])
      opens ||= await write.mayOpen(list.queryId, company);
    if (!opens) return null;
    const type = item.entityId
      .slice(item.entityId.indexOf(':entity.') + 8)
      .replace(/^custom_/u, '')
      .replace(/_/gu, ' ');
    named.push(...numbers.map((one) => `issued ${type} ${one}`));
  }
  return named.length ? named : null;
}

const INVOICED = 'DOCGEN_LINE_INVOICED';
const LEAVES = 'This record cannot leave the stage it was billed in';
/** `named` is null for a person who may not open such invoices. */
const invoicedWords = (
  what: string,
  named: readonly string[] | null,
  letGo: boolean,
) =>
  letGo
    ? named
      ? `${what}: ${named.map((one) => one.replace(/^issued /u, 'voided ')).join(' and ')} left it marked as not to be billed again. ${LET_GO_WAY_OUT}`
      : `${what}: a voided invoice left it marked as not to be billed again. Ask someone who may void invoices to choose “Bill it again” there first, or leave this as it is.`
    : named
      ? `${what}: it is on ${named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)!}` : named[0]!}. Void ${named.length > 1 ? 'all of them' : 'that invoice'} first, or leave the record as it is and credit the invoice.`
      : `${what}: it is on an issued invoice. Ask someone who may open invoices to void it first, or to credit it and leave the record as it is.`;

/**
 * SEVERAL-UNITS-1: a line that a price rule bills with its record is not
 * removed while it is on an issued invoice, and the record keeps its customer
 * as soon as one of its lines is: the invoice names both in what it was made
 * from. On a draft neither is refused: a removed line comes off it
 * (`billed-line-removal.ts`), and Generate drafts anew for a new customer.
 */
async function requireChargedKept(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  payloads: Parameters<typeof requireCollectedUnchanged>[2],
  write: CollectedWrite,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  const removes =
    write.effectKind === 'archiveRecordEffect' &&
    isBilledLine(payloads.surface, storage, write.entityId);
  const customer = removes
    ? undefined
    : customerOfLines(payloads.surface, storage, write.entityId);
  if (
    !removes &&
    (customer === undefined ||
      write.effectKind === 'archiveRecordEffect' ||
      (await changedOf(
        client,
        storage,
        { ids: new Set([customer]), states: new Set() },
        write,
      )) === null)
  )
    return;
  const issued = (
    await invoicedLines(client, write.entityId, write.recordId)
  ).filter((row) => row.issued);
  if (!issued.length) return;
  const ids = issued.map((row) => row.line_id);
  const letGo = await letGoLines(client, ids);
  // One that is void already is not among those to void first.
  const standing = ids.filter((id) => !letGo.has(id));
  const named = await invoiceNamed(
    client,
    storage,
    payloads,
    standing.length ? standing : ids,
    write,
  );
  throw refuse(
    INVOICED,
    removes || !standing.length
      ? invoicedWords(
          removes
            ? 'This line cannot be archived'
            : `“${write.label(customer!) ?? 'The customer'}” cannot change`,
          named,
          !standing.length,
        )
      : `“${write.label(customer!) ?? 'The customer'}” cannot change: a part of this record is billed to this customer already${named ? `, on ${named.join(' and ')}` : ''}. Make a new record for the rest, for the new customer.`,
  );
}

export async function requireCollectedUnchanged(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  payloads: {
    readonly surface: unknown;
    readonly operation: unknown;
    readonly query: unknown;
  },
  write: CollectedWrite,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  if (
    write.effectKind === 'createRecordEffect' ||
    write.effectKind === 'restoreRecordEffect'
  )
    return;
  await requireChargedKept(client, storage, payloads, write, refuse);
  const collected = collectedFrom(payloads.surface, storage, write.entityId);
  if (!collected) return;
  const issued = (
    await invoicedLines(client, write.entityId, write.recordId)
  ).filter((row) => row.issued);
  if (!issued.length) return;
  let what: string;
  if (write.effectKind === 'archiveRecordEffect')
    what = 'This record cannot be archived';
  else {
    const id = await changedOf(client, storage, collected, write);
    if (id !== null)
      what = `“${write.label(id) ?? 'This value'}” cannot change`;
    else if (write.stage && leavesBilled(collected, write.stage)) what = LEAVES;
    else return;
  }
  const ids = issued.map((row) => row.line_id);
  const letGo = await letGoLines(client, ids);
  // One that is void already is not among those to void first.
  const standing = ids.filter((id) => !letGo.has(id));
  const named = await invoiceNamed(
    client,
    storage,
    payloads,
    standing.length ? standing : ids,
    write,
  );
  throw refuse(INVOICED, invoicedWords(what, named, !standing.length));
}

/**
 * The same rule for every other writer of a record's stage (a stock document
 * posted or reversed, a slip an engine moves), asked by the single state
 * writer's check under the record's row lock. Null when the move may be made.
 */
export async function billedStageRefusal(
  client: PoolClient,
  surfacePayload: unknown,
  move: StageMove & { readonly entityId: string; readonly recordId: string },
): Promise<{ readonly code: string; readonly message: string } | null> {
  const collected = collectedFrom(surfacePayload, null, move.entityId);
  if (!collected || !leavesBilled(collected, move)) return null;
  const lines = await invoicedLines(client, move.entityId, move.recordId);
  const issued = lines.flatMap((row) => (row.issued ? [row.line_id] : []));
  return issued.length
    ? {
        code: INVOICED,
        message: invoicedWords(LEAVES, null, await allLetGo(client, issued)),
      }
    : null;
}
