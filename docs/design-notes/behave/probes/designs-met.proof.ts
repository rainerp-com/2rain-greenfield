/** PROOF-READ: what the application does where the check says "holds". Prints; asserts nothing but that the check called each good. */
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { checkConfig } from '../../../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../../../../test/agent/agent-world.js';
import { hireRelease } from '../../../../test/helpers/company-rule-fixture.js';
import { presses } from '../../../../test/helpers/config-cure-press.js';
import { entity, field, id, operation, permission, relation } from '../../../../test/helpers/config-made-up.js';
import { ConfigDriver, withConfigWorld, type Run } from '../../../../test/helpers/config-world.js';
import { MET } from './designs.js';

test('where the check says holds', { timeout: 400_000 }, async () => {
  const design = MET();
  const report = checkConfig(design);
  const say = (what: string, types: string[], said: unknown) =>
    console.log(`MET ${what}\n    check: ${types.map((t) => `${t}=${report.types.get(entity(t))}`).join(' ')}\n    application: ${String(typeof said === 'string' ? said : JSON.stringify(said)).slice(0, 330)}${String(said).length > 330 ? ` … ${String(said).slice(-420)}` : ''}`);
  await withConfigWorld('proof-read-met', design, hireRelease(design), async (at) => {
    const driver = new ConfigDriver(at, design, report);
    const { make, press } = presses(at, driver);
    const attempt = async (name: string, work: () => Promise<void>) => {
      try { await work(); } catch (e) { console.log(`MET ${name}: PROBE FAILED ${(e as Error).message.slice(0, 500)}`); }
    };
    const keeper = 'somebody with the role “Keeper”';
    await attempt('button', async () => { const s = await make('sighting', { count: '3' });
      say('button-into-a-check: “Write a report”', ['sighting', 'report'], `${s.said} / ${await press('sighting', 'sighting_report_generate', s.recordId)}`); });
    await attempt('trial', async () => { const s = await make('trial', { score: '3' });
      const done = await press('trial', 'trial_action_finish', s.recordId);
      const file = await press('trial', 'trial_action_file', s.recordId);
      const { revision } = await at.world.read('custom_trial', s.recordId);
      const edit = await driver.invoke(driver.owner(), operation('trial_update'), { recordId: s.recordId, expectedRevision: revision, patch: { [field('trial_score')]: '20' } }, false);
      say('number-that-sticks: Finish / File / Edit', ['trial'], `${s.said} / ${done} / ${file.slice(0, 120)} / ${edit.slice(0, 160)}`); });
    await attempt('step', async () => { const b = await make('boat'); const s = await make('trip', {}, { boat: b.recordId });
      say('step-needs-a-yes: “Leave”', ['boat', 'trip'], `${s.said} / ${await press('trip', 'trip_action_leave', s.recordId, { reviewed: true })}`); });
    await attempt('order', async () => { const b = await make('buyer'); const s = await make('order', { count: '3' }, { buyer: b.recordId });
      say('must-on-the-linked-record: “Send”', ['buyer', 'order'], `${s.said} / ${await press('order', 'order_action_send', s.recordId)}`); });
    await attempt('quote', async () => { const s = await make('quote', { for: id('option.custom_quote_for_customer') });
      say('when-then-no-star: “Send”', ['quote'], `${s.said} / ${await press('quote', 'quote_action_send', s.recordId)}`); });
    await attempt('job', async () => { const s = await make('job');
      say('photo-no-box-says-so: “Close”', ['job'], `${s.said} / ${await press('job', 'job_action_close', s.recordId)}`); });
    await attempt('parcel', async () => { const [a, b] = [await make('parcel'), await make('parcel')];
      for (const one of [a, b]) await press('parcel', 'parcel_action_hand_in', one.recordId);
      const { revision } = await at.world.read('custom_parcel', b.recordId);
      const edit = await driver.invoke(driver.owner(), operation('parcel_update'), { recordId: b.recordId, expectedRevision: revision, patch: { [field('parcel_name')]: 'Other' } }, false);
      say('no-other-in-a-locked-stage: “Give” / Edit', ['parcel'], `${(await press('parcel', 'parcel_action_give', b.recordId)).slice(0, 150)} / ${edit.slice(0, 160)}`); });
    await attempt('load', async () => { const [a, b] = [await make('ship'), await make('ship')]; const t = await make('sailing', {}, { ship: a.recordId });
      const l = await make('load', {}, { sailing: t.recordId, ship: b.recordId });
      const change = await driver.setLink(driver.owner(), entity('load'), relation('load_ship'), l.recordId, a.recordId).catch((e: Error) => e.message);
      say('links-that-never-agree-again: “Send” / change the link', ['load'], `${l.said} / ${(await press('load', 'load_action_send', l.recordId)).slice(0, 150)} / ${change.slice(0, 150)}`); });
    await attempt('permit', async () => { const s = await make('permit');
      const { revision } = await at.world.read('custom_permit', s.recordId);
      const give = (who: string) => driver.invoke(at.people.get(`somebody with the role “${who}”`)!, operation('permit_action_give'), { recordId: s.recordId, expectedRevision: revision }, false);
      const said = `clerk: ${(await give('Clerk')).slice(0, 60)} / porter, who may read it (control): ${await give('Porter')}`;
      say(`acts-on-what-it-cannot-open: “Give” by the clerk; the check names ${report.can.find((c) => c.act.actId === operation('permit_action_give'))?.by.join(', ')}`, ['permit'], said); });
    const yes = async (local: string, does: string, asker: Run, decider: string, company: string | null) => {
      const recordId = randomUUID();
      const made = await driver.invoke(driver.owner(), operation(`${local}_create`), { recordId, ...(company ? { legalEntityId: company } : {}), values: { [field(`${local}_name`)]: 'A name' }, relations: {} }, false);
      const { revision } = await at.world.read(`custom_${local}`, recordId);
      const asked = await asker((view) => at.runtime.recordApprovals.submit(view, operation(does), { recordId, expectedRevision: revision }, COMPANY));
      const said = await at.people.get(decider)!((view) => at.runtime.recordApprovals.decide(view, asked, 'APPROVED', 'I looked at it')).then(String, (e: Error) => `refused: ${e.message}`);
      return `${made} / asked / ${said}`;
    };
    await attempt('buoy', async () => say('approval-on-a-shared-record: the keeper decides', ['buoy'], await yes('buoy', 'buoy_action_take', driver.owner(), keeper, null)));
    await attempt('oil 1', async () => say('control: the keeper decides in the own company', ['oil_order'], await yes('oil_order', 'oil_order_action_send', driver.owner(), keeper, COMPANY)));
    await attempt('oil 2', async () => {
      const other = '20000000-0000-4000-8000-000000000001';
      const made = await at.world.invoke('legal_entity_create', { recordId: other, relations: {}, values: {
        [id('field.legal_entity_name')]: 'Harbour', [id('field.legal_entity_code')]: 'HARBOUR', [id('field.legal_entity_is_default')]: false, [id('field.legal_entity_status')]: id('option.legal_entity_status_active') } });
      const { rows } = await at.pool.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema='platform' AND table_name='current_policy_memberships'");
      console.log('    columns', rows.map((r) => r.column_name).join(' '), JSON.stringify(made).slice(0, 80));
      const role = await at.pool.query("SELECT m.* FROM platform.current_policy_memberships m JOIN platform.staff_accounts s ON s.principal_id=m.principal_id WHERE s.display_name LIKE 'Keeper%'");
      console.log('    keeper', JSON.stringify(role.rows).slice(0, 700));
      const moved = await at.pool.query("UPDATE platform.current_policy_memberships m SET legal_entity_id=$1 FROM platform.staff_accounts s WHERE s.principal_id=m.principal_id AND s.display_name LIKE 'Keeper%'", [other]);
      say(`approver-in-other-company (${String(moved.rowCount)} memberships put in the other company by SQL)`, ['oil_order'], await yes('oil_order', 'oil_order_action_send', driver.owner(), keeper, COMPANY));
    });
    void permission;
  });
});
