/**
 * CODE-SCREEN-1: which saved views of the live design have a drawing. The
 * design is read once for each release and server; a page then asks no more of
 * the database for it. A drawing whose list, view or column is gone is idle:
 * nothing is offered, and the table stands there.
 */
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  drawnListOf,
  type LogicBlockDefinition,
} from '@north-star/canonical-model';

import type {
  Drawing,
  DrawingDraft,
  DrawingGateway,
} from '../../runtime/src/drawings.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { DRAWING_SLOTS, runDrawing } from './drawing-run.js';
import { withTrustedRequestRead } from './request-context.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

type Drawings = ReadonlyMap<string, Drawing>;
const keyOf = (surfaceId: string, viewId: string | null) =>
  `${surfaceId}\n${viewId ?? ''}`;
const programs = new WeakMap<Drawing, LogicBlockDefinition>();
/** CODE-ROOM-1: the customer whose drawing it is; a room counts places by it. */
const customers = new WeakMap<Drawing, string>();
/** SHA-256 of the program that runs, and of nothing else. */
const digestOf = (block: LogicBlockDefinition) =>
  createHash('sha256')
    .update(block.compiled?.executable ?? '')
    .digest('hex')
    .slice(0, 32);

/** The drawings of one design; one that does not fit it is left out. */
export function drawingsOf(
  design: unknown,
  changed: ReadonlyMap<string, string> = new Map(),
): Drawings {
  const found = new Map<string, Drawing>();
  const { logicBlocks = [] } = design as {
    logicBlocks?: readonly LogicBlockDefinition[];
  };
  for (const block of logicBlocks) {
    const { draws } = block;
    if (!draws || !block.compiled) continue;
    const list = drawnListOf(design, block);
    const key = keyOf(draws.surfaceId, draws.viewId ?? null);
    if (typeof list === 'string' || found.has(key)) continue;
    const drawing: Drawing = Object.freeze({
      programId: block.logicBlockId,
      label: block.label,
      digest: digestOf(block),
      height: draws.height,
      columns: Object.freeze(
        draws.columns.map(({ columnId, hidden }) => ({
          columnId,
          label: list.columns.get(columnId)!,
          canBeHidden: hidden !== undefined,
        })),
      ),
      changedOn: changed.get(block.logicBlockId) ?? null,
    });
    programs.set(drawing, block);
    found.set(key, drawing);
  }
  return found;
}

/** The last day of each program. Read here and not by the database, which can
 * refuse a text a program's example may hold; one that cannot be read leaves
 * out its day alone. */
export function changeDays(
  changes: readonly { readonly payload: Buffer; readonly day: string }[],
): ReadonlyMap<string, string> {
  const days = new Map<string, string>();
  for (const { payload, day } of changes)
    try {
      const { block } = JSON.parse(payload.toString('utf8')) as {
        block: LogicBlockDefinition;
      };
      days.set(block.logicBlockId, day);
    } catch {
      continue;
    }
  return days;
}

const NONE: Drawings = new Map();
const byRelease = new Map<string, Promise<Drawings>>();

async function read(pool: Pool, view: RequestRuntimeView): Promise<Drawings> {
  const context = trustedContextForRequestRuntimeView(view);
  return withTrustedRequestRead(pool, context, async (client) => {
    const at = [
      context.tenantId,
      context.environmentId,
      view.release.releaseId,
      view.release.contentHash,
    ];
    // Only a design that holds a drawing comes over the wire.
    const { rows } = await client.query<{ design: Buffer }>(
      `SELECT revision.desired_state AS design
         FROM platform.tenant_releases AS release
         JOIN platform.app_package_revisions AS revision
           ON revision.tenant_id = release.tenant_id
          AND revision.revision_id = release.app_package_revision_id
        WHERE release.tenant_id = $1 AND release.environment_id = $2
          AND release.release_id = $3 AND release.content_hash = $4
          AND position('"draws":{'::bytea IN revision.desired_state) > 0`,
      at,
    );
    const design = rows[0]?.design;
    if (!design) return NONE;
    // The day of the approval of this company's own release that last changed
    // the program. A copied design brings neither a day nor a name with it.
    const changes = await client.query<{ payload: Buffer; day: string }>(
      `SELECT patch.payload,
              to_char(approval.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day
         FROM platform.customization_patches AS patch
         JOIN platform.release_approvals AS approval
           ON approval.tenant_id = patch.tenant_id
          AND approval.environment_id = patch.environment_id
          AND approval.target_release_id = patch.resulting_release_id
        WHERE patch.tenant_id = $1 AND patch.environment_id = $2
          AND patch.patch_kind = 'saveLogicBlock'
          AND position('"draws":{'::bytea IN patch.payload) > 0
        ORDER BY approval.decided_at`,
      at.slice(0, 2),
    );
    return drawingsOf(
      JSON.parse(design.toString('utf8')),
      changeDays(changes.rows),
    );
  });
}

/** A recorded change that draws, applied to nothing: its program and the live
 * design it is of. */
async function readDraft(
  pool: Pool,
  view: RequestRuntimeView,
  draftId: string,
): Promise<DrawingDraft | null> {
  const context = trustedContextForRequestRuntimeView(view);
  return withTrustedRequestRead(pool, context, async (client) => {
    const { rows } = await client.query<{ payload: Buffer; design: Buffer }>(
      `SELECT patch.payload, revision.desired_state AS design
         FROM platform.customization_patches AS patch
         JOIN platform.tenant_releases AS release
           ON release.tenant_id = patch.tenant_id
          AND release.environment_id = patch.environment_id
          AND release.release_id = patch.resulting_release_id
         JOIN platform.app_package_revisions AS revision
           ON revision.tenant_id = release.tenant_id
          AND revision.revision_id = release.app_package_revision_id
        WHERE patch.tenant_id = $1 AND patch.environment_id = $2
          AND patch.patch_id = $3 AND patch.patch_kind = 'saveLogicBlock'`,
      [context.tenantId, context.environmentId, draftId],
    );
    if (!rows[0]) return null;
    const { block } = JSON.parse(rows[0].payload.toString('utf8')) as {
      block: LogicBlockDefinition;
    };
    if (!block.draws) return null;
    const viewId = block.draws.viewId ?? null;
    const drawing = drawingsOf(JSON.parse(rows[0].design.toString('utf8'))).get(
      keyOf(block.draws.surfaceId, viewId),
    );
    const program = drawing && programs.get(drawing);
    if (!program || digestOf(program) !== digestOf(block)) return null;
    const draft: Drawing = Object.freeze({ ...drawing, draftId });
    programs.set(draft, program);
    customers.set(draft, context.tenantId);
    return { surfaceId: block.draws.surfaceId, viewId, drawing: draft };
  });
}
export function drawingGateway(pool: Pool): DrawingGateway {
  return Object.freeze({
    ofDraft: (view: RequestRuntimeView, draftId: string) =>
      WHOLE_ID.test(draftId)
        ? readDraft(pool, view, draftId)
        : Promise.resolve(null),
    async of(
      view: RequestRuntimeView,
      surfaceId: string,
      viewId: string | null,
    ) {
      const key = [
        view.tenantId,
        view.environmentId,
        view.release.releaseId,
      ].join(' ');
      let known = byRelease.get(key);
      if (!known) {
        known = read(pool, view);
        if (byRelease.size >= 64) byRelease.clear();
        byRelease.set(key, known);
        // A reading that failed is not kept.
        known.catch(() => byRelease.delete(key));
      }
      const drawing = (await known).get(keyOf(surfaceId, viewId)) ?? null;
      if (drawing) customers.set(drawing, view.tenantId);
      return drawing;
    },
    place: (view: RequestRuntimeView) => DRAWING_SLOTS.acquire(view.tenantId),
    draw(handed: Parameters<DrawingGateway['draw']>[0]) {
      const block = programs.get(handed.drawing);
      if (!block) throw new Error('A drawing that is not live');
      const company = customers.get(handed.drawing);
      return runDrawing(block, handed, company ? { company } : {});
    },
  });
}
