/** READ-CHANGE-ACT on PostgreSQL: an action waits for a signature and has to have
 * a link. The customer signs, the person presses, and what they read. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { withCustomerLink } from '../../test/helpers/customer-link-fixture.js';
import { signedDesign } from '../../test/helpers/signed-design.js';
import { signerOf } from '../../test/helpers/signed-record.js';

const id = (s: string) => `northstar.app:${s}`;
const T = 'custom_moor_form', SITE = id(`relation.${T}_plot`), ENTITY = id(`entity.${T}`);
test('signed, and then asked for a link', { timeout: 900_000 }, () => withCustomerLink('read-act-signed', async (f) => {
  await f.enroll();
  const { tenantId, environmentId } = f.staff;
  const d = signedDesign(T, 'Moor Form', false);
  await f.live({ kind: 'changeSet', patches: d.patches });
  const link = draftCustomerLink((await f.customize.service.targets()).customerLinkTargets ?? [], { kind: 'declareCustomerLink', revisionId: d.revisionId, label: 'Send for signature', contactRelationId: d.customer, maximumLifetimeHours: 2, signatureFieldId: d.slot });
  await f.live({ kind: 'changeSet', patches: [link] });
  await f.live({ kind: 'changeSet', patches: [
    { kind: 'addRecordType', label: 'Plot', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }] },
    { kind: 'addLink', entity: ENTITY, label: 'Plot', target: id('entity.custom_plot'), required: false }] });
  await f.live({ kind: 'declareLinkLater', entity: ENTITY, links: [SITE], change: 'yes' });
  // A field is refused here in words; a link goes live.
  const field = await f.customize.service.draft({ kind: 'extendLifecycle', entity: ENTITY, states: [], transitions: [], asking: [{ action: 'Accept', asks: [id(`field.${T}_name`)] }] } as never, 'visualBuilder');
  console.log('# a field:', JSON.stringify(field).slice(0, 300));
  await f.live({ kind: 'extendLifecycle', entity: ENTITY, states: [], transitions: [], asking: [{ action: 'Accept', asks: [SITE], mustFill: [SITE] }] });
  for (const [p, r] of [...d.printed.map((one: string) => [one.replace(':field.', ':permission.customer_disclose_'), one]), ...['view', 'download', 'void-signature'].map((n) => [`northstar.documents:permission.${n}`, 'northstar.documents:resource.attachments'])])
    await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, p, r]);
  const { request, sign, voidSignature } = signerOf(f);
  const plot = (await f.world.create('custom_plot', { name: 'North' })).recordId;
  const record = (await f.world.create(T, { name: 'One' }, { customer: f.morgan })).recordId;
  const rev = async () => (await f.world.read(T, record)).revision;
  const press = async (action: string, args?: object) => f.world.invoke(`${T}_action_${action}`, { recordId: record, expectedRevision: await rev(), ...(args && { arguments: args }) } as never).then((r) => String(r.outcome), (e: Error) => { const out: string[] = []; for (let x: Error | undefined = e; x; x = x.cause as Error | undefined) out.push(x.message); return out.join(' < '); });
  const signed = async () => sign(await request(link.definitionId, record, (await f.publish(record, T, d.templateId)).versionId));
  assert.equal(await press('offer'), 'succeeded');
  for (const round of [1, 2]) {
    const outcome = await signed();
    console.log(`# round ${String(round)}, signed, pressed without:`, await press('accept'));
    const before = await rev();
    const got = await press('accept', { [SITE]: plot });
    console.log(`# round ${String(round)}, signed, pressed with the link:`, got, '| revision', before, '->', await rev());
    if (got === 'succeeded') break;
    await voidSignature(link.definitionId, record, outcome);
  }
}));
