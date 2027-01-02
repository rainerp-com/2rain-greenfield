/**
 * CHANGE-FILL-3. A one-hour, server-held confirmation for this closed
 * proof only. Each turn still needs the signed-in person and the ordinary
 * edit. No list of jobs, worker, answer store, or general grant issuer.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pinnedCatalog } from '../../operations-agent/src/catalog.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  digestOperationInput,
  type ConfirmationGrantStore,
} from '../../runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import type { OlderFill } from './older-fill.js';
import { recordWriterRequestKey } from './record-writer-transaction.js';

const marker = 'northstar.runtime:approval.older_fill_v1';
const digest = (s: string | Buffer) => createHash('sha256').update(s).digest();
const hex = (s: string) => digest(s).toString('hex');
export type FillApproval = Pick<ConfirmationGrantStore, 'issue'>;
export type FillCandidate = {
  readonly recordId: string;
  readonly revision: number;
};
export interface FillPosition {
  readonly applied: number;
  readonly skipped: number;
  readonly total: number;
}
export interface FillStorage {
  readonly id: string;
  readonly secret: Buffer;
  readonly scopeHash: string;
  readonly candidates: ReadonlyMap<string, FillCandidate>;
}
export class UnavailableFill extends Error {}
export const isStoredFillRefusal = (error: unknown): boolean =>
  error instanceof UnavailableFill ||
  (error instanceof Error &&
    'code' in error &&
    error.code === '42501' &&
    ['olderFill.unavailable', 'agent.unavailable'].includes(error.message));

export const fillInput = (row: FillCandidate, question: OlderFill) => ({
  recordId: row.recordId,
  expectedRevision: row.revision,
  patch: { [question.fieldId]: question.value },
});
function scopeHash(
  view: RequestRuntimeView,
  q: OlderFill,
  entityId: string,
  readers: readonly string[],
) {
  return hex(
    JSON.stringify([
      marker,
      view.tenantId,
      view.environmentId,
      view.principalId,
      view.pointer.pointerId,
      view.pointer.fence,
      view.release.releaseId,
      view.release.contentHash,
      view.entryPolicyVersion,
      q.company,
      entityId,
      q.operationId,
      q.queryId,
      q.fieldId,
      q.value,
      readers,
    ]),
  );
}

// Rebuild only possible exact matches. A new candidate, or the same
// record now at another revision, cannot fill an approved position.
export function openFill(
  view: RequestRuntimeView,
  q: OlderFill,
  entityId: string,
  readers: readonly string[],
  rows: readonly FillCandidate[],
  ticket: Buffer,
): FillStorage {
  const id = ticket.toString('ascii', 0, 36);
  if (
    ticket.length !== 68 ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(id)
  )
    throw new UnavailableFill();
  return {
    id,
    secret: Buffer.from(ticket.subarray(36)),
    scopeHash: scopeHash(view, q, entityId, readers),
    candidates: new Map(
      rows.map(
        (row) =>
          [
            hex(JSON.stringify([id, row.recordId, String(row.revision)])),
            row,
          ] as const,
      ),
    ),
  };
}

// Only a permission in the verified release can name its resource.
function resourceOf(definition: unknown, id: string): string {
  if (
    definition &&
    typeof definition === 'object' &&
    'permissions' in definition &&
    Array.isArray(definition.permissions)
  ) {
    const found = (definition.permissions as unknown[]).filter(
      (p) =>
        p &&
        typeof p === 'object' &&
        'permissionId' in p &&
        p.permissionId === id,
    );
    const p = found[0];
    if (
      found.length === 1 &&
      p &&
      typeof p === 'object' &&
      'resource' in p &&
      p.resource &&
      typeof p.resource === 'object' &&
      'targetId' in p.resource &&
      typeof p.resource.targetId === 'string'
    )
      return p.resource.targetId;
  }
  throw new UnavailableFill();
}

export async function approveFill(
  issuer: FillApproval,
  view: RequestRuntimeView,
  q: OlderFill,
  entityId: string,
  readers: readonly string[],
  rows: readonly FillCandidate[],
  definition: unknown,
  review: string,
  keep: (ticket: Buffer) => Promise<void>,
) {
  const edit = pinnedCatalog(view).operation(q.operationId);
  const list = registeredSemanticQueryFromPinnedView(view, q.queryId);
  if (!edit || !list || !rows.length) throw new UnavailableFill();
  const ticket = Buffer.concat([
    Buffer.from(randomUUID(), 'ascii'),
    randomBytes(32),
  ]);
  const store = openFill(view, q, entityId, readers, rows, ticket);
  const header = [
    marker,
    store.id,
    q.company,
    view.pointer.pointerId,
    view.entryPolicyVersion,
    q.queryId,
    list.permissionId,
    resourceOf(definition, list.permissionId),
    q.operationId,
    edit.permissionId,
    resourceOf(definition, edit.permissionId),
    entityId,
    q.fieldId,
    hex(q.value),
    store.scopeHash,
    review,
  ];
  const selection = rows.map((row, i) => [
    row.recordId,
    String(row.revision),
    recordWriterRequestKey('commit', store.id, 1, i + 1, 1),
    digestOperationInput({
      input: fillInput(row, q),
      recordCompanyId: q.company,
    }),
  ]);
  await issuer.issue(view as never, digest(store.secret), {
    releaseId: view.release.releaseId,
    releaseContentHash: view.release.contentHash,
    releaseFence: view.pointer.fence,
    operationId: marker,
    targetRecordId: store.id,
    expectedRevision: null,
    grantId: store.id,
    inputDigest: hex(JSON.stringify([header, selection])),
  });
  // Escrow the opaque ticket with the private host before COMMIT so a
  // lost reply is recoverable. Never put it on a returned job or review.
  await keep(ticket);
  return {
    store,
    async start(client: PoolClient) {
      await client.query('SELECT platform.older_fill_start($1,$2,$3)', [
        store.secret,
        header,
        selection,
      ]);
    },
  };
}

const binding = (store: FillStorage, ordinal: number) => [
  store.secret,
  store.id,
  store.scopeHash,
  ordinal,
];
export async function takeFill(
  client: PoolClient,
  store: FillStorage,
  ordinal: number,
) {
  const { rows } = await client.query<{
    reply: FillPosition | { match: string };
  }>(
    'SELECT platform.older_fill_take($1,$2,$3,$4) AS reply',
    binding(store, ordinal),
  );
  const reply = rows[0]?.reply;
  if (!reply) throw new UnavailableFill();
  if ('match' in reply) {
    const row = store.candidates.get(reply.match);
    if (!row) throw new UnavailableFill();
    return { row };
  }
  return { position: reply };
}

export async function markFill(
  client: PoolClient,
  store: FillStorage,
  ordinal: number,
  invocation: string,
) {
  const { rows } = await client.query<{ reply: FillPosition }>(
    'SELECT platform.older_fill_mark($1,$2,$3,$4,$5) AS reply',
    [...binding(store, ordinal), invocation],
  );
  const reply = rows[0]?.reply;
  if (!reply) throw new UnavailableFill();
  return reply;
}
