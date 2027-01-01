/**
 * ROLLBACK-DRIFT-2: two companies on one database, each with the composed
 * application and a made-up record type "Zorble" (no code names it: Name, a
 * choice Tint, a lifecycle), changed through the Customize service a person
 * uses, and its records written and read as the pages do.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { act, entity, id, type Json, life } from './record-follows-fixture.js';

type Values = Record<string, ImmutableJsonValue>;
export const ZORBLE = entity('zorble');
export const TINT = id('field', 'zorble_tint');
export const field = (label: string, more: Json = {}): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: { label, type: 'text', ...more },
});

const zorble: Json = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Zorble',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Tint', type: 'choice', options: ['Blue', 'Red'] },
      ],
    },
    life(
      'zorble',
      [{ label: 'Open' }, { label: 'Closed' }],
      [{ label: 'Close', from: 'Open', to: 'Closed' }],
    ),
  ],
};

export type Company = Awaited<ReturnType<typeof companyOf>>;

export async function twoCompanies(
  name: string,
  run: (a: Company, b: Company, admin: pg.Pool) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const database = String(connection.database);
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
      const a = await companyOf(databaseUrl, database, `${name}-a`);
      try {
        const b = await companyOf(databaseUrl, database, `${name}-b`);
        try {
          await run(a, b, pool);
          const { rows } = await pool.query<{ mb: number }>(
            'SELECT (pg_database_size(current_database())/1048576)::int AS mb',
          );
          console.log(`# database size ${String(rows[0]!.mb)} MB`);
        } finally {
          await b.close();
        }
      } finally {
        await a.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

/** CHANGE-1: the same with one company, for what no other one can see. */
export const oneCompany = (
  name: string,
  run: (a: Company, admin: pg.Pool) => Promise<void>,
): Promise<void> =>
  withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const database = String(connection.database);
      const a = await companyOf(
        `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`,
        database,
        name,
      );
      try {
        await run(a, pool);
      } finally {
        await a.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );

/** The same company opened by another version of the product. */
export const openedBy = (company: Company, newer: unknown) =>
  companyOf(...company.at, newer);

async function companyOf(
  databaseUrl: string,
  database: string,
  tenantSlug: string,
  compiledApplication?: unknown,
) {
  const options = {
    databaseUrl,
    tenantSlug,
    ...(compiledApplication !== undefined && { compiledApplication }),
  };
  const runtime = await openComposedApplicationRuntime(options);
  const world = worldOver(runtime, database, databaseUrl, tenantSlug);
  const { service, close } = await openCustomizeService(options);
  /** The change saved, or the sentence that refuses it. */
  const draft = async (change: Json): Promise<string> => {
    const drafted = await service.draft(change, 'visualBuilder');
    return drafted.status === 'drafted'
      ? drafted.patchId
      : 'message' in drafted
        ? drafted.message
        : JSON.stringify(drafted);
  };
  const publish = async (patchId: string, what: string) => {
    await service.approve(patchId).catch((error: unknown) => {
      assert.fail(`${what}: ${String((error as Error).message)}`);
    });
    const live = await service.activate(patchId).catch((error: unknown) => {
      assert.fail(`${what}: ${String((error as Error).message)}`);
    });
    assert.equal(live.status, 'activated', what);
  };
  /** Saved, approved and live; what refuses it fails the test as `what`. */
  const ship = async (change: Json, what: string) => {
    const patchId = await draft(change);
    assert.match(patchId, /^[0-9a-f-]{36}$/u, `${what}: ${patchId}`);
    await publish(patchId, what);
  };
  const takeBack = async () =>
    assert.equal((await service.rollback()).status, 'rolledBack');
  /** Written as a page writes; a refusal comes back as its code and words. */
  const invoke = (operation: string, input: ImmutableJsonValue) =>
    world.invoke(operation, input).then(
      (done) => (done.outcome === 'succeeded' ? 'saved' : JSON.stringify(done)),
      (error: Error & { code?: unknown; cause?: Error & { code?: unknown } }) =>
        [error.code, error.message, error.cause?.code, error.cause?.message]
          .filter(Boolean)
          .join(' '),
    );
  const named = (type: string, values: Values): Values =>
    Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        id('field', `${type}_${key}`),
        value,
      ]),
    );
  /** One line of a Zorble, in the lines called `lines` (their own ID). */
  const addLine = async (
    recordId: string,
    lines: string,
    at: number,
    values: Values,
  ) => {
    const said = await invoke(`custom_zorble_${lines}_create`, {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      values: named(`zorble_${lines}`, {
        line_number: String(at),
        ...values,
      }),
      relations: {
        [id('relation', `zorble_${lines}_parent`)]: recordId,
      },
    });
    assert.equal(said, 'saved', lines);
  };
  /** What stands in those lines, as a person reads them. */
  const linesOf = async (recordId: string, lines: string, value: string) =>
    (
      await world.list(`${NS}:query.custom_zorble_${lines}_list`, {
        parentScope: {
          recordId,
          relationId: id('relation', `zorble_${lines}_parent`),
        },
      })
    )
      .map((row) => String(row.values[id('field', `zorble_${lines}_${value}`)]))
      .toSorted();
  /** CHANGE-1: the design that is live, as it is stored. */
  const design = async (): Promise<Json> => {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      const { rows } = await client.query<{ design: Uint8Array }>(
        `SELECT r.desired_state AS design
           FROM platform.active_release_pointers p
           JOIN platform.tenants t ON t.id = p.tenant_id
           JOIN platform.tenant_releases l
             ON l.tenant_id = p.tenant_id AND l.release_id = p.release_id
           JOIN platform.app_package_revisions r
             ON r.tenant_id = l.tenant_id
            AND r.revision_id = l.app_package_revision_id
          WHERE t.slug = $1`,
        [tenantSlug],
      );
      return JSON.parse(new TextDecoder().decode(rows[0]!.design)) as Json;
    } finally {
      await client.end();
    }
  };
  /** CHANGE-1: a change as the service recorded it. */
  const recorded = async (patchId: string): Promise<Json> => {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      const { rows } = await client.query<{ payload: Buffer }>(
        'SELECT payload FROM platform.customization_patches WHERE patch_id = $1',
        [patchId],
      );
      return JSON.parse(rows[0]!.payload.toString('utf8')) as Json;
    } finally {
      await client.end();
    }
  };
  const read = (recordId: string, type = 'zorble') =>
    world.read(`custom_${type}`, recordId);
  return {
    service,
    world,
    draft,
    publish,
    ship,
    takeBack,
    design,
    recorded,
    read,
    addLine,
    linesOf,
    /** CHANGE-JOIN-1: to ask for a yes, and to give one. */
    runtime,
    /** The upgrade this start prepared, when it runs a newer product. */
    upgrade: runtime.customizationUpgrade,
    at: [databaseUrl, database, tenantSlug] as const,
    makeZorbles: () => ship(zorble, 'the record type'),
    add: async (values: Values, type = 'zorble') => {
      const recordId = randomUUID();
      const said = await invoke(`custom_${type}_create`, {
        recordId,
        legalEntityId: COMPANY,
        values: named(type, values),
        relations: {},
      });
      assert.equal(said, 'saved');
      return recordId;
    },
    edit: async (recordId: string, values: Values, type = 'zorble') =>
      invoke(`custom_${type}_update`, {
        recordId,
        expectedRevision: (await read(recordId, type)).revision,
        patch: named(type, values),
      }),
    /** CHANGE-1: a new record, or what refuses it. */
    tryAdd: (values: Values) =>
      invoke('custom_zorble_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: named('zorble', values),
        relations: {},
      }),
    /** An action with the values it asks for. */
    press: async (recordId: string, action: string, values: Values) =>
      invoke(act('zorble', action).split('operation.')[1]!, {
        recordId,
        expectedRevision: (await read(recordId)).revision,
        arguments: named('zorble', values),
      }),
    move: async (recordId: string, action: string) =>
      invoke(act('zorble', action).split('operation.')[1]!, {
        recordId,
        expectedRevision: (await read(recordId)).revision,
      }),
    /** CHANGE-MUST: an operation as it is, and an archive. */
    invoke,
    archive: async (recordId: string, type = 'zorble') =>
      invoke(`custom_${type}_archive`, {
        recordId,
        expectedRevision: (await read(recordId, type)).revision,
      }),
    /** Where the design keeps it in the database. */
    table: async (admin: pg.Pool) => {
      const { rows } = await admin.query<{ name: string }>(
        `SELECT table_name AS name FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND column_name = $1`,
        [physicalNameFor('column', TINT)],
      );
      assert.equal(rows.length, 1);
      return `"${rows[0]!.name}"`;
    },
    column: (name: string) =>
      `"${physicalNameFor('column', id('field', `zorble_${name}`))}"`,
    close: async () => {
      await close();
      await runtime.close();
    },
  };
}
