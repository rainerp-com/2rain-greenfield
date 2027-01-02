// postgres-suite: postgres-170 (estimate 389 s)
/**
 * PARTS-1, slice 3, on PostgreSQL: a company puts parts away and adds them again
 * through Customize, on a made-up "Kite stand". What the records hold decides
 * whether a box goes, archived ones too, and it is counted again in the switch
 * while others wait: for a go-live and for a rollback. Records already hold the
 * filler here; that a new one gets it is slice 2.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  registerEnginePart,
  type EnginePart,
  type PartBox,
} from '../../packages/canonical-model/src/engine-parts.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { readsEvery } from '../../packages/postgres-provider/src/part-away-count.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  answer,
  box,
  fixed,
  kitePart,
  kiteTypes,
  LINK,
  N,
  STAND,
} from '../helpers/parts-away-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { refusalOf } from '../helpers/record-tree-world.js';

/** A part finds its boxes in the design it is asked of: one that is away is not in
 * what Customize shows. */
const made = (
  name: string,
  boxes: readonly PartBox[],
  choices: readonly { fieldId: string; optionId: string }[] = [],
): EnginePart => {
  const there = (design: unknown, id: string) =>
    JSON.stringify([
      (design as { fields: unknown }).fields,
      (design as { relations: unknown }).relations,
    ]).includes(`"${id}"`);
  return registerEnginePart(
    kitePart(name, {
      boxes: (design) =>
        boxes.filter((one) =>
          there(design, 'fieldId' in one ? one.fieldId : one.relationId),
        ),
      choices: (design) =>
        choices.filter(({ optionId }) => there(design, optionId)),
    }),
  );
};
const TIPS = made('Tips', [{ fieldId: box('care') }, { relationId: LINK }]);
const SIZES = made('Sizes', [{ fieldId: box('height'), fill: fixed('1') }]);
const WORDS = made('Words', [{ fieldId: box('notes'), readByEngine: true }]);
const GALES = made(
  'Gales',
  [],
  [{ fieldId: box('wind'), optionId: answer('wind_gale') }],
);
const DRY = made('Shelter', [{ fieldId: box('dry'), fill: fixed(true) }]);
interface Stand {
  readonly recordId: string;
  readonly revision: number;
}
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STILL = /^CUSTOMIZE_PART_STILL_HELD: /u;

test('parts are put away and added again', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'part-put-away',
    async ({ connection, pool }) => {
      const { user, host, port, database } = connection;
      const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
      const tenantSlug = 'part-put-away';
      const app = await startComposedApplication({
        databaseUrl,
        tenantSlug,
        port: 0,
      });
      const { service, close } = await openCustomizeService({
        databaseUrl,
        tenantSlug,
      });
      const draft = (change: unknown) => service.draft(change, 'visualBuilder');
      const drafted = async (change: unknown) => {
        const made = await draft(change);
        assert.ok(made.status === 'drafted', JSON.stringify(made));
        return made as typeof made & { readonly issuedBefore?: string };
      };
      const ship = async (change: unknown) => {
        const made = await drafted(change);
        await service.approve(made.patchId);
        const live = await service.activate(made.patchId);
        assert.equal(live.status, 'activated', JSON.stringify(live));
        return made;
      };
      const press = ({ partId: part }: EnginePart, show: boolean) => ({
        kind: 'declareEnginePart',
        part,
        show,
      });
      const refusedDraft = async (change: unknown) => {
        const made = await draft(change);
        assert.ok(made.status === 'refused', JSON.stringify(made));
        return made.message;
      };
      const invoke = (
        name: string,
        input: Record<string, unknown>,
      ): Promise<Stand> =>
        app.runtime.entry.run(MANAGER, async (view) => {
          const operationId = `${N}operation.${name}`;
          const operation = parsePinnedOperationCatalog(
            view.projections.operation.payload,
          ).find((one) => one.operationId === operationId)!;
          const done = (await app.runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: input as ImmutableJsonValue,
              idempotencyKey: randomUUID(),
              confirmationGrant:
                operation.confirmation === 'humanRequired'
                  ? app.runtime.operationMediation.issueConfirmationGrant(
                      view,
                      operationId,
                      input as ImmutableJsonValue,
                    )
                  : null,
            },
            app.runtime.operationMediation.issueInvocation(
              view,
              'UI',
              name === 'legal_entity_create' ? undefined : COMPANY,
            ),
          )) as unknown as { outcome: string; readBack: Stand };
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return done.readBack;
        });
      const values = (of: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(of).map(([name, value]) => [box(name), value]),
        );
      const add = (
        of: Record<string, unknown>,
        relations: Record<string, string> = {},
      ) =>
        invoke('custom_kite_stand_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: values({ dry: true, ground: answer('ground_sand'), ...of }),
          relations,
        });
      const edit = (at: Stand, of: Record<string, unknown>) =>
        invoke('custom_kite_stand_update', {
          recordId: at.recordId,
          expectedRevision: at.revision,
          patch: values(of),
        });
      const moved = (at: Stand, to: 'archive' | 'restore') =>
        invoke(`custom_kite_stand_${to}`, {
          recordId: at.recordId,
          expectedRevision: at.revision,
        });
      const table = `north_star_module."${physicalNameFor('table', STAND)}"`;
      const column = (id: string) => `"${physicalNameFor('column', id)}"`;
      const stored = async (at: Stand, id: string) =>
        (
          await pool.query<{ v: string | null }>(
            `SELECT ${column(id)}::text AS v FROM ${table} WHERE record_id = $1`,
            [at.recordId],
          )
        ).rows[0]!.v;
      const live = async () =>
        (await service.status()).activeReleaseId as string;
      try {
        await ship({ kind: 'changeSet', patches: kiteTypes() });
        const maker = await invoke('custom_kite_maker_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: { [`${N}field.custom_kite_maker_name`]: 'Osprey' },
          relations: {},
        });
        let alpha = await add(
          { name: 'Alpha', care: 'Keep dry', height: '3' },
          { [LINK]: maker.recordId },
        );
        let bravo = await add({ name: 'Bravo', height: '3' });

        await t.test(
          'the archived records of our own checks are left out, and nothing else',
          async () => {
            const { rows } = await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM ${table} WHERE archived_at IS NOT NULL`,
            );
            assert.ok(rows[0]!.n > 0, 'the checks leave no records any more');
            const made = await drafted(press(TIPS, false));
            assert.match(
              made.issuedBefore!,
              /“Tips”: 1 record holds something in “Care” now\. That stays/u,
            );
            assert.match(
              made.issuedBefore!,
              /1 record holds something in “Maker”/u,
            );
          },
        );

        await t.test(
          'put away by one yes, and there again with what was typed',
          async () => {
            const made = await ship(press(TIPS, false));
            assert.match(
              made.renderedDiff,
              /“Tips” is put away\. On no form, page, list or file any more: “Care”, “Maker”/u,
            );
            assert.doesNotMatch(made.renderedDiff, /Removes/u);
            assert.equal(await stored(alpha, box('care')), 'Keep dry');
            // What Customize offers meanwhile is what the company sees.
            const targets = await service.targets();
            assert.ok(!JSON.stringify(targets).includes(box('care')));
            // And a form arranged meanwhile is stored against what is there.
            const form = targets.layouts!.find(
              ({ body }) =>
                body.mode === 'create' &&
                JSON.stringify(body).includes(box('notes')),
            )!;
            await ship(
              layoutCommand(form, { action: 'down', member: box('notes') }),
            );
            await ship(press(TIPS, true));
            assert.equal(await stored(alpha, box('care')), 'Keep dry');
            const again = (await service.targets())
              .layouts!.find(
                ({ body }) =>
                  body.mode === 'create' &&
                  JSON.stringify(body).includes(box('notes')),
              )!
              .body.sections.flatMap(({ fields }) =>
                fields.map(({ id }) => id),
              );
            assert.ok(again.includes(box('care')));
            assert.ok(
              again.indexOf(box('notes')) > again.indexOf(box('dry')),
              JSON.stringify(again),
            );
          },
        );

        await t.test(
          'a shared value is not a proposed filler for someone without the read',
          async () => {
            const yes = await drafted(press(SIZES, false));
            const tips = await drafted(press(TIPS, false));
            assert.match(yes.renderedDiff, /“3” in “Height”/u);
            assert.match(tips.issuedBefore!, /1 record holds/u);
            const { tenantId, environmentId } = app.runtime.identity;
            const key = [
              tenantId,
              environmentId,
              `${N}permission.custom_kite_stand_read`,
              STAND,
            ];
            const removed = await pool.query<{ role_id: string }>(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                 WHERE (tenant_id, environment_id, permission_id, resource_id) = ($1, $2, $3, $4)
                   AND revoked_at IS NULL RETURNING role_id`,
              key,
            );
            assert.ok(removed.rows.length);
            try {
              const made = await draft(press(SIZES, false));
              assert.equal(
                made.status,
                'refused',
                'an unread value went into the draft',
              );
              assert.match(
                made.message,
                /every box on every “Kite stand” in every company/u,
              );
              assert.doesNotMatch(made.message, /Alpha|Bravo|“3”/u);
              const answer = await refusedDraft(press(GALES, false));
              assert.match(answer, /every box on every “Kite stand”/u);
              assert.doesNotMatch(answer, /“Gale”|“Wind”/u);
              const previous = await refusalOf(
                service.reviewChange(yes.patchId),
              );
              assert.match(
                previous,
                /^CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD/u,
                'an old draft showed the inferred filler',
              );
              assert.doesNotMatch(previous, /“3”/u);
              const before = await service.reviewChange(tips.patchId);
              assert.equal(
                before.issuedBefore,
                undefined,
                'a hidden count was still reported',
              );
            } finally {
              await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                   WHERE (tenant_id, environment_id, permission_id, resource_id) = ($1, $2, $3, $4)
                     AND role_id = ANY($5::uuid[])`,
                [...key, removed.rows.map(({ role_id }) => role_id)],
              );
            }
          },
        );

        await t.test(
          'a second company can reuse an ID without its record being named',
          async () => {
            const other = randomUUID();
            await invoke('legal_entity_create', {
              recordId: other,
              relations: {},
              values: {
                [`${N}field.legal_entity_name`]: 'Second yard',
                [`${N}field.legal_entity_code`]: 'SECOND',
                [`${N}field.legal_entity_is_default`]: false,
                [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
              },
            });
            const changeKey = async (
              id: string,
              company: string,
              height: string,
              before: string,
              from: string,
            ) => {
              const moved = await pool.query(
                `UPDATE ${table} SET record_id = $1, legal_entity_id = $2, ${column(box('height'))} = $3
                   WHERE record_id = $4 AND legal_entity_id = $5`,
                [id, company, height, before, from],
              );
              assert.equal(moved.rowCount, 1);
            };
            await changeKey(
              alpha.recordId,
              other,
              '1',
              bravo.recordId,
              COMPANY,
            );
            try {
              const said = await refusedDraft(press(SIZES, false));
              assert.doesNotMatch(
                said,
                /Alpha|Bravo/u,
                'a shared ID named the wrong record',
              );
              assert.match(said, /1 record of “Kite stand”/u);
            } finally {
              await changeKey(
                bravo.recordId,
                COMPANY,
                '3',
                alpha.recordId,
                other,
              );
            }
          },
        );

        await t.test(
          'several values: refused by name, an archived one as well',
          async () => {
            let charlie = await add({ name: 'Charlie', height: '4' });
            charlie = await moved(charlie, 'archive');
            const said = await refusedDraft(press(SIZES, false));
            assert.match(
              said,
              /^“Sizes” cannot be put away yet, and nothing of it goes\. Not every record holds the same in “Height”/u,
            );
            for (const name of ['“Alpha”', '“Bravo”', '“Charlie” (archived)'])
              assert.ok(said.includes(name), said);
            charlie = await moved(charlie, 'restore');
            charlie = await edit(charlie, { height: '3' });
            await moved(charlie, 'archive');
          },
        );

        await t.test(
          'one value everywhere is the filler; another one before the switch stops it',
          async () => {
            const made = await drafted(press(SIZES, false));
            assert.match(
              made.renderedDiff,
              /each new “Kite stand” gets “3” in “Height” by itself/u,
            );
            await service.approve(made.patchId);
            const before = await live();
            bravo = await edit(bravo, { height: '5' });
            const said = await refusalOf(service.activate(made.patchId));
            assert.match(said, STILL);
            assert.match(
              said,
              /“Sizes” cannot be away\. The records no longer agree with this change/u,
            );
            assert.doesNotMatch(
              said,
              /Bravo|“5”|Height|\d+ records?/u,
              'it tells of a record',
            );
            assert.equal(await live(), before);
            // The same for an archived one.
            bravo = await moved(bravo, 'archive');
            assert.match(
              await refusalOf(service.activate(made.patchId)),
              STILL,
            );
            bravo = await moved(bravo, 'restore');
            bravo = await edit(bravo, { height: '3' });

            // Two at once: a save that is half done when the switch begins.
            const other = new pg.Client(connection);
            await other.connect();
            try {
              await other.query('BEGIN');
              // As a module write does: the live pointer is held first.
              await other.query(
                'SELECT 1 FROM platform.active_release_pointers WHERE tenant_id = $1 FOR SHARE',
                [app.runtime.identity.tenantId],
              );
              await other.query(
                `UPDATE ${table} SET ${column(box('height'))} = 9 WHERE record_id = $1`,
                [alpha.recordId],
              );
              const switching = refusalOf(service.activate(made.patchId));
              for (let look = 0; ; look += 1) {
                const waits = await pool.query(
                  `SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'
                      AND query LIKE '%active_release_pointers%FOR UPDATE%'`,
                );
                if (waits.rowCount) break;
                assert.ok(look < 400, 'the switch never waited');
                await new Promise((resolve) => setTimeout(resolve, 10));
              }
              await other.query('COMMIT');
              assert.match(await switching, STILL);
            } finally {
              await other.query('ROLLBACK');
              await other.end();
            }
            await pool.query(
              `UPDATE ${table} SET ${column(box('height'))} = 3 WHERE record_id = $1`,
              [alpha.recordId],
            );
            const done = await service.activate(made.patchId);
            assert.equal(done.status, 'activated', JSON.stringify(done));
          },
        );

        await t.test(
          'two people put something away: the second is asked again',
          async () => {
            const [one, two] = [
              await drafted(press(TIPS, false)),
              await drafted(press(WORDS, false)),
            ];
            await service.approve(one.patchId);
            await service.activate(one.patchId);
            const now = await live();
            const said = await refusalOf(
              service
                .approve(two.patchId)
                .then(() => service.activate(two.patchId)),
            );
            assert.match(said, /^CUSTOMIZE_/u);
            assert.equal(await live(), now, 'one of the two was lost');
            await ship(press(TIPS, true));
          },
        );

        await t.test(
          'a rollback by which a box goes counts as well',
          async () => {
            await ship(press(SIZES, true));
            const before = await live();
            alpha = { ...alpha, revision: Number(await revisionOf(alpha)) };
            alpha = await edit(alpha, { height: '7' });
            assert.match(await refusalOf(service.rollback()), STILL);
            assert.equal(await live(), before);
            alpha = await edit(alpha, { height: '3' });
            const done = await service.rollback();
            assert.equal(done.status, 'rolledBack');
          },
        );

        await t.test(
          'a box an engine reads goes while it is empty everywhere; an answer while nobody holds it',
          async () => {
            await ship(press(WORDS, false));
            await ship(press(WORDS, true));
            const delta = await add({
              name: 'Delta',
              notes: 'By the lake',
              wind: answer('wind_gale'),
            });
            assert.match(
              await refusedDraft(press(WORDS, false)),
              /Not every record holds the same in “Notes”/u,
            );
            assert.match(
              await refusedDraft(press(GALES, false)),
              /“Gale” is still the answer in “Wind” here: “Kite stand”: “Delta”/u,
            );
            await edit(delta, { wind: answer('wind_calm') });
            await ship(press(GALES, false));
            // A yes or no is one value like any other.
            const dry = await drafted(press(DRY, false));
            assert.match(
              dry.renderedDiff,
              /each new “Kite stand” gets “Yes” in “Dry” by itself/u,
            );
          },
        );

        await t.test(
          'records are named only to who reads every one, in every company',
          async () => {
            const { rows: found } = await pool.query<{ design: string }>(
              `SELECT convert_from(v.desired_state, 'UTF8') AS design
                 FROM platform.tenant_releases r
                 JOIN platform.app_package_revisions v
                   ON (v.tenant_id, v.revision_id) = (r.tenant_id, r.app_package_revision_id)
                WHERE r.release_id = $1`,
              [await live()],
            );
            const design = JSON.parse(found[0]!.design) as Record<
              string,
              unknown
            > & {
              readonly queries: readonly {
                readonly queryType: string;
                readonly sourceEntity: { readonly targetId: string };
                readonly permission: { readonly targetId: string };
              }[];
            };
            const { permission } = design.queries.find(
              (one) =>
                one.queryType === 'get' && one.sourceEntity.targetId === STAND,
            )!;
            const { tenantId, environmentId } = app.runtime.identity;
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              const roleId = randomUUID();
              await client.query(
                `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
                 VALUES ($1, $2, $3, 'staff-business:helper:' || $3::uuid::text)`,
                [tenantId, environmentId, roleId],
              );
              await client.query(
                `INSERT INTO platform.current_policy_permission_grants
                   (tenant_id, environment_id, role_id, permission_id, resource_id)
                 VALUES ($1, $2, $3, $4, $5)`,
                [tenantId, environmentId, roleId, permission.targetId, STAND],
              );
              const holds = async (company: string | null) => {
                const principalId = randomUUID();
                await client.query(
                  `INSERT INTO platform.current_policy_memberships
                     (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                   VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
                  [tenantId, environmentId, principalId, roleId, company],
                );
                return principalId;
              };
              const reads = (principalId: string, of: unknown = design) =>
                readsEvery(
                  client,
                  { tenantId, environmentId, principalId } as never,
                  of,
                  STAND,
                );
              const everywhere = await holds(null);
              assert.equal(await reads(everywhere), true);
              assert.equal(await reads(await holds(COMPANY)), false, 'of one');
              assert.equal(await reads(randomUUID()), false, 'a stranger');
              // A role that is kept from a box, or to its own records.
              const cut = {
                ...design,
                roleReads: [
                  { roleKey: 'helper', entityId: STAND, hiddenFieldIds: [] },
                ],
              };
              assert.equal(await reads(everywhere, cut), false, 'kept from it');
              await client.query(
                'UPDATE platform.current_policy_permission_grants SET resource_id = $1 WHERE role_id = $2',
                [`${N}entity.custom_kite_maker`, roleId],
              );
              assert.equal(await reads(everywhere), false, 'wrong resource');
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );

        await t.test(
          'the database keeps it closed in the real sign-in as well',
          async () => {
            const closed = async (writes: object) =>
              (
                await pool.query<{ closed: boolean }>(
                  'SELECT north_star_internal.staff_member_closed_part($1::jsonb) AS closed',
                  [
                    JSON.stringify({
                      kind: 'declareEnginePart',
                      part: TIPS.partId,
                      show: false,
                      writes: { buttons: [], lists: [], things: [], ...writes },
                    }),
                  ],
                )
              ).rows[0]!.closed;
            assert.equal(await closed({}), false);
            assert.equal(
              await closed({ away: { boxes: [], choices: [] } }),
              true,
              'boxes go',
            );
            assert.equal(await closed({ back: true }), true, 'boxes come back');
            // Also try each signed field without its enclosing away marker.
            // A reviewed part name must not let a new decision through.
            for (const field of [
              'acts',
              'and',
              'answers',
              'finishes',
              'is',
              'open',
              'or',
              'pages',
              'question',
              'reads',
              'stops',
              'width',
            ])
              assert.equal(
                await closed({ nested: [{ [field]: 'company' }] }),
                true,
                'the database opened ' + field,
              );
          },
        );

        await t.test(
          'nobody but the two logins of the switch may ask the count',
          async () => {
            const { rows } = await pool.query<{ who: string }>(
              `SELECT r.rolname AS who FROM pg_roles r
                WHERE NOT r.rolsuper AND r.rolname LIKE 'north_star%' AND NOT r.rolcanlogin
                  AND has_function_privilege(r.oid, 'north_star_internal.part_boxes_held(uuid,jsonb)', 'EXECUTE')
                ORDER BY 1`,
            );
            const { rows: pub } = await pool.query<{ open: boolean }>(
              `SELECT EXISTS (SELECT FROM pg_proc p, aclexplode(p.proacl) a
                 WHERE p.proname = 'part_boxes_held' AND a.grantee = 0) AS open`,
            );
            assert.deepEqual(pub, [{ open: false }]);
            const { rows: granted } = await pool.query<{ who: string }>(
              `SELECT a.grantee::regrole::text AS who FROM pg_proc p, aclexplode(p.proacl) a
                WHERE p.proname = 'part_boxes_held' AND a.grantee <> p.proowner ORDER BY 1`,
            );
            assert.deepEqual(
              granted.map(({ who }) => who),
              ['north_star_activation_verifier', 'north_star_runtime'],
              JSON.stringify(rows),
            );
          },
        );
      } finally {
        await close();
        await app.close();
      }
      async function revisionOf(at: Stand) {
        return (
          await pool.query<{ v: string }>(
            `SELECT revision::text AS v FROM ${table} WHERE record_id = $1`,
            [at.recordId],
          )
        ).rows[0]!.v;
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
