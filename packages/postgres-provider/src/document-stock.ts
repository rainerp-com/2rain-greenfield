import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';
import { escapeIdentifier, type PoolClient } from 'pg';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting-schema.js';
import type { RegisteredCapabilityOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { recordTransitions } from './record-creation-occurrences.js';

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
    parsed.data.bindingVersion !== 'documentStock/v1' ||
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
  const parent = relation(block.lines.relation);
  const header = entity(block.header.entity),
    line = entity(parent.sourceEntityId);
  const link = (id: string | undefined) => {
    const rel = relation(id);
    return { rel, target: entity(rel.targetEntityId) };
  };
  const cost = link(block.roles.costObject);
  if (
    !header.legalEntity ||
    !line.legalEntity ||
    !cost.target.legalEntity ||
    parent.targetEntityId !== header.entityId
  )
    return unavailable();
  return {
    block,
    dependencies,
    header,
    line,
    parent,
    cost,
    item: link(block.roles.item),
    location: link(block.roles.location),
    state: column(header, block.state.field),
    effective: column(header, block.roles.effectiveAt),
    quantity: column(line, block.roles.quantity),
    unit: column(line, block.roles.unit),
  };
}
interface BoundLink {
  rel: Relation;
  target: Entity;
}
export interface DocumentStockBinding {
  dependencies: NonNullable<
    StorageTargetPayloadV1['documentStock']
  >['operations'][number];
  block: Extract<
    DocumentPostingBinding,
    { bindingVersion: 'documentStock/v1' }
  >;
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
}
export interface DocumentStockLine {
  id: string;
  revision: string;
  itemId: string;
  locationId: string;
  costId: string;
  unitId: string;
  quantity: string;
}
export interface DocumentStockImage {
  revision: number;
  state: string;
  effectiveAt: string;
  lines: DocumentStockLine[];
  digest: string;
  prior: string;
  references: string;
}
function targetJoin(
  link: { rel: Relation; target: Entity },
  alias: string,
  source: string,
) {
  const e = link.target;
  return `LEFT JOIN ${table(e)} ${alias} ON ${alias}.tenant_id=l.tenant_id AND ${alias}.environment_id=l.environment_id
    AND ${alias}.record_id=${source}.${q(link.rel.relationColumn.physicalName)} AND ${alias}.archived_at IS NULL
    ${e.legalEntity ? 'AND ' + alias + '.' + q(e.legalEntity.column) + '=h.legal_entity_id' : ''}`;
}
/** Read the entire live child set. A missing target must leave a row to refuse. */
export async function readDocumentStock(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: DocumentStockBinding,
  company: string,
  record: string,
  lock: boolean,
): Promise<DocumentStockImage> {
  const scope = [ctx.tenantId, ctx.environmentId, company, record];
  const {
    rows: [h],
  } = await client.query<{
    revision: string;
    state: string;
    prior: string;
    effective: Date;
  }>(
    `SELECT h.revision,h.${q(b.state)} AS state,h.${q(b.effective)} AS effective,
      (to_jsonb(h)-'revision'-$5::text)::text AS prior FROM ${table(b.header)} h
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4) AND h.archived_at IS NULL
      ${lock ? 'FOR NO KEY UPDATE' : ''}`,
    [...scope, b.state],
  );
  if (!h) return unavailable();
  // A declared SavedDateTime's logical field column is its UTC instant. The
  // other columns carry the civil capture and never enter movement ordering.
  const effectiveAt =
    h.effective instanceof Date ? h.effective.toISOString() : unavailable();
  const { rows } = await client.query<
    DocumentStockLine & { witnesses: string }
  >(
    `SELECT l.record_id AS id,l.revision::text,i.record_id AS "itemId",p.record_id AS "locationId",c.record_id AS "costId",
       l.${q(b.unit)} AS "unitId",trim_scale(l.${q(b.quantity)})::text AS quantity,
       jsonb_build_array(i.revision,p.revision,c.revision)::text AS witnesses
     FROM ${table(b.header)} h JOIN ${table(b.line)} l ON
       (l.tenant_id,l.environment_id,l.legal_entity_id,l.${q(b.parent.relationColumn.physicalName)})=
       (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
     ${targetJoin(b.item, 'i', 'l')} ${targetJoin(b.location, 'p', 'l')}
     ${targetJoin(b.cost, 'c', b.cost.rel.sourceEntityId === b.header.entityId ? 'h' : 'l')}
     WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4)
       AND h.archived_at IS NULL AND l.archived_at IS NULL ORDER BY l.record_id`,
    scope,
  );
  if (
    rows.some(
      (r) =>
        !r.itemId || !r.locationId || !r.costId || !r.unitId || !r.quantity,
    )
  )
    return unavailable();
  const lines = rows.map(
    ({ id, revision, itemId, locationId, costId, unitId, quantity }) => ({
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
    lines,
    digest,
    references: JSON.stringify(rows.map((r) => r.witnesses)),
  };
}

export async function transitionDocumentStock(
  client: PoolClient,
  ctx: TrustedRequestContext,
  b: DocumentStockBinding,
  company: string,
  record: string,
  revision: number,
  prior: string,
) {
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
  return row.relation.split('.').at(-1)!;
}
