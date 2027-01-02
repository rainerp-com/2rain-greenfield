// postgres-suite: postgres-749 (estimate 82 s)
/**
 * PARTS-1, slice 1, on PostgreSQL: one company, three releases, on record types
 * that no code names. A box that a role may not see and a link go with a part and
 * come back: what was typed stays, no right changes, and the role never sees the
 * box, not before, not while it is away and not after. No register knows the part:
 * whoever stores, opens and serves the release takes it from the design alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { engineParts } from '../../packages/canonical-model/src/engine-parts.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { shows } from '../helpers/change-history-fixture.js';
import {
  withHistoryWorld,
  type Actor,
  type Stored,
} from '../helpers/change-history-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  box,
  HELPER,
  helpedDesign,
  kiteDesign,
  kitePart,
  LINK,
  N,
  STAND,
  without,
} from '../helpers/parts-away-world.js';
import { visibleText } from '../helpers/visible-text.js';

type Row = Record<string, unknown>;
const TYPE = 'custom_kite_stand';
const SECRET = 'Dry it in the attic';
const TIPS = kitePart('Tips', {
  boxes: () => [{ fieldId: box('care') }, { relationId: LINK }],
});

test(
  'a hidden box and a link go with a part and come back, and stay hidden',
  { timeout: 600_000 },
  async (t) => {
    const design = helpedDesign(kiteDesign([shows(STAND)]));
    const bindings = customPermissionBindings(design);
    const first = rentalApplication(design as never, bindings);
    const second = nextPlatformRelease(first, without(design, TIPS), bindings);
    // As our next version would be: the very design of before is no step on.
    const third = nextPlatformRelease(
      second,
      { ...design, package: { ...(design.package as Row), version: '1.0.1' } },
      bindings,
    );
    assert.ok(!engineParts().some(({ partId }) => partId === TIPS.partId));

    await withHistoryWorld(async (w) => {
      const { app, pool, scope } = w.f;
      const { tenantId, environmentId } = app.runtime.identity;
      /** The second person is the helper of the shop: the demo gives its people
       * their role of the demo again at each start. */
      const helps = async () => {
        const { rowCount } = await pool.query(
          `UPDATE platform.current_policy_roles r
            SET role_key = 'staff-business:' || $4 || ':' || r.role_id::text
           FROM platform.current_policy_memberships m
          WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
            AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`,
          [tenantId, environmentId, w.principals.buyer, HELPER],
        );
        assert.equal(rowCount, 1);
      };
      await helps();
      const goLive = async (release: unknown) => {
        const { user, host, port, database } = pool.options;
        // Twice: the second time it only opens what is stored.
        for (let time = 0; time < 2; time += 1) {
          const next = await openComposedApplicationRuntime({
            compiledApplication: release,
            databaseUrl: `postgresql://${user!}@${host!}:${String(port)}/${database!}`,
            tenantSlug: 'order-entry',
          });
          await next.close();
        }
        await helps();
      };
      const get = (who: Actor, recordId: string) =>
        w.as(who, async (view) => {
          const { records } = await app.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${N}query.${TYPE}_get`,
            arguments: {
              recordId,
              [`${N}parameter.${TYPE}_get_legal_entity_scope`]: scope,
            },
          } as never);
          return records[0]!;
        });
      const table = physicalNameFor('table', STAND);
      const stored = async (recordId: string) => {
        const { rows } = await pool.query<Row>(
          `SELECT * FROM north_star_module.${table} WHERE record_id = $1`,
          [recordId],
        );
        return [box('care'), `${LINK}/target-record-id`].map(
          (id) => rows[0]![physicalNameFor('column', id)],
        );
      };
      const many = async () =>
        (
          await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM north_star_module.${table}`,
          )
        ).rows[0]!.n;
      const rights = async () =>
        (
          await pool.query<{ all: string }>(
            `SELECT md5(string_agg(g::text, ',' ORDER BY g::text)) AS all
               FROM (SELECT role_id, permission_id, resource_id, revoked_at
                       FROM platform.current_policy_permission_grants
                      WHERE environment_id IN (SELECT id FROM platform.environments WHERE trial_of IS NULL)) g`,
          )
        ).rows[0]!.all;
      const page = async (who: Actor, recordId: string) => {
        const asked = new URLSearchParams({
          surface: `${N}surface.${TYPE}_detail`,
          record: recordId,
          [`${N}parameter.${TYPE}_get_legal_entity_scope`]: scope,
        });
        const answer = await fetch(`${app.baseUrl}/?${asked.toString()}`, {
          headers: { cookie: `northstar-demo-actor=${who}` },
        });
        assert.equal(answer.status, 200);
        return visibleText(await answer.text());
      };
      /** All a person is told of the record: itself, its page, its changes. */
      const told = async (who: Actor, at: Stored) =>
        JSON.stringify([
          await get(who, at.recordId),
          await page(who, at.recordId),
          await w.read(STAND, at.recordId, who),
        ]);

      const { recordId: maker } = await w.add(
        'custom_kite_maker',
        { name: 'Osprey' },
        {},
        'manager',
      );
      const stand = (name: string) => ({
        name,
        dry: true,
        ground: `${N}option.custom_kite_stand_ground_sand`,
      });
      let old = await w.add(
        TYPE,
        { ...stand('Alpha'), care: SECRET },
        { maker },
        'manager',
      );
      const before = await rights();

      await t.test(
        'there: the owner sees it, the helper does not',
        async () => {
          const whole = await told('manager', old);
          for (const there of [SECRET, 'Osprey'])
            assert.ok(whole.includes(there), there);
          assert.ok(!(await told('buyer', old)).includes(SECRET));
          const seen = await get('buyer', old.recordId);
          assert.deepEqual(seen.withheldFieldIds, [box('care')]);
        },
      );

      await t.test(
        'away: nobody is told, and nothing typed is lost',
        async () => {
          await goLive(second);
          for (const who of ['manager', 'buyer'] as const) {
            const text = await told(who, old);
            assert.ok(text.includes('Alpha'), who);
            for (const gone of [SECRET, box('care'), LINK, 'Osprey'])
              assert.ok(!text.includes(gone), `${who}: ${gone}`);
          }
          assert.deepEqual(await stored(old.recordId), [SECRET, maker]);
          assert.equal(await rights(), before);
        },
      );

      let made: Stored | undefined;
      await t.test(
        'away: records are made and changed without them',
        async () => {
          made = await w.add(TYPE, stand('Bravo'), {}, 'buyer');
          old = await w.edit(TYPE, old, { height: '3' }, 'buyer');
          assert.deepEqual(await stored(old.recordId), [SECRET, maker]);
          const count = await many();
          // Whoever sends one all the same is refused, and nothing is saved.
          for (const [more, links] of [
            [{ care: 'Oil it' }, {}],
            [{}, { maker }],
          ])
            await assert.rejects(
              w.add(TYPE, { ...stand('Charlie'), ...more }, links, 'manager'),
            );
          assert.equal(await many(), count);
        },
      );

      await t.test(
        'back: as it was, and hidden from the helper again',
        async () => {
          await goLive(third);
          const whole = await told('manager', old);
          for (const there of [SECRET, 'Osprey'])
            assert.ok(whole.includes(there), there);
          assert.ok(!(await told('buyer', old)).includes(SECRET));
          const seen = await get('buyer', old.recordId);
          assert.deepEqual(seen.withheldFieldIds, [box('care')]);
          assert.deepEqual(await stored(old.recordId), [SECRET, maker]);
          assert.deepEqual(await stored(made!.recordId), [null, null]);
          assert.equal(await rights(), before);
        },
      );

      await t.test('a new record takes them again', async () => {
        const { recordId } = await w.add(
          TYPE,
          { ...stand(`Delta ${randomUUID()}`), care: 'Oil it' },
          { maker },
          'manager',
        );
        assert.deepEqual(await stored(recordId), ['Oil it', maker]);
      });
    }, first);
  },
);
