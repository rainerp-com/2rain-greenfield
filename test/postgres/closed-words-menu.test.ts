// postgres-suite: postgres-787 (estimate 90 s)
/**
 * CLOSED-WORDS-1: which lists a person's menu leaves out. Only one that they
 * may open in none of their companies: who sees names, a record by a tick,
 * their own records, or one company of two, has a page there and keeps it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { closedLists } from '../../apps/web/src/linked-records.js';
import {
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
} from '../../apps/web/src/surface-contract.js';
import {
  roleChoiceGrants,
  SHARED_NAMES_PERMISSION_ID,
  SHARED_NAMES_RESOURCE_ID,
} from '../../packages/canonical-model/src/index.js';
import {
  entity,
  field,
  JOB,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorld } from '../helpers/role-reads-world.js';

const N = 'northstar.app:';
const read = (type: string) => `${N}permission.${type}_read`;
const PARTY = 'party';

test('the menu leaves out a list only when it opens nowhere', async (t) => {
  const w = await roleReadsWorld('closed-words-menu');
  try {
    const at = [w.tenant, w.environment];
    /** What Ben's menu leaves out, by record type; how often his companies
     * were asked for; how many refusals were written down. */
    const left = async () => {
      const denials = async () =>
        (
          await w.admin.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome='DENIED'",
          )
        ).rows[0]!.n;
      const before = await denials();
      const asked: string[] = [];
      const closed = await w.run(w.ben.actor, async (view) => {
        const gateway = w.world.runtime.queryGateway;
        const { surfaces } = readCompiledSurfaceManifest(view);
        const lists = surfaces.filter((one) => one.surfaceRole === 'list');
        const companies = surfaces.find((one) => one.workspace?.entry)!
          .workspace!.entry!.companyQueryId;
        const found = await closedLists(
          view,
          new Proxy(gateway, {
            get(target, key) {
              const value: unknown = Reflect.get(target, key, target);
              if (typeof value !== 'function') return value;
              return (...args: unknown[]) => {
                if (key === 'previewEligibility' && args[1] === companies)
                  asked.push(companies);
                return (value as (...a: unknown[]) => unknown).apply(
                  target,
                  args,
                );
              };
            },
          }),
          surfaces,
          new Set(
            lists
              // Its own entry asks about itself, which is another question.
              .filter((one) => one.dataSourceQueryId !== companies)
              .map(({ surfaceId }) => surfaceId),
          ),
        );
        return new Set(
          lists
            .filter(({ surfaceId }) => found.has(surfaceId))
            .map((one) => surfaceSourceEntityId(view, one)),
        );
      });
      assert.equal(await denials(), before, 'a refusal nobody met is noted');
      return { closed, asked: asked.length };
    };
    /** One more grant for the only role Ben has now. */
    const alsoGranted = (grants: readonly (readonly [string, string])[]) =>
      Promise.all(
        grants.map(([permission, resource]) =>
          w.admin.query(
            `INSERT INTO platform.current_policy_permission_grants
               (tenant_id, environment_id, role_id, permission_id, resource_id)
             SELECT tenant_id, environment_id, role_id, $4, $5
               FROM platform.current_policy_memberships
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
            [...at, w.ben.principal, permission, resource],
          ),
        ),
      );
    const without = (...types: string[]) =>
      w.holdsOnly(w.ben, {
        key: 'desk',
        may: (permission) => !types.map(read).includes(permission),
      });

    await t.test('a right that is held nowhere: left out', async () => {
      await without(JOB, PARTY);
      const { closed, asked } = await left();
      assert.ok(closed.has(entity(JOB)));
      assert.ok(closed.has(entity(PARTY)));
      assert.ok(!closed.has(entity(VISIT)));
      assert.equal(asked, 1);
    });

    await t.test('only the names of customers: it stays', async () => {
      // The read held in one company alone opens no list that every company
      // shares; with the mark beside it, its names are shown.
      await without(PARTY);
      await w.alsoHolds(w.ben, 'desk', COMPANY);
      assert.ok((await left()).closed.has(entity(PARTY)));
      await alsoGranted([
        [SHARED_NAMES_PERMISSION_ID, SHARED_NAMES_RESOURCE_ID],
      ]);
      assert.ok(!(await left()).closed.has(entity(PARTY)));
    });

    await t.test('customers by a tick alone: it stays', async () => {
      await without(PARTY);
      const { app } = (
        await w.admin.query<{ app: Record<string, unknown> }>(
          'SELECT platform.document_app($1,$2) AS app',
          at,
        )
      ).rows[0]!;
      await alsoGranted(
        roleChoiceGrants(app, {
          applicationPermissions: [],
          choices: ['customers'],
        }) as [string, string][],
      );
      assert.ok(!(await left()).closed.has(entity(PARTY)));
    });

    await t.test('only their own records: it stays', async () => {
      await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
      assert.ok(!(await left()).closed.has(entity(VISIT)));
    });

    await t.test('one company of two: it stays', async () => {
      const other = randomUUID();
      const made = await w.world.invoke('legal_entity_create', {
        recordId: other,
        values: {
          [field('legal_entity_code')]: 'OTHER',
          [field('legal_entity_name')]: 'Other company',
          [field('legal_entity_status')]:
            `${N}option.legal_entity_status_active`,
          [field('legal_entity_is_default')]: false,
        },
        relations: {},
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      // Everything but jobs in every company, and jobs in one alone.
      for (const company of [COMPANY, other]) {
        await without(JOB);
        assert.ok((await left()).closed.has(entity(JOB)));
        await w.alsoHolds(w.ben, 'desk', company);
        assert.ok(!(await left()).closed.has(entity(JOB)), company);
      }
    });

    await t.test(
      'companies that may not be read: asked once, nothing is left out for them, nothing noted',
      async () => {
        await without('legal_entity', JOB, VISIT);
        const { closed, asked } = await left();
        assert.equal(asked, 1, 'asked again for every list');
        assert.ok(!closed.has(entity(JOB)));
      },
    );
  } finally {
    await w.close();
  }
});
