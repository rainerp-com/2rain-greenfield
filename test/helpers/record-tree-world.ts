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
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type {
  LinkChangeAnswer,
  LinkChangeAsk,
} from '../../packages/postgres-provider/src/link-change-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { linkLaterPages, type Preview } from './link-later-world.js';
import { entity, link, shoreTypes } from './record-tree-types.js';

const N = 'northstar.app:';

export interface Placed {
  readonly recordId: string;
}
interface Outcome {
  readonly outcome?: string;
  readonly readBack?: Placed | null;
  readonly error?: { code?: string; message?: string };
}
type Kind = 'cabin' | 'nook' | 'trinket' | 'chart' | 'shelf' | 'bay';
/** Every company shares the bays. */
const companyOf = (kind: string) => (kind === 'bay' ? null : COMPANY);
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** "CODE: message" of a refused result or a thrown typed error. */
export async function refusalOf(press: Promise<unknown>): Promise<string> {
  try {
    const { outcome, error } = (await press) as Outcome;
    return error
      ? `${String(error.code)}: ${String(error.message)}`
      : (outcome ?? 'succeeded');
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    return `${String(code)}: ${String(message)}`;
  }
}

/** The same nooks under the same IDs in another company, each in the one of
 * `places`: rows written straight into the table. */
export const nooksElsewhere =
  (pool: Pool) =>
  async (
    nooks: readonly Placed[],
    places: readonly Placed[],
    company: string = randomUUID(),
  ) => {
    const table = `north_star_module."${physicalNameFor('table', entity('nook'))}"`;
    const inside = physicalNameFor(
      'column',
      `${link('nook_in_nook')}/target-record-id`,
    );
    // A column the database works out itself cannot be written.
    const { rows } = await pool.query<{ columns: string }>(
      `SELECT string_agg(quote_ident(column_name), ', ') AS columns
       FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND table_name = $1
        AND is_generated = 'NEVER'`,
      [physicalNameFor('table', entity('nook'))],
    );
    const { columns } = rows[0]!;
    await pool.query('SET session_replication_role = replica');
    for (const [at, { recordId }] of nooks.entries())
      await pool.query(
        `INSERT INTO ${table} (${columns})
       SELECT ${columns} FROM (
         SELECT (jsonb_populate_record(n, jsonb_build_object('legal_entity_id', $2::text, $3::text, $4::text))).*
           FROM ${table} n WHERE n.record_id = $1 AND n.legal_entity_id = $5) r`,
        [recordId, company, inside, places[at]!.recordId, COMPANY],
      );
    await pool.query('SET session_replication_role = origin');
  };

export async function shoreWorld(
  connection: PoolConfig,
  pool: Pool,
  tenantSlug: string,
  more: readonly Record<string, unknown>[] = [],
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
  const close = async () => {
    await opened.close();
    await app.close();
  };
  // A server left open would keep a failed test from ending.
  await ship({
    kind: 'changeSet',
    patches: [...shoreTypes(), ...more],
  }).catch(async (error: unknown) => {
    await close();
    throw error;
  });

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
        app.runtime.operationMediation.issueInvocation(
          view,
          'UI',
          companyOf(local.split('_')[0]!),
        ),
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
      ...(companyOf(kind) && { legalEntityId: COMPANY }),
      values: { [`${N}field.custom_${kind}_name`]: name },
      relations: Object.fromEntries(
        Object.entries(places).map(([at, { recordId }]) => [
          link(`${kind}_${at}`),
          recordId,
        ]),
      ),
    });
  const pages = linkLaterPages({
    run: (actor, body) =>
      app.runtime.entry.run(
        { headers: { cookie: `northstar-demo-actor=${actor}` } },
        body,
      ),
    gateway: app.runtime.linkChanges,
  });
  const answered = (answer: LinkChangeAnswer): Outcome =>
    answer.kind === 'changed'
      ? { outcome: 'succeeded' }
      : {
          outcome: answer.kind,
          error: {
            code: answer.kind === 'refused' ? answer.reason : answer.kind,
            message:
              answer.kind === 'refused' ? (answer.sentence ?? '') : 'not asked',
          },
        };
  /** The page "Change link" of a saved record; the yes to it comes apart. */
  const look = async (
    kind: Kind,
    one: Placed,
    at: string,
    place: Placed | null,
  ): Promise<() => Promise<Outcome>> => {
    const ask = pages.ask(
      `custom_${kind}`,
      at,
      one.recordId,
      place?.recordId ?? null,
      companyOf(kind),
    );
    const seen = await pages.look(ask);
    return async () =>
      answered(
        seen.kind === 'preview' ? await pages.yes(ask, seen as Preview) : seen,
      );
  };
  const put = async (...ask: Parameters<typeof look>) => (await look(...ask))();
  /** What the page would say, and nothing done. */
  const preview = (kind: Kind, one: Placed, at: string, place: Placed | null) =>
    pages.look(
      pages.ask(
        `custom_${kind}`,
        at,
        one.recordId,
        place?.recordId ?? null,
        companyOf(kind),
      ),
    );
  const revision = async (kind: Kind, one: Placed) =>
    (
      await pool.query<{ revision: number }>(
        `SELECT revision::int AS revision
           FROM north_star_module."${physicalNameFor('table', entity(kind))}"
          WHERE record_id = $1`,
        [one.recordId],
      )
    ).rows[0]!.revision;
  return {
    app,
    pool,
    approved,
    activate,
    ship,
    layouts: async () => (await opened.service.targets()).layouts!,
    create,
    look,
    put,
    preview,
    /** One record is kept from whoever asks, as a rule of their role keeps it:
     * no read answers with it, and none says that another one names it. */
    keepFrom: ({ recordId }: Placed) => {
      const gateway = app.runtime.queryGateway as unknown as {
        invoke?: (...asked: unknown[]) => Promise<{
          records?:
            | readonly {
                recordId: string;
                relationLabels?: Record<string, { recordId?: string }>;
              }[]
            | undefined;
        }>;
      };
      const own = gateway.invoke!;
      gateway.invoke = async (...asked) => {
        const answer = await own.apply(gateway, asked);
        return {
          ...answer,
          records: answer.records
            ?.filter((one) => one.recordId !== recordId)
            .map((one) => ({
              ...one,
              ...(one.relationLabels && {
                relationLabels: Object.fromEntries(
                  Object.entries(one.relationLabels).filter(
                    ([, label]) => label.recordId !== recordId,
                  ),
                ),
              }),
            })),
        };
      };
      return () => {
        delete gateway.invoke;
      };
    },
    change: async (ask: LinkChangeAsk) => answered(await pages.change(ask)),
    revision,
    /** Both places of a nook, as they are stored: in a nook, in a cabin. */
    places: async (kind: 'nook' | 'trinket', one: Placed) => {
      const { rows } = await pool.query<{ at: (string | null)[] }>(
        `SELECT ARRAY[${['in_nook', 'in_cabin']
          .map(
            (local) =>
              `"${physicalNameFor('column', `${link(`${kind}_${local}`)}/target-record-id`)}"::text`,
          )
          .join(', ')}] AS at
           FROM north_star_module."${physicalNameFor('table', entity(kind))}"
          WHERE record_id = $1`,
        [one.recordId],
      );
      return rows[0]!.at;
    },
    add: async (...ask: Parameters<typeof create>) =>
      done(await create(...ask)),
    move: async (...ask: Parameters<typeof put>) => {
      const { outcome, error } = await put(...ask);
      assert.equal(outcome, 'succeeded', JSON.stringify(error));
    },
    archive: async (kind: Kind, one: Placed) =>
      done(
        await invoke(`${kind}_archive`, {
          recordId: one.recordId,
          expectedRevision: await revision(kind, one),
        }),
      ),
    restore: async (kind: Kind, one: Placed) =>
      invoke(`${kind}_restore`, {
        recordId: one.recordId,
        expectedRevision: await revision(kind, one),
      }),
    elsewhere: nooksElsewhere(pool),
    /** What the record stands in, as it is stored. */
    place: async (kind: 'nook' | 'trinket' | 'shelf', one: Placed) => {
      const at = (kind === 'shelf' ? ['in_shelf'] : ['in_nook', 'in_cabin'])
        .map(
          (local) =>
            `"${physicalNameFor('column', `${link(`${kind}_${local}`)}/target-record-id`)}"`,
        )
        .join(', ');
      const { rows } = await pool.query<{ place: string | null }>(
        `SELECT coalesce(${at})::text AS place
           FROM north_star_module."${physicalNameFor('table', entity(kind))}"
          WHERE record_id = $1`,
        [one.recordId],
      );
      return rows[0]!.place;
    },
    close,
  };
}
