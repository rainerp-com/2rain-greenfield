// postgres-suite: postgres-348 (estimate 45 s)
/**
 * GATE-1 on PostgreSQL: a change that brings something that does not fit is saved,
 * opened and approved as any other, and its review says what it is. Made-up types
 * only; no code names them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { setUpChecker } from '../../packages/postgres-provider/src/setup-check.js';
import {
  setupFindingsOf,
  type SetUpPin,
} from '../../packages/postgres-provider/src/setup-findings.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  designOf,
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

/** Trimming a wick lights its lamp; a wick without a lamp cannot be trimmed then,
 * and nothing says so beforehand. */
const LIVE = designOf([
  type('Lamp', [{ label: 'Oil', type: 'number' }]),
  stages('lamp', ['Dark', 'Lit', 'Light']),
  type('Wick', [{ label: 'Length', type: 'number' }]),
  link('wick', 'Lamp', 'lamp'),
  stages('wick', ['Whole', 'Trimmed', 'Trim']),
]);
const TRIM_LIGHTS = {
  kind: 'addLinkedStep',
  entity: entity('wick'),
  action: 'Trim',
  link: relation('wick_lamp'),
  operation: operation('lamp_action_light'),
};

test(
  'the review of a change says what it brings that does not fit, and nothing waits for it',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'setup-findings',
      async ({ connection, pool }) => {
        const options = {
          compiledApplication: hireRelease(LIVE) as never,
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'setup-findings',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const { service, close } = await openCustomizeService(options);
        try {
          const as = (who: string) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${who}` } },
              (view) =>
                Promise.resolve(trustedContextForRequestRuntimeView(view)),
            );
          const manager = await as('manager');
          const page = async (
            form: Record<string, string> | null,
            url = '/?customize',
            of = service,
          ) =>
            (await renderCustomizeScreen(of as never, url, form, '', manager))
              .html;
          const draft = async (change: unknown) => {
            const made = await service.draft(
              change,
              'visualBuilder',
              undefined,
              manager,
            );
            assert.ok(made.status === 'drafted', JSON.stringify(made));
            return made.patchId;
          };
          const harmless = await draft({
            kind: 'addField',
            entity: entity('lamp'),
            field: { label: 'Colour', type: 'text' },
          });
          const patchId = await draft(TRIM_LIGHTS);
          const SAYS = /“Trim”: “Lamp” has to be filled in/u;

          await t.test(
            'as data, for the change and the live design',
            async () => {
              const said = await service.setupFindings(patchId, manager);
              assert.ok(said?.state === 'checked', JSON.stringify(said));
              assert.equal(said.brings.length, 1);
              assert.match(said.brings[0]!.says, SAYS);
              const other = await service.setupFindings(harmless, manager);
              assert.ok(other?.state === 'checked');
              assert.deepEqual(other.brings, []);
              const live = await service.setupFindings(null, manager);
              assert.ok(live?.state === 'checked');
              assert.deepEqual(live.brings, []);
              assert.doesNotMatch(JSON.stringify(live), SAYS);
            },
          );

          await t.test(
            'whoever may not change the application is told nothing',
            async () => {
              const buyer = await as('buyer');
              assert.ok(await service.setupFindings(patchId, buyer));
              const { rowCount } = await pool.query(
                `UPDATE platform.current_policy_permission_grants AS held
                    SET revoked_at = clock_timestamp()
                   FROM platform.current_policy_memberships AS member
                  WHERE member.role_id = held.role_id AND held.revoked_at IS NULL
                    AND member.principal_id = $1
                    AND held.permission_id = 'northstar.runtime:permission.customize_author'
                    AND NOT EXISTS (SELECT FROM platform.current_policy_memberships AS other
                                     WHERE other.role_id = held.role_id AND other.principal_id = $2)`,
                [buyer.principalId, manager.principalId],
              );
              assert.ok(rowCount, 'the right was not taken');
              const without = await as('buyer');
              assert.equal(await service.setupFindings(patchId, without), null);
              assert.equal(await service.setupFindings(null, without), null);
            },
          );

          await t.test(
            'on the page of the review, with the way to the cure',
            async () => {
              const opened = await page({ action: 'reviewChange', patchId });
              assert.match(opened, /data-setup-findings="checked"/u);
              assert.match(opened, /This change brings: 1/u);
              assert.match(opened, SAYS);
              assert.match(
                opened,
                /href="\/\?customize#record-types-fields">Customize: Record types and fields</u,
              );
              assert.ok(
                opened.indexOf('data-setup-findings') <
                  opened.indexOf('data-customize-action="approve"'),
                'it stands before the yes',
              );
              const calm = await page({
                action: 'reviewChange',
                patchId: harmless,
              });
              assert.match(
                calm,
                /In what this change brings: Nothing found\./u,
              );
              const list = await page(null, '/?customize&setup=live');
              assert.match(list, /What is live: does it fit together\?/u);
              assert.doesNotMatch(list, SAYS);
            },
          );

          await t.test(
            'CURE-1: a fix is asked for, read with all it changes, and drafted by a press',
            async () => {
              /** The look goes on behind the page, which is opened again. */
              const looked = async (url: string) => {
                for (let tries = 0; ; tries += 1) {
                  const html = await page(null, url);
                  if (!html.includes('data-setup-cures="looking"')) return html;
                  assert.ok(tries < 60, 'no fix in time');
                }
              };
              const spare = await draft({
                kind: 'changeSet',
                patches: [
                  link('wick', 'Spare', 'lamp'),
                  { ...TRIM_LIGHTS, link: relation('wick_spare') },
                ],
              });
              const opened = await page({
                action: 'reviewChange',
                patchId: spare,
              });
              const href = /href="([^"]+)" data-look-for-fix/u.exec(
                opened,
              )?.[1];
              assert.ok(href, 'no way to a fix');
              const url = href.replaceAll('&amp;', '&');
              const count = async () =>
                Number(
                  (
                    await pool.query<{ n: string }>(
                      'SELECT count(*) AS n FROM platform.customization_patches',
                    )
                  ).rows[0]!.n,
                );
              const drafts = await count();
              const html = await looked(url);
              assert.equal(await count(), drafts, 'a look saves nothing');
              assert.match(html, SAYS);
              assert.match(
                html,
                /“Spare \(Lamp\)” has to be filled in on every new Wick from now on/u,
              );
              const form = (of: string) =>
                Object.fromEntries(
                  [
                    ...of.matchAll(
                      /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                    ),
                  ].map(([, name, value]) => [name!, value!]),
                );
              const [, first] = html.split('data-setup-cure="');
              assert.match(first!, /^with"/u);
              const fields = form(first!.split('</form>')[0]!);
              assert.equal(fields.action, 'draftCure');
              // What is pressed is what was read, or nothing at all.
              const other = await page({ ...fields, cure: 'f'.repeat(64) });
              assert.match(other, /is not offered any more/u);
              assert.equal(await count(), drafts);
              const drafted = await page(fields);
              assert.equal(await count(), drafts + 1);
              assert.match(drafted, /data-customize-action="approve"/u);
              assert.match(
                drafted,
                /In what this change brings: Nothing found\./u,
              );
              // Nobody without the right is told, or offered anything.
              const fault = new URL(url, 'http://x').searchParams.get('fault')!;
              assert.equal(
                await service.setupCures(spare, fault, await as('buyer')),
                null,
              );
              assert.deepEqual(
                await service.setupCures(harmless, fault, manager),
                { state: 'gone' },
              );
            },
          );

          await t.test(
            'a check that is late or breaks holds up no review',
            async () => {
              const lines: string[] = [];
              const reviewed = async (
                more: NonNullable<Parameters<typeof setupFindingsOf>[1]>,
              ) => {
                const runtime = new pg.Pool({
                  ...connection,
                  user: 'north_star_runtime',
                  max: 2,
                });
                try {
                  const find = setupFindingsOf(runtime, {
                    log: (line) => lines.push(line),
                    ...more,
                  });
                  const with_ = Object.create(service) as typeof service;
                  Object.defineProperty(with_, 'setupFindings', {
                    value: (id: string | null, actor: typeof manager) =>
                      find(actor, id),
                  });
                  for (const name of ['reviewChange', 'targets'] as const)
                    Object.defineProperty(with_, name, {
                      value: (
                        service[name] as (...all: never[]) => unknown
                      ).bind(service),
                    });
                  return await page(
                    { action: 'reviewChange', patchId },
                    undefined,
                    with_,
                  );
                } finally {
                  await runtime.end();
                }
              };
              const late = await reviewed({ waitMs: 0 });
              assert.match(late, /data-setup-findings="notInTime"/u);
              const broken = await reviewed({
                check: () => Promise.reject(new Error('it broke')),
              });
              assert.match(broken, /data-setup-findings="notChecked"/u);
              assert.doesNotMatch(broken, /it broke/u);
              assert.equal(lines.length, 1);
              assert.match(lines[0]!, /^SETUP_CHECK_FAILED .*it broke/u);
              for (const html of [late, broken])
                assert.match(html, /data-customize-action="approve"/u);
            },
          );

          await t.test(
            'a change with a fault is approved, and told before it goes live',
            async () => {
              const approved = await page({ action: 'approve', patchId });
              assert.match(approved, SAYS);
              assert.match(approved, /data-customize-action="activate"/u);
            },
          );
          await t.test(
            'a changed release or policy withholds the new private type even from a warm cache',
            async () => {
              const current = async () => {
                const { rows } = await pool.query<SetUpPin>(
                  `SELECT p.pointer_id AS "pointerId", p.release_id AS "releaseId",
                          p.fence::integer AS fence, COALESCE(e.policy_version::text, '0') AS "policyEpoch"
                     FROM platform.active_release_pointers AS p
                     LEFT JOIN platform.current_policy_epochs AS e USING (tenant_id, environment_id)
                    WHERE p.tenant_id = $1 AND p.environment_id = $2`,
                  [manager.tenantId, manager.environmentId],
                );
                return rows[0]!;
              };
              await service.activate(patchId);
              const old = await current();
              const label = 'Private lantern';
              const added = await draft(type(label));
              await service.approve(added);
              await service.activate(added);
              const live = await current();
              assert.notEqual(live.releaseId, old.releaseId);
              const runtime = new pg.Pool({
                ...connection,
                user: 'north_star_runtime',
                max: 2,
              });
              try {
                let runs = 0;
                const find = setupFindingsOf(runtime, {
                  check: setUpChecker({
                    broke: (error) => assert.fail(String(error)),
                    run: async (bytes) => {
                      runs += 1;
                      assert.ok(
                        Buffer.from(bytes).toString('utf8').includes(label),
                      );
                      return {
                        findings: [],
                        hints: [],
                        unknown: [{ typeId: entity('private_lantern'), label }],
                      };
                    },
                  }),
                });
                // The earlier visibility decision has no entry for this type.
                const stale = { ...old, policyEpoch: live.policyEpoch };
                assert.equal(await find(manager, null, stale), null);
                assert.equal(runs, 0);
                assert.match(
                  JSON.stringify(await find(manager, null, live)),
                  /Private lantern/u,
                );
                assert.equal(await find(manager, null, stale), null);
                assert.equal(
                  await find(manager, null, {
                    ...live,
                    policyEpoch: 'earlier',
                  }),
                  null,
                );
                assert.equal(
                  await find(manager, null, { ...live, fence: live.fence - 1 }),
                  null,
                );
                assert.equal(runs, 1);
              } finally {
                await runtime.end();
              }
            },
          );
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
