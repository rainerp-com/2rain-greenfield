/** SERVICE-DUE-1: the composed application on the fixture's four types. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

const { escapeIdentifier } = pg;
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type {
  DueAnswer,
  DueRequest,
} from '../../packages/canonical-model/src/due-again.js';
import {
  COMPANY,
  worldOver,
  type AgentWorld,
  type DemoActor,
} from '../agent/agent-world.js';
import { DUE_NS, dueRelease } from './due-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export type DueList = Extract<DueAnswer, { kind: 'due' }>;
type Values = Record<string, unknown>;

/** A civil day `n` days from `day`, by the test's own arithmetic. */
export const plusDays = (day: string, n: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Where the live release stores its records: tables, and columns by ID. */
export interface DueTables {
  table(entityId: string): string;
  column(entityId: string, id: string): string;
}

export interface DueWorld {
  readonly app: Awaited<ReturnType<typeof startComposedApplication>>;
  readonly world: AgentWorld;
  readonly admin: pg.Pool;
  readonly today: string;
  readonly company: string;
  secondCompany(): Promise<string>;
  tables(): Promise<DueTables>;
  /** Creates one record; the values and links by their short names. */
  add(
    type: string,
    values: Values,
    links?: Record<string, string>,
    options?: { company?: string; actor?: DemoActor },
  ): Promise<{ recordId: string; revision: number }>;
  edit(
    type: string,
    record: { recordId: string; revision: number },
    values: Values,
    actor?: DemoActor,
  ): Promise<{ recordId: string; revision: number }>;
  /** One operation on a stored record: a move, an archive, a button. */
  press(
    operation: string,
    record: { recordId: string; revision: number },
    options?: { actor?: DemoActor; idempotencyKey?: string },
  ): Promise<{ recordId: string; revision: number }>;
  due(request?: Partial<DueRequest>, actor?: DemoActor): Promise<DueAnswer>;
  list(request?: Partial<DueRequest>, actor?: DemoActor): Promise<DueList>;
}

export async function withDueWorld(
  slug: string,
  run: (world: DueWorld) => Promise<void>,
  release = dueRelease(),
): Promise<void> {
  await withEphemeralPostgres(
    slug,
    async ({ connection: c, pool: admin }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const app = await startComposedApplication({
        compiledApplication: release,
        databaseUrl,
        port: 0,
        tenantSlug: slug,
      });
      try {
        const world = worldOver(
          app.runtime,
          String(c.database),
          databaseUrl,
          slug,
        );
        const done = (result: {
          outcome: string;
          readBack?: { recordId: string; revision: number } | null;
        }) => {
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return result.readBack!;
        };
        const named = (type: string, values: Values, kind: string) =>
          Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              `${DUE_NS}:${kind}.custom_${type}_${name}`,
              value,
            ]),
          );
        const due: DueWorld['due'] = (request = {}, actor = 'manager') =>
          app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) =>
              app.runtime.dueAgain.read(view, { company: COMPANY, ...request }),
          );
        const list: DueWorld['list'] = async (request, actor) => {
          const answer = await due(request, actor);
          assert.ok(answer.kind === 'due', JSON.stringify(answer));
          return answer;
        };
        await run({
          app,
          world,
          admin,
          company: COMPANY,
          today: (await list()).today,
          due,
          list,
          tables: async () => {
            const { rows } = await admin.query<{
              plan: {
                entities: {
                  entityId: string;
                  physicalTableName: string;
                  columns: { canonicalFieldId: string; physicalName: string }[];
                }[];
                relations: {
                  relationId: string;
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
            const { entities, relations } = rows[0]!.plan;
            const entity = (id: string) =>
              entities.find((e) => e.entityId === id)!;
            return {
              table: (id) =>
                `north_star_module.${escapeIdentifier(entity(id).physicalTableName)}`,
              column: (entityId, id) =>
                entity(entityId).columns.find((x) => x.canonicalFieldId === id)
                  ?.physicalName ??
                relations.find((r) => r.relationId === id)!.relationColumn
                  .physicalName,
            };
          },
          secondCompany: async () => {
            const recordId = randomUUID();
            done(
              await world.invoke('legal_entity_create', {
                recordId,
                relations: {},
                values: {
                  [`${DUE_NS}:field.legal_entity_name`]: 'Second company',
                  [`${DUE_NS}:field.legal_entity_code`]: 'DUEB',
                  [`${DUE_NS}:field.legal_entity_is_default`]: false,
                  [`${DUE_NS}:field.legal_entity_status`]: `${DUE_NS}:option.legal_entity_status_active`,
                },
              }),
            );
            return recordId;
          },
          add: async (type, values, links = {}, options = {}) =>
            done(
              await world.invoke(
                `custom_${type}_create`,
                {
                  recordId: randomUUID(),
                  legalEntityId: options.company ?? COMPANY,
                  values: named(
                    type,
                    { name: `${type} ${randomUUID().slice(0, 8)}`, ...values },
                    'field',
                  ),
                  relations: named(type, links, 'relation'),
                } as never,
                { actor: options.actor ?? 'manager' },
              ),
            ),
          edit: async (type, record, values, actor = 'manager') =>
            done(
              await world.invoke(
                `custom_${type}_update`,
                {
                  recordId: record.recordId,
                  expectedRevision: record.revision,
                  patch: named(type, values, 'field'),
                } as never,
                { actor },
              ),
            ),
          press: async (operation, record, options = {}) =>
            done(
              await world.invoke(
                operation,
                {
                  recordId: record.recordId,
                  expectedRevision: record.revision,
                },
                options,
              ),
            ),
        });
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}
