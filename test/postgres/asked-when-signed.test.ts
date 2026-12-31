// postgres-suite: postgres-1080 (estimate 100 s)
/**
 * OUTSIDE-1-A1 on PostgreSQL: a paper is signed before the action only above an
 * amount. A made-up type with a printed paper; no code names it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { compares, money, own } from '../helpers/asked-when-design.js';
import { withCustomerLink } from '../helpers/customer-link-fixture.js';
import { signedDesign } from '../helpers/signed-design.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const LOCAL = 'custom_wobble';

test('signed only above 1,000', { timeout: 900_000 }, async (t) => {
  await withCustomerLink('asked-signed', async (f) => {
    await f.enroll();
    const { tenantId, environmentId } = f.staff;
    const design = signedDesign(LOCAL, 'Wobble', false);
    const [guard, ...before] = [...design.patches].reverse();
    await f.live({ kind: 'changeSet', patches: before.reverse() });
    await f.live({
      kind: 'addField',
      entity: id(`entity.${LOCAL}`),
      field: {
        label: 'Fee',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    });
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
    await f.live({
      ...guard,
      askedWhen: compares(own(`${LOCAL}_fee`), 'greaterThan', money('1000')),
    });
    await f.live(link);
    for (const [permission, resource] of [
      ...design.printed.map((field) => [
        field.replace(':field.', ':permission.customer_disclose_'),
        field,
      ]),
      ...['view', 'download', 'void-signature'].map((name) => [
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
    const offered = async (name: string, fee: string | null) => {
      const { recordId } = await f.world.create(
        LOCAL,
        { name, fee },
        { customer: f.morgan },
      );
      assert.equal(await move(recordId, 'offer'), 'succeeded');
      return recordId;
    };
    const move = async (recordId: string, action: string) =>
      f.world
        .invoke(`${LOCAL}_action_${action}`, {
          recordId,
          expectedRevision: (await f.world.read(LOCAL, recordId)).revision,
        })
        .then(
          (done) => String(done.outcome),
          (error: unknown) => (error as Error).message,
        );
    const WAITS = /Accept waits for the customer's signature/u;

    await t.test('at 1,000 it is not asked', async () => {
      assert.equal(
        await move(await offered('Small', '1000'), 'accept'),
        'succeeded',
      );
    });
    await t.test('above it, or without an amount, it is', async () => {
      assert.match(
        await move(await offered('Open', null), 'accept'),
        WAITS,
        'OUTSIDE-1-A1 signed unknown',
      );
      const large = await offered('Large', '1000.01');
      assert.match(await move(large, 'accept'), WAITS, 'OUTSIDE-1-A1 signed');
      const { versionId } = await f.publish(large, LOCAL, design.templateId);
      const invite = await request(link.definitionId, large, versionId);
      assert.match(await move(large, 'accept'), WAITS, 'only asked for');
      await sign(invite);
      assert.equal(await move(large, 'accept'), 'succeeded');
    });
  });
});
