/**
 * ROLE-SEND-1: who the link tests need. Theo has the desk and signs in with
 * one session; the manager of the demo stands in for the owner with another.
 * A yes is given as the identity service gives it, without its passkey, which
 * the staff tests prove.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import type { StaffContactChoice } from '../../apps/api/src/contact-identity.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import { company, type withCustomerLink } from './customer-link-fixture.js';
import { rolePapers } from './role-papers.js';

type Fixture = Parameters<Parameters<typeof withCustomerLink>[1]>[0];

export async function deskAndOwner(
  f: Fixture,
  /** The record type each link belongs to, by the link's definition. */
  types: Readonly<Record<string, string>>,
) {
  const { pool, identity, identityPool, staff } = f;
  const { tenantId, environmentId } = staff;
  const papers = await rolePapers({
    pool,
    runtime: f.app.runtime,
    world: f.world,
  });
  const { as, person } = papers;
  // The fixture's person is Theo now; the manager stands in for the owner.
  const theo = f.staffSession;
  await pool.query(
    "UPDATE platform.staff_accounts SET display_name='Theo Desk' WHERE principal_id=$1",
    [person],
  );
  const owner = await as(
    (view) => Promise.resolve(view.principalId),
    'manager',
  );
  const ownerSession = secret();
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Nora Owner','attended','active')`,
    [tenantId, environmentId, owner, randomBytes(32)],
  );
  await pool.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,$4,'passkey','verified',now(),now(),now()+interval '1 hour',$5,now()+interval '5 minutes',$6)`,
    [
      tenantId,
      environmentId,
      owner,
      randomUUID(),
      digest(ownerSession),
      randomBytes(32),
    ],
  );
  await pool.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT m.tenant_id,m.environment_id,m.role_id,pair->>0,pair->>1 FROM platform.current_policy_memberships m,
           jsonb_array_elements(north_star_internal.staff_owner_document_grants(platform.document_app($1,$2))) pair
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND m.revoked_at IS NULL ON CONFLICT DO NOTHING`,
    [tenantId, environmentId, owner],
  );
  /** What Theo reads, and then his yes; refused without a word otherwise. */
  const review = async (choice: Partial<StaffContactChoice>, who = theo) => {
    // He comes from the page of the record, which asks what opens for him.
    if (who === theo)
      await access(types[choice.definition!]!, choice.record!).catch(
        () => undefined,
      );
    return scoped(identityPool, staff, (c) =>
      identity.review(c, who, {
        company,
        version: null,
        predecessor: null,
        ...choice,
      } as StaffContactChoice),
    );
  };
  const confirm = (
    choice: Partial<StaffContactChoice>,
    read: Awaited<ReturnType<typeof review>>,
    who = theo,
  ) =>
    scoped(identityPool, staff, (c) =>
      identity.confirm(
        c,
        who,
        {
          company,
          version: null,
          predecessor: null,
          ...choice,
        } as StaffContactChoice,
        read.deadline,
        read.reviewed,
        read.requestId,
      ),
    );
  const press = async (choice: Partial<StaffContactChoice>, who = theo) => {
    const whole = {
      company,
      version: null,
      predecessor: null,
      ...choice,
    } as StaffContactChoice;
    const read = await review(whole, who);
    const again = () => confirm(whole, read, who);
    return { terms: read.terms, confirm: again, done: await again() };
  };
  const refused = async (choice: Partial<StaffContactChoice>, what: string) =>
    assert.rejects(
      review(choice),
      (error: Error) => error.constructor.name === 'StaffAccessRefused',
      what,
    );
  const claimsOf = (done: { contactInvitation?: string }) => {
    assert.ok(done.contactInvitation, JSON.stringify(done));
    const url = new URL(done.contactInvitation);
    return {
      url: done.contactInvitation,
      claims: identity.invitations.read(
        new URLSearchParams(url.hash.slice(1)).get('invite')!,
        f.realm.origin,
      ),
    };
  };
  const grants = async (record: string) =>
    (
      await pool.query<{ id: string; revoked: boolean }>(
        'SELECT grant_id AS id, revoked_at IS NOT NULL AS revoked FROM platform.contact_grants WHERE record_id=$1 ORDER BY issued_at',
        [record],
      )
    ).rows;
  /** The owner registers the passkey of a record's customer. */
  const enroll = async (record: string, definition: string) => {
    const { done } = await press(
      { action: 'enroll-start', record, definition },
      ownerSession,
    );
    const token = new URLSearchParams(
      new URL(done.contactEnrollment!).hash.slice(1),
    ).get('enroll')!;
    const { rows } = await scoped(identityPool, staff, (c) =>
      c.query<{ ok: boolean }>(
        'SELECT platform.contact_complete_enrollment($1,$2,$3,$4,$5,$6,0,false) AS ok',
        [
          tenantId,
          environmentId,
          digest(token),
          f.realm.generation,
          randomUUID(),
          randomBytes(32),
        ],
      ),
    );
    assert.equal(rows[0]!.ok, true);
  };
  const access = (of: string, record: string) =>
    as((view) =>
      f.app.runtime.documents!.contactAccess!(view, papers.at(of, record)),
    );

  return {
    papers,
    owner: ownerSession,
    person,
    review,
    confirm,
    press,
    refused,
    claimsOf,
    enroll,
    access,
    grants,
  };
}
