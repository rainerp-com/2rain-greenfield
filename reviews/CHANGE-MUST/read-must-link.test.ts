/** READ-CHANGE-MUST: a link asked "when next edited" can be cured by whoever is asked. Copy to test/postgres/. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { entity, id, type Json } from '../helpers/record-follows-fixture.js';
import { oneCompany, ZORBLE } from '../helpers/taken-back-world.js';

const SHELF = id('relation', 'zorble_shelf');
test('an old record that is asked for its link', { timeout: 900_000 }, (t) =>
  oneCompany('read-link', async (a, admin) => {
    await a.makeZorbles();
    await a.ship(
      { kind: 'addRecordType', label: 'Shelf', companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }] }, 'shelves');
    const old = await a.add({ name: 'Old' });
    const shelf = await a.add({ name: 'Left' }, 'shelf');
    const text = (await a.service.draft({ kind: 'addLink', entity: ZORBLE, label: 'Shelf', target: entity('shelf'), required: true, olderRecords: 'whenEdited' } as never, 'visualBuilder'));
    console.log('# DRAFT', JSON.stringify(text).slice(0, 1500));
    assert.equal(text.status, 'drafted');
    if (text.status === 'drafted') await a.publish(text.patchId, 'the link');
    const { rows } = await admin.query<{ ops: string[] }>(
      `SELECT array_agg(o->>'operationId') AS ops FROM platform.active_release_pointers p
         JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
         JOIN platform.app_package_revisions v ON (v.tenant_id, v.revision_id) = (r.tenant_id, r.app_package_revision_id)
        CROSS JOIN LATERAL jsonb_array_elements(convert_from(v.desired_state,'UTF8')::jsonb->'operations') o
        WHERE o->>'operationId' LIKE '%custom_zorble%'`);
    console.log('# ACTIONS OF THE TYPE', JSON.stringify(rows[0]!.ops));
    console.log('# EDIT', await a.edit(old, { name: 'x' }));
    const revision = async () => (await a.read(old)).revision;
    console.log('# EDIT WITH relations', await a.invoke('custom_zorble_update', { recordId: old, expectedRevision: await revision(), patch: { [id('field', 'zorble_name')]: 'x' }, relations: { [SHELF]: shelf } } as never));
    console.log('# EDIT WITH link in patch', await a.invoke('custom_zorble_update', { recordId: old, expectedRevision: await revision(), patch: { [id('field', 'zorble_name')]: 'x', [SHELF]: shelf } } as never));
    await t.test('there is a way to choose it', () =>
      assert.ok(rows[0]!.ops.some((one) => one.includes('_set_')), 'the record is asked for a link that no action of it can set'));
    // With "may be changed later" beside it.
    const later = await a.draft({ kind: 'declareLinkLater', entity: ZORBLE, links: [SHELF], change: 'yes' });
    console.log('# LATER', later);
    if (/^[0-9a-f-]{36}$/u.test(later)) {
      await a.publish(later, 'later');
      const { runtime } = a.world; const op = `northstar.app:operation.custom_zorble_set_shelf`;
      const press = async (target: string | null) => { const input = { recordId: old, expectedRevision: await revision(), target } as never;
        return runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.operationGateway.invoke(view, { schemaVersion: 'northstar.semantic-operation-request/v1', operationId: op, input, idempotencyKey: randomUUID(), confirmationGrant: runtime.operationMediation.issueConfirmationGrant(view, op, input) }, runtime.operationMediation.issueInvocation(view, 'UI', COMPANY))).then((d) => JSON.stringify(d).slice(0, 200), (e: Error & { code?: string }) => `${e.code} ${e.message}`); };
      const set = await press(shelf);
      console.log('# SET', set);
      console.log('# EDIT AFTER', await a.edit(old, { name: 'y' }));
      console.log('# CLEAR', await press(null));
    }
  }));
