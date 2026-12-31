// postgres-suite: postgres-896 (estimate 90 s)
/**
 * DOOR-1, slice 1b, as people press it: the two lists of a company's own apps,
 * made in Customize; an app written down, signed, given a key that is shown
 * once, changed over, turned off by who manages connections and ended by the
 * owner. By HTTP on the pages, and through the door with the key from the page.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  APP,
  APP_STANDS,
  KIT,
  NO_MEANS,
  PROGRAM_SOURCES,
  REFUSED_CALL,
} from '../../packages/canonical-model/src/program-source.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import {
  NS,
  QUILLONS,
  withProgramDoorWorld,
  ZIBBETS,
} from '../helpers/program-door-world.js';
import { readSourceView } from '../helpers/source-lists.js';

const LISTS = {
  apps: `${NS}surface.custom_connected_apps_list`,
  refused: `${NS}surface.custom_refused_calls_of_apps_list`,
  kit: `${NS}surface.custom_what_apps_can_ask_list`,
  answers: `${NS}surface.custom_when_an_app_is_refused_list`,
} as const;
const OWNER = { cookie: 'northstar-demo-actor=manager' };
const CLERK = { cookie: 'northstar-demo-actor=buyer' };
const words = (html: string) =>
  html
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ');

test('a company connects its own app from lists that it made itself', async (t) => {
  await withProgramDoorWorld(async (world) => {
    const { app, pool, scope: company, secondCompany } = world;
    const [tenant, environment] = world.tenantScope;
    const personOf = (headers: Record<string, string>) =>
      app.runtime.entry.run({ headers }, (view) =>
        Promise.resolve(view.principalId),
      );
    const seat = await personOf(OWNER);
    const clerk = await personOf(CLERK);
    await pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Ona Marsh','attended','active') ON CONFLICT DO NOTHING`,
      [tenant, environment, seat, randomBytes(32)],
    );
    const { rows: roles } = await pool.query<{ id: string }>(
      `SELECT role_id AS id FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner')`,
      [tenant, environment],
    );
    await world.member(seat, roles[0]!.id, null);

    const rows = (
      list: keyof typeof LISTS,
      headers: Record<string, string> = OWNER,
      of: string = company,
    ) =>
      app.runtime.entry
        .run({ headers }, (view) =>
          readSourceView(
            app.runtime.queryGateway,
            view,
            LISTS[list],
            list === 'apps' ? 'Keys and where it goes' : 'All',
            of,
          ),
        )
        .then((read) => read.rows);
    const stands = async () => (await rows('apps'))[0]?.text[APP.stands];
    const surfaceOf = (view: Parameters<typeof readSourceView>[1]) =>
      (
        view.projections.surface.payload as unknown as {
          surfaces: {
            surfaceId: string;
            dataSourceQueryId: string;
            popupActions?: {
              revision: { actionId: string; target: { action?: string } };
            }[];
          }[];
        }
      ).surfaces.find(({ surfaceId }) => surfaceId === LISTS.apps)!;
    const { path, actions } = await app.runtime.entry.run(
      { headers: OWNER },
      (view) => {
        const surface = surfaceOf(view);
        const { queries } = view.projections.query.payload as unknown as {
          queries: {
            queryId: string;
            legalEntityScope: { operand: { parameterId: string } };
          }[];
        };
        const parameter = queries.find(
          ({ queryId }) => queryId === surface.dataSourceQueryId,
        )!.legalEntityScope.operand.parameterId;
        return Promise.resolve({
          path: `/?${new URLSearchParams({ surface: LISTS.apps, [parameter]: company }).toString()}`,
          actions: new Map(
            surface.popupActions!.map(({ revision }) => [
              revision.target.action,
              revision.actionId,
            ]),
          ),
        });
      },
    );
    const press = async (
      action: StepEngineKind,
      typed: Readonly<Record<string, string>> = {},
      rowId?: string,
      headers: Record<string, string> = OWNER,
    ) => {
      const http = engineHttp(app.baseUrl, headers);
      const review = await http.review(
        path,
        actions.get(action)!,
        typed,
        rowId,
      );
      const form = engineForm(review.html, 'review');
      const done = form.stepDigest ? await http.post(path, form) : review;
      return {
        review,
        done,
        says: words(done.html),
        again: () => http.post(path, form),
      };
    };
    const typed = {
      name: 'Yard Planner',
      madeBy: 'Tess Alder, our own programmer',
      dataGoes: 'A screen in the yard',
    };
    const keyOf = (html: string) =>
      /<section data-step-once[\s\S]*?<code>([A-Za-z0-9_-]{43})<\/code>/u.exec(
        html,
      )?.[1];

    let row = '';
    await t.test('the owner writes an app down, once', async () => {
      assert.deepEqual(await rows('apps'), []);
      const made = await press('connectApp', typed);
      assert.match(made.says, /Yard Planner is written down/u);
      assert.match(made.says, /sign it with your passkey/u);
      assert.match(words((await made.again()).html), /written down/u);
      const all = await rows('apps');
      assert.equal(all.length, 1);
      row = all[0]!.rowId;
      assert.equal(all[0]!.text[APP.stands], APP_STANDS.needsPasskey);
      assert.equal(all[0]!.text[APP.dataGoes], typed.dataGoes);
      // The same name a second time, in other letters.
      const same = await press('connectApp', {
        ...typed,
        name: 'yard planner',
      });
      assert.match(same.says, /has an app of this name already/u);
      assert.equal((await rows('apps')).length, 1);
    });

    await t.test(
      'nobody else connects one, or sees that there is one',
      async () => {
        const no = await press('connectApp', typed, undefined, CLERK);
        assert.doesNotMatch(no.says, /written down/u);
        assert.deepEqual(await rows('apps', CLERK), []);
        assert.deepEqual(await rows('refused', CLERK), []);
        assert.deepEqual(await rows('apps', OWNER, secondCompany), []);
        const key = await press('newAppKey', { oldKey: 'now' }, row, CLERK);
        assert.equal(keyOf(key.done.html), undefined);
      },
    );

    const door = async (key: string, list = ZIBBETS) => {
      await world.forgetCalls();
      return (await world.call(row, key, { list })).status;
    };
    let key = '';
    const versions = new Map<string, string>();
    await t.test('its key is shown once, and by no second press', async () => {
      const made = await press('newAppKey', { oldKey: 'now' }, row);
      key = keyOf(made.done.html)!;
      assert.ok(key, made.says);
      assert.ok(made.done.html.includes(row), 'the address is not told');
      const again = await made.again();
      assert.match(words(again.html), /was made already.*make a new one/u);
      assert.equal(keyOf(again.html), undefined);
      const { rows: kept } = await pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM platform.connection_keys WHERE connection_id=$1',
        [row],
      );
      assert.equal(kept[0]!.n, 1);
      assert.equal(await door(key), 401, 'before the passkey');
    });

    await t.test(
      'the yes says what it may read; then the app reads that',
      async () => {
        await world.zibbet('Alder');
        const choose = (label: string, headers = OWNER) =>
          press('chooseAppRole', { role: versions.get(label)! }, row, headers);
        const { rows: roles } = await world.as(pool, world.owner, (client) =>
          client.query<{ version: string; label: string }>(
            'SELECT version::text, label FROM north_star_internal.program_app_roles($1)',
            [company],
          ),
        );
        for (const { version, label } of roles) versions.set(label, version);
        assert.deepEqual(
          [...versions.keys()],
          ['Office app', 'Yard app', 'Zibbet app'],
        );
        assert.doesNotMatch(
          (await choose('Yard app', CLERK)).says,
          /is chosen for/u,
        );
        // The number a day that the owner finds there, and may change or empty.
        const starts = async () =>
          Object.entries(
            engineForm(
              (
                await engineHttp(app.baseUrl, OWNER).open(
                  path,
                  actions.get('chooseAppRole')!,
                  row,
                )
              ).html,
              'ask',
            ),
          ).find(([name]) => name.endsWith('aDay'))?.[1];
        assert.equal(await starts(), '1000');
        const chosen = await choose('Zibbet app');
        assert.match(words(chosen.review.html), /It lets the app read Zibbet/u);
        assert.match(chosen.says, /Zibbet app is chosen for Yard Planner/u);
        const [shown] = await rows('apps');
        assert.equal(shown!.text[APP.reads], 'Nothing.');
        assert.match(shown!.text[APP.waits]!, /passkey, for Zibbet app/u);
        // Another role, chosen after the owner read the page: that yes is no yes.
        await assert.rejects(
          world.activate(company, row, () => choose('Yard app')),
          /changed/u,
        );
        assert.equal(await stands(), APP_STANDS.needsPasskey);
        const { terms } = await world.activate(company, row);
        const said = JSON.stringify(terms);
        assert.equal(await starts(), '', 'the owner emptied it');
        for (const part of [
          /Yard Planner/u,
          /Tess Alder/u,
          /A screen in the yard/u,
          /Quillon \(of all your companies\), Zibbet/u,
          /reads every field, also those you added/u,
          /leaves no trace/u,
          /2rain does not look after this app/u,
        ])
          assert.match(said, part);
        assert.equal(await stands(), APP_STANDS.on);
        assert.match(
          (await rows('apps'))[0]!.text[APP.reads]!,
          /^Quillon \(of all your companies\), Zibbet$/u,
        );
        assert.equal(await door(key), 200);
        assert.equal(await door(key, QUILLONS), 200);
        // Fewer needs no passkey; back to what an older yes named does.
        assert.match(
          (await choose('Zibbet app')).says,
          /reads by the role Zibbet app now/u,
        );
        assert.deepEqual(
          [await door(key), await door(key, QUILLONS)],
          [200, 404],
        );
        assert.match((await choose('Yard app')).says, /Nothing new is read/u);
        assert.equal(await door(key, QUILLONS), 404);
      },
    );

    await t.test(
      'the page for its programmer says of every list what the door does',
      async () => {
        const before = (await rows('kit')).map(({ text }) => text[KIT.list]);
        assert.ok(before.length > 0 && !before.includes('Items'));
        await press(
          'chooseAppRole',
          { role: versions.get('Office app')! },
          row,
        );
        assert.deepEqual(
          (await rows('kit')).map(({ text }) => text[KIT.list]),
          before,
          'it told of a list that is not signed',
        );
        await world.activate(company, row);
        const lists = await rows('kit');
        assert.ok(lists.length > 6, `only ${lists.length} lists`);
        let missing = 0;
        for (const { text } of lists) {
          const name = text[KIT.list]!;
          assert.equal(text[KIT.app], 'Yard Planner');
          assert.equal(text[KIT.address], `POST /v1/${row}/list`);
          await world.forgetCalls();
          // The example, as it stands on the page.
          const { status, body } = await world.call(row, key, null, {
            raw: text[KIT.send]!.split('\n')[1]!,
          });
          assert.equal(status, 200, `${name}: ${JSON.stringify(body)}`);
          for (const { values } of body.records!)
            for (const field of Object.keys(values))
              assert.ok(text[KIT.gives]!.includes(field), `${name}: ${field}`);
          for (const one of body.notGiven ?? [])
            assert.ok(text[KIT.notGiven]?.includes(one), `${name}: ${one}`);
          missing += body.notGiven?.length ?? 0;
        }
        assert.ok(missing > 0);
        const no = await rows('answers');
        assert.ok(
          no.some(({ text }) => text[NO_MEANS.says] === 'Not accepted.'),
        );
        assert.deepEqual(await rows('kit', CLERK), []);
        await press('chooseAppRole', { role: versions.get('Yard app')! }, row);
        await world.activate(company, row);
      },
    );

    await t.test('a key is changed over and ended from the list', async () => {
      const next = await press('newAppKey', { oldKey: 'day' }, row);
      const second = keyOf(next.done.html)!;
      assert.match(words(next.review.html), /works for 1 more day/u);
      assert.deepEqual([await door(key), await door(second)], [200, 200]);
      const [shown] = await rows('apps');
      assert.ok(shown!.values[APP.oldKeyEnds]);
      assert.ok(shown!.values[APP.keyUsed]);
      assert.match(
        (await press('endAppKeys', {}, row)).says,
        /has no key any more/u,
      );
      assert.deepEqual([await door(key), await door(second)], [401, 401]);
      assert.equal(await stands(), APP_STANDS.needsKey);
      key = keyOf(
        (await press('newAppKey', { oldKey: 'now' }, row)).done.html,
      )!;
      assert.equal(await door(key), 200);
    });

    await t.test(
      'who manages connections turns it off, and the owner on',
      async () => {
        const manages = await world.role([
          [
            'northstar.runtime:permission.connector_configure',
            'northstar.runtime:connector.connections',
          ],
        ]);
        await world.member(clerk, manages, company);
        assert.equal((await rows('apps', CLERK)).length, 1);
        assert.match(
          (await press('turnAppOff', {}, row, CLERK)).says,
          /is turned off/u,
        );
        assert.equal(await door(key), 401);
        assert.equal(await stands(), APP_STANDS.off);
        await assert.rejects(
          world.as(world.pools.runtime, clerk, (client) =>
            client.query(
              `SELECT platform.connection_set_status($1,$2,'revoked',(SELECT revision FROM platform.connection_list($1) WHERE connection_id=$2))`,
              [company, row],
            ),
          ),
          /connection\.ownerOnly/u,
          'who manages connections ended one',
        );
        const no = await press('turnAppOn', {}, row, CLERK);
        assert.doesNotMatch(no.says, /is on again/u);
        assert.equal(await stands(), APP_STANDS.off);
        assert.match((await press('turnAppOn', {}, row)).says, /is on again/u);
        assert.equal(await door(key), 200);
      },
    );

    await t.test(
      'what was refused stands in the other list, for the owner',
      async () => {
        await door(randomBytes(32).toString('base64url'));
        const refused = await rows('refused');
        assert.ok(refused.length > 0);
        for (const one of refused)
          assert.equal(one.text[REFUSED_CALL.app], 'Yard Planner');
        assert.ok(
          refused.some(({ text }) =>
            text[REFUSED_CALL.why]?.includes('a key that does not count'),
          ),
        );
        assert.deepEqual(await rows('refused', CLERK), []);
      },
    );

    await t.test('only the owner chooses what it may read', async () => {
      await assert.rejects(
        world.as(world.pools.runtime, clerk, (client) =>
          client.query('SELECT platform.program_app_role_put($1,$2,$3)', [
            company,
            row,
            versions.get('Yard app'),
          ]),
        ),
        /connection\.ownerOnly/u,
      );
    });

    await t.test('ended is ended', async () => {
      assert.match((await press('endApp', {}, row)).says, /It is ended/u);
      assert.equal(await door(key), 401);
      assert.equal(await stands(), APP_STANDS.ended);
      for (const action of ['newAppKey', 'turnAppOn'] as const)
        assert.match(
          (await press(action, { oldKey: 'now' }, row)).says,
          /This app was ended/u,
        );
      // Its name is free again.
      assert.match((await press('connectApp', typed)).says, /is written down/u);
      const nobody = await press('turnAppOff', {}, randomUUID());
      assert.match(nobody.says, /not yours to do here/u);
    });
  }, Object.values(PROGRAM_SOURCES));
});
