/**
 * RECORD-TREE-1: the shore of `record-tree-types.ts`, built through the
 * Customize service a person uses and written through its own operations.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Pool, PoolConfig } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { link, shoreTypes } from './record-tree-types.js';

const N = 'northstar.app:';

export interface Placed {
  readonly recordId: string;
  revision: number;
}
interface Outcome {
  readonly outcome: string;
  readonly readBack?: Placed | null;
  readonly error?: { code?: string; message?: string };
}
type Kind = 'cabin' | 'nook' | 'trinket';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** "CODE: message" of a refused result or a thrown typed error. */
export async function refusalOf(press: Promise<unknown>): Promise<string> {
  try {
    const { outcome, error } = (await press) as Outcome;
    return error ? `${String(error.code)}: ${String(error.message)}` : outcome;
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    return `${String(code)}: ${String(message)}`;
  }
}

export async function shoreWorld(
  connection: PoolConfig,
  pool: Pool,
  tenantSlug: string,
) {
  const { user, host, port, database } = connection;
  const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
  const app = await startComposedApplication({
    databaseUrl,
    tenantSlug,
    port: 0,
  });
  const opened = await openCustomizeService({ databaseUrl, tenantSlug });
  const approved = async (change: unknown) => {
    const drafted = await opened.service.draft(change, 'visualBuilder');
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    await opened.service.approve(drafted.patchId);
    return drafted.patchId;
  };
  const activate = (patchId: string) => opened.service.activate(patchId);
  const ship = async (change: unknown) => {
    const activated = await activate(await approved(change));
    assert.equal(activated.status, 'activated', JSON.stringify(activated));
  };
  await ship({ kind: 'changeSet', patches: shoreTypes() });

  const invoke = (local: string, input: Record<string, unknown>) =>
    app.runtime.entry.run(MANAGER, (view) => {
      const operationId = `${N}operation.custom_${local}`;
      const operation = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId);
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
        app.runtime.operationMediation.issueInvocation(view, 'UI'),
      );
    }) as Promise<Outcome>;
  const done = (result: Outcome): Placed => {
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };
  const create = (
    kind: Kind,
    name: string,
    places: Readonly<Record<string, Placed>> = {},
  ) =>
    invoke(`${kind}_create`, {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      values: { [`${N}field.custom_${kind}_name`]: name },
      relations: Object.fromEntries(
        Object.entries(places).map(([at, { recordId }]) => [
          link(`${kind}_${at}`),
          recordId,
        ]),
      ),
    });
  /** Changes one link of a saved record, as "Change link" does. */
  const put = async (
    kind: Kind,
    one: Placed,
    at: string,
    place: Placed | null,
  ) => {
    const result = await invoke(`${kind}_set_${at}`, {
      recordId: one.recordId,
      expectedRevision: one.revision,
      target: place?.recordId ?? null,
    });
    if (result.outcome === 'succeeded')
      one.revision = result.readBack!.revision;
    return result;
  };
  return {
    app,
    pool,
    approved,
    activate,
    ship,
    create,
    put,
    add: async (...ask: Parameters<typeof create>) =>
      done(await create(...ask)),
    move: async (...ask: Parameters<typeof put>) => done(await put(...ask)),
    archive: async (kind: Kind, one: Placed) => {
      one.revision = done(
        await invoke(`${kind}_archive`, {
          recordId: one.recordId,
          expectedRevision: one.revision,
        }),
      ).revision;
    },
    restore: (kind: Kind, one: Placed) =>
      invoke(`${kind}_restore`, {
        recordId: one.recordId,
        expectedRevision: one.revision,
      }),
    async close() {
      await opened.close();
      await app.close();
    },
  };
}
