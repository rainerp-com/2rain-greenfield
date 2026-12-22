// postgres-suite: postgres-219 (estimate 170 s)
/**
 * BATCH-254: one action that waits for the customer's signature
 * (SIGNED-MOVE-1) and for an approval (APPROVAL-FORM-2). Both must hold. The
 * approval covers the record's documents as they are, so the order is: sign
 * first, then ask. The record type is a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { signedDesign } from '../helpers/signed-design.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const LOCAL = 'custom_order_form';
const ACCEPT = id(`operation.${LOCAL}_action_accept`);

test(
  'an action with a signature and an approval needs both: sign first, then ask',
  { timeout: 1_200_000 },
  async (t) => {
    await withCustomerLink('signed-move-approval', async (f) => {
      await f.enroll();
      const design = signedDesign(LOCAL, 'Order Form', false);
      await f.live({ kind: 'changeSet', patches: design.patches });
      const link = draftCustomerLink(
        (await f.customize.service.targets()).customerLinkTargets ?? [],
        {
          kind: 'declareCustomerLink',
          revisionId: design.revisionId,
          label: 'Send for signature',
          contactRelationId: design.customer,
          maximumLifetimeHours: 2,
          signatureFieldId: design.slot,
        },
      );
      await f.live({ kind: 'changeSet', patches: [link] });
      await f.live({
        kind: 'requireApproval',
        entity: id('entity.' + LOCAL),
        action: 'Accept',
        requesterMayDecide: true,
      });
      const { tenantId, environmentId } = f.staff;
      for (const [permission, resource] of [
        ...design.printed.map((field) => [
          field.replace(':field.', ':permission.customer_disclose_'),
          field,
        ]),
        ...['view', 'download'].map((name) => [
          'northstar.documents:permission.' + name,
          'northstar.documents:resource.attachments',
        ]),
      ])
        await f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );

      const { request, sign } = signerOf(f);
      const revisionOf = async (record: string) =>
        (await f.world.read(LOCAL, record)).revision;
      const move = async (record: string, action: string) => {
        try {
          return (
            await f.world.invoke(`${LOCAL}_action_${action}`, {
              recordId: record,
              expectedRevision: await revisionOf(record),
            })
          ).outcome;
        } catch (error) {
          return String((error as { code?: string }).code);
        }
      };
      const offered = async (name: string) => {
        const { recordId } = await f.world.create(
          LOCAL,
          { name },
          { customer: f.morgan },
        );
        assert.equal(await move(recordId, 'offer'), 'succeeded');
        return recordId;
      };
      const printAndSign = async (record: string) =>
        sign(
          await request(
            link.definitionId,
            record,
            (await f.publish(record, LOCAL, design.templateId)).versionId,
          ),
        );
      const approvals = f.app.runtime.recordApprovals;
      const askAndApprove = async (record: string) => {
        const expectedRevision = await revisionOf(record);
        await f.app.runtime.entry.run({}, async (view) => {
          const asked = await approvals.submit(
            view,
            ACCEPT,
            { recordId: record, expectedRevision },
            company,
          );
          assert.equal(
            await approvals.decide(view, asked, 'APPROVED', 'Checked'),
            'decided',
          );
        });
      };
      const UNSIGNED = 'MODULE_TRANSITION_GUARD_REFUSED';
      const UNAPPROVED = 'MODULE_MOVE_APPROVAL_REQUIRED';

      await t.test('signed, then approved: the action goes', async () => {
        const record = await offered('Signed then approved');
        await printAndSign(record);
        assert.equal(
          await move(record, 'accept'),
          UNAPPROVED,
          'a signature stood in for the approval',
        );
        await askAndApprove(record);
        assert.equal(await move(record, 'accept'), 'succeeded');
      });

      await t.test('approved but not signed: refused', async () => {
        const record = await offered('Approved only');
        await askAndApprove(record);
        assert.equal(
          await move(record, 'accept'),
          UNSIGNED,
          'an approval stood in for the signature',
        );
      });

      await t.test(
        'approved, then signed: the approval is asked for again',
        async () => {
          const record = await offered('Approved then signed');
          await askAndApprove(record);
          await printAndSign(record);
          assert.equal(
            await move(record, 'accept'),
            UNAPPROVED,
            'an approval given before the signed document was used',
          );
          await askAndApprove(record);
          assert.equal(await move(record, 'accept'), 'succeeded');
        },
      );
    });
  },
);
