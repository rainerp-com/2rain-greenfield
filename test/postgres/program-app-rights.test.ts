// postgres-suite: postgres-928 (estimate 420 s)
/**
 * DOOR-1, slice 1c: the yes names what an app reads, and only that counts. One
 * step for each way in which an app could come to more without a new yes: a yes
 * from before there was a role, a role put in by hand, a wider version, turned
 * off and on again, another role. What is taken away holds at once. The fields:
 * `program-app-fields.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { appRole, withSignedApp } from '../helpers/signed-app-world.js';

test('an app reads what the last yes names, and nothing more', async (t) => {
  await withSignedApp([appRole(['zibbet'])], async (app) => {
    const {
      pool,
      tenant,
      environment,
      owner,
      principal,
      connection,
      goLive,
      reads,
      inTable,
      planted,
      everything,
      roles,
      choose,
      sign,
      turn,
    } = app;
    await t.test('a yes to “Nothing” stays a yes to nothing', async () => {
      assert.match(await sign(), /Nothing\. Lists that you choose/u);
      assert.deepEqual(await reads(), [404, 404]);
      await planted(everything, async () => {
        assert.deepEqual(await reads(), [404, 404], 'put in by hand');
        assert.equal(await inTable('custom_zibbet'), 0);
      });
    });

    await t.test('a role is chosen, signed, and then read', async () => {
      assert.equal(await choose(), 'needsPasskey');
      assert.deepEqual(await reads(), [404, 404], 'before the passkey');
      const said = await sign();
      assert.match(said, /"itMayRead":"Zibbet"/u);
      assert.deepEqual(await reads(), [200, 404]);
    });

    await t.test('a wider version gives nothing by itself', async () => {
      await goLive(appRole(['quillon', 'zibbet'], ['app', 'appShared']));
      assert.deepEqual(await reads(), [200, 404]);
      await turn('paused');
      assert.deepEqual(await reads(), [401, 401]);
      await turn('active');
      assert.deepEqual(await reads(), [200, 404], 'turned on again');
      assert.equal(await choose(), 'needsPasskey');
      await planted(everything, async () => {
        assert.deepEqual(await reads(), [200, 404], 'chosen, not signed');
        assert.equal(await inTable('custom_quillon'), 0);
      });
      const said = await sign();
      assert.match(
        said,
        /"itMayRead":"Quillon \(of all your companies\), Zibbet"/u,
      );
      assert.match(said, /"untilNowItReads":"Zibbet"/u);
      assert.doesNotMatch(said, /itReadsNoMore/u);
      assert.deepEqual(await reads(), [200, 200]);
    });

    await t.test('another role: more waits, fewer holds', async () => {
      await goLive(appRole(['zibbet'], ['app'], 'Small app', 'small-app'));
      await goLive(
        appRole(
          ['quillon'],
          ['app', 'appShared'],
          'Quillon app',
          'quillon-app',
        ),
      );
      assert.deepEqual(await reads(), [200, 200]);
      assert.equal(await choose('Small app'), 'holds');
      assert.deepEqual(await reads(), [200, 404]);
      // Signed once, but not in the last word of the owner.
      assert.equal(await choose('Quillon app'), 'needsPasskey');
      assert.deepEqual(await reads(), [200, 404]);
      assert.match(await sign(), /"itReadsNoMore":"Zibbet"/u);
      assert.deepEqual(await reads(), [404, 200]);
      assert.equal(await inTable('custom_quillon'), 1);
      // Without the word for a list that all companies share, as signed.
      await pool.query(
        `UPDATE platform.connection_program_rights SET grants=(SELECT jsonb_agg(g) FROM jsonb_array_elements(grants) g WHERE g->>0 NOT LIKE '%shared_read%')
              WHERE connection_id=$1`,
        [connection],
      );
      assert.equal(await inTable('custom_quillon'), 0);
      assert.equal(await choose('Quillon app'), 'needsPasskey');
      await sign();
    });

    await t.test('a narrower version holds at its go-live', async () => {
      assert.equal(await choose(), 'needsPasskey');
      await sign();
      assert.deepEqual(await reads(), [200, 200]);
      await goLive(appRole(['zibbet']));
      assert.deepEqual(await reads(), [200, 404]);
    });

    await t.test('no person holds it, and it is not offered', async () => {
      await assert.rejects(
        pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,legal_entity_id FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL LIMIT 1`,
          [tenant, environment, owner, principal],
        ),
        /program\.roleForApps/u,
      );
      const { rows } = await pool.query<{ def: string }>(
        `SELECT pg_get_functiondef(p.oid) AS def FROM pg_proc p WHERE p.proname='staff_company_role_choices'`,
      );
      assert.match(rows[0]!.def, /permission\.app_role/u);
    });

    await t.test('a role that is no longer for apps is lost', async () => {
      await goLive(appRole(['zibbet'], []));
      assert.deepEqual(await reads(), [404, 404]);
      assert.ok(!new Map(await roles()).has('Yard app'));
    });
  });
});
