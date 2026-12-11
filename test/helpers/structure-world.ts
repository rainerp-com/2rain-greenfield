/**
 * BOM-3a on PostgreSQL: a fresh tenant, a parts list built through the
 * Customize service a person uses, and "Lines can contain another list" on
 * its lines. Lists and lines are written through the lines' own operations
 * (every channel a writer uses), and read back through `structure-read.ts`
 * under the module runtime role, as BOM-4 and BOM-6b will call it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { escapeIdentifier, type Pool, type PoolClient } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
  type TrustedInvocationChannel,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  structureBindings,
  type StructureBinding,
} from '../../packages/canonical-model/src/structure.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  CHILD,
  ITEM,
  LINES,
  MAKES_ITEM,
  LIST,
  MAKES,
  NAME,
  PARENT,
  QTY,
  fld,
  listChange,
  structureMember,
} from './structure-fixture.js';

export const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Started = Awaited<ReturnType<typeof startComposedApplication>>;

export interface Outcome {
  readonly outcome: string;
  readonly readBack?: { recordId: string; revision: number } | null;
  readonly error?: { code?: string; message?: string };
}

/** "CODE: message" of a refused result or a thrown typed error. */
export async function refusalOf(promise: Promise<unknown>): Promise<string> {
  try {
    const r = (await promise) as Outcome & { code?: string; message?: string };
    return `${r.error?.code ?? r.code ?? r.outcome}: ${r.error?.message ?? r.message ?? ''}`;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
}

export async function prepareStructureWorld(
  connection: {
    user?: unknown;
    host?: unknown;
    port?: unknown;
    database?: unknown;
  },
  pool: Pool,
  slug: string,
  /** More record types with lines, shipped with no structure (Kit). */
  options: { readonly plainTypes?: readonly string[] } = {},
) {
  const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  const app: Started = await startComposedApplication({
    databaseUrl,
    tenantSlug: slug,
    port: 0,
  });
  const opened = await openCustomizeService({ databaseUrl, tenantSlug: slug });
  const ship = async (change: unknown) => {
    const drafted = await opened.service.draft(change, 'visualBuilder');
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    await opened.service.approve(drafted.patchId);
    const activated = await opened.service.activate(drafted.patchId);
    assert.equal(activated.status, 'activated', JSON.stringify(activated));
  };
  // One change, as one activation: the parts list, its structure, and any
  // plain record types a test declares a structure on later.
  await ship({
    kind: 'changeSet',
    patches: [
      ...listChange().patches,
      ...(options.plainTypes ?? []).flatMap(
        (label) => listChange({ label }).patches,
      ),
      structureMember(),
    ],
  });
  const world = worldOver(
    app.runtime,
    String(connection.database),
    databaseUrl,
    slug,
  );

  /** Invoke an operation on any trusted channel (UI, AGENT, IMPORT, …). */
  const invoke = (
    local: string,
    input: Record<string, unknown>,
    channel: TrustedInvocationChannel = 'UI',
  ): Promise<Outcome> =>
    app.runtime.entry.run(MANAGER, async (view) => {
      const operationId = `northstar.app:operation.${local}`;
      const operation = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((value) => value.operationId === operationId);
      if (!operation) throw new Error(`no operation ${operationId}`);
      return app.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as ImmutableJsonValue,
          idempotencyKey: randomUUID(),
          confirmationGrant:
            operation.confirmation === 'humanRequired'
              ? app.runtime.operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input as ImmutableJsonValue,
                )
              : null,
        },
        app.runtime.operationMediation.issueInvocation(view, channel),
      );
    }) as Promise<Outcome>;
  const succeeded = (result: Outcome) => {
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };

  /** A parts list in `company` (default the demo company). */
  const list = async (
    name: string,
    makes?: string,
    options: { company?: string; recordId?: string; item?: string } = {},
  ) => {
    const recordId = options.recordId ?? randomUUID();
    succeeded(
      await invoke('custom_parts_list_create', {
        recordId,
        legalEntityId: options.company ?? COMPANY,
        values: { [NAME]: name, ...(makes ? { [MAKES]: makes } : {}) },
        relations: options.item ? { [MAKES_ITEM]: options.item } : {},
      }),
    );
    return recordId;
  };
  // An item, copied from the demo seed's (startComposedApplication seeds it).
  const seededItem = composedApplicationSeed('distributor').find(
    (r) => r.operationId === 'northstar.app:operation.item_create',
  )!;
  const item = async (sku: string, name: string) => {
    const recordId = randomUUID();
    succeeded(
      await invoke('item_create', {
        recordId,
        values: {
          ...(seededItem.values as Record<string, unknown>),
          'northstar.app:field.item_sku': sku,
          'northstar.app:field.item_name': name,
        },
        relations: {},
      }),
    );
    return recordId;
  };
  let lineNumber = 0;
  /** The input of a new line of `listId`. */
  const lineInput = (
    listId: string,
    qty: string,
    options: { child?: string; item?: string; company?: string } = {},
  ) => ({
    recordId: randomUUID(),
    legalEntityId: options.company ?? COMPANY,
    values: {
      [fld('parts_list_lines_line_number')]: String((lineNumber += 1)),
      [QTY]: qty,
    },
    relations: {
      [PARENT]: listId,
      ...(options.child ? { [CHILD]: options.child } : {}),
      ...(options.item ? { [ITEM]: options.item } : {}),
    },
  });
  const addLine = (
    listId: string,
    qty: string,
    options: {
      child?: string;
      item?: string;
      company?: string;
      channel?: TrustedInvocationChannel;
    } = {},
  ) =>
    invoke(
      'custom_parts_list_lines_create',
      lineInput(listId, qty, options),
      options.channel,
    );
  const line = async (
    listId: string,
    qty: string,
    options: { child?: string; item?: string; company?: string } = {},
  ) => succeeded(await addLine(listId, qty, options)).recordId;

  // The active release's projections, for physical names and the binding.
  const projection = async <T>(family: string) =>
    (
      await pool.query<{ payload: T }>(
        `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS payload
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
            AND blob.artifact_kind = 'projectionChunk'
          WHERE p.tenant_id = $1
            AND projection.projection_family_id = $2`,
        [app.runtime.identity.tenantId, family],
      )
    ).rows[0]!.payload;
  const storage = await projection<StorageTargetPayloadV1>(
    'northstar.compiler:projection-family.storage-target',
  );
  const catalog = await projection<unknown>(
    'northstar.compiler:projection-family.operation-catalog',
  );
  const binding: StructureBinding = structureBindings(catalog)[0]!.binding;
  const entity = (entityId: string) =>
    storage.entities.find((e) => e.entityId === entityId)!;
  const table = (entityId: string) =>
    `north_star_module.${escapeIdentifier(entity(entityId).physicalTableName)}`;
  const column = (entityId: string, fieldId: string) =>
    escapeIdentifier(
      entity(entityId).columns.find((c) => c.canonicalFieldId === fieldId)!
        .physicalName,
    );
  const relation = (relationId: string) =>
    escapeIdentifier(
      storage.relations.find((r) => r.relationId === relationId)!.relationColumn
        .physicalName,
    );

  /** Run `read` as the module runtime role in this tenant, as the runtime does. */
  const asRuntime = async <T>(read: (client: PoolClient) => Promise<T>) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('north_star.tenant_id', $1, true),
                set_config('north_star.environment_id', $2, true)`,
        [app.runtime.identity.tenantId, app.runtime.identity.environmentId],
      );
      await client.query('SET LOCAL ROLE north_star_module_runtime');
      return await read(client);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };

  /** Archive a row directly (a state no operation reaches under `restrict`). */
  const archiveRow = (entityId: string, recordId: string, company = COMPANY) =>
    pool.query(
      `UPDATE ${table(entityId)} SET archived_at = now(), revision = revision + 1
        WHERE record_id = $1 AND legal_entity_id = $2`,
      [recordId, company],
    );
  const revision = async (entityId: string, recordId: string) =>
    (
      await pool.query<{ revision: number }>(
        `SELECT revision::int AS revision FROM ${table(entityId)}
          WHERE record_id = $1 AND legal_entity_id = $2`,
        [recordId, COMPANY],
      )
    ).rows[0]!.revision;

  return {
    app,
    opened,
    ship,
    world,
    pool,
    invoke,
    succeeded,
    list,
    item,
    line,
    lineInput,
    addLine,
    storage,
    catalog,
    binding,
    table,
    column,
    relation,
    asRuntime,
    archiveRow,
    revision,
    LIST,
    LINES,
    async close() {
      await opened.close();
      await app.close();
    },
  };
}
