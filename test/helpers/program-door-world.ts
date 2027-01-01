/**
 * DOOR-1: a company's own program at the door, on two record types that no line
 * of the program names. Zibbets belong to a company, Quillons to all of them.
 * Both processes run here as they would apart: the front on a port of this
 * machine, the answering one behind a socket, each on its own real login.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pg from 'pg';

import { createProgramAnswer } from '../../apps/api/src/program-answer.js';
import { createProgramDoor } from '../../apps/api/src/program-door.js';
import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { scoped, StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { survivePoolClientErrors } from '../../packages/postgres-provider/src/pool-client-errors.js';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '../../packages/runtime/src/request-context.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { rentalApplication } from './line-totals-fixture.js';
import { withOrderEntryFixture } from './order-entry-fixture.js';
import { readyList } from './source-lists.js';

export const NS = 'northstar.app:';
export const ZIBBETS = `${NS}query.custom_zibbet_list`;
export const QUILLONS = `${NS}query.custom_quillon_list`;
/** The mark for one type that all companies share: its own for each type. */
export const sharedRead = (type: string) =>
  [
    `northstar.programs:permission.shared_read_${type}`,
    `${NS}entity.${type}`,
  ] as const;
const CONFIGURE = [
  'northstar.runtime:permission.connector_configure',
  'northstar.runtime:connector.connections',
] as const;

async function application(sources: readonly string[]) {
  let result = applyCustomizationPatches(
    JSON.parse(await readFile('apps/web/release/app.authored.json', 'utf8')),
    [
      {
        kind: 'addRecordType',
        label: 'Zibbet',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Weight', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Quillon',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      ...[
        ['zibbet-app', 'Zibbet app', ['custom_zibbet'], ['app']],
        [
          'yard-app',
          'Yard app',
          ['custom_quillon', 'custom_zibbet'],
          ['app', 'appShared'],
        ],
        [
          'office-app',
          'Office app',
          ['custom_zibbet', 'item', 'party', 'posted_stock_balance'],
          ['app', 'appShared'],
        ],
      ].map(([roleKey, label, types, choices]) => ({
        kind: 'saveStaffRole',
        role: {
          roleKey,
          label,
          applicationPermissions: (types as string[]).map(
            (type) => `${NS}permission.${type}_read`,
          ),
          choices,
        },
      })),
    ].map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  // The ready lists over these sources, as one press each in Customize makes them.
  for (const source of sources) {
    const made = readyList(source)(result.authored as Record<string, unknown>);
    result = applyCustomizationPatches(result.authored, [
      CustomizationPatchSchema.parse(made),
    ]);
    assert.ok(result.status === 'applied', JSON.stringify(result));
  }
  return rentalApplication(result.authored, result.permissionBindings);
}

export interface Program {
  readonly connection: string;
  readonly principal: string;
  readonly company: string;
  readonly key: string;
}
export interface Taken {
  readonly tenant_id: string;
  readonly environment_id: string;
  readonly company_id: string;
  readonly connection_id: string;
  readonly principal_id: string;
  readonly handle: string;
  readonly digest: Buffer;
}

export const sha = (value: string | Buffer) =>
  createHash('sha256').update(value).digest();

async function open(
  fixture: Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0],
) {
  const { app, pool } = fixture;
  const { tenantId, environmentId } = app.runtime.identity;
  const scope = [tenantId, environmentId] as const;
  const { host, port, database } = pool.options;
  const login = (user: string, max: number) =>
    survivePoolClientErrors(
      new pg.Pool({ host, port, database, user, max } as pg.PoolConfig),
    );
  const pools = {
    runtime: login('north_star_runtime', 3),
    door: login('north_star_door', 3),
    // Two of its connections stay free for the tests' own transactions.
    program: login('north_star_program', 6),
    evidence: login('north_star_program', 1),
    identity: login('north_star_identity', 2),
    verifier: login('north_star_activation_verifier', 2),
  };

  const role = async (
    grants: readonly (readonly [string, string])[],
    key = `role-${randomUUID()}`,
  ) => {
    const id = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [...scope, id, key],
    );
    await grant(id, grants);
    return id;
  };
  const grant = async (
    id: string,
    grants: readonly (readonly [string, string])[],
  ) => {
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT $1,$2,$3,p,r FROM unnest($4::text[],$5::text[]) x(p,r)`,
      [...scope, id, grants.map(([p]) => p), grants.map(([, r]) => r)],
    );
    await sign();
  };
  const revoke = (id: string, permission: string) =>
    pool.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
        WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
      [...scope, id, permission],
    );
  /** What an ordinary role that reads these types is given, and no more. */
  const reads = async (types: readonly string[]) =>
    (
      await pool.query<{ p: string; r: string }>(
        `SELECT DISTINCT x->>0 AS p, x->>1 AS r FROM platform.active_release_pointers a,
           LATERAL jsonb_array_elements(north_star_internal.staff_selected_grants(
             platform.document_app($1,$2,a.release_id),$3::jsonb,false)) x
          WHERE (a.tenant_id,a.environment_id)=($1,$2)`,
        [
          ...scope,
          JSON.stringify(types.map((type) => `${NS}permission.${type}_read`)),
        ],
      )
    ).rows.map(({ p, r }) => [p, r] as const);
  /** As if the owner had signed, for every app that is on, all that its roles hold by
   * now: what this file asks is not the yes. `program-app-rights.test.ts` asks that. */
  let signs = true;
  const sign = () =>
    signs
      ? pool.query(
          `INSERT INTO platform.connection_program_rights(tenant_id,environment_id,company_id,connection_id,role_version,role_key,label,grants,fields,chosen_by,proof_id,signed_at)
           SELECT c.tenant_id,c.environment_id,c.company_id,c.connection_id,gen_random_uuid(),'planted','Planted',jsonb_agg(jsonb_build_array(g.permission_id,g.resource_id)),
                  north_star_internal.program_fields_now(c.tenant_id,c.environment_id,'planted',jsonb_agg(jsonb_build_array(g.permission_id,g.resource_id))),
                  c.created_by,c.enabled_by,clock_timestamp()
             FROM platform.connections c JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id,m.principal_id)=(c.tenant_id,c.environment_id,c.service_principal)
             JOIN platform.current_policy_permission_grants g ON (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
            WHERE c.enabled_by IS NOT NULL GROUP BY c.tenant_id,c.environment_id,c.company_id,c.connection_id`,
        )
      : Promise.resolve();
  const member = async (
    principal: string,
    roleId: string,
    company: string | null,
  ) => {
    await pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`,
      [...scope, principal, roleId, company],
    );
    await sign();
  };

  // The owner: an account, the seat, and a signed-in session.
  const owner = randomUUID();
  const session = secret();
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Ora Finch','attended','active')`,
    [...scope, owner, randomBytes(32)],
  );
  await member(owner, await role([CONFIGURE], 'staff-owner'), null);
  await pool.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
    [...scope, owner, digest(session), digest(secret()), randomBytes(32)],
  );

  /** One transaction on a login with the settings of `principal`. */
  const as = async <T>(
    on: pg.Pool,
    principal: string,
    work: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> => {
    const client = await on.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true),set_config('north_star.request_id',gen_random_uuid()::text,true)",
        [...scope, principal],
      );
      const done = await work(client);
      await client.query('COMMIT');
      return done;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const byOwner = <R extends pg.QueryResultRow>(
    sql: string,
    values: unknown[],
  ) =>
    as(
      pools.runtime,
      owner,
      async (client) => (await client.query<R>(sql, values)).rows,
    );

  const activate = async (
    company: string,
    connection: string,
    /** What happens after the owner read the page and before the yes. */
    meanwhile: () => Promise<unknown> = () => Promise.resolve(),
  ) => {
    const realm = {
      tenantId,
      environmentId,
      identityOrigin: 'https://localhost:6100',
      erpOrigin: 'https://erp.localhost:6101',
      rpId: 'localhost',
    };
    const kind = 'connectionActivate';
    const reviewed = await new StaffIdentity(
      pools.identity,
      realm,
      randomBytes(32),
    ).review({ kind, company, targets: [connection] }, session);
    await meanwhile();
    const proof = await scoped(
      pools.identity,
      realm,
      async (client) =>
        (
          await client.query<{ id: string }>(
            "SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes') AS id",
            [
              ...scope,
              digest(session),
              owner,
              company,
              kind,
              [connection],
              reviewed.digest,
            ],
          )
        ).rows[0]!.id,
    );
    await applyStaffDecision(pools.verifier, realm, {
      proof_id: proof as never,
      decision_kind: kind,
      company_id: company,
    });
    // What the page of the yes said.
    return reviewed;
  };
  const newKey = async (
    program: Pick<Program, 'company' | 'connection'>,
    oldUntil: Date | null = null,
  ) => {
    const key = randomBytes(32).toString('base64url');
    const [row] = await byOwner<{ id: string }>(
      'SELECT platform.connection_key_put($1,$2,$3,$4) AS id',
      [program.company, program.connection, sha(key), oldUntil],
    );
    return { key, id: row!.id };
  };
  const setStatus = async (program: Program, status: string) => {
    const [row] = await byOwner<{ revision: string }>(
      'SELECT revision FROM platform.connection_list($1) WHERE connection_id=$2',
      [program.company, program.connection],
    );
    await byOwner('SELECT platform.connection_set_status($1,$2,$3,$4)', [
      program.company,
      program.connection,
      status,
      row!.revision,
    ]);
  };
  const connect = async (company: string, roleId: string | null) => {
    const [row] = await byOwner<{ id: string }>(
      "SELECT platform.connection_add($1,'yard-planner',1,NULL) AS id",
      [company],
    );
    const connection = row!.id;
    await activate(company, connection);
    const principal = (
      await pool.query<{ p: string }>(
        'SELECT service_principal AS p FROM platform.connections WHERE connection_id=$1',
        [connection],
      )
    ).rows[0]!.p;
    if (roleId) await member(principal, roleId, company);
    const { key } = await newKey({ company, connection });
    return { connection, principal, company, key } satisfies Program;
  };

  const secondCompany = randomUUID();
  const made = await fixture.invoke('legal_entity_create', {
    recordId: secondCompany,
    relations: {},
    values: {
      [`${NS}field.legal_entity_name`]: 'Second yard',
      [`${NS}field.legal_entity_code`]: 'SECOND',
      [`${NS}field.legal_entity_is_default`]: false,
      [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
    },
  });
  assert.equal(made.outcome, 'succeeded');
  const zibbet = (name: string, company: string = fixture.scope) =>
    fixture.create(
      'custom_zibbet',
      { name, weight: '12.5' },
      {},
      true,
      randomUUID(),
      company,
    );
  const quillon = (name: string) =>
    fixture.create('custom_quillon', { name }, {}, false);

  // The two processes.
  const place = await mkdtemp(join(tmpdir(), 'door-'));
  const socket = join(place, 'answer');
  const answering = createProgramAnswer({
    pool: pools.program,
    evidencePool: pools.evidence,
  });
  await new Promise<void>((resolve) => answering.listen(socket, resolve));
  const front = createProgramDoor({ pool: pools.door, answerSocket: socket });
  await new Promise<void>((resolve) => front.listen(0, '0.0.0.0', resolve));
  const doorPort = (front.address() as AddressInfo).port;

  interface Said {
    readonly status: number;
    readonly body: {
      error?: string;
      records?: { id: string; values: Record<string, unknown> }[];
      notGiven?: string[];
      next?: string | null;
      act?: string;
      record?: string;
      revision?: number;
      field?: string;
    };
    readonly headers: Readonly<Record<string, unknown>>;
  }
  /** One call from outside. `from` is the source the front sees. */
  const call = (
    address: string,
    key: string | null,
    asked: unknown,
    more: {
      headers?: Record<string, string>;
      from?: string;
      raw?: string | Buffer;
      path?: 'list' | 'do' | 'ask' | 'asks' | 'withdraw' | 'wishes';
    } = {},
  ): Promise<Said> =>
    new Promise((resolve, reject) => {
      const sent = request(
        {
          host: '127.0.0.1',
          port: doorPort,
          localAddress: more.from ?? '127.0.0.1',
          method: 'POST',
          path: `/v1/${address}/${more.path ?? 'list'}`,
          agent: false,
          headers: {
            ...(key ? { authorization: `Bearer ${key}` } : {}),
            ...more.headers,
          },
        },
        (reply) => {
          const parts: Buffer[] = [];
          reply.on('data', (part: Buffer) => parts.push(part));
          reply.on('error', reject);
          reply.on('end', () =>
            resolve({
              status: reply.statusCode!,
              body: JSON.parse(
                Buffer.concat(parts).toString('utf8'),
              ) as Said['body'],
              headers: reply.headers,
            }),
          );
        },
      );
      sent.on('error', reject);
      sent.end(more.raw ?? JSON.stringify(asked));
    });

  /** The door's own question, without the door. */
  const pass = async (program: Program, request: Buffer) =>
    (
      await pools.door.query<{ outcome: string; pass: string | null }>(
        'SELECT * FROM platform.connection_call_open($1,$2,$3)',
        [program.connection, sha(program.key), request],
      )
    ).rows[0]!;
  const take = async (given: string, request: Buffer) =>
    (
      await pools.program.query<Omit<Taken, 'digest'>>(
        'SELECT * FROM platform.connection_pass_take($1,$2)',
        [given, request],
      )
    ).rows[0];
  /** One call as the answering process holds it. */
  const taken = async (program: Program): Promise<Taken> => {
    const request = randomBytes(32);
    const { pass: given } = await pass(program, request);
    assert.ok(given, 'no pass');
    return { ...(await take(given, request))!, digest: request };
  };
  const contextOf = (held: Taken): Promise<TrustedRequestContext> =>
    new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId: held.tenant_id,
      environmentId: held.environment_id,
      principalId: held.principal_id,
      program: {
        connectionId: held.connection_id,
        companyId: held.company_id,
        handle: held.handle,
        requestDigest: held.digest.toString('hex'),
      },
    })).enter({});
  const close = (held: Taken) =>
    pools.program.query('SELECT platform.connection_call_close($1,NULL,NULL)', [
      held.handle,
    ]);
  /** The table of a type in this customer's design. */
  const tableOf = async (type: string): Promise<string> =>
    (
      await pool.query<{ t: string }>(
        `SELECT 'north_star_module.'||(e->>'physicalTableName') AS t
           FROM jsonb_array_elements(north_star_internal.connection_release_storage($1,$2)->'entities') e WHERE e->>'entityId'=$3`,
        [...scope, `northstar.app:entity.${type}`],
      )
    ).rows[0]!.t;
  /** The statement that copies the rows of customer $2 to customer $1. */
  const copyFor = async (table: string): Promise<string> => {
    const { rows } = await pool.query<{ c: string }>(
      `SELECT quote_ident(attname) AS c FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' AND attname<>'tenant_id'`,
      [table],
    );
    const columns = rows.map(({ c }) => c).join(',');
    return `INSERT INTO ${table}(tenant_id,${columns}) SELECT $1::uuid,${columns} FROM ${table} WHERE tenant_id=$2::uuid`;
  };
  /** The answering login is a member of nothing. What the tables themselves say to
   * it, whatever it were let run, is asked while it is one of the pages' login. */
  const asMember = async <T>(run: () => Promise<T>): Promise<T> => {
    await pool.query(
      'GRANT north_star_runtime TO north_star_program WITH INHERIT TRUE',
    );
    try {
      return await run();
    } finally {
      await pool.query('REVOKE north_star_runtime FROM north_star_program');
    }
  };
  /** The limits are the tests' of one minute; everybody else starts anew. */
  const forgetCalls = () => pool.query('DELETE FROM platform.connection_calls');

  const staffList = async (
    queryId: string,
    more: Record<string, ImmutableJsonValue>,
  ) =>
    (
      await app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=buyer' } },
        (view) =>
          app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: { includeArchived: false, ...more },
          }),
      )
    ).records;

  return {
    ...fixture,
    tenantScope: scope,
    /** From now on only a real yes signs. */
    onlyRealYes: () => {
      signs = false;
    },
    owner,
    pools,
    secondCompany,
    role,
    grant,
    revoke,
    reads,
    member,
    connect,
    newKey,
    activate,
    setStatus,
    byOwner,
    as,
    zibbet,
    quillon,
    call,
    pass,
    take,
    taken,
    contextOf,
    tableOf,
    copyFor,
    asMember,
    close,
    forgetCalls,
    staffList,
    async end() {
      await Promise.all(
        [front, answering].map(
          (server) =>
            new Promise((resolve) => {
              server.close(resolve);
              server.closeAllConnections();
            }),
        ),
      );
      await Promise.all(Object.values(pools).map((held) => held.end()));
      await rm(place, { recursive: true, force: true });
    },
  };
}
export type ProgramDoorWorld = Awaited<ReturnType<typeof open>>;

export async function withProgramDoorWorld(
  run: (world: ProgramDoorWorld) => Promise<void>,
  /** Engine sources over which the company made its list in Customize. */
  sources: readonly string[] = [],
  /** False: the application as we ship it, on which the test itself goes live. */
  made = true,
  /** What it starts with then, where that is not what we ship. */
  release?: unknown,
) {
  await withOrderEntryFixture(
    async (fixture) => {
      const world = await open(fixture);
      try {
        await run(world);
      } finally {
        await world.end();
      }
    },
    'demo',
    0,
    0,
    made ? await application(sources) : release,
  );
}
