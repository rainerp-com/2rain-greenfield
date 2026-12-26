/**
 * TASKS-RENTAL: the paper of a hire and its customer on their own screen. The
 * steps are the ones the staff and contact services run. The passkey, the
 * virus scanner and who a sign-in belongs to are the test's own, as in
 * `customer-link-fixture.ts`; what the customer types is that fixture's name.
 */
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  ContactIdentity,
  ContactInvitations,
} from '../../apps/api/src/contact-identity.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Json, ProofWorld } from './proof-world.js';
import { HIRE } from './tasks-rental-design.js';
import { principalOf } from './tasks-rental-world.js';
import { signerOf } from './signed-record.js';

const N = 'northstar.app:';
const NORA = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** The same company served by an application that can make papers. */
export async function openPapers(w: ProofWorld) {
  const { pool } = w;
  const { host, port, database, user } = pool.options;
  const url = (role: string) =>
    `postgresql://${role}@${String(host)}:${String(port)}/${String(database)}`;
  await pool.query(
    "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
  );
  const { rows } = await pool.query<{ slug: string }>(
    'SELECT slug FROM platform.tenants WHERE id=$1',
    [w.app.runtime.identity.tenantId],
  );
  const app = await startComposedApplication({
    databaseUrl: url(String(user)),
    tenantSlug: rows[0]!.slug,
    port: 0,
    documentDemoScanner: true,
  });
  const { tenantId, environmentId } = w.app.runtime.identity;
  const principalId = await principalOf(w.app.runtime, 'manager');
  const staff = {
    tenantId,
    environmentId,
    rpId: 'staff.test',
    identityOrigin: 'https://login.staff.test',
    erpOrigin: 'https://erp.business.test',
  };
  const realm = {
    tenantId,
    environmentId,
    origin: 'https://contact.customer.test',
    rpId: 'customer.test',
    generation: randomUUID(),
  };
  const identityPool = new pg.Pool({
    connectionString: url('north_star_identity'),
  });
  const reader = new pg.Pool({ connectionString: url('north_star_contact') });
  const identity = new ContactIdentity(
    identityPool,
    staff,
    realm,
    new ContactInvitations(generateKeyPairSync('ed25519').privateKey),
  );
  const patches = w.authored();
  const contract = (patches.customerLinks as Json[]).find((one) =>
    JSON.stringify(one).includes(`${HIRE}_`),
  )!;
  const definition = String(contract.definitionId);
  const purpose = contract.purpose as {
    readonly templateId: string;
    readonly disclosedFieldIds: readonly string[];
  };
  const { templateId } = purpose;
  await pool.query(
    'INSERT INTO platform.contact_realms VALUES($1,$2,$3,$4,$5)',
    [tenantId, environmentId, realm.origin, realm.rpId, realm.generation],
  );
  const staffSession = secret();
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Nora Vale','Attended','active') ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, principalId, randomBytes(32)],
  );
  await pool.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,$4,'passkey','verified',now(),now(),now()+interval '1 hour',$5,now()+interval '5 minutes',$6)`,
    [
      tenantId,
      environmentId,
      principalId,
      randomUUID(),
      digest(staffSession),
      randomBytes(32),
    ],
  );
  // An installer gives the owner these rights beside a link (DOC-GRANTS-1).
  for (const [permission, resource] of [
    ...['view', 'download', 'upload'].map((name) => [
      `northstar.documents:permission.${name}`,
      'northstar.documents:resource.attachments',
    ]),
    [`${N}permission.document_attach_${HIRE}`, `${N}entity.${HIRE}`],
    ...['issue', 'enroll'].map((name) => [
      `northstar.contacts:permission.${name}`,
      'northstar.contacts:resource.links',
    ]),
    ...purpose.disclosedFieldIds.map((id) => [
      id.replace(':field.', ':permission.customer_disclose_'),
      id,
    ]),
  ])
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
      [tenantId, environmentId, principalId, permission, resource],
    );

  const enroll = async (record: string) => {
    const choice = {
      action: 'enroll-start' as const,
      record,
      version: null,
      predecessor: null,
      company: COMPANY,
      definition,
    };
    const { contactEnrollment } = await scoped(
      identityPool,
      staff,
      async (c) => {
        const review = await identity.review(c, staffSession, choice);
        return identity.confirm(
          c,
          staffSession,
          choice,
          review.deadline,
          review.reviewed,
          review.requestId,
        );
      },
    );
    assert.ok(contactEnrollment, 'the customer was not enrolled');
    const token = new URLSearchParams(
      new URL(contactEnrollment).hash.slice(1),
    ).get('enroll')!;
    const done = await scoped(identityPool, staff, (c) =>
      c.query<{ ok: boolean }>(
        'SELECT platform.contact_complete_enrollment($1,$2,$3,$4,$5,$6,0,false) AS ok',
        [
          tenantId,
          environmentId,
          digest(token),
          realm.generation,
          randomUUID(),
          randomBytes(32),
        ],
      ),
    );
    assert.equal(done.rows[0]?.ok, true);
  };
  const account = async (contactId: string) =>
    (
      await pool.query<{ account_id: string }>(
        'SELECT account_id FROM platform.contact_accounts WHERE company_id=$1 AND contact_id=$2',
        [COMPANY, contactId],
      )
    ).rows[0]!.account_id;
  const grants = new Map<string, string>();
  const redeem = async (
    invite: { claims: Record<string, string> },
    subject: string,
  ) => {
    const handle = secret();
    const g = invite.claims;
    const { rows: done } = await scoped(identityPool, staff, async (c) => {
      const {
        rows: [begun],
      } = await c.query<{ id: string }>(
        `INSERT INTO platform.contact_ceremonies(tenant_id,environment_id,browser_digest,challenge,grant_id,restore_generation,issued_at,expires_at,consumed_at)
         SELECT $1,$2,$3,$4,$5,$6,n,n+interval '5 minutes',n FROM platform.staff_observed_time() n RETURNING authentication_id AS id`,
        [
          tenantId,
          environmentId,
          digest(secret()),
          secret(),
          g.grant,
          realm.generation,
        ],
      );
      return c.query<{ ok: boolean }>(
        'SELECT platform.contact_redeem($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10),$11,$12) AS ok',
        [
          tenantId,
          environmentId,
          COMPANY,
          subject,
          g.grant,
          realm.generation,
          g.issuer,
          g.aud,
          g.kid,
          g.exp,
          digest(handle),
          begun!.id,
        ],
      );
    });
    if (!done[0]?.ok) return null;
    grants.set(handle, g.grant!);
    return handle;
  };
  const signer = (contact: string) =>
    signerOf({
      staff,
      staffSession,
      realm,
      identity,
      identityPool,
      reader,
      morgan: contact,
      account,
      redeem,
      read: (handle: string) =>
        reader.query('SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)', [
          tenantId,
          environmentId,
          digest(handle),
          realm.generation,
          grants.get(handle),
        ]),
    } as unknown as Parameters<typeof signerOf>[0]);
  /** The contract of a hire as a PDF, or why it is not made. */
  const print = async (record: string, who = NORA) =>
    app.runtime.entry.run(who, (view) =>
      app.runtime.documents!.generate!(
        view,
        {
          surfaceId: `${N}surface.${HIRE}_detail`,
          recordId: record,
          companyId: COMPANY,
        } as never,
        templateId,
        randomUUID(),
        new AbortController().signal,
      ),
    );
  /** Printed, sent, read and signed by the customer. */
  const signed = async (record: string, customer: string, first = true) => {
    if (first) await enroll(record);
    const { versionId } = await print(record);
    const { request, sign } = signer(customer);
    return sign(await request(definition, record, versionId));
  };
  /** Whether Theo, with the role of the desk, can make that paper. */
  const deskPrints = (record: string) =>
    print(record, {
      headers: { cookie: 'northstar-demo-actor=buyer' },
    }).then(
      () => 'made',
      (error: Error & { code?: string }) =>
        `${String(error.code)} ${error.message}`,
    );
  return {
    app,
    signed,
    deskPrints,
    async close() {
      await Promise.all([identityPool.end(), reader.end()]);
      await app.close();
    },
  };
}
export type Papers = Awaited<ReturnType<typeof openPapers>>;
