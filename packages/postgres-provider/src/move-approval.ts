/**
 * X30-APPROVAL-BLOCK: the revision image a move decision is bound to, and the
 * consume step the generic transition writer runs (design note
 * docs/design-notes/X30-APPROVAL-BLOCK.md).
 *
 * The image is the stored record row and every row of each line table it
 * owns (parent-scoped children), as PostgreSQL's own jsonb text, in a fixed
 * order. Every column counts, the revision included, so any write to the
 * record or one of its lines (an archive too) changes the digest.
 *
 * Lock order (request, decide and move alike): the record row, then its line
 * rows by line table id and record id. The caller holds the record row lock
 * (the move's prior read is FOR UPDATE); lines are read FOR SHARE here.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

type StorageEntity = StorageTargetPayloadV1['entities'][number];

export const MOVE_APPROVAL_IMAGE_VERSION = 'northstar.move-approval-image/v1';

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

export interface MoveApprovalImage {
  readonly digest: string;
  /** The record's stored company; null for a shared record type. */
  readonly company: string | null;
}

export async function moveApprovalImage(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  recordId: string,
  lockRecord: 'held' | 'forShare',
): Promise<MoveApprovalImage | null> {
  const header = await client.query<{ image: string; company: unknown }>(
    `SELECT to_jsonb(r)::text AS image,
            ${entity.legalEntity ? `r.${quoted(entity.legalEntity.column)}::text` : 'NULL::text'} AS company
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE r.${quoted(entity.recordIdentity.column)} = $1
      ${lockRecord === 'forShare' ? 'FOR SHARE' : ''}`,
    [recordId],
  );
  const row = header.rows[0];
  if (!row) return null;
  const parts: unknown[] = [
    MOVE_APPROVAL_IMAGE_VERSION,
    entity.entityId,
    recordId,
    row.image,
  ];
  const lineRelations = storage.relations
    .filter(
      (relation) =>
        relation.ownership === 'parentScopedChild' &&
        relation.targetEntityId === entity.entityId &&
        relation.sourceEntityId !== entity.entityId,
    )
    .sort((a, b) => (a.relationId < b.relationId ? -1 : 1));
  for (const relation of lineRelations) {
    const source = storage.entities.find(
      (candidate) => candidate.entityId === relation.sourceEntityId,
    );
    if (!source) throw new Error('a line relation names no stored entity');
    const lines = await client.query<{ image: string }>(
      `SELECT to_jsonb(l)::text AS image
         FROM north_star_module.${quoted(source.physicalTableName)} AS l
        WHERE l.${quoted(relation.relationColumn.physicalName)} = $1
        ORDER BY l.${quoted(source.recordIdentity.column)}
        FOR SHARE`,
      [recordId],
    );
    parts.push(
      relation.relationId,
      lines.rows.map((line) => line.image),
    );
  }
  return {
    digest: createHash('sha256').update(JSON.stringify(parts)).digest('hex'),
    company: typeof row.company === 'string' ? row.company : null,
  };
}

export interface MoveApprovalDeclaration {
  readonly deciderPermissionId: string;
  readonly deciderResourceId: string;
  readonly requesterMayDecide: boolean;
}

/**
 * The move's own transaction consumes one APPROVED decision for exactly this
 * record, company, move, declared decider and current image, whose decider
 * still holds the grant in the record's company. False when there is none.
 */
export async function consumeMoveApproval(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  recordId: string,
  transitionId: string,
  approval: MoveApprovalDeclaration,
): Promise<boolean> {
  const image = await moveApprovalImage(
    client,
    storage,
    entity,
    recordId,
    'held',
  );
  if (!image) return false;
  const result = await client.query<{ consumed: boolean }>(
    'SELECT north_star_internal.move_approval_consume($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8) AS consumed',
    [
      entity.entityId,
      recordId,
      image.company,
      transitionId,
      approval.deciderPermissionId,
      approval.deciderResourceId,
      approval.requesterMayDecide,
      image.digest,
    ],
  );
  return result.rows[0]?.consumed === true;
}
