/**
 * READ-PARTS-2-PRESS. A customer answers an estimate by a link: the record is moved by
 * the ordinary operation of its type (`platform.contact_decide`). The list says "no act
 * of the catalogue is done this way", but a part names just such an operation, and the
 * register lets it have a width. Run from the root of the repository:
 *   PATH=/tmp/fakebin:$PATH node --import tsx --test reviews/PARTS-2-PRESS/customer-answer.test.ts
 * CURE=1 puts the smallest cure into the database first; then it is green.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { op } from '../../test/helpers/booking-edges-world.js';
import {
  company,
  withCustomerLink,
} from '../../test/helpers/customer-link-fixture.js';
import { lendingPart } from '../../test/helpers/part-press-world.js';

const NS = 'northstar.app';
const JOB = 'custom_kite_hires';
const entity = `${NS}:entity.${JOB}`;
const ACCEPT = op(`${JOB}_action_accept`);

test(
  'a customer’s yes begins nothing of a part that the company has not got, or that is ending',
  { timeout: 900_000 },
  () =>
    withCustomerLink('kite-answer', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const name = `${NS}:field.${JOB}_name`;
      const sheet = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: `${NS}:template.custom_kite_offer`,
        revisionId: `${NS}:revision.custom_kite_offer_1`,
        previousRevisionId: null,
        entityId: entity,
        label: 'Offer',
        documentKind: 'quote',
        headerQueryId: `${NS}:query.${JOB}_get`,
        identityFieldId: name,
        currencyFieldId: null,
        format: {
          locale: 'en-CA',
          timeZone: 'America/Edmonton',
          currency: 'CAD',
          dateStyle: 'medium',
          numberGrouping: true,
          pageSize: 'LETTER',
        },
        layout: [
          { kind: 'heading', text: 'Offer' },
          { kind: 'field', label: 'Hire', fieldId: name },
        ],
        pageNumbers: true,
      };
      const link = {
        kind: 'declareCustomerLink',
        schemaVersion: 'northstar.customer-link/v1',
        label: 'Answer offer',
        definitionId: `${NS}:link.${JOB}_answer`,
        entityId: entity,
        contactRelationId: `${NS}:relation.${JOB}_approver`,
        maximumLifetimeHours: 2,
        purpose: {
          kind: 'decide',
          templateId: sheet.templateId,
          revisionId: sheet.revisionId,
          disclosedFieldIds: [name],
          includeCompanyName: true,
          approveOperationId: ACCEPT,
          declineOperationId: op(`${JOB}_action_turn_down`),
        },
      };
      await f.live({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Kite hires',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          {
            kind: 'declareLifecycle',
            entity,
            initial: 'Offered',
            states: ['Offered', 'Lent', 'Turned down'].map((label) => ({
              label,
              role: 'inProgress',
            })),
            transitions: [
              { label: 'Accept', from: 'Offered', to: 'Lent' },
              { label: 'Turn down', from: 'Offered', to: 'Turned down' },
            ],
          },
          {
            kind: 'addLink',
            entity,
            target: `${NS}:entity.party`,
            label: 'Approver',
            recipientScope: 'tenantShared',
            required: false,
          },
          sheet,
          link,
        ],
      });
      await f.pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
       WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
        [
          tenantId,
          environmentId,
          f.principalId,
          name.replace(':field.', ':permission.customer_disclose_'),
          name,
        ],
      );
      if (process.env['CURE']) {
        const { rows } = await f.pool.query<{ d: string }>(
          "SELECT pg_get_functiondef('platform.contact_decide'::regproc) AS d",
        );
        // Behind the shared row, once the operation is known, and for the customer of
        // the link: this login sets no trusted customer, so the question would find none.
        const at = "  state_column:=(SELECT c->>'physicalName'";
        assert.equal(rows[0]!.d.split(at).length, 2);
        await f.pool.query(
          rows[0]!.d.replace(
            at,
            `  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true);
  IF EXISTS (SELECT FROM north_star_internal.part_press(ARRAY[operation],ARRAY[g.company_id],false) a WHERE a.state<>'there' AND NOT (a.state='ending' AND a.finishes)) THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
` + at,
          ),
        );
      }
      const parts = await lendingPart(
        f.pool,
        { tenantId, environmentId },
        {
          acts: [ACCEPT],
          finishes: [],
        },
      );
      const offered = async (called: string) =>
        (await f.world.create(JOB, { name: called }, { approver: f.morgan }))
          .recordId;
      /** The customer opens the offer and says yes on the phone. */
      const yes = async (id: string) => {
        const { versionId } = await f.publish(id, JOB, sheet.templateId);
        const issued = await f.staffAction(
          'issue',
          id,
          versionId,
          null,
          company,
          link.definitionId,
        );
        assert.ok(issued.contactInvitation);
        const token = new URLSearchParams(
          new URL(issued.contactInvitation).hash.slice(1),
        ).get('invite')!;
        const claims = f.identity.invitations.read(token, f.realm.origin);
        const handle = await f.redeem(
          { url: issued.contactInvitation, claims },
          await f.account(f.morgan),
        );
        assert.ok(handle);
        const { rows } = await f.pool.query<{ digest: string }>(
          'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
          [claims.grant],
        );
        const proof = digest(randomBytes(32).toString('base64url'));
        const other = digest(randomBytes(32).toString('base64url'));
        const session = [
          tenantId,
          environmentId,
          digest(handle),
          f.realm.generation,
          claims.grant,
        ];
        await f.reader.query(
          'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7)',
          [...session, proof, other],
        );
        const done = await f.reader.query(
          'SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [...session, randomUUID(), 'approve', rows[0]!.digest, proof],
        );
        return done.rows.length ? 'lent' : 'refused';
      };
      const staff = async (id: string) =>
        f.world
          .invoke(`${JOB}_action_accept`, {
            recordId: id,
            expectedRevision: 1,
          } as never)
          .then(
            (done) => JSON.stringify(done),
            (error: Error) => error.message,
          );

      const said: Record<string, string> = {};
      const first = await offered('Red kite');
      said['staff, never had it'] = await staff(first);
      said['customer, never had it'] = await yes(first);
      await parts.row(company, 'begun');
      said['customer, has it'] = await yes(await offered('Green kite'));
      await parts.row(company, 'ending');
      const late = await offered('Blue kite');
      said['staff, ending'] = await staff(late);
      said['customer, ending'] = await yes(late);
      console.log(JSON.stringify(said, null, 1).slice(0, 1500));
      assert.match(said['staff, ending'], /is ending/u);
      assert.equal(said['customer, has it'], 'lent');
      assert.deepEqual(
        [said['customer, never had it'], said['customer, ending']],
        ['refused', 'refused'],
      );
    }),
);
