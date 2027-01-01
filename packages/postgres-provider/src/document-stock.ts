import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';
import { escapeIdentifier, type PoolClient } from 'pg';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting-schema.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import { writeOwnMove } from './record-holds.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import {
  assertRecordStateMove,
  type StateWriter,
} from './record-state-move.js';
import { recordTransitions } from './record-creation-occurrences.js';
import {
  chooseReturnLines,
  SEND_BACK_WORDS,
  TAKE_BACK_WORDS,
} from './document-stock-part-return.js';

import type { BackPosition } from './document-stock-back-cost.js';
import { itemFollowed, numberBack, recordedBefore } from './item-followed.js';

/** LOT-SERIAL-2: a line that names no number carries none; its bytes, and so
 * the reviewed digest, stay what they were. */
const numbered = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === ''
    ? {}
    : { trackingNumber: value };

type Entity = StorageTargetPayloadV1['entities'][number];
type Relation = StorageTargetPayloadV1['relations'][number];
const q = escapeIdentifier;
const table = (e: Entity) => 'north_star_module.' + q(e.physicalTableName);
export function unavailable(): never {
  throw new InventoryPostingError(
    'INVENTORY_DOCUMENT_UNAVAILABLE',
    'Unavailable',
  );
}
/** LOST-UNIT-2: a person who may take goods and may not see what they cost. */
export const costsNotSeen = () =>
  new InventoryPostingError('INVENTORY_DOCUMENT_UNAVAILABLE', 'Unavailable', {
    missing: 'stockCost',
  });
/** A target changed between the authorized get and the locked read. The
 * executor can repeat discovery once under current policy after rollback. */
export class DocumentReferenceChanged extends InventoryPostingError {
  constructor() {
    super('INVENTORY_DOCUMENT_UNAVAILABLE', 'Unavailable');
  }
}
export function stale(): never {
  throw new InventoryPostingError(
    'INVENTORY_DOCUMENT_REVIEW_CHANGED',
    'The reviewed document changed.',
  );
}
export function approvalRequired(): never {
  throw new InventoryPostingError(
    'INVENTORY_DOCUMENT_APPROVAL_REQUIRED',
    'Human confirmation required.',
  );
}
export function documentStockBinding(
  storage: StorageTargetPayloadV1,
  op: RegisteredCapabilityOperationDefinition,
): DocumentStockBinding {
  const parsed = DocumentPostingBinding.safeParse(op.documentPosting);
  if (
    !parsed.success ||
    !('effect' in parsed.data) ||
    // UNIT-STOCK-1: a unit's transfer runs inside its booking's Hand over or
    // Return (document-stock-custody.ts), never as a document of its own.
    'custody' in parsed.data ||
    parsed.data.engine !== op.effect.capability.targetId
  )
    return unavailable();
  const block = parsed.data;
  const dependencies = storage.documentStock?.operations.find(
    (d) => d.operationId === op.operationId,
  );
  if (
    !dependencies ||
    canonicalize(dependencies.block) !== canonicalize(block) ||
    dependencies.reads.some(
      (r) => !r.queryId || !r.permissionId || !r.resourceId,
    )
  )
    return unavailable();
  const relation = (id: string | undefined) =>
    storage.relations.find((r) => r.relationId === id) ?? unavailable();
  const entity = (id: string) =>
    storage.entities.find((e) => e.entityId === id) ?? unavailable();
  const column = (e: Entity, id: string | undefined) =>
    e.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
    unavailable();
  const originalOf = (operationId: string) =>
    storage.documentStock?.operations.find((d) => d.operationId === operationId)
      ?.block;
  // SUPPLIER-CREDIT-1: a return sends an arrival back as a put back returns an
  // issue: the same reading of the original's own lines.
  // Goods come in again out of a return, whose lines name an arrival's lines.
  const sent =
    block.effect === 'takeBack'
      ? originalOf(block.sendBackOperation)
      : undefined;
  const issue =
    block.effect === 'return'
      ? originalOf(block.issueOperation)
      : block.effect === 'sendBack'
        ? originalOf(block.receiveOperation)
        : block.effect === 'takeBack'
          ? sent?.effect === 'sendBack'
            ? originalOf(sent.receiveOperation)
            : undefined
          : block;
  if (
    !issue ||
    (block.effect === 'return' && issue.effect !== 'issue') ||
    ((block.effect === 'sendBack' || block.effect === 'takeBack') &&
      (issue.effect !== 'receive' || issue.costing !== 'actual')) ||
    (issue.effect !== 'issue' && issue.effect !== 'receive')
  )
    return unavailable();
  const parent = relation(issue.lines.relation);
  const header = entity(block.header.entity),
    line = entity(parent.sourceEntityId);
  const link = (id: string | undefined) => {
    const rel = relation(id);
    return { rel, target: entity(rel.targetEntityId) };
  };
  const cost = link(issue.roles.costObject);
  if (
    !header.legalEntity ||
    !line.legalEntity ||
    !cost.target.legalEntity ||
    parent.targetEntityId !== issue.header.entity
  )
    return unavailable();
  return {
    storage,
    block,
    original:
      block.effect === 'return' ||
      block.effect === 'sendBack' ||
      block.effect === 'takeBack'
        ? {
            link: link(
              block.effect === 'return'
                ? block.roles.originalIssue
                : block.roles.originalReceipt,
            ),
            posted: (sent?.effect === 'sendBack' ? sent : issue).state.to,
            state: column(
              entity(
                (sent?.effect === 'sendBack' ? sent : issue).header.entity,
              ),
              (sent?.effect === 'sendBack' ? sent : issue).state.field,
            ),
          }
        : undefined,
    ...((block.effect === 'return' ||
      block.effect === 'sendBack' ||
      block.effect === 'takeBack') &&
      'lines' in block && {
        part: {
          line: entity(block.lines.entity),
          parent: relation(block.lines.relation),
          originalLine: relation(block.lines.originalLine),
          quantity: column(entity(block.lines.entity), block.lines.quantity),
          ...('place' in block.lines &&
            block.lines.place && { place: link(block.lines.place) }),
          ...(sent?.effect === 'sendBack' && {
            through: {
              line: entity(sent.lines.entity),
              originalLine: relation(sent.lines.originalLine),
            },
          }),
        },
      }),
    dependencies,
    header,
    line,
    parent,
    cost,
    item: link(issue.roles.item),
    location: link(issue.roles.location),
    state: column(header, block.state.field),
    effective: column(header, block.roles.effectiveAt),
    quantity: column(line, issue.roles.quantity),
    unit: column(line, issue.roles.unit),
    // LOT-SERIAL-2: a return never reads a number from a page. It puts back
    // the number its original movement took.
    ...(issue !== block
      ? movementNumber(storage)
      : issue.roles.trackingNumber !== undefined && {
          number: column(line, issue.roles.trackingNumber),
        }),
    // MAKE-STOCK-1: finished goods, or finished goods taken out again.
    ...('gathers' in issue &&
      (block.effect === 'receive' || block.effect === 'sendBack') && {
        gathered: block.effect === 'receive' ? 'finish' : 'undo',
      }),
    ...(block.effect === 'receive' &&
      block.costing === 'actual' &&
      !('gathers' in block) && {
        price: {
          unitCost: column(line, block.roles.unitCost),
          currency: column(header, block.roles.currency),
        },
      }),
  };
}
/** Where the release's movements keep their lot or serial number, if they do. */
export function movementNumber(
  storage: StorageTargetPayloadV1,
): Pick<DocumentStockBinding, 'movementNumber'> {
  const movement = storage.entities.find((e) => e.factStorage);
  const number = movement?.columns.find((c) =>
    c.canonicalFieldId?.endsWith(':field.inventory_movement_tracking_number'),
  )?.physicalName;
  return movement && number ? { movementNumber: { movement, number } } : {};
}
interface BoundLink {
  rel: Relation;
  target: Entity;
}
export interface DocumentStockBinding {
  storage: StorageTargetPayloadV1;
  dependencies: NonNullable<
    StorageTargetPayloadV1['documentStock']
  >['operations'][number];
  block: Extract<
    DocumentPostingBinding,
    { effect: 'issue' | 'return' | 'receive' | 'sendBack' | 'takeBack' }
  >;
  original?: { link: BoundLink; state: string; posted: string } | undefined;
  /** RETURN-PART-1: the return's own lines, each a line of the original. */
  part?: {
    line: Entity;
    parent: Relation;
    originalLine: Relation;
    quantity: string;
    /** RETURN-PART-2: a line's own optional place for what comes back. */
    place?: BoundLink;
    /** SUPPLIER-CREDIT-1: the original's own line, which names an arrival's. */
    through?: { line: Entity; originalLine: Relation };
  };
  header: Entity;
  line: Entity;
  parent: Relation;
  item: BoundLink;
  location: BoundLink;
  cost: BoundLink;
  state: string;
  effective: string;
  quantity: string;
  unit: string;
  /** LOT-SERIAL-2: the line's lot or serial number, when the type has one. */
  number?: string;
  movementNumber?: { movement: Entity; number: string };
  price?: { unitCost: string; currency: string };
  /** DROP-SHIP-1: the slip line's link to the arrival its goods came with. */
  deliveredWith?: string;
  /** MAKE-STOCK-1: the cost of these goods is worked out from the record they
   * were made on, and goes back to it when they are taken out again. */
  gathered?: 'finish' | 'undo';
}
export interface DocumentStockLine {
  id: string;
  revision: string;
  itemId: string;
  locationId: string;
  costId: string;
  unitId: string;
  quantity: string;
  originalMovementId?: string;
  /** LOT-SERIAL-2: as typed on the line, or as the original movement keeps it. */
  trackingNumber?: string;
  /** RETURN-PART-2: the place this line names instead of the original one; it
   * is `locationId` then. */
  returnPlace?: string;
  /** SUPPLIER-CREDIT-1: the supplier had billed this line when it was read. */
  billed?: boolean;
  /** BILL-PRICE-1: they leave at the price of their bill. */
  atBillPrice?: true;
  /** DROP-SHIP-1: the arrival's line these goods came with and leave at once:
   * at its cents, and only in the transaction that received it. */
  deliveredWith?: string;
  unitCost?: string;
  currency?: string;
}
export interface DocumentStockImage {
  costDigest?: string;
  revision: number;
  state: string;
  effectiveAt: string;
  lines: DocumentStockLine[];
  digest: string;
  /** MERGE-RECORDS-1: the merged parts among the goods put back, each with the
   * one it comes in as, once the person has read it (`landed`). */
  leads?: ReadonlyMap<string, string>;
  prior: string;
  original?: { record: string; transaction: string; revision: number };
  /** RETURN-PART-1: what each original line took, and the stored lines that
   * name a quantity. Shown and compared, never part of the digest: a retry
   * after a later return reads the same image. */
  part?: {
    taken: Readonly<Record<string, string>>;
    lines: readonly { id: string; revision: string }[];
    /** SUPPLIER-CREDIT-1: what the cents of each line follow from. */
    positions?: ReadonlyMap<string, BackPosition>;
  };
  references: string;
}
/** The review of goods put back that names where they land: a confirmation
 * given before a part was merged away is not one for the part that stayed. */
export function landed(
  image: DocumentStockImage,
  leads: ReadonlyMap<string, string>,
): DocumentStockImage {
  return leads.size
    ? {
        ...image,
        leads,
        digest: createHash('sha256')
          .update(
            canonicalize({ image: image.digest, leads: [...leads].sort() }),
          )
          .digest('hex'),
      }
    : image;
}
/** The one status whose stock is offered; every other one holds it back. */
export const OFFERED_STATUS = 'location_status_usable';
/** Goods that come back to another place must not be offered from there. */
export async function requireHeldBackPlace(
  client: PoolClient,
  ctx: Pick<TrustedRequestContext, 'tenantId' | 'environmentId'>,
  company: string,
  target: Entity,
  place: string,
) {
  const ns = target.entityId.split(':')[0]!;
  const status = target.columns.find(
    (c) => c.canonicalFieldId === ns + ':field.location_status',
  )?.physicalName;
  if (!status) return unavailable();
  const { rows } = await client.query<{ status: string | null }>(
    `SELECT ${q(status)}::text AS status FROM ${table(target)}
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL
        ${target.legalEntity ? 'AND ' + q(target.legalEntity.column) + '=$4' : 'AND $4::uuid IS NOT NULL'}`,
    [ctx.tenantId, ctx.environmentId, place, company],
  );
  const row = rows[0];
  if (!row) return unavailable();
  if (row.status === null || row.status === ns + ':option.' + OFFERED_STATUS)
    throw new InventoryPostingError(
      'INVENTORY_DOCUMENT_RETURN_PLACE',
      'Stock in this place is offered again. Choose a place that is in quarantine, damaged or otherwise not usable, or leave the place empty.',
    );
}
function targetJoin(
  e: Entity,
  alias: string,
  recordId: string,
  stored = false,
) {
  return `LEFT JOIN ${table(e)} ${alias} ON ${alias}.tenant_id=h.tenant_id AND ${alias}.environment_id=h.environment_id
    AND ${alias}.record_id=${recordId} ${stored ? '' : 'AND ' + alias + '.archived_at IS NULL'}
    ${e.legalEntity ? 'AND ' + alias + '.' + q(e.legalEntity.column) + '=h.legal_entity_id' : ''}`;
}
function linkedTarget(link: BoundLink, alias: string, source: string) {
  return targetJoin(
    link.target,
    alias,
    source + '.' + q(link.rel.relationColumn.physicalName),
  );
}
/**
 * PARTS-2: the number under which goods of an earlier document come back or go
 * back. As they moved, but for what moved before the company began or ended to
 * follow the item: then the number that was given with this document, or none.
 * Once this document is posted, what it moved: a retry reads the same.
 */
async function underItsNumber<
  T extends DocumentStockLine & {
    readonly recorded: string | null;
    readonly own: string | null;
  },
>(
  client: PoolClient,
  b: DocumentStockBinding,
  company: string,
  record: string,
  rows: readonly T[],
): Promise<readonly T[]> {
  const kept = b.movementNumber;
  if (!kept) return rows;
  const followed = await itemFollowed(
    client,
    b.storage,
    company,
    rows.map((row) => row.itemId),
  );
  const crosses = (row: T) =>
    row.recorded !== null &&
    recordedBefore(row.recorded, followed(row.itemId).since);
  if (!rows.some(crosses)) return rows;
  const { rows: said } = await client.query<{
    line: string;
    number: string | null;
    moved: string | null;
    since: string | null;
  }>(
    `SELECT s.line::text, s.number, m.${q(kept.number)} AS moved,
              to_char(s.followed_since AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS since
       FROM north_star_internal.stock_back_numbers($1::uuid, $2::text, $3::uuid, $4::text) s
       LEFT JOIN ${table(kept.movement)} m
         ON (m.tenant_id,m.environment_id,m.${q(kept.movement.legalEntity!.column)},m.record_id)=
            (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1,s.movement)`,
    [company, b.header.entityId, record, b.line.entityId],
  );
  const given = new Map(said.map((one) => [one.line, one]));
  return rows.map((row) => {
    if (!crosses(row)) return row;
    const one = given.get(row.id);
    const now = followed(row.itemId);
    // A posted return keeps its movement even on a retry. A draft must
    // never turn a batch name into a serial or reuse an earlier period.
    if (row.own === null && one?.number != null && one.since !== now.since)
      throw new InventoryPostingError(
        'INVENTORY_TRACKING_NUMBER_REQUIRED',
        'Tracking changed after this return was prepared. Discard it and prepare a new return.',
        { itemId: row.itemId },
      );
    const back =
      row.own !== null
        ? { number: one?.moved ?? null }
        : numberBack(
            now,
            { recorded: row.recorded!, number: row.trackingNumber ?? null },
            one?.number ?? null,
          );
    if (back === 'asks')
      throw new InventoryPostingError(
        'INVENTORY_TRACKING_NUMBER_REQUIRED',
        'these goods moved before their item was followed by lot or serial number, and no number was given for them',
        { itemId: row.itemId },
      );
    const read = { ...row };
    if (back.number === null) delete read.trackingNumber;
    else read.trackingNumber = back.number;
    return read;
  });
}
/** Read the entire live child set. A missing target must leave a row to refuse. */
export async function readDocumentStock(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: DocumentStockBinding,
  company: string,
  record: string,
  lock: boolean,
  reviewedOriginal?: string,
): Promise<DocumentStockImage> {
  const scope = [ctx.tenantId, ctx.environmentId, company, record];
  if (lock && b.original) {
    if (!reviewedOriginal) return unavailable();
    const headers = [
      [b.header, record],
      [b.original.link.target, reviewedOriginal],
    ] as const;
    for (const [entity, id] of [...headers].sort(([a, x], [b, y]) =>
      (a.entityId + x).localeCompare(b.entityId + y),
    )) {
      const locked = await client.query(
        `SELECT 1 FROM ${table(entity)} WHERE
        (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4) AND archived_at IS NULL FOR NO KEY UPDATE`,
        [ctx.tenantId, ctx.environmentId, company, id],
      );
      if (!locked.rowCount) return unavailable();
    }
  }
  const {
    rows: [h],
  } = await client.query<{
    revision: string;
    state: string;
    prior: string;
    effective: Date;
    original: string | null;
  }>(
    `SELECT h.revision,h.${q(b.state)} AS state,h.${q(b.effective)} AS effective,
      ${b.original ? 'h.' + q(b.original.link.rel.relationColumn.physicalName) : 'NULL'} AS original,
      (to_jsonb(h)-'revision'-$5::text)::text AS prior FROM ${table(b.header)} h
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4) AND h.archived_at IS NULL
      ${lock && !b.original ? 'FOR NO KEY UPDATE' : ''}`,
    [...scope, b.state],
  );
  if (!h || (reviewedOriginal && h.original !== reviewedOriginal))
    return unavailable();
  // A declared SavedDateTime's logical field column is its UTC instant. The
  // other columns carry the civil capture and never enter movement ordering.
  const effectiveAt =
    h.effective instanceof Date ? h.effective.toISOString() : unavailable();
  const issueLines = () =>
    client.query<DocumentStockLine & { witnesses: string }>(
      `SELECT l.record_id AS id,l.revision::text,i.record_id AS "itemId",p.record_id AS "locationId",c.record_id AS "costId",
       l.${q(b.unit)} AS "unitId",trim_scale(l.${q(b.quantity)})::text AS quantity,
       ${b.number ? 'l.' + q(b.number) + ' AS "trackingNumber",' : ''}
       ${b.deliveredWith ? 'l.' + q(b.deliveredWith) + ' AS "deliveredWith",' : ''}
       ${b.price ? 'trim_scale(l.' + q(b.price.unitCost) + ')::text AS "unitCost",h.' + q(b.price.currency) + ' AS currency,' : ''}
       jsonb_build_array(i.revision,p.revision,c.revision)::text AS witnesses
     FROM ${table(b.header)} h JOIN ${table(b.line)} l ON
       (l.tenant_id,l.environment_id,l.legal_entity_id,l.${q(b.parent.relationColumn.physicalName)})=
       (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
     ${linkedTarget(b.item, 'i', 'l')} ${linkedTarget(b.location, 'p', 'l')}
     ${linkedTarget(b.cost, 'c', b.cost.rel.sourceEntityId === b.header.entityId ? 'h' : 'l')}
     WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4)
       AND h.archived_at IS NULL AND l.archived_at IS NULL ORDER BY l.record_id`,
      scope,
    );
  const original = b.original;
  // RETURN-PART-2: the place this return's own line names for the slip line.
  const own = b.part;
  const named = own?.place
    ? `LEFT JOIN LATERAL (SELECT r.${q(own.place.rel.relationColumn.physicalName)} AS place FROM ${table(own.line)} r
        WHERE (r.tenant_id,r.environment_id,r.legal_entity_id,r.${q(own.parent.relationColumn.physicalName)},r.${q(own.originalLine.relationColumn.physicalName)})=($1,$2,$3,$9,f.source_line_id)
          AND r.archived_at IS NULL ORDER BY r.record_id LIMIT 1) named ON true`
    : '';
  const result = original
    ? await client.query<
        DocumentStockLine & {
          witnesses: string;
          transaction: string;
          originalRevision: string;
          returned: string | null;
          own: string | null;
          returnPlace: string | null;
          position: BackPosition | null;
          recorded: string | null;
        }
      >(
        `WITH basis AS (SELECT * FROM jsonb_to_recordset(north_star_internal.inventory_return_basis($5,$3,$4,$9)) f(
      movement_id uuid, transaction_id uuid, source_line_id uuid, source_line_entity_id text, source_revision bigint, cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,
      returned_quantity numeric,own_quantity numeric,position jsonb))
    SELECT f.source_line_id AS id, f.source_revision::text AS revision, f.movement_id AS "originalMovementId", f.transaction_id AS transaction,
      h.revision::text AS "originalRevision", i.record_id AS "itemId",p.record_id AS "locationId",c.record_id AS "costId",
      f.base_unit_id AS "unitId",trim_scale(-f.quantity_delta)::text AS quantity,
      ${b.movementNumber ? `m.${q(b.movementNumber.number)} AS "trackingNumber",to_char(m.${q(b.movementNumber.movement.factStorage!.fieldColumns.recordedAt)} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded,` : ''}
      trim_scale(f.returned_quantity)::text AS returned,trim_scale(f.own_quantity)::text AS own,f.position, ${named ? 'named.place' : 'NULL'} AS "returnPlace",
      jsonb_build_array(i.revision,p.revision,c.revision,l.revision)::text AS witnesses
    FROM basis f JOIN ${table(original.link.target)} h ON
      (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4)
      AND h.archived_at IS NULL AND h.${q(original.state)}=$6
    LEFT JOIN ${table(b.line)} l ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.record_id)=(h.tenant_id,h.environment_id,h.legal_entity_id,f.source_line_id)
      AND f.source_line_entity_id=$7
    ${b.movementNumber ? `LEFT JOIN ${table(b.movementNumber.movement)} m ON (m.tenant_id,m.environment_id,m.${q(b.movementNumber.movement.legalEntity!.column)},m.record_id)=(h.tenant_id,h.environment_id,h.legal_entity_id,f.movement_id)` : ''}
    ${named}
    ${targetJoin(b.item.target, 'i', 'f.item_id', true)}
    ${targetJoin(b.location.target, 'p', named ? 'coalesce(named.place,f.location_id)' : 'f.location_id', true)}
    ${targetJoin(b.cost.target, 'c', 'f.cost_object_record_id', true)} AND f.cost_object_entity_id=$8
    ORDER BY f.movement_id`,
        [
          ctx.tenantId,
          ctx.environmentId,
          company,
          h.original,
          b.dependencies.operationId,
          original.posted,
          b.line.entityId,
          b.cost.target.entityId,
          record,
        ],
      )
    : undefined;
  if (original && (!result?.rows.length || !h.original)) return unavailable();
  const basis = result?.rows[0];
  const source =
    basis && h.original
      ? {
          record: h.original,
          transaction: basis.transaction,
          revision: Number(basis.originalRevision),
        }
      : undefined;
  const chosen =
    b.part && result
      ? chooseReturnLines(
          result.rows,
          (
            await client.query<{
              id: string;
              revision: string;
              line: string | null;
              quantity: string | null;
            }>(
              `SELECT r.record_id AS id,r.revision::text AS revision,${
                b.part.through
                  ? `(SELECT o.${q(b.part.through.originalLine.relationColumn.physicalName)} FROM ${table(b.part.through.line)} o
                      WHERE (o.tenant_id,o.environment_id,o.legal_entity_id,o.record_id)=(r.tenant_id,r.environment_id,r.legal_entity_id,r.${q(b.part.originalLine.relationColumn.physicalName)}))`
                  : `r.${q(b.part.originalLine.relationColumn.physicalName)}`
              } AS line,
                 trim_scale(r.${q(b.part.quantity)})::text AS quantity
               FROM ${table(b.part.line)} r WHERE (r.tenant_id,r.environment_id,r.legal_entity_id,r.${q(b.part.parent.relationColumn.physicalName)})=($1,$2,$3,$4)
                 AND r.archived_at IS NULL ORDER BY r.record_id`,
              scope,
            )
          ).rows,
          b.block.effect === 'sendBack'
            ? SEND_BACK_WORDS
            : b.block.effect === 'takeBack'
              ? TAKE_BACK_WORDS
              : undefined,
        )
      : undefined;
  const comesBack = chosen?.rows ?? result?.rows;
  const rows = comesBack
    ? await underItsNumber(client, b, company, record, comesBack)
    : (await issueLines()).rows;
  if (
    rows.some(
      (r) =>
        !r.revision ||
        !r.itemId ||
        !r.locationId ||
        !r.costId ||
        !r.unitId ||
        !r.quantity,
    )
  )
    return unavailable();
  if (b.part?.place && h.state === b.block.state.from)
    for (const place of new Set(
      rows.flatMap((r) => ('returnPlace' in r && r.returnPlace) || []),
    ))
      await requireHeldBackPlace(
        client,
        ctx,
        company,
        b.part.place.target,
        place,
      );
  const positions =
    b.block.effect === 'sendBack' || b.block.effect === 'takeBack'
      ? new Map(
          (result?.rows ?? []).flatMap((row) =>
            row.position ? [[row.id, row.position] as const] : [],
          ),
        )
      : undefined;
  const lines = rows.map(
    ({
      id,
      revision,
      itemId,
      locationId,
      costId,
      unitId,
      quantity,
      unitCost,
      currency,
      originalMovementId,
      trackingNumber,
      deliveredWith,
      ...stated
    }) => ({
      ...(b.price
        ? {
            unitCost: unitCost ?? unavailable(),
            currency: currency ?? unavailable(),
          }
        : {}),
      ...(originalMovementId ? { originalMovementId } : {}),
      ...numbered(trackingNumber),
      ...(deliveredWith ? { deliveredWith } : {}),
      ...('returnPlace' in stated && stated.returnPlace
        ? { returnPlace: stated.returnPlace }
        : {}),
      ...(b.block.effect === 'sendBack'
        ? {
            billed: positions?.get(id)?.billed ?? false,
            ...(positions?.get(id)?.atBillPrice && {
              atBillPrice: true as const,
            }),
          }
        : {}),
      id,
      revision,
      itemId,
      locationId,
      costId,
      unitId,
      quantity,
    }),
  );
  const digest = createHash('sha256')
    .update(
      canonicalize({
        company,
        record,
        effectiveAt,
        ...((b.block.effect === 'receive' || positions) && {
          effect: b.block.effect,
        }),
        ...(source
          ? {
              originalRecord: source.record,
              originalTransaction: source.transaction,
            }
          : {}),
        ...(b.part ? { partReturn: true } : {}),
        lines,
        headerEntity: b.header.entityId,
        lineEntity: b.line.entityId,
        costEntity: b.cost.target.entityId,
      }),
    )
    .digest('hex');
  return {
    revision: Number(h.revision),
    state: h.state,
    effectiveAt,
    prior: h.prior,
    ...(source ? { original: source } : {}),
    ...(chosen
      ? { part: { ...chosen.part, ...(positions ? { positions } : {}) } }
      : {}),
    lines,
    digest,
    references: JSON.stringify(rows.map((r) => r.witnesses)),
  };
}

export async function transitionDocumentStock(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: DocumentStockBinding & StateWriter,
  company: string,
  record: string,
  revision: number,
  prior: string,
) {
  await assertRecordStateMove(client, b.view, b.definition, {
    entityId: b.header.entityId,
    stateFieldId: b.block.state.field,
    fromStateId: b.block.state.from,
    toStateId: b.block.state.to,
    recordId: record,
    legalEntityId: company,
  });
  const { rowCount } = await client.query(
    `UPDATE ${table(b.header)} SET ${q(b.state)}=$6,revision=revision+1
    WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision,${q(b.state)})=($1,$2,$3,$4,$5,$7)
      AND archived_at IS NULL`,
    [
      ctx.tenantId,
      ctx.environmentId,
      company,
      record,
      revision,
      b.block.state.to,
      b.block.state.from,
    ],
  );
  if (rowCount !== 1) return stale();
  const {
    rows: [row],
  } = await client.query<{ relation: string }>(
    `SELECT tableoid::regclass::text AS relation FROM ${table(b.header)} h
    WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision,${q(b.state)})=($1,$2,$3,$4,$5,$6)
    AND (to_jsonb(h)-'revision'-$7::text)::text=$8`,
    [
      ctx.tenantId,
      ctx.environmentId,
      company,
      record,
      revision + 1,
      b.block.state.to,
      b.state,
      prior,
    ],
  );
  if (!row) return stale();
  await recordTransitions(
    client,
    b.header,
    b.state,
    company,
    record,
    b.block.state.from,
    b.block.state.to,
  );
  await writeOwnMove(
    client,
    b.view,
    parsePinnedOperationCatalog(b.view.projections.operation.payload),
    { entityId: b.header.entityId, recordId: record },
    b.definition.operationId,
    false,
  );
  return row.relation.split('.').at(-1)!;
}
