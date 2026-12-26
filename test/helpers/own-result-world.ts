import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { renderMyResult } from '../../apps/web/src/surface-runtime.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import type { MarksWorld } from './result-marks-world.js';
import { NS, SHOP } from './result-marks-design.js';

/**
 * ONE-SHOP-ROLE-1: a list of shops whose link “Manager” names a person, and a
 * person who has nothing but the tick. A shop is only an example.
 */
export const PARTY = `${NS}entity.party`;
export const SHOP_MANAGER = `${NS}relation.custom_shop_manager`;

/** The two changes the owner makes in Customize, over any design with shops. */
export function withManagers(authored: Record<string, unknown>) {
  const applied = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse({
      kind: 'addLink',
      entity: SHOP,
      label: 'Manager',
      target: PARTY,
    }),
    CustomizationPatchSchema.parse({
      kind: 'declareResultMark',
      entity: SHOP,
      sources: [],
      person: SHOP_MANAGER,
    }),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored;
}

type Base = Pick<MarksWorld, 'app' | 'pool' | 'scope' | 'trusted' | 'world'>;

/** `actor` holds the tick in `company` and nothing else at all. */
export async function ownResults(w: Base, actor = 'buyer') {
  const [tenant, environment] = w.scope as [string, string];
  const run = <T>(
    work: (view: Parameters<Parameters<typeof w.app.entry.run>[1]>[0]) => T,
    as = actor,
  ) =>
    w.app.entry.run(
      { headers: { cookie: `northstar-demo-actor=${as}` } },
      async (view) => work(view),
    );
  const principal = await run((view) => view.principalId);
  const party = async (name: string) => {
    const recordId = randomUUID();
    for (const [operation, input] of [
      [
        'party_create',
        {
          recordId,
          values: {
            [`${NS}field.party_name`]: name,
            [`${NS}field.party_number`]: `W-${recordId.slice(0, 8)}`,
          },
          relations: {},
        },
      ],
      [
        'party_role_create',
        {
          recordId: randomUUID(),
          values: {
            [`${NS}field.party_role_kind`]: `${NS}option.worker`,
            [`${NS}field.party_role_status`]: `${NS}option.active`,
          },
          relations: { [`${NS}relation.party_role_party`]: recordId },
        },
      ],
    ] as const) {
      const made = await w.world.invoke(operation, input as never);
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    }
    return recordId;
  };
  await w.pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,'Ben Okafor','attended','active') ON CONFLICT DO NOTHING`,
    [tenant, environment, principal, randomBytes(32)],
  );
  const person = await party('Ben Okafor');
  await w.pool.query(
    `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$3)`,
    [tenant, environment, principal, PARTY, person],
  );
  await w.pool.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [tenant, environment, principal],
  );
  /** A role of the company with these ticks, as its version would hold it. */
  const give = async (
    company: string | null,
    choices: readonly string[] = ['ownResult'],
    applicationPermissions: readonly string[] = [],
  ) => {
    const role = randomUUID();
    await w.pool.query(
      `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3::uuid,'staff-business:shop:'||$3::text)`,
      [tenant, environment, role],
    );
    await w.pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT $1,$2,$3,g->>0,g->>1 FROM platform.active_release_pointers p
           CROSS JOIN LATERAL (SELECT platform.document_app($1,$2,p.release_id) AS app) a
           CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.staff_choice_grants(a.app,$4::jsonb)
             ||coalesce(north_star_internal.staff_selected_grants(a.app,$4::jsonb->'applicationPermissions',false),'[]')) g
          WHERE (p.tenant_id,p.environment_id)=($1,$2) ON CONFLICT DO NOTHING`,
      [
        tenant,
        environment,
        role,
        JSON.stringify({ applicationPermissions, choices }),
      ],
    );
    await w.pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
         VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
      [tenant, environment, principal, role, company],
    );
    return () =>
      w.pool.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE role_id=$1 AND revoked_at IS NULL`,
        [role],
      );
  };
  const [at] = await w.trusted<{ tbl: string; col: string }>([
    [
      `SELECT s->>'physicalTableName' AS tbl,r#>>'{relationColumn,physicalName}' AS col FROM platform.active_release_pointers p
         CROSS JOIN LATERAL north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') plan
         CROSS JOIN LATERAL jsonb_array_elements(plan->'relations') r
         JOIN LATERAL jsonb_array_elements(plan->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
        WHERE (p.tenant_id,p.environment_id)=($1,$2) AND r->>'relationId'=$3`,
      [...w.scope, SHOP_MANAGER],
    ],
  ]);
  /** The shop names this person, or nobody. */
  const named = (shop: string, who: string | null = person) =>
    w.pool.query(
      `UPDATE north_star_module."${at!.tbl}" SET "${at!.col}"=$2 WHERE record_id=$1`,
      [shop, who],
    );
  const page = (query: Readonly<Record<string, string>> = {}, as = actor) =>
    run(
      (view) =>
        renderMyResult(
          view,
          new URL(
            `http://app/?${new URLSearchParams({ myResult: '', ...query }).toString()}`,
          ),
          w.app as never,
        ),
      as,
    );
  return { run, principal, party, person, give, named, page };
}

/** The words of a page's own section, each cell between bars. */
export const words = (html: string) =>
  (
    /<section class="panel open-accounts">[\s\S]*<\/section>/u.exec(
      html,
    )?.[0] ?? ''
  )
    .replaceAll(/<\/(?:td|th|h1|h2|p|li)>/gu, ' | ')
    .replaceAll(/<[^>]*>/gu, '')
    .replaceAll(/\s+/gu, ' ')
    .trim();
