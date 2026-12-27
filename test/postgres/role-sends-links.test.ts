// postgres-suite: postgres-618 (estimate 200 s)
/**
 * ROLE-SEND-1 on PostgreSQL: a role sends the customer a link to read and a
 * link to sign, over the identity service's own login. The desk makes and
 * sends the contract of 270.00, the customer signs it. The desk registers no
 * passkey, sends no link that asks for a yes or no, and what it sent stops
 * when the tick is off.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import type { StaffContactChoice } from '../../apps/api/src/contact-identity.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  intentText,
  sha256Hex,
} from '../../packages/postgres-provider/src/signature-receipt.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { pdfLayout } from '../helpers/document-email-changes.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { rolePapers } from '../helpers/role-papers.js';

const N = 'northstar.app:';
const HIRE = `${N}entity.custom_hire`;
const field = (local: string) => `${N}field.custom_hire_${local}`;
const move = (local: string) => `${N}operation.custom_hire_action_${local}`;
const b64u = (bytes: Buffer) => bytes.toString('base64url');
const TICKS = ['customers', 'makePapers', 'sendPapers'] as const;
const CONSENT = {
  consentId: `${N}consent.hire`,
  revision: 1,
  locale: 'en-CA',
  title: 'Hire contract consent',
  text: 'By typing my name and pressing Sign I agree to this hire contract.',
};
const contract = pdfLayout(
  'custom_hire',
  'custom_hire_contract',
  'Hire contract',
  'quote',
  [
    { fieldId: field('name'), label: 'Hire' },
    { fieldId: field('price'), label: 'Price' },
  ],
  'custom_hire_name',
);

test(
  'a role sends customers the papers it can open, by a link',
  { timeout: 1_500_000 },
  async (t) =>
    withCustomerLink('role-sends-links', async (f) => {
      const { pool, world, identity, identityPool, reader, staff } = f;
      const { tenantId, environmentId } = staff;
      await f.live({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Hire',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Price', type: 'decimal', scale: 2 },
            ],
          },
          {
            kind: 'addLink',
            entity: HIRE,
            target: `${N}entity.party`,
            label: 'Customer',
            recipientScope: 'tenantShared',
            required: false,
          },
          {
            kind: 'declareLifecycle',
            entity: HIRE,
            initial: 'Quoted',
            states: [
              { label: 'Quoted' },
              { label: 'Agreed', role: 'success' },
              { label: 'Refused', role: 'blocked' },
            ],
            transitions: [
              { label: 'Agree', from: 'Quoted', to: 'Agreed' },
              { label: 'Refuse', from: 'Quoted', to: 'Refused' },
            ],
          },
          contract,
          {
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            type: 'signature',
            entityId: HIRE,
            fieldId: field('customer_signature'),
            label: 'Customer signature',
            source: { kind: 'template', templateId: contract.templateId },
            consent: CONSENT,
            order: 'sequential',
            signers: [
              {
                position: 1,
                roleId: `${N}signer.customer`,
                label: 'Customer',
                party: {
                  kind: 'contact',
                  relationId: `${N}relation.custom_hire_customer`,
                },
                capacityLabel: 'Authorized representative',
              },
            ],
            completion: { kind: 'none' },
          },
        ],
      });
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const drafted = (label: string, more: object) =>
        draftCustomerLink(targets, {
          kind: 'declareCustomerLink',
          revisionId: contract.revisionId,
          label,
          contactRelationId: `${N}relation.custom_hire_customer`,
          maximumLifetimeHours: 2,
          ...more,
        } as never);
      const signing = drafted('Sign the contract', {
        signatureFieldId: field('customer_signature'),
      });
      const deciding = drafted('Answer the quote', {
        approveOperationId: move('agree'),
        declineOperationId: move('refuse'),
      });
      await f.live({
        kind: 'changeSet',
        patches: [
          signing,
          deciding,
          // An installed role that sees its own bench cards only.
          {
            kind: 'declareRoleReads',
            roleKey: 'mechanic-driver',
            entity: `${N}entity.${f.local}`,
            hiddenFields: [],
            ownBy: `${N}relation.${f.local}_recipient`,
          },
        ],
      });
      assert.equal(signing.purpose.kind, 'sign');
      assert.equal(deciding.purpose.kind, 'decide');

      const papers = await rolePapers({ pool, runtime: f.app.runtime, world });
      const { as, hold, person } = papers;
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
      const review = (choice: Partial<StaffContactChoice>, who = theo) =>
        scoped(identityPool, staff, (c) =>
          identity.review(c, who, {
            company,
            version: null,
            predecessor: null,
            ...choice,
          } as StaffContactChoice),
        );
      const press = async (choice: Partial<StaffContactChoice>, who = theo) => {
        const whole = {
          company,
          version: null,
          predecessor: null,
          ...choice,
        } as StaffContactChoice;
        const read = await review(whole, who);
        const confirm = () =>
          scoped(identityPool, staff, (c) =>
            identity.confirm(
              c,
              who,
              whole,
              read.deadline,
              read.reviewed,
              read.requestId,
            ),
          );
        return { terms: read.terms, confirm, done: await confirm() };
      };
      const refused = async (
        choice: Partial<StaffContactChoice>,
        what: string,
      ) =>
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
      const hire = async (name: string, customer = f.morgan) =>
        (
          await world.create(
            'custom_hire',
            { name, price: '270' },
            { customer },
          )
        ).recordId;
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
      const companyName = async () =>
        (await world.read('legal_entity', company)).values[
          `${N}field.legal_entity_name`
        ];
      const access = (of: string, record: string) =>
        as((view) =>
          f.app.runtime.documents!.contactAccess!(view, papers.at(of, record)),
        );
      const HIRES = ['custom_hire'];
      const BENCH = [f.local];
      const bench = { templateId: `${N}template.custom_bench_sheet` };

      await t.test(
        'the desk makes the contract of 270.00 and sends it, the customer signs',
        async () => {
          const record = await hire('L-1');
          await hold(HIRES, TICKS);
          // Only a customer whose passkey the owner registered; not the desk.
          const paper = await papers.make(papers.at('hire', record), contract);
          const asked = {
            action: 'request-signature',
            record,
            version: paper.versionId,
            definition: signing.definitionId,
          } as const;
          await refused(asked, 'sent before the customer had a passkey');
          for (const action of ['enroll-start', 'recover'] as const)
            await refused(
              { action, record, definition: signing.definitionId },
              `the desk may ${action}`,
            );
          await enroll(record, signing.definitionId);
          await refused(
            { action: 'recover', record, definition: signing.definitionId },
            'the desk replaces a passkey',
          );
          // The page offers what it may do, and nothing else.
          const { commands } = await access('hire', record);
          assert.deepEqual(
            commands.map(({ label, canEnroll, versions }) => [
              label,
              canEnroll,
              versions.map(({ id }) => id),
            ]),
            [['Sign the contract', false, [paper.versionId]]],
          );
          const { terms, confirm, done } = await press(asked);
          assert.equal(terms.recipientLabel, 'Morgan Ellison');
          assert.equal(terms.file, paper.fileName);
          // A second yes on the same page sends nothing more.
          await assert.rejects(confirm(), /open Request signature again/u);
          assert.equal((await grants(record)).length, 1);
          const invitation = claimsOf(done);
          const handle = await f.redeem(invitation, await f.account(f.morgan));
          assert.ok(handle, 'the customer could not open it');
          const read = await f.read(handle);
          assert.match(documentPdfText(read.rows[0]!.bytes), /270\.00/u);
          // The price changed since: nobody signs what no longer stands.
          const priced = async (price: string) => {
            const { revision } = await world.read('custom_hire', record);
            const done = await world.invoke('custom_hire_update', {
              recordId: record,
              expectedRevision: revision,
              patch: { [field('price')]: price },
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          await priced('300');
          assert.equal(
            await signed(handle, invitation.claims.grant, 'Morgan Ellison'),
            null,
            'the old price was signed',
          );
          await priced('270');
          const again = await papers.make(papers.at('hire', record), contract);
          const last = claimsOf(
            (await press({ ...asked, version: again.versionId })).done,
          );
          const second = await f.redeem(last, await f.account(f.morgan));
          await f.read(second!);
          const receipt = await signed(
            second!,
            last.claims.grant,
            'Morgan Ellison',
          );
          assert.ok(receipt, 'the customer could not sign');
          // It names the parties, though the desk reads no company.
          assert.deepEqual(
            [
              (receipt.company as { legalName: string }).legalName,
              (receipt.signer as { displayName: string }).displayName,
            ],
            [await companyName(), 'Morgan Ellison'],
          );
          const { events } = await access('hire', record);
          const issued = events.find(({ event }) => event === 'issue');
          assert.deepEqual(
            [issued?.actorLabel, issued?.recipient, issued?.paper],
            ['Theo Desk', 'Morgan Ellison', again.fileName],
          );
        },
      );
      await t.test('no link that asks for a yes or no', async () => {
        const record = await hire('L-2');
        await hold(HIRES, TICKS);
        const paper = await papers.make(papers.at('hire', record), contract);
        await refused(
          {
            action: 'issue',
            record,
            version: paper.versionId,
            definition: deciding.definitionId,
          },
          'the desk asked for an answer',
        );
        // One the owner sent is not the desk's to withdraw.
        const asked = await papers.make(
          papers.at('hire', record),
          contract,
          'manager',
        );
        await press(
          {
            action: 'issue',
            record,
            version: asked.versionId,
            definition: deciding.definitionId,
          },
          ownerSession,
        );
        const [sent] = await grants(record);
        await refused(
          {
            action: 'revoke',
            record,
            predecessor: sent!.id,
            definition: deciding.definitionId,
          },
          'the desk withdrew an answer link',
        );
      });
      await t.test(
        'a link to read: sent, replaced and withdrawn, only of a paper it opens',
        async () => {
          const record = f.job.recordId;
          await hold(BENCH, TICKS);
          const link = { record, definition: f.link.definitionId };
          const { versionId } = await papers.make(
            papers.at('bench_card', record),
            bench,
          );
          const before = (await grants(record)).length;
          const first = await press({
            ...link,
            action: 'issue',
            version: versionId,
          });
          const one = claimsOf(first.done);
          assert.equal(
            (await first.confirm()).contactInvitation,
            first.done.contactInvitation,
            'a double press made a second link',
          );
          assert.equal((await grants(record)).length, before + 1);
          const handle = await f.redeem(one, await f.account(f.morgan));
          assert.equal((await f.read(handle!)).rows.length, 1);
          const second = await press({
            ...link,
            action: 'reissue',
            version: versionId,
            predecessor: one.claims.grant,
          });
          assert.equal((await f.read(handle!)).rows.length, 0);
          const two = claimsOf(second.done);
          // Without the tick for papers nothing can be opened, sent or withdrawn.
          await hold(BENCH, ['customers']);
          const withdraw = {
            ...link,
            action: 'revoke',
            predecessor: two.claims.grant,
          } as const;
          await refused(withdraw, 'withdrawn without the tick');
          await refused(
            { ...link, action: 'issue', version: versionId },
            'sent without the tick',
          );
          await hold(BENCH, ['customers', 'makePapers']);
          await refused(
            { ...link, action: 'issue', version: versionId },
            'the tick for papers sends them',
          );
          await hold(BENCH, TICKS);
          assert.deepEqual((await press(withdraw)).done, { revoked: true });
        },
      );
      await t.test(
        'a customer whose name it may not see is told so and not sent to',
        async () => {
          await hold(BENCH, ['makePapers', 'sendPapers']);
          const record = f.job.recordId;
          const { versionId } = await papers.make(
            papers.at('bench_card', record),
            bench,
          );
          await refused(
            {
              action: 'issue',
              record,
              version: versionId,
              definition: f.link.definitionId,
            },
            'sent to somebody whose name is not shown',
          );
        },
      );
      await t.test(
        'taken off: the open link stops, and no other goes',
        async () => {
          const record = f.job.recordId;
          const role = await hold(BENCH, TICKS);
          const { versionId } = await papers.make(
            papers.at('bench_card', record),
            bench,
          );
          const issue = {
            action: 'issue',
            record,
            version: versionId,
            definition: f.link.definitionId,
          } as const;
          const sent = claimsOf((await press(issue)).done);
          const handle = await f.redeem(sent, await f.account(f.morgan));
          assert.equal((await f.read(handle!)).rows.length, 1);
          await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE role_id=$1 AND permission_id LIKE '%:permission.document_send_%'`,
            [role],
          );
          assert.equal(
            (await f.read(handle!)).rows.length,
            0,
            'the link stayed open',
          );
          await refused(issue, 'sent after the tick was off');
          assert.deepEqual(
            await as((view) =>
              f.app.runtime.documents!.contactAccess!(
                view,
                papers.at('bench_card', record),
              ),
            ).then(
              ({ commands }) => commands,
              () => [],
            ),
            [],
          );
        },
      );
      await t.test('two companies: nothing of the other', async () => {
        await hold(BENCH, TICKS, { at: randomUUID() });
        const record = f.job.recordId;
        await refused(
          {
            action: 'issue',
            record,
            version: f.publication.versionId,
            definition: f.link.definitionId,
          },
          'a role of another company sent it',
        );
      });
      await t.test(
        'own records only: a role withdraws and sends its own',
        async () => {
          // Its recipient link names the person who signs in.
          const { recordId: ownCard } = await world.create(
            f.local,
            { name: 'Own bench card' },
            { recipient: await papers.party('Sam Own', true) },
          );
          await enroll(ownCard, f.link.definitionId);
          await enroll(f.other.recordId, f.link.definitionId);
          const theirs = await papers.make(
            papers.at('bench_card', f.other.recordId),
            bench,
            'manager',
          );
          await hold(BENCH, TICKS, { key: 'mechanic-driver' });
          const mine = await papers.make(
            papers.at('bench_card', ownCard),
            bench,
          );
          const issue = {
            action: 'issue',
            definition: f.link.definitionId,
          } as const;
          assert.ok(
            (
              await press({
                ...issue,
                record: ownCard,
                version: mine.versionId,
              })
            ).done.contactInvitation,
          );
          await refused(
            { ...issue, record: f.other.recordId, version: theirs.versionId },
            'another’s record was sent',
          );
          await hold(BENCH, TICKS, { key: 'desk' });
          assert.ok(
            (
              await press({
                ...issue,
                record: f.other.recordId,
                version: theirs.versionId,
              })
            ).done.contactInvitation,
          );
        },
      );

      /** The customer reads and signs; the verifier's answer is supplied. */
      async function signed(handle: string, grant: string, typed: string) {
        const scope = [
          tenantId,
          environmentId,
          digest(handle),
          f.realm.generation,
          grant,
        ];
        const one = async <T>(sql: string, values: unknown[]) =>
          (await reader.query<{ x: T }>(sql, values)).rows[0]!.x;
        const ctx = await one<Record<string, unknown>>(
          'SELECT platform.contact_signature_context($1,$2,$3,$4,$5) AS x',
          scope,
        );
        const intent = intentText({
          grantId: grant,
          obligationId: String(ctx.obligationId),
          pointerRevision: Number(ctx.pointerRevision),
          position: Number(ctx.position),
          versionId: String(ctx.versionId),
          pdfSha256: String(ctx.pdfSha256),
          consentDigest: String(ctx.consentDigest),
          outcome: 'sign',
          captureDigest: sha256Hex(Buffer.from(typed, 'utf8')),
          nonce: b64u(randomBytes(32)),
        });
        const challenge = await one<Buffer>(
          'SELECT platform.contact_signature_open($1,$2,$3,$4,$5,$6,$7,$8) AS x',
          [...scope, 'sign', typed, Buffer.from(intent, 'utf8')],
        );
        assert.ok(challenge, 'nothing to sign');
        const auth = await scoped(identityPool, staff, async (c) => {
          const browser = digest(randomBytes(16).toString('hex'));
          const { rows } = await c.query<{ authentication_id: string }>(
            'SELECT * FROM platform.contact_sign_ceremony_begin($1,$2,$3,$4,$5)',
            [tenantId, environmentId, digest(handle), browser, challenge],
          );
          const id = rows[0]!.authentication_id;
          await c.query(
            'SELECT * FROM platform.contact_sign_ceremony_answer($1,$2,$3,$4,$5,$6,$7)',
            [
              tenantId,
              environmentId,
              id,
              browser,
              randomBytes(37),
              Buffer.from(
                JSON.stringify({
                  type: 'webauthn.get',
                  challenge: b64u(challenge),
                  origin: f.realm.origin,
                }),
              ),
              randomBytes(64),
            ],
          );
          await c.query(
            'SELECT platform.contact_ceremony_verified($1,$2,$3,1)',
            [tenantId, environmentId, id],
          );
          return id;
        });
        const draft = await one<Record<string, unknown>>(
          'SELECT platform.contact_signature_draft($1,$2,$3,$4,$5,$6,$7,$8) AS x',
          [...scope, challenge, auth, typed],
        );
        const receipt = Buffer.from(
          canonicalize({
            ...draft,
            receiptId: randomUUID(),
            occurredAt: await one<string>(
              'SELECT platform.signature_proposed_time() AS x',
              [],
            ),
          }),
          'utf8',
        );
        const { rows } = await reader.query(
          'SELECT * FROM platform.contact_sign($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [...scope, randomUUID(), challenge, receipt, auth],
        );
        return rows.length === 1 ? draft : null;
      }
    }),
);
