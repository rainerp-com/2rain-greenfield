/**
 * OUTSIDE-1, "the door": two companies of one tenant with two owners, on the
 * made-up shop, and designs that go live one after the other. The rows of a
 * release are written by hand, with the storage of the compiled design; every
 * door, note and yes goes through the product's own functions and logins.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

import pg from 'pg';

import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  OUTSIDE_DOOR_DECISION,
  writeOutsideNotes,
} from '../../packages/postgres-provider/src/outside-door.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { storageTarget } from './composed-application-suite.js';
import {
  machinesView,
  onTheSite,
  jobsView,
  viewIdOf,
} from './outside-fixture.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  roleReadsRelease,
  shop,
  TASK,
} from './role-reads-fixture.js';
import {
  decisionDesk,
  giveRole,
  personContext,
  signedIn,
  type SignedInOwner,
} from './standing-authority.js';

export type Json = Record<string, unknown>;
export const SIZE = field(`${MACHINE}_size`);
export const PRICE = field(`${MACHINE}_sell_price`);
export const NAME = field(`${MACHINE}_name`);
export const CHANGES: Parameters<typeof shop> = [
  onTheSite,
  {
    kind: 'addField',
    entity: entity(MACHINE),
    field: { label: 'Size', type: 'choice', options: ['Small', 'Large'] },
  },
  { ...machinesView, fields: [NAME, PRICE, SIZE] },
  (now: Json) => ({ ...jobsView(now), lines: [field(`${TASK}_what`)] }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'Our machines',
    opensFirst: 'yes',
    texts: ['# Machines for a day'],
    parts: ['text 1', `cards ${viewIdOf(now, 'What we rent')}`],
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'customer',
    title: 'Your account',
    parts: [`table ${viewIdOf(now, 'Your jobs')}`],
  }),
];
export const DESIGN = ((): Json => {
  const { authored, said } = shop(...CHANGES);
  assert.equal(said, null);
  // Customize offers no total that is worked out when it is read; a design
  // whose read gives one shows it all the same.
  const total = (authored.rollups as Json[]).find(
    (one) => one.label === 'Worth of jobs',
  )!;
  const field = { targetId: total.fieldId };
  for (const query of authored.queries as Json[])
    if (query.queryId === `northstar.app:query.${MACHINE}_get`)
      (query.selections as Json[]).push({ field });
  for (const view of authored.outsideViews as Json[])
    if (view.title === 'What we rent')
      (view.parts as Json[]).push({ kind: 'field', fieldId: total.fieldId });
  return authored as Json;
})();
let storage: Json | undefined;
export const storageOf = () =>
  (storage ??= storageTarget(
    parseCompiledApplication(roleReadsRelease(...CHANGES)).application.compiled,
  ) as unknown as Json);

/** The same design, but for what `change` does to a copy of it. */
export const design = (change?: (copy: Json) => void): Json => {
  const copy = structuredClone(DESIGN);
  change?.(copy);
  return copy;
};
type Rows = Json[];
const row = (of: Json, section: string, key: string, id: string) =>
  (of[section] as Rows).find((one) => one[key] === id)!;
export const machines = (of: Json) =>
  (of.outsideViews as Rows).find((one) => one.title === 'What we rent')!;
export const pageOf = (of: Json, title: string) =>
  (of.outsidePages as Rows).find((one) => one.title === title)!;
/** A view loses a field, or a field one of its choices, or gets one. */
export const without = (fieldId: string) => (of: Json) => {
  const view = machines(of);
  view.parts = (view.parts as Rows).filter((one) => one.fieldId !== fieldId);
};
export const choices = (change: (now: Rows) => Rows) => (of: Json) => {
  const type = row(of, 'fields', 'fieldId', SIZE).fieldType as Json;
  type.options = change(type.options as Rows);
};
export const wider = choices((now) => [
  ...now,
  {
    ...now[0],
    optionId: 'northstar.app:option.custom_machines_size_huge',
    label: 'Huge',
  },
]);

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
/** 'ok', or what a call was refused with. */
export const outcomeOf = (work: Promise<unknown>): Promise<string> =>
  work.then(() => 'ok', message);

/** `made`: another design than the shop above, with its own storage. */
export async function doorWorld(
  admin: pg.Pool,
  connection: pg.PoolConfig,
  made: { readonly design: Json; readonly storage: Json } = {
    design: DESIGN,
    storage: storageOf(),
  },
) {
  const login = (user: string) => {
    const pool = new pg.Pool({ ...connection, user, max: 3 });
    pool.on('error', () => undefined);
    return pool;
  };
  const runtime = login('north_star_runtime');
  const verifier = login('north_star_activation_verifier');
  const scope = { tenantId: randomUUID(), environmentId: randomUUID() };
  const at = [scope.tenantId, scope.environmentId];
  const west = randomUUID();
  const east = randomUUID();
  await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
    scope.tenantId,
    `door-${scope.tenantId}`,
  ]);
  await admin.query(
    "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'demo')",
    at,
  );
  await admin.query(
    `INSERT INTO platform.staff_relying_parties(tenant_id,environment_id,rp_id,identity_origin,application_origin)
     VALUES ($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101')`,
    at,
  );
  await admin.query(
    "INSERT INTO platform.contact_realms VALUES ($1,$2,'https://door.test','door.test',gen_random_uuid())",
    at,
  );

  // The company's own record, in the table the release names.
  const company = (made.storage.entities as Rows).find(
    (one) => one.legalEntityMaster,
  )!;
  const table = String(company.physicalTableName);
  const { status, name } = (company.legalEntityMaster as Json).fieldColumns as {
    readonly status: string;
    readonly name: string;
  };
  await admin.query(
    `CREATE TABLE IF NOT EXISTS north_star_module."${table}" (tenant_id uuid, environment_id uuid, record_id uuid,
       archived_at timestamptz, "${status}" text, "${name}" text)`,
  );
  const addCompany = (id: string, called = 'Harbour Tools') =>
    admin.query(
      `INSERT INTO north_star_module."${table}" VALUES ($1,$2,$3,NULL,$4,$5)`,
      [
        ...at,
        id,
        (company.legalEntityMaster as Json).activeStatusValue,
        called,
      ],
    );
  await addCompany(west);
  await addCompany(east, 'Eastern Pumps');
  const renameCompany = (id: string, called: string) =>
    admin.query(
      `UPDATE north_star_module."${table}" SET "${name}"=$4
        WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
      [...at, id, called],
    );

  /** The company's row alone, as a write of any kind leaves it. */
  const companyRow = async (id: string, archived: boolean, word?: string) => {
    const { rowCount } = await admin.query(
      `UPDATE north_star_module."${table}" SET archived_at=CASE WHEN $4 THEN now() END, "${status}"=$5
        WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
      [
        ...at,
        id,
        archived,
        word ?? (company.legalEntityMaster as Json).activeStatusValue,
      ],
    );
    assert.equal(rowCount, 1);
  };
  /** The same as the application leaves it: with the change document. The rows a
   * document hangs on are left out; the real write is in
   * `companies-together-rights`. */
  const archiveCompany = async (id: string, archived = true) => {
    const documents = 'ALTER TABLE platform.trust_business_change_documents';
    await admin.query(
      `${documents} ENABLE ALWAYS TRIGGER outside_suspend_archived`,
    );
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await client.query(
        `INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,
           request_id,action_id,correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,
           execution_principal_kind,execution_principal_id,domain_event_id,outbox_id)
         VALUES ($1,$2,gen_random_uuid(),'northstar.business-change-document/v1',gen_random_uuid(),gen_random_uuid(),'t',gen_random_uuid(),
           gen_random_uuid(),repeat('0',64),'t',$3,2,'[{"fieldId":"archiveStatus"}]','HUMAN',gen_random_uuid(),gen_random_uuid(),gen_random_uuid())`,
        [...at, id],
      );
      await client.query('SET LOCAL session_replication_role = origin');
      await client.query(
        `UPDATE north_star_module."${table}" SET archived_at=CASE WHEN $4 THEN now() END WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
        [...at, id, archived],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
      await admin.query(`${documents} ENABLE TRIGGER outside_suspend_archived`);
    }
  };

  const ana = await signedIn(admin, scope);
  const ben = await signedIn(admin, scope);
  const staff = await signedIn(admin, scope, false);
  await admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT $1,$2,r.role_id,g->>0,g->>1 FROM platform.current_policy_roles r, jsonb_array_elements($3) g
      WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,'staff-owner')`,
    [
      ...at,
      JSON.stringify(
        (made.design.permissions as Rows).map((one) => [
          one.permissionId,
          (one.resource as Json).targetId,
        ]),
      ),
    ],
  );
  await admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,gen_random_uuid(),'clerk')`,
    at,
  );
  await giveRole(admin, scope, staff.principalId, 'clerk', west);

  // Made with the environment, and naming no release yet.
  const pointer = (
    await admin.query<{ id: string }>(
      'SELECT pointer_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
      at,
    )
  ).rows[0]!.id;
  let fence = 0;
  /** A design goes live, as the activation leaves its rows. `verified: false`:
   * the switch alone. */
  const live = async (
    of: Json,
    { verified = true, kept = made.storage } = {},
  ) => {
    fence += 1;
    const [release, revision, attempt] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    const bytes = Buffer.from(JSON.stringify(kept));
    const hash = createHash('sha256').update(bytes).digest('hex');
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await client.query(
        `INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,normalization_profile_version,
           canonicalization_profile_version,hash_algorithm,content_hash,desired_state,provenance,created_by)
         VALUES ($1,$2::uuid,'t','t','t','t','sha256',encode(sha256($2::uuid::text::bytea),'hex'),$3,'t',$2::uuid)`,
        [scope.tenantId, revision, Buffer.from(JSON.stringify(of))],
      );
      await client.query(
        `INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
           compiler_semantic_profile_version,output_protocol_version,content_hash,release_manifest_kind,compiler_attestation_digest,
           verification_evidence_id,created_by)
         VALUES ($1,$2,$3::uuid,$4,'t','t','t',$5,'releaseManifest',$5,$3::uuid,$3::uuid)`,
        [...at, release, revision, hash],
      );
      await client.query(
        `INSERT INTO platform.release_artifact_blobs(content_hash,artifact_kind,domain_tag,media_type,canonical_bytes,byte_length)
         SELECT $1,'projectionChunk','t','application/vnd.northstar.canonical+json',$2,$3
          WHERE NOT EXISTS (SELECT FROM platform.release_artifact_blobs WHERE content_hash=$1)`,
        [hash, bytes, bytes.length],
      );
      await client.query(
        `INSERT INTO platform.tenant_release_projection_links VALUES ($1,$2,$3,'storage','northstar.compiler:projection-family.storage-target','t','projectionManifest')`,
        [...at, release],
      );
      await client.query(
        `INSERT INTO platform.tenant_release_chunk_links VALUES ($1,$2,$3,'storage','storage',$4,'projectionChunk')`,
        [...at, release, hash],
      );
      await client.query(
        `INSERT INTO platform.release_activation_swap_receipts(tenant_id,environment_id,activation_attempt_id,swap_receipt_id,
           swap_receipt_version,approval_id,pointer_id,activated_release_id,fence,history_id,outbox_id)
         VALUES ($1,$2,$3,$3,'northstar.release-activation-swap-receipt/v1',$3,$4,$5,$6,$3,$3)`,
        [...at, attempt, pointer, release, fence],
      );
      if (verified)
        await client.query(
          `INSERT INTO platform.release_activation_verification_receipts(tenant_id,environment_id,activation_attempt_id,
             verification_receipt_id,verification_version,pointer_id,activated_release_id,fence,pointer_read_back_passed,
             artifact_availability_passed,release_kernel_invariants_passed,module_schema_conformance_passed,warning_count,status)
           VALUES ($1,$2,$3,$3,'northstar.release-activation-verification/v2',$4,$5,$6,true,true,true,true,0,'SWAPPED_VERIFIED')`,
          [...at, attempt, pointer, release, fence],
        );
      await client.query(
        'UPDATE platform.active_release_pointers SET release_id=$4, fence=$5 WHERE (tenant_id,environment_id,pointer_id)=($1,$2,$3)',
        [...at, pointer, release, fence],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return release;
  };
  const word = (opened: boolean) =>
    recordStaffKinds(admin, scope, opened, {
      kinds: ['outsideDoor'],
      ruling: 'test ruling: the owner on outsideDoor',
    });
  /** One pass of the staff worker over what went live. */
  const worker = async () =>
    writeOutsideNotes(
      verifier,
      runtime,
      await personContext(scope, ana.principalId),
      async (revision) =>
        JSON.parse(
          (
            await admin.query<{ design: Buffer }>(
              'SELECT desired_state AS design FROM platform.app_package_revisions WHERE revision_id=$1',
              [revision],
            )
          ).rows[0]!.design.toString('utf8'),
        ) as unknown,
    );
  const ask = async <T>(
    who: SignedInOwner,
    does: 'close' | 'counts' | 'prepare' | 'shown',
    company: string,
    audience = 'everyone',
  ) =>
    withTrustedRequestTransaction(
      runtime,
      who.context,
      async (client) =>
        (
          await client.query<{ answer: T }>(
            `SELECT platform.outside_door_${does}($1,$2) AS answer`,
            [company, audience],
          )
        ).rows[0]!.answer,
    );
  const desk = decisionDesk(connection, scope, {
    kind: OUTSIDE_DOOR_DECISION,
    outcome: 'open',
  });
  const prepare = (who = ana, company = west, audience = 'everyone') =>
    ask<string>(who, 'prepare', company, audience);
  /** What a person who gave a yes gets when the worker applies it. */
  const open = async (who = ana, company = west, audience = 'everyone') => {
    const door = await prepare(who, company, audience);
    await desk.sign(who, company, door);
    return door;
  };
  /** What goes out by a door now, as a page one day has to ask. */
  const goesOut = async (id: string) =>
    (
      await admin.query<{ out: Json | null }>(
        'SELECT north_star_internal.outside_out(d) AS out FROM platform.outside_doors d WHERE d.door_id=$1',
        [id],
      )
    ).rows[0]!.out;
  return {
    admin,
    scope,
    companyRow,
    archiveCompany,
    goesOut,
    west,
    east,
    ana,
    ben,
    staff,
    runtime,
    verifier,
    desk,
    live,
    word,
    worker,
    ask,
    prepare,
    open,
    addCompany,
    renameCompany,
    issue: (who: SignedInOwner, door: string, company = west) =>
      desk.issue(who, company, door),
    apply: (proof: MintedUuid, company = west) => desk.apply(proof, company),
    close: (who = ana, company = west, audience = 'everyone') =>
      ask<boolean>(who, 'close', company, audience),
    shown: (who = ana, company = west, audience = 'everyone') =>
      ask<{
        door: {
          state: string;
          dark: string | null;
          stopReason: string | null;
          leftOut: { item: string; label: string; why: string }[];
        } | null;
        mayOpen: boolean;
        mayClose: boolean;
      } | null>(who, 'shown', company, audience),
    /** The row, and what the one question before anything goes out answers. */
    door: async (id: string) => {
      const { rows } = await admin.query<{
        state: string;
        reason: string | null;
        dark: string | null;
        struck: string[];
        shown: Json | null;
      }>(
        `SELECT d.state, d.stop_reason AS reason, north_star_internal.outside_dark(d) AS dark, d.struck,
                (SELECT nullif(p.shown, '{}') FROM platform.outside_plans p WHERE p.door_id=d.door_id) AS shown
           FROM platform.outside_doors d WHERE d.door_id=$1`,
        [id],
      );
      assert.ok(rows[0]);
      return rows[0];
    },
    /** What of the machines goes out, by the last word of each item. */
    out: async (id: string) =>
      Object.keys((await goesOut(id)) ?? {})
        .filter((item) => item.startsWith('view'))
        .map((item) => item.split(' ').slice(2).join(' ').split('.').at(-1))
        .filter(Boolean)
        .sort(),
    /** What of the pages goes out, in the words that were signed. */
    parts: async (id: string) => {
      const out = Object.keys((await goesOut(id)) ?? {});
      const { rows } = await admin.query<{ label: string }>(
        `SELECT i.value->>'label' AS label FROM platform.outside_doors d, jsonb_each(d.signed) i
          WHERE d.door_id=$1 AND i.key = ANY($2) AND i.value->>'above' LIKE 'page %' ORDER BY 1`,
        [id, out],
      );
      return rows.map(({ label }) => label).sort();
    },
    /** Rows of the policy, changed as an installer's own login could. */
    policy: async (sql: string, ...values: readonly unknown[]) => {
      const { rowCount } = await admin.query(sql, [...at, ...values]);
      assert.ok(rowCount);
    },
    end: () => Promise.all([runtime.end(), verifier.end(), desk.close()]),
  };
}
export type DoorWorld = Awaited<ReturnType<typeof doorWorld>>;
export const JOBS = entity(JOB);
