/**
 * DOOR-1: one app that the owner wrote down, with a role for apps that the
 * company made by real go-lives on the application as we ship it, and the real
 * yes with the passkey. For the tests of what an app may read by now.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  NS,
  QUILLONS,
  sharedRead,
  withProgramDoorWorld,
  ZIBBETS,
  type ProgramDoorWorld,
} from './program-door-world.js';

export const ZIBBET = `${NS}entity.custom_zibbet`;
export const field = (name: string) => `${NS}field.custom_zibbet_${name}`;
export const appRole = (
  types: readonly string[],
  choices: readonly string[] = ['app'],
  label = 'Yard app',
  roleKey = 'yard-app',
) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: types
      .map((type) => `${NS}permission.custom_${type}_read`)
      .sort(),
    ...(choices.length && { choices }),
  },
});
export const hides = (...hiddenFields: string[]) => ({
  kind: 'declareRoleReads',
  roleKey: 'yard-app',
  entity: ZIBBET,
  hiddenFields,
});

export const TYPES = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Zibbet',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Weight', type: 'decimal', scale: 2 },
        { label: 'Rate', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Quillon',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  ],
};

async function open(
  world: ProgramDoorWorld,
  service: Awaited<ReturnType<typeof openCustomizeService>>['service'],
  design: readonly unknown[],
  /** The types are in its release from the start. */
  there = false,
) {
  const { pool, scope: company } = world;
  const [tenant, environment] = world.tenantScope;
  world.onlyRealYes();
  const draft = async (change: unknown, principalId: string) =>
    service.draft(
      change as Parameters<typeof service.draft>[0],
      'declarativeEditor',
      undefined,
      await new AuthenticatedRequestEntryAdapter(async () => ({
        tenantId: tenant,
        environmentId: environment,
        principalId,
      })).enter({}),
    );
  const goLive = async (change: unknown) => {
    const drafted = await draft(change, world.owner);
    assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    assert.equal((await service.approve(drafted.patchId)).status, 'approved');
    const live = await service.activate(drafted.patchId);
    assert.equal(live.status, 'activated', JSON.stringify(live));
  };
  if (!there) await goLive(TYPES);
  const all = await world.reads(['custom_quillon', 'custom_zibbet']);
  // Whoever gives a role an act holds it.
  const mayGive = [
    ...all,
    ...['create', 'update'].map(
      (act) => [`${NS}permission.custom_zibbet_${act}`, ZIBBET] as const,
    ),
  ];
  await world.member(world.owner, await world.role(mayGive), null);
  const priya = randomUUID();
  await world.member(priya, await world.role(mayGive), null);
  assert.match(
    JSON.stringify(
      await draft(design[0], priya).catch(({ message }) => message),
    ),
    /Only the owner can make or change a role for an app/u,
  );
  for (const change of design) await goLive(change);
  const connection = randomUUID();
  await world.byOwner('SELECT platform.program_app_put($1,$2,$3,$4,$5)', [
    company,
    connection,
    'Yard Planner',
    'Tess Alder',
    'A screen in the yard',
  ]);
  const { key } = await world.newKey({ company, connection });
  const principal = (
    await pool.query<{ p: string }>(
      'SELECT service_principal AS p FROM platform.connections WHERE connection_id=$1',
      [connection],
    )
  ).rows[0]!.p;
  await world.create('custom_zibbet', {
    name: 'Alder',
    ...(!there && { weight: '12.5', rate: '70' }),
  });
  await world.quillon('Birch');

  const ask = async (list = ZIBBETS) => {
    // “No answer now. Try again later.” is what an app reads while a design
    // goes live; it asks again, as the page for its programmer says.
    for (let time = 1; ; time += 1) {
      await world.forgetCalls();
      const said = await world.call(connection, key, { list });
      if (said.status !== 503 || time === 5) return said;
    }
  };
  const reads = async () => [
    (await ask()).status,
    (await ask(QUILLONS)).status,
  ];
  /** What the table itself shows the answering login in a call of this app,
   * beside the archived rows with which a go-live tries it. */
  const inTable = async (type: string) => {
    await world.forgetCalls();
    const table = await world.tableOf(type);
    const held = await world.taken({
      connection,
      company,
      key,
      principal,
    });
    try {
      return await withTrustedRequestRead(
        world.pools.program,
        await world.contextOf(held),
        async (client) =>
          (
            await client.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM ${table} WHERE archived_at IS NULL`,
            )
          ).rows[0]!.n,
      );
    } finally {
      await world.close(held);
    }
  };
  /** A role that somebody writes past every page. */
  const planted = async (
    grants: Awaited<ReturnType<typeof world.reads>>,
    then: () => Promise<void>,
  ) => {
    const id = await world.role(grants);
    await world.member(principal, id, company);
    try {
      await then();
    } finally {
      await pool.query(
        'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE role_id=$1',
        [id],
      );
    }
  };
  const everything = [...all, sharedRead('custom_quillon')];
  const roles = async () =>
    (
      await world.as(pool, world.owner, (client) =>
        client.query<{ version: string; label: string }>(
          'SELECT version::text, label FROM north_star_internal.program_app_roles($1)',
          [company],
        ),
      )
    ).rows.map(({ version, label }) => [label, version] as const);
  const choose = async (label = 'Yard app', aDay: number | null = null) =>
    (
      await world.byOwner<{ how: string }>(
        'SELECT platform.program_app_role_put($1,$2,$3,$4) AS how',
        [company, connection, new Map(await roles()).get(label), aDay],
      )
    )[0]!.how;
  const sign = async () =>
    JSON.stringify((await world.activate(company, connection)).terms);
  const turn = (status: string) =>
    world.setStatus({ connection, company, key, principal }, status);

  const zibbet = async () => {
    const { status, body } = await ask();
    assert.equal(status, 200, JSON.stringify(body));
    return {
      values: body.records![0]!.values,
      not: body.notGiven ?? [],
    };
  };
  return {
    ...world,
    company,
    tenant,
    environment,
    goLive,
    connection,
    key,
    principal,
    reads,
    inTable,
    planted,
    everything,
    roles,
    choose,
    sign,
    turn,
    zibbet,
    /** The design before the last go-live. */
    rollback: async () => {
      const back = await service.rollback();
      assert.equal(back.status, 'rolledBack', JSON.stringify(back));
    },
  };
}
export type SignedApp = Awaited<ReturnType<typeof open>>;

/** `design`: what goes live after the two types; first a role for an app. */
export async function withSignedApp(
  design: readonly unknown[],
  run: (app: SignedApp) => Promise<void>,
  /** One with the types in it, where they do not go live here. */
  release?: unknown,
): Promise<void> {
  await withProgramDoorWorld(
    async (world) => {
      const { host, port, database, user } = world.pool.options;
      const opened = await openCustomizeService({
        databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
        tenantSlug: 'order-entry',
        ...(release !== undefined && { compiledApplication: release }),
      });
      try {
        await run(
          await open(world, opened.service, design, release !== undefined),
        );
      } finally {
        await opened.close();
      }
    },
    [],
    false,
    release,
  );
}
