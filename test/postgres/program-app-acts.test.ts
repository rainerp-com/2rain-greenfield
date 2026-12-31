// postgres-suite: postgres-450 (estimate 208 s)
/**
 * DOOR-2, slice 1: what an app may do by itself is a line of the running design,
 * and the yes of the owner names it, act by act and field by field. A change of
 * the design can turn "does" into "asks" at once, and never back without a yes.
 * Nothing acts yet. By real go-lives.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../helpers/program-door-world.js';
import { withSignedApp, ZIBBET } from '../helpers/signed-app-world.js';

const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
const ask = (name: string) =>
  `northstar.programs:permission.ask_custom_zibbet_${name}`;
const role = (choices: readonly string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'yard-app',
    label: 'Yard app',
    applicationPermissions: ['create', 'read', 'update'].map(right),
    choices,
  },
});

test('an app does alone what the design says and the owner signed', async (t) => {
  await withSignedApp([role(['app'])], async (app) => {
    const { pool, tenant, environment, principal, goLive, choose, sign } = app;
    /** Which of these it holds by now. */
    const holds = async () =>
      (
        await pool.query<{ p: string }>(
          `SELECT g.permission_id AS p FROM platform.current_policy_memberships m
             JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
            WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
              AND g.permission_id ~ 'custom_zibbet_(create|update)$' ORDER BY 1`,
          [tenant, environment, principal],
        )
      ).rows.map(({ p }) => p);
    /** “It does by itself” in the list of connected apps. */
    const told = async () =>
      (
        await app.as(pool, app.owner, (client) =>
          client.query<{ does: string | null }>(
            'SELECT does FROM north_star_internal.program_apps_read($1)',
            [app.company],
          ),
        )
      ).rows[0]!.does;
    const asks = [ask('create'), ask('update')];
    const does = [right('create'), right('update')];

    await t.test('without the box it asks for each', async () => {
      assert.equal(await choose(), 'needsPasskey');
      const said = await sign();
      assert.doesNotMatch(said, /itDoesAlone/u);
      assert.match(said, /"itAsksAPersonFor":"[^"]*Zibbet/u);
      assert.deepEqual(await holds(), asks);
    });

    await t.test('with it, what is harmless, field by field', async () => {
      await goLive(role(['app', 'appAlone']));
      assert.deepEqual(await holds(), asks, 'before the yes');
      assert.equal(await choose(), 'needsPasskey');
      const said = await sign();
      assert.match(said, /"itDoesAlone":"[^"]*\(Name\)[^"]*\(Name\)"/u);
      assert.doesNotMatch(said, /itAsksAPersonFor/u);
      assert.deepEqual(await holds(), [...does, ...asks]);
    });

    await t.test('a field that comes later is not in the yes', async () => {
      await goLive({
        kind: 'addField',
        entity: ZIBBET,
        field: { label: 'Telephone', type: 'text' },
      });
      // What was signed, not what the design would let it do by now.
      const only = /^[^(]*\(Name\); [^(]*\(Name\)$/u;
      assert.match((await told())!, only);
      assert.equal(await choose(), 'needsPasskey');
      assert.match((await told())!, only, 'chosen is not signed');
      const said = await sign();
      assert.match(said, /"itDoesAlone":"[^"]*\(Name, Telephone\)/u);
      assert.match(said, /"untilNowItDid":"[^"(]*\(Name\); [^"(]*\(Name\)"/u);
      assert.match(
        said,
        /"newItDoesAlone":"[^"(]*\(Telephone\); [^"(]*\(Telephone\)"/u,
      );
      assert.match(
        (await told())!,
        /\(Name, Telephone\).*\(Name, Telephone\)$/u,
      );
    });

    await t.test('more than its effect: it asks from then on', async () => {
      const approval = (required: boolean) => ({
        kind: 'requireApproval',
        entity: ZIBBET,
        changes: true,
        whileIn: ['Done'],
        ...(!required && { required }),
      });
      await goLive({
        kind: 'declareLifecycle',
        entity: ZIBBET,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      });
      assert.deepEqual(await holds(), [...does, ...asks]);
      // Of a type with stages by now: a draft may hold amounts.
      assert.equal(await choose(), 'needsPasskey');
      assert.match(
        await sign(),
        /\(Name, Rate, Telephone, Weight\), in the first stage only/u,
      );
      await goLive(approval(true));
      assert.deepEqual(await holds(), [right('create'), ...asks]);
      await goLive(approval(false));
      assert.deepEqual(await holds(), [right('create'), ...asks]);
      assert.doesNotMatch((await told())!, /;/u, 'only the act that stayed');
      assert.equal(await choose(), 'needsPasskey', 'it came back by itself');
      const again = await sign();
      // The one that was lost is named as new, the other is not.
      assert.match(again, /"untilNowItDid":"[^";]*"/u);
      assert.match(
        again,
        /"newItDoesAlone":"[^";]*\(Name, Telephone\)[^";]*"/u,
      );
      assert.deepEqual(await holds(), [...does, ...asks]);
    });
  });
});
