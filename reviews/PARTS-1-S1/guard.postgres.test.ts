/**
 * READ-PARTS-1-S1 on PostgreSQL, made-up types: a stand may be sold only after it was
 * inspected. "Inspections" is put away. What does a person get done that was refused?
 * And an old request sent again, by the same key.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../../test/helpers/application-before-stock-count-workflow.js';
import { withHistoryWorld } from '../../test/helpers/change-history-world.js';
import { rentalApplication } from '../../test/helpers/line-totals-fixture.js';
import { box, N, STAND, without } from '../../test/helpers/parts-away-world.js';
import { guardedDesign, INSPECTED_PART } from './guard-world.js';
const TYPE = 'custom_kite_stand';
test('a stand that was not inspected is not sold, whatever part is away', { timeout: 500_000 }, async (t) => {
  const design = guardedDesign();
  const bindings = customPermissionBindings(design);
  const first = rentalApplication(design as never, bindings);
  const second = nextPlatformRelease(first, without(design, INSPECTED_PART) as never, bindings);
  await withHistoryWorld(async (w) => {
    const { app, pool, scope, invoke } = w.f;
    const values = (name: string) => ({ name, dry: true, ground: `${N}option.${TYPE}_ground_sand` });
    const sell = async (at: { recordId: string; revision: unknown }) => {
      try {
        const r = (await invoke(`${TYPE}_action_sell`, { recordId: at.recordId, expectedRevision: at.revision }, randomUUID(), 'manager')) as unknown as Record<string, unknown>;
        return JSON.stringify({ outcome: r.outcome, readBack: r.readBack, error: r.error ?? r.refusal }).slice(0, 400);
      } catch (error) { return `refused: ${String(error).slice(0, 300)}`; }
    };
    const one = await w.add(TYPE, { ...values('Alpha'), inspected: false }, {}, 'manager');
    const two = await w.add(TYPE, { ...values('Bravo'), inspected: false }, {}, 'manager');
    const key = randomUUID();
    const old = { recordId: randomUUID(), legalEntityId: scope, values: { [`${N}field.${TYPE}_name`]: 'Old', [`${N}field.${TYPE}_dry`]: true, [`${N}field.${TYPE}_ground`]: `${N}option.${TYPE}_ground_sand`, [box('inspected')]: true }, relations: {} };
    assert.equal((await invoke(`${TYPE}_create`, old, key, 'manager')).outcome, 'succeeded');
    const there = await sell(one);
    console.log('there:', there);
    const { user, host, port, database } = pool.options;
    for (let time = 0; time < 2; time += 1)
      await (await openComposedApplicationRuntime({ compiledApplication: second as never, databaseUrl: `postgresql://${user!}@${host!}:${String(port)}/${database!}`, tenantSlug: 'order-entry' })).close();
    const again = await invoke(`${TYPE}_create`, old, key, 'manager').then((r) => r.outcome, (e) => `refused: ${String(e).slice(0, 200)}`);
    console.log('the old request again:', again);
    const many = await pool.query(`SELECT count(*)::int n FROM platform.trust_business_change_documents WHERE record_id=$1`, [old.recordId]).then((r) => r.rows[0], String);
    console.log('changes of it', JSON.stringify(many));
    const away = await sell(two);
    console.log('away:', away);
    await t.test('there it is refused', () => assert.ok(!/"outcome":"succeeded"/u.test(there), there));
    await t.test('away it is refused too, or the part could not go', () => assert.ok(!/"outcome":"succeeded"/u.test(away), 'a stand nobody inspected was sold: ' + away));
  }, first);
});
