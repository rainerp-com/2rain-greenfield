// postgres-suite: postgres-676 (estimate 20 s)
/**
 * ROAD-SIGNED-1: what a step back asks of whoever asks for it, on designs that are
 * made up here. It is never less than the same person is asked for a change that does
 * the same: rights of two companies are not put together, a role that sees the shared
 * names is given nothing by somebody who does not, and what a tick brings counts too.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const ns = 'made.up:';
const [HANDLE, WEIGH] = [ns + 'permission.handle', ns + 'permission.weigh'];
const ZIBBET = ns + 'entity.zibbet';
const READ = ns + 'permission.zibbet_read';
const PAPER = ns + 'permission.document_paper_zibbet';
type Json = Record<string, unknown>;

const permission = (permissionId: string, more: Json = {}) => ({
  permissionId,
  label: permissionId,
  lifecycle: 'active',
  ...more,
});
const reads = permission(READ, {
  action: 'read',
  resource: { targetId: ZIBBET },
});
const zibbet = { entityId: ZIBBET, label: 'Zibbet', lifecycle: 'active' };
const helper = (applicationPermissions: unknown, more: Json = {}) => ({
  staffRoles: [
    {
      roleKey: 'helper',
      label: 'Helper',
      manageStaff: false,
      applicationPermissions,
      ...more,
    },
  ],
});
const asking = (approval?: Json) => ({
  entities: [zibbet],
  stateMachines: [
    {
      entity: { targetId: ZIBBET },
      transitions: [{ transitionId: 'finish', ...(approval && { approval }) }],
    },
  ],
});
const TOGETHER = 'RIGHT_COMES_BACK';
const SEAT = 'OWNER_SEAT_REQUIRED';

test('a step back asks as much of whoever asks for it as a change that does the same', async () => {
  await withEphemeralPostgres('step-back-needs', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const [tenant, environment, live, back] = [1, 2, 3, 4].map(() =>
        randomUUID(),
      ) as [string, string, string, string];
      const companies = [randomUUID(), randomUUID()] as const;
      // The rows of people stand alone here, and the designs come from the test.
      await client.query('SET session_replication_role = replica');
      await client.query('CREATE TABLE public.designs (id uuid, design jsonb)');
      await client.query(`
        CREATE OR REPLACE FUNCTION platform.document_app(t uuid, e uuid, release_key uuid DEFAULT NULL)
        RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT design FROM public.designs WHERE id = release_key $$`);
      type Held = readonly [
        company: string | null,
        permissions: readonly (string | readonly [string, string])[],
      ];
      const person = async (...held: readonly Held[]) => {
        const principal = randomUUID();
        await client.query(
          "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Somebody','attended','active')",
          [tenant, environment, principal, randomBytes(32)],
        );
        for (const [company, permissions] of held) {
          const role = randomUUID();
          const owner = permissions.length === 0;
          await client.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
            [tenant, environment, role, owner ? 'staff-owner' : 'some-' + role],
          );
          await client.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id) VALUES($1,$2,$3,gen_random_uuid(),$4,$5)',
            [tenant, environment, role, principal, company],
          );
          for (const one of permissions) {
            const [id, resource] =
              typeof one === 'string' ? [one, ns + 'resource.none'] : one;
            await client.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
              [tenant, environment, role, id, resource],
            );
          }
        }
        return principal;
      };
      const [here, there] = companies;
      const names = [
        'northstar.runtime:permission.shared_names_read',
        'northstar.runtime:scope.shared-names',
      ] as const;
      const nobody = await person([null, [ns + 'permission.other']]);
      const everywhere = await person([null, [HANDLE, WEIGH, READ]]);
      const inOne = await person([here, [HANDLE, WEIGH, READ]]);
      const inTwo = await person([here, [HANDLE]], [there, [WEIGH]]);
      const both = await person([null, [HANDLE]], [there, [WEIGH]]);
      const sees = await person([here, [HANDLE, WEIGH, names]]);
      const papers = await person([here, [READ, [PAPER, ZIBBET]]]);
      const owner = await person([null, []]);

      const cases: readonly (readonly [
        what: string,
        now: Json,
        earlier: Json,
        who: string,
        needs: string | null,
      ])[] = [
        ['nothing given', helper([HANDLE]), helper([HANDLE]), nobody, null],
        ['less given', helper([HANDLE, WEIGH]), helper([HANDLE]), nobody, null],
        [
          'held nowhere',
          helper([HANDLE]),
          helper([HANDLE, WEIGH]),
          nobody,
          TOGETHER,
        ],
        [
          'held everywhere',
          helper([HANDLE]),
          helper([HANDLE, WEIGH]),
          everywhere,
          null,
        ],
        [
          'held in one company',
          helper([]),
          helper([HANDLE, WEIGH]),
          inOne,
          null,
        ],
        [
          'put together from two companies',
          helper([]),
          helper([HANDLE, WEIGH]),
          inTwo,
          TOGETHER,
        ],
        [
          'everywhere and in one',
          helper([]),
          helper([HANDLE, WEIGH]),
          both,
          null,
        ],
        ['the owner', helper([]), helper([HANDLE, WEIGH]), owner, null],
        ['a role that is there again', {}, helper([HANDLE]), nobody, TOGETHER],
        [
          'a role with everything',
          helper([HANDLE]),
          helper('all'),
          everywhere,
          TOGETHER,
        ],
        ['no longer everything', helper('all'), helper([HANDLE]), nobody, null],
        [
          'staff managed again',
          helper([HANDLE]),
          helper([HANDLE], { manageStaff: true }),
          everywhere,
          TOGETHER,
        ],
        [
          'a role that sees the shared names, by somebody who does not',
          helper([HANDLE], { sharedNames: true }),
          helper([HANDLE, WEIGH], { sharedNames: true }),
          inOne,
          TOGETHER,
        ],
        [
          'the same by somebody who sees them',
          helper([HANDLE], { sharedNames: true }),
          helper([HANDLE, WEIGH], { sharedNames: true }),
          sees,
          null,
        ],
        [
          'shared names seen again',
          helper([HANDLE]),
          helper([HANDLE], { sharedNames: true }),
          sees,
          TOGETHER,
        ],
        [
          'a tick that brings more, for a type that is there again',
          { ...helper([READ], { choices: ['makePapers'] }) },
          {
            ...helper([READ], { choices: ['makePapers'] }),
            entities: [zibbet],
            permissions: [reads],
          },
          inOne,
          TOGETHER,
        ],
        [
          'the same by somebody who holds what it brings',
          { ...helper([READ], { choices: ['makePapers'] }) },
          {
            ...helper([READ], { choices: ['makePapers'] }),
            entities: [zibbet],
            permissions: [reads],
          },
          papers,
          null,
        ],
        [
          'given by name only, and to everybody again',
          { permissions: [permission(HANDLE, { byNameOnly: true })] },
          { permissions: [permission(HANDLE)] },
          nobody,
          TOGETHER,
        ],
        [
          'the same by somebody who holds it',
          { permissions: [permission(HANDLE, { byNameOnly: true })] },
          { permissions: [permission(HANDLE)] },
          inOne,
          null,
        ],
        [
          'the same, two of them from two companies',
          {
            permissions: [HANDLE, WEIGH].map((id) =>
              permission(id, { byNameOnly: true }),
            ),
          },
          { permissions: [HANDLE, WEIGH].map((id) => permission(id)) },
          inTwo,
          TOGETHER,
        ],
        [
          'an approval that goes',
          asking({ approver: 'a' }),
          asking(),
          everywhere,
          SEAT,
        ],
        [
          'an approval by somebody else',
          asking({ approver: 'a' }),
          asking({ approver: 'b' }),
          everywhere,
          SEAT,
        ],
        [
          'the owner takes it away',
          asking({ approver: 'a' }),
          asking(),
          owner,
          null,
        ],
        [
          'it goes with its record type',
          asking({ approver: 'a' }),
          {},
          nobody,
          null,
        ],
      ];
      for (const [what, now, earlier, who, needs] of cases) {
        await client.query('TRUNCATE public.designs');
        await client.query(
          'INSERT INTO public.designs VALUES ($1,$2),($3,$4)',
          [live, now, back, earlier],
        );
        const { rows } = await client.query<{ needs: string | null }>(
          'SELECT north_star_internal.staff_step_back_needs($1,$2,$3,$4,$5) AS needs',
          [tenant, environment, who, live, back],
        );
        assert.equal(rows[0]!.needs, needs, what);
      }
    } finally {
      client.release();
    }
  });
});
