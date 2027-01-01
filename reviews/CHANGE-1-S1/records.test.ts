// postgres-suite: postgres-0 (estimate 120 s)
/** READ-CHANGE-1-S1: what stays in the records, by the service: a value, its
 * history, a step back, a must over records that lack it, two at one moment,
 * and what the assistant may not bring. Made-up type. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { field, oneCompany, ZORBLE } from '../../test/helpers/taken-back-world.js';
const ok = /^[0-9a-f-]{36}$/u;
test('records through endings, a step back and two at once', { timeout: 900_000 }, () =>
  oneCompany('s1-records', async (a, admin) => {
    const last = async () => (await a.service.status()).activeChain.at(-1)!.patchId;
    const live = (of: string, more = {}) => ({ kind: 'declareLiveChange', of, ...more });
    await a.makeZorbles();
    const old = await a.add({ name: 'Old' });
    await a.ship(field('Shade'), 'a box'); const shade = await last();
    assert.equal(await a.edit(old, { shade: 'grey 7' }), 'saved');
    await a.ship(field('Later'), 'a later box');
    await a.ship(live(shade), 'the box ends'); 
    assert.ok(!JSON.stringify((await a.read(old)).values).includes('grey 7'));
    assert.equal(await a.edit(old, { name: 'Old 2', later: 'x' }), 'saved');
    assert.equal(await a.move(old, 'close'), 'saved');
    // One step back, and again the ending; then its ending.
    await a.takeBack(); assert.match(JSON.stringify((await a.read(old)).values), /grey 7/u);
    await a.ship(live(shade), 'the box ends again'); const e2 = await last();
    await a.ship(live(e2), 'the box is back');
    assert.match(JSON.stringify((await a.read(old)).values), /grey 7/u);
    const { rows } = await admin.query<{ n: string }>("SELECT count(*)::text AS n FROM platform.customization_patches"); console.log('# changes kept', rows[0]!.n);
    // A must over a record that lacks it, asked only of new ones; then it ends.
    const bare = await a.add({ name: 'Bare' });
    const set = (await a.service.status()).activeChain.find(({ kind }) => kind === 'changeSet')!.patchId;
    const must = { kind: 'addRecordType', label: 'Zorble', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Tint', type: 'choice', options: ['Blue', 'Red'], required: true }] };
    const asked = await a.draft(live(set, { member: 0, instead: must })); console.log('# asked', asked); assert.doesNotMatch(asked, ok);
    await a.ship(live(set, { member: 0, instead: must, old: 'whenEdited' }), 'a must'); const m = await last();
    console.log('# a bare one edited:', await a.edit(bare, { name: 'B' }), '| archived or moved:', await a.move(bare, 'close'), '| a new one:', await a.tryAdd({ name: 'N' }));
    await a.takeBack(); assert.equal(await a.edit(bare, { name: 'B' }), 'saved');
    void m;
    // Two at one moment: both drafted on one design, both pressed.
    const look = { kind: 'declareCompanyLook', accent: 'teal', ground: 'white', corners: 'soft', rows: 'comfortable', mode: 'device' };
    const [x, y] = [await a.draft(live(shade)), await a.draft(look)]; assert.match(x, ok); assert.match(y, ok);
    const both = await Promise.allSettled([x, y].map(async (id) => { await a.service.approve(id); const r = await a.service.activate(id); return r.status; }));
    console.log('# both pressed:', JSON.stringify(both.map((b) => (b.status === 'fulfilled' ? b.value : String((b.reason as Error).message).slice(0, 140)))));
    assert.equal(both.filter((b) => b.status === 'fulfilled' && b.value === 'activated').length, 1);
    // The assistant brings nothing of its own.
    for (const more of [{ difference: [{ at: ['staffRoles'], now: [] }] }, { leaves: [{ member: 0, change: { kind: 'saveStaffRole' } }] }]) {
      const d = await a.service.draft(live(shade, more) as never, 'conversationalAi'); assert.equal(d.status, 'refused'); console.log('# sent along:', 'message' in d && d.message);
    }
    const inside = await a.service.draft(live(shade, { instead: live(shade, { difference: [{ at: ['staffRoles'], now: [] }] }) }) as never, 'conversationalAi'); console.log('# an ending as the other form:', JSON.stringify(inside).slice(0, 200)); assert.notEqual(inside.status, 'drafted');
  }));
