// postgres-suite: postgres-191 (estimate 210 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';

// DOC-GRANTS-1 (design RENTAL-JOURNEY-1 P1, ruling O1 (a)): on an installed
// company the owner seat, and nobody else, holds the document and signing
// rights the live design needs. The owner here holds the seat ALONE: every
// demo role is taken from them, and no fixture grants them a permission.

type Pair = [string, string];
type Definition = {
  entities: { entityId: string; lifecycle: string }[];
  fields: { fieldId: string }[];
  customerLinks?: {
    contactRelationId: string;
    purpose: { disclosedFieldIds?: string[] };
  }[];
};
const NS = 'northstar.app:';
const ATTACHMENTS = 'northstar.documents:resource.attachments';
const LINKS = 'northstar.contacts:resource.links';
const COMPANY_NAME = `${NS}field.legal_entity_name`;
/** The platform rights this packet is about; nothing the design declares. */
const documentRight = ([permission]: Pair) =>
  permission.startsWith('northstar.documents:') ||
  permission.startsWith('northstar.contacts:') ||
  permission.includes(':permission.document_attach_') ||
  permission.includes(':permission.customer_disclose_');
const disclosure = ([permission]: Pair) =>
  permission.includes(':permission.customer_disclose_');
const sorted = (pairs: Iterable<Pair>) =>
  [...pairs].sort((x, y) => (x.join(' ') < y.join(' ') ? -1 : 1));

test(
  'the owner seat alone holds the document and signing rights of the live design',
  { timeout: 900_000 },
  async () => {
    await withCustomerLink('owner-document-grants', async (f) => {
      const { pool } = f;
      const { tenantId, environmentId } = f.staff;
      const as = <T>(
        actor: 'buyer' | 'manager',
        work: Parameters<typeof f.app.runtime.entry.run<T>>[1],
      ) =>
        f.app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          work,
        );
      const principalOf = (actor: 'buyer' | 'manager') =>
        as(actor, (view) => Promise.resolve(view.principalId));
      const owner = await principalOf('manager'),
        colleague = await principalOf('buyer');
      assert.notEqual(owner, colleague);

      /** `person` holds one role with exactly these grants, nothing else. */
      const holdOnly = async (
        person: string,
        roleKey: string,
        grants: readonly Pair[],
      ) => {
        await pool.query(
          `UPDATE platform.current_policy_memberships SET revoked_at=now()
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
          [tenantId, environmentId, person],
        );
        const role = randomUUID();
        await pool.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
          [tenantId, environmentId, role, roleKey],
        );
        for (const [permission, resource] of grants)
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             VALUES($1,$2,$3,$4,$5)`,
            [tenantId, environmentId, role, permission, resource],
          );
        await pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
           VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`,
          [tenantId, environmentId, person, role],
        );
        return role;
      };
      const held = async (role: string) =>
        sorted(
          (
            await pool.query<{ pair: Pair }>(
              `SELECT ARRAY[permission_id,resource_id] AS pair FROM platform.current_policy_permission_grants
                WHERE (tenant_id,environment_id,role_id)=($1,$2,$3) AND revoked_at IS NULL`,
              [tenantId, environmentId, role],
            )
          ).rows.map(({ pair }) => pair),
        );
      const sync = () =>
        pool.query('SELECT north_star_internal.staff_owner_seat_sync($1,$2)', [
          tenantId,
          environmentId,
        ]);

      // The colleague holds the published Admin role's own grants ("all"),
      // the widest role a company can hand out.
      const admin = (
        await pool.query<{ grants: Pair[] }>(
          `SELECT grants FROM north_star_internal.staff_role_catalog($1,$2) WHERE role_key='admin'`,
          [tenantId, environmentId],
        )
      ).rows[0]!.grants;
      const colleagueRole = await holdOnly(
        colleague,
        'staff-business:admin:test',
        admin,
      );
      const seat = await holdOnly(owner, 'staff-owner', []);
      await sync();

      const target = {
        surfaceId: `${NS}surface.${f.local}_detail`,
        recordId: f.job.recordId,
        companyId: company,
      };
      const outcome = (work: Promise<unknown>) =>
        work.then(
          () => 'done',
          (error: { code?: unknown }) => String(error.code ?? error),
        );
      const documents = f.app.runtime.documents!;
      const list = (actor: 'buyer' | 'manager') =>
        as(actor, (view) => documents.list(view, target));
      const template = (
        await pool.query<{ id: string }>(
          `SELECT revision->>'templateId' AS id
             FROM jsonb_array_elements(platform.document_app($1,$2)->'documentTemplateRevisions') revision
            WHERE revision->>'entityId'=$3`,
          [tenantId, environmentId, `${NS}entity.${f.local}`],
        )
      ).rows[0]!.id;
      const generate = (actor: 'buyer' | 'manager') =>
        as(actor, (view) =>
          documents.generate!(
            view,
            target,
            template,
            randomUUID(),
            new AbortController().signal,
          ),
        );

      // 1. The seated owner opens the record's documents, downloads one and
      // makes a new one.
      assert.equal(
        await outcome(list('manager')),
        'done',
        'the seated owner is refused documents',
      );
      const [first] = await list('manager');
      let bytes = 0;
      await as('manager', (view) =>
        documents.read(
          view,
          target,
          first!.linkId,
          first!.versionId,
          (_, body) => {
            bytes = body.length;
          },
        ),
      );
      assert.ok(bytes > 0, 'the owner downloaded nothing');
      const made = await generate('manager');
      assert.equal((await list('manager')).length, 2);

      // 2. The seated owner enrolls the customer and sends them the document.
      // Only the staff account and its session are fixtures.
      const session = secret();
      await pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Seated owner','Attended','active')`,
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
          digest(session),
          randomBytes(32),
        ],
      );
      const send = (action: 'enroll-start' | 'issue', version: string | null) =>
        scoped(f.identityPool, f.staff, async (c) => {
          const choice = {
            action,
            record: f.job.recordId,
            version,
            predecessor: null,
            company,
            definition: f.link.definitionId,
          };
          const review = await f.identity.review(c, session, choice);
          return f.identity.confirm(
            c,
            session,
            choice,
            review.deadline,
            review.reviewed,
            review.requestId,
          );
        });
      const enrollment = (await send('enroll-start', null)).contactEnrollment;
      assert.ok(enrollment, 'the owner cannot enroll a customer');
      const token = new URLSearchParams(new URL(enrollment).hash.slice(1)).get(
        'enroll',
      )!;
      const enrolled = await scoped(f.identityPool, f.staff, (c) =>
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
      assert.equal(enrolled.rows[0]!.ok, true);
      assert.ok(
        (await send('issue', made.versionId)).contactInvitation,
        'the owner cannot send the document to the customer',
      );

      // 3. Nobody else: the Admin colleague holds none of these rights and is
      // refused the same documents.
      assert.deepEqual(
        (await held(colleagueRole)).filter(documentRight),
        [],
        'a colleague with a role received a document permission',
      );
      assert.notEqual(await outcome(list('buyer')), 'done');
      assert.notEqual(await outcome(generate('buyer')), 'done');
      const holders = await pool.query<{ role_key: string }>(
        `SELECT DISTINCT r.role_key FROM platform.current_policy_permission_grants g
           JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
          WHERE g.permission_id='northstar.documents:permission.void-signature' AND g.revoked_at IS NULL
            AND r.role_key NOT LIKE 'local-demo%'`,
      );
      assert.deepEqual(
        holders.rows.map((row) => row.role_key),
        ['staff-owner'],
      );

      // 4. Exactly the platform's own list. releasePolicyBindings names what
      // a release can be asked for; the seat holds the document part of it,
      // for active record types.
      const bytesOf = (
        await pool.query<{ state: Buffer }>(
          `SELECT revision.desired_state AS state
             FROM platform.active_release_pointers p
             JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
             JOIN platform.app_package_revisions revision
               ON (revision.tenant_id,revision.revision_id)=(r.tenant_id,r.app_package_revision_id)
            WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
          [tenantId, environmentId],
        )
      ).rows[0]!.state;
      const definition = JSON.parse(bytesOf.toString('utf8')) as Definition;
      const inactive = new Set(
        definition.entities
          .filter((entity) => entity.lifecycle !== 'active')
          .map((entity) => entity.entityId),
      );
      const bound = sorted(
        releasePolicyBindings(bytesOf, true)
          .map(({ permissionId, resourceId }): Pair => [
            permissionId,
            resourceId,
          ])
          .filter(documentRight)
          .filter(([, resource]) => !inactive.has(resource)),
      );
      const seated = (await held(seat)).filter(documentRight);

      // 5. A field no link prints stays undisclosed.
      const printed = [
        ...new Set([
          COMPANY_NAME,
          ...definition.customerLinks!.flatMap(
            (link) => link.purpose.disclosedFieldIds ?? [],
          ),
        ]),
      ];
      assert.ok(printed.includes(f.statusField));
      assert.ok(printed.length < definition.fields.length);
      assert.deepEqual(
        seated.filter(disclosure).map(([, field]) => field),
        [...printed].sort(),
        'a field no link prints was disclosed',
      );
      assert.deepEqual(seated, bound, 'the seat differs from the bindings');

      // 6. The same function on neighbouring designs: without a customer link
      // there is nobody to invite and nothing to disclose; a retired record
      // type takes no files.
      const rights = async (design: unknown) =>
        (
          await pool.query<{ grants: Pair[] }>(
            'SELECT north_star_internal.staff_owner_document_grants($1::jsonb) AS grants',
            [JSON.stringify(design)],
          )
        ).rows[0]!.grants;
      const attachments: Pair[] = [
        'download',
        'upload',
        'view',
        'void-signature',
      ].map((action) => [
        `northstar.documents:permission.${action}`,
        ATTACHMENTS,
      ]);
      const [kept, retired] = definition.entities;
      assert.deepEqual(
        sorted(
          await rights({
            entities: [kept, { ...retired, lifecycle: 'retired' }],
          }),
        ),
        sorted([
          ...attachments,
          [
            kept!.entityId.replace(':entity.', ':permission.document_attach_'),
            kept!.entityId,
          ],
        ]),
        'a design without a customer link, with one retired record type',
      );
      assert.ok(seated.some(([, resource]) => resource === LINKS));

      // 7. Add-only: a right taken from the seat stays taken when the next
      // design is verified, and that design's new record type is followed.
      await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
          WHERE (tenant_id,environment_id,role_id)=($1,$2,$3)
            AND permission_id='northstar.documents:permission.void-signature'`,
        [tenantId, environmentId, seat],
      );
      await f.live({
        kind: 'addRecordType',
        label: 'Later Card',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      });
      const later = await held(seat);
      assert.ok(
        later.some(
          ([permission]) =>
            permission === `${NS}permission.document_attach_custom_later_card`,
        ),
        'the seat did not follow the newly verified design',
      );
      assert.ok(
        !later.some(([permission]) => permission.endsWith('.void-signature')),
        'a revoked right came back',
      );
      assert.deepEqual((await held(colleagueRole)).filter(documentRight), []);
    });
  },
);
