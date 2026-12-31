// postgres-suite: postgres-910 (estimate 600 s)
/**
 * DOOR-1, slice 1c: the yes keeps the fields that it told, and every other one
 * waits for the next: one that was hidden, one that was added, one that the
 * company hid after the yes and shows again. The door and the page for the
 * app's programmer say the same at each step. By real go-lives.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import {
  KIT,
  PROGRAM_SOURCES,
} from '../../packages/canonical-model/src/program-source.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { NS, ZIBBETS } from '../helpers/program-door-world.js';
import {
  appRole,
  field,
  hides,
  withSignedApp,
  ZIBBET,
} from '../helpers/signed-app-world.js';
import { readSourceView } from '../helpers/source-lists.js';

const add = (label: string, type: object) => ({
  kind: 'addField',
  entity: ZIBBET,
  field: { label, ...type },
});
const DECIMAL = { type: 'decimal', scale: 2 };

test('an app is given the fields that the last yes told, and no other', async (t) => {
  await withSignedApp(
    [appRole(['zibbet']), hides(field('weight'))],
    async (signed) => {
      const {
        app,
        pool,
        company,
        tenant,
        environment,
        connection,
        goLive,
        member,
        activate,
        choose,
        sign,
        turn,
        zibbet,
        rollback,
      } = signed;
      // The page for its programmer, on a list that the company made of it.
      const { rows: live } = await pool.query<{
        app: Record<string, unknown>;
      }>(
        `SELECT platform.document_app($1,$2,release_id) AS app FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
        [tenant, environment],
      );
      const { patches } = customizationTargets(
        live[0]!.app as never,
      ).lists.find(({ surfaceId }) => surfaceId === PROGRAM_SOURCES.kit)!
        .ofSource!.ready![0]!;
      await goLive(
        patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
      );
      const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
      const seat = await app.runtime.entry.run(manager, (view) =>
        Promise.resolve(view.principalId),
      );
      const { rows: owners } = await pool.query<{ id: string }>(
        `SELECT role_id AS id FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner')`,
        [tenant, environment],
      );
      await pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,'Ona Marsh','attended','active') ON CONFLICT DO NOTHING`,
        [tenant, environment, seat, randomBytes(32)],
      );
      await member(seat, owners[0]!.id, null);
      /** What the page says of the Zibbets: given, and not given. */
      const page = async () => {
        const { rows } = await app.runtime.entry.run(manager, (view) =>
          readSourceView(
            app.runtime.queryGateway,
            view,
            `${NS}surface.custom_what_apps_can_ask_list`,
            'All',
            company,
          ),
        );
        const { text } = rows.find((one) =>
          one.text[KIT.send]?.includes(ZIBBETS),
        )!;
        return [text[KIT.gives] ?? '', text[KIT.notGiven] ?? ''] as const;
      };
      /** The door and the page for its programmer say the same of each. */
      const given = async (when: string, ...which: string[]) => {
        const { values, not } = await zibbet();
        const [gives, notGiven] = await page();
        for (const name of ['name', 'weight', 'rate', 'margin']) {
          const is = which.includes(name);
          const said = new RegExp(name, 'iu');
          assert.equal(field(name) in values, is, `${name}, ${when}`);
          assert.equal(
            gives.includes(field(name)),
            is,
            `page: ${name}, ${when}`,
          );
          if (is) {
            assert.ok(!not.some((one) => said.test(one)), `${name}, ${when}`);
            assert.doesNotMatch(notGiven, said, `page: ${name}, ${when}`);
          } else if (name !== 'margin' || when !== 'at the yes') {
            assert.ok(
              not.some((one) => said.test(one)),
              `${name}, ${when}`,
            );
            assert.match(notGiven, said, `page: ${name}, ${when}`);
          }
        }
      };

      await t.test('the yes names each confidential field', async () => {
        // No design may have one yet (the compiler refuses the class), so it is
        // put in the design as the database reads it, and undone.
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `ALTER FUNCTION platform.document_app(uuid,uuid,uuid) RENAME TO document_app_kept`,
          );
          await client.query(
            `CREATE FUNCTION platform.document_app(t uuid,e uuid,r uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE AS $$
                 SELECT jsonb_set(d,'{fields}',(SELECT jsonb_agg(CASE WHEN f->>'fieldId'='${field('rate')}' THEN f||'{"classification":"confidential"}' ELSE f END) FROM jsonb_array_elements(d->'fields') f))
                   FROM platform.document_app_kept(t,e,r) d $$`,
          );
          const { rows } = await client.query(
            `SELECT field, label, confidential, hidden FROM north_star_internal.program_fields($1,$2,'yard-app',$3::jsonb) WHERE confidential`,
            [
              tenant,
              environment,
              JSON.stringify([[`${NS}permission.custom_zibbet_read`, ZIBBET]]),
            ],
          );
          assert.deepEqual(rows, [
            {
              field: field('rate'),
              label: 'Rate',
              confidential: true,
              hidden: false,
            },
          ]);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      });

      await t.test('what is hidden from its role is not given', async () => {
        assert.equal(await choose(), 'needsPasskey');
        await sign();
        await given('at the yes', 'name', 'rate');
      });
      await t.test('a field that comes later waits', async () => {
        await goLive(add('Margin', DECIMAL));
        await given('added', 'name', 'rate');
        assert.equal(await choose(), 'needsPasskey');
        await given('chosen, not signed', 'name', 'rate');
      });
      await t.test(
        'hidden after the yes and shown again, it waits as well',
        async () => {
          await goLive(hides(field('margin'), field('rate')));
          await given('hidden', 'name');
          await goLive(hides());
          await given('shown again', 'name');
          await turn('paused');
          await turn('active');
          await given('turned on again', 'name');
        },
      );
      await t.test(
        'the next yes names them, as they are at that moment',
        async () => {
          assert.equal(await choose(), 'needsPasskey');
          // One field more goes live after the owner read the page.
          await assert.rejects(
            activate(company, connection, () =>
              goLive(add('Colour', { type: 'text' })),
            ),
            /changed/u,
          );
          await given('not signed', 'name');
          assert.match(
            await sign(),
            /"newFieldsWithIt":"Colour, Margin, Rate, Weight"/u,
          );
          await given('signed', 'name', 'weight', 'rate', 'margin');
        },
      );
      await t.test(
        'a field of the same name is another one after the design went back',
        async () => {
          await goLive(add('Colour again', { type: 'text' }));
          await choose();
          await sign();
          const colour = field('colour_again');
          assert.ok(colour in (await zibbet()).values);
          await rollback();
          assert.ok(!(colour in (await zibbet()).values));
          await goLive(add('Colour again', { type: 'text' }));
          assert.ok(
            !(colour in (await zibbet()).values),
            'the old yes gave it',
          );
          assert.equal(await choose(), 'needsPasskey');
          await sign();
          assert.ok(colour in (await zibbet()).values);
        },
      );
      await t.test(
        'a yes, and a choice that holds at once, wait for a go-live under way',
        async () => {
          const golive = await pool.connect();
          /** While the row of the running design is held, as a go-live holds it. */
          const waits = async (act: () => Promise<unknown>) => {
            await golive.query('BEGIN');
            await golive.query(
              'SELECT 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2) FOR UPDATE',
              [tenant, environment],
            );
            let over = false;
            const done = act().finally(() => {
              over = true;
            });
            for (let time = 0; time < 100 && !over; time += 1) {
              const { rows } = await pool.query<{ n: number }>(
                'SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a USING (pid) WHERE NOT l.granted AND a.datname=current_database()',
              );
              if (rows[0]!.n > 0) break;
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
            const before = over;
            await golive.query('COMMIT');
            await done;
            return !before;
          };
          try {
            await goLive(add('Shade', { type: 'text' }));
            assert.equal(await waits(choose), true, 'the choice');
            assert.equal(await waits(sign), true, 'the yes');
          } finally {
            golive.release();
          }
        },
      );
    },
  );
});
