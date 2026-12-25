/** RECORD-FOLLOWS-1: the composed application on the fixture's three trades,
 * pressed as the page presses: read what follows, then say yes to it. */
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { withEphemeralPostgres } from './postgres.js';
import { act, followsRelease, id, LINE } from './record-follows-fixture.js';

type Values = Readonly<Record<string, ImmutableJsonValue>>;
export interface Pressed {
  /** What the person read before the yes; empty when nothing was asked. */
  readonly read: readonly string[];
  readonly notes: readonly string[];
  readonly recordId: string;
  readonly revision: number;
}
interface PressOptions {
  readonly actor?: DemoActor;
  readonly key?: string;
  readonly channel?: 'UI' | 'AGENT' | 'API' | 'IMPORT';
  /** Confirm without reading, or with what was read elsewhere. */
  readonly yes?: string | 'none';
  readonly revision?: number;
  readonly company?: string;
}

export async function followsWorld(
  run: (world: FollowsWorld) => Promise<void>,
  slug = 'record-follows',
  release = followsRelease(),
): Promise<void> {
  await withEphemeralPostgres(slug, async ({ connection: c, pool: admin }) => {
    const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
    const app = await startComposedApplication({
      compiledApplication: release,
      databaseUrl,
      port: 0,
      tenantSlug: slug,
    });
    try {
      await run(
        await worldOf(app, databaseUrl, String(c.database), slug, admin),
      );
    } finally {
      await app.close();
    }
  });
}

async function worldOf(
  app: Awaited<ReturnType<typeof startComposedApplication>>,
  databaseUrl: string,
  database: string,
  slug: string,
  admin: pg.Pool,
) {
  const world = worldOver(app.runtime, database, databaseUrl, slug);
  const gateway = app.runtime.operationGateway;
  const as = <T>(
    actor: DemoActor,
    run: (view: Parameters<typeof gateway.invoke>[0]) => Promise<T>,
  ) =>
    app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      run,
    );
  const envelope = (
    view: Parameters<typeof gateway.invoke>[0],
    operationId: string,
    input: Values,
    idempotencyKey: string,
  ) => {
    const operation = (
      view.projections.operation.payload as unknown as {
        operations: { operationId: string; confirmation: string }[];
      }
    ).operations.find((op) => op.operationId === operationId);
    return {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId,
      input,
      idempotencyKey,
      confirmationGrant:
        operation?.confirmation === 'humanRequired'
          ? app.runtime.operationMediation.issueOrdinaryGrant(
              view,
              operationId,
              input,
            )
          : null,
    };
  };
  /** What the page asks before it shows its Confirm. */
  const read = (operationId: string, input: Values, actor: DemoActor) =>
    as(actor, (view) =>
      gateway.previewFollows(
        view,
        envelope(view, operationId, input, randomUUID()),
        app.runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
      ),
    );
  /** An action that does steps: reviewed, read and confirmed as its page does. */
  const pressSteps = async (type: string, recordId: string, action: string) =>
    as('manager', async (view) => {
      const operationId = act(type, action);
      const ui = (follows?: string) =>
        app.runtime.operationMediation.issueInvocation(
          view,
          'UI',
          undefined,
          undefined,
          follows,
        );
      const prepared = await gateway.prepareMoveReview(
        view,
        ui(),
        operationId,
        recordId,
        COMPANY,
      );
      if (!prepared.grant)
        throw new Error(JSON.stringify(prepared.review).slice(0, 900));
      const request = {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: prepared.input!,
        confirmationGrant: prepared.grant,
      };
      const asked = await gateway.previewFollows(
        view,
        { ...request, idempotencyKey: randomUUID() },
        ui(),
      );
      const result = await gateway.invoke(
        view,
        { ...request, idempotencyKey: randomUUID() },
        ui(asked?.digest),
      );
      return {
        read: asked?.sentences ?? [],
        notes: (result.capabilityResult as { notes?: string[] } | undefined)
          ?.notes,
      };
    });
  const press = async (
    operationId: string,
    input: Values,
    options: PressOptions = {},
  ): Promise<Pressed> => {
    const { actor = 'manager', key = randomUUID(), channel = 'UI' } = options;
    const asked =
      options.yes === undefined ? await read(operationId, input, actor) : null;
    const yes =
      options.yes === 'none' ? undefined : (options.yes ?? asked?.digest);
    const result = await as(actor, (view) =>
      gateway.invoke(
        view,
        envelope(view, operationId, input, key),
        app.runtime.operationMediation.issueInvocation(
          view,
          channel,
          options.company ?? COMPANY,
          undefined,
          yes,
        ),
      ),
    );
    if (result.outcome !== 'succeeded') throw new Error(JSON.stringify(result));
    return {
      read: asked?.sentences ?? [],
      notes: ((result.capabilityResult as { notes?: string[] } | undefined)
        ?.notes ?? []) as string[],
      recordId: result.readBack!.recordId,
      revision: result.readBack!.revision,
    };
  };
  const named = (type: string, kind: string, values: Values) =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        id(kind, `${type}_${name}`),
        value,
      ]),
    );
  const stored = (type: string, recordId: string) =>
    world.read(`custom_${type}`, recordId);
  const add = (
    type: string,
    values: Values,
    links: Values = {},
    options: PressOptions = {},
  ) =>
    press(
      id('operation', `${type}_create`),
      {
        recordId: randomUUID(),
        legalEntityId: options.company ?? COMPANY,
        values: named(type, 'field', values),
        relations: named(type, 'relation', links),
      },
      options,
    );
  const edit = async (
    type: string,
    recordId: string,
    values: Values,
    options: PressOptions = {},
  ) =>
    press(
      id('operation', `${type}_update`),
      {
        recordId,
        expectedRevision:
          options.revision ?? (await stored(type, recordId)).revision,
        patch: named(type, 'field', values),
      },
      options,
    );
  const move = async (
    type: string,
    recordId: string,
    action: string,
    options: PressOptions = {},
  ) =>
    press(
      act(type, action),
      {
        recordId,
        expectedRevision:
          options.revision ?? (await stored(type, recordId)).revision,
      },
      options,
    );
  /** One line of an order, as its form saves one. */
  const line = (
    order: string,
    name: string,
    stops?: string,
    options: PressOptions = {},
  ) =>
    add(
      LINE,
      {
        line_number: String((lines += 1)),
        name,
        ...(stops ? { stops_on: stops } : {}),
      },
      { parent: order },
      options,
    );
  let lines = 0;
  const { rows: plans } = await admin.query<{
    plan: {
      entities: {
        entityId: string;
        physicalTableName: string;
        columns: { canonicalFieldId: string; physicalName: string }[];
      }[];
      relations: {
        sourceEntityId: string;
        relationColumn: { physicalName: string };
      }[];
    };
  }>(
    `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
      WHERE p.tenant_id = $1 AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
    [app.runtime.identity.tenantId],
  );
  const tableOf = (type: string) =>
    plans[0]!.plan.entities.find((e) => e.entityId === id('entity', type))!
      .physicalTableName;
  /** Every record of a type that links to this one, as stored: its stage and
   * its day. Each follower type of the fixture has one link and one date. */
  const following = async (type: string, recordId: string) => {
    const { entities, relations } = plans[0]!.plan;
    const entity = entities.find((e) => e.entityId === id('entity', type))!;
    const link = relations.find((r) => r.sourceEntityId === entity.entityId)!;
    const { rows } = await admin.query<{ row: Record<string, unknown> }>(
      `SELECT to_jsonb(f) AS row FROM north_star_module."${entity.physicalTableName}" f
        WHERE f."${link.relationColumn.physicalName}" = $1 AND f.archived_at IS NULL
        ORDER BY f.record_id`,
      [recordId],
    );
    return rows.map(({ row }) => {
      const cells = entity.columns.map(({ physicalName }) =>
        String(row[physicalName]),
      );
      return {
        recordId: String(row.record_id),
        stage: cells
          .find((v) => v.includes(':state.'))
          ?.split(`custom_${type}_`)[1],
        day: cells.find((v) => /^\d{4}-\d\d-\d\d$/u.test(v)) ?? null,
      };
    });
  };
  const plan = async (type: string, recordId: string) =>
    (await following(type, recordId)).map(
      ({ stage, day }) => `${String(stage)} ${String(day)}`,
    );
  /** Takes these rights from every role the buyer has. */
  const take = async (...permissions: readonly string[]) => {
    const buyerId = await as('buyer', (view) =>
      Promise.resolve(view.principalId),
    );
    const { rowCount } = await admin.query(
      `DELETE FROM platform.current_policy_permission_grants g
        WHERE g.permission_id = ANY($2::text[]) AND g.role_id IN
              (SELECT m.role_id FROM platform.current_policy_memberships m WHERE m.principal_id = $1)`,
      [buyerId, permissions.map((name) => id('permission', name))],
    );
    if (!rowCount) throw new Error('no right was taken');
  };
  return {
    app,
    world,
    admin,
    as,
    read,
    press,
    pressSteps,
    add,
    line,
    edit,
    move,
    stored,
    following,
    plan,
    tableOf,
    take,
  };
}
export type FollowsWorld = Awaited<ReturnType<typeof worldOf>>;
