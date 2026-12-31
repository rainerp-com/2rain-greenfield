// postgres-suite: postgres-890 (estimate 200 s)
/**
 * BOOKS-PARTS-1 on PostgreSQL: a company that was set up while the books' acts
 * were Tasks of its page keeps every one of them. The next version is not taken
 * before the company has added them itself; the page says so, one press writes
 * the change, and after its yes the version is taken with all of them. Gone back
 * from it, every button is there again. Once for a company that never changed
 * anything, and once for one that did: it has a field and eight buttons of its
 * own on that page, one more than there is room for beside the 24 and the way
 * equipment wears, which came to the same part later (WEAR-1).
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Pool } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  enginePart,
  engineParts,
} from '../../packages/canonical-model/src/engine-parts.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import {
  BOOKS_ACTS,
  booksAct,
} from '../../packages/canonical-model/src/books-acts.js';
import { onlyKeepsActs } from '../../packages/customization/src/acts-that-go.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const next = readCompiledRelease(
  'apps/web/release/app.compiled',
) as unknown as {
  bootstrap: unknown;
  applications: readonly { normalizedDefinitionBytesBase64: string }[];
};
/** The application as it shipped while its company page had the Tasks. */
const older = {
  schemaVersion: 'northstar.web:compiled-application-release/v1',
  application: next.applications[0],
  bootstrap: next.bootstrap,
};
const authoredBefore = canonicalAuthoredProjection(
  JSON.parse(
    Buffer.from(
      next.applications[0]!.normalizedDefinitionBytesBase64,
      'base64',
    ).toString('utf8'),
  ) as never,
) as unknown as Record<string, unknown>;

/** All of them: what its Task was called, and what its button is called now. */
const ACTS = Object.values(
  JSON.parse(
    readFileSync('test/helpers/books-act-names.json', 'utf8'),
  ) as Record<string, { readonly kind: string; readonly label: string }>,
).map(({ kind, label }) => ({ task: label, button: booksAct(kind)!.label }));
const STATEMENTS = [
  'trial_balance',
  'gl_detail',
  'income_statement',
  'balance_sheet',
];

const PAGE = 'northstar.app:surface.legal_entity_detail';
/** Eight of the company's own, of an act that is none of the books'. */
const OWN = Array.from({ length: 8 }, (_, at) => `Our own ${String(at + 1)}`);
const ownAct = async (service: {
  targets(): Promise<{
    readonly popupActions?: Parameters<typeof popupCommand>[0];
  }>;
}) => {
  const { popupActions = [] } = await service.targets();
  const option = popupActions.find(
    ({ surface, engine, idle, place, target }) =>
      surface === PAGE &&
      engine &&
      !idle &&
      place === 'record' &&
      target.kind === 'engineAction' &&
      !engineParts().some(({ acts }) => acts?.includes(target.action)),
  );
  assert.ok(option, 'the page takes no other button');
  return option;
};

/** The rights of some acts are in no role until an owner names them: here one
 * role of the demo manager names them, so that every button can be looked for. */
async function namesEveryRight(pool: Pool): Promise<void> {
  const { rowCount } = await pool.query(
    `WITH manager AS (
       SELECT m.tenant_id,m.environment_id,m.principal_id,gen_random_uuid() AS role_id
         FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        WHERE r.role_key='local-demo-manager' AND m.revoked_at IS NULL LIMIT 1
     ), role AS (
       INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       SELECT tenant_id,environment_id,role_id,'test-names-the-books' FROM manager
     ), member AS (
       INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
       SELECT tenant_id,environment_id,gen_random_uuid(),principal_id,role_id FROM manager
     )
     INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT tenant_id,environment_id,role_id,g.permission,g.resource FROM manager,
       (SELECT 'northstar.app:permission.bookkeeping_'||one,'northstar.app:entity.legal_entity'
          FROM unnest($1::text[]) one
        UNION ALL
        SELECT 'northstar.ledger:permission.'||one,'northstar.ledger:capability.books'
          FROM unnest($2::text[]) one
        UNION ALL
        SELECT 'northstar.ledger:permission.assets_'||one,'northstar.ledger:capability.fixed_assets'
          FROM unnest($3::text[]) one) g(permission,resource)`,
    [
      [
        'stock_setup',
        'recognition_run',
        'fixed_asset_configure',
        'fixed_asset_depreciate',
        'fixed_asset_dispose',
      ],
      ['stock_setup', 'recognition_run'],
      ['configure', 'depreciate', 'dispose'],
    ],
  );
  assert.equal(rowCount, 10);
}

for (const [name, changed] of [
  ['books-older-as-it-was', false],
  ['books-older-changed', true],
] as const)
  test(
    `${name}: no button is lost, and the new version is taken after a yes`,
    { timeout: 900_000 },
    async () => {
      await withEphemeralPostgres(
        name,
        async ({ connection: c, pool }) => {
          const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
          const at = { databaseUrl, tenantSlug: name };
          const page = async (app: {
            readonly baseUrl: string;
          }): Promise<string> => {
            const answer = await fetch(
              `${app.baseUrl}/?surface=northstar.app:surface.legal_entity_detail&record=${COMPANY}`,
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            return answer.text();
          };
          // A Task that asks nothing said “Review …” on its button.
          const times = (html: string, words: string) =>
            html.split(`>${words}<`).length -
            1 +
            (html.split(`>Review ${words}<`).length - 1);
          const all = (
            html: string,
            what: string,
            by: readonly ('task' | 'button')[] = ['task'],
          ) => {
            const gone = by.flatMap((one) =>
              ACTS.map((act) => act[one]).filter(
                (words) => !times(html, words),
              ),
            );
            assert.deepEqual(gone, [], what);
            assert.match(html, /surface\.bookkeeping_draft_list/u, what);
            for (const one of STATEMENTS)
              assert.ok(
                html.includes(`query.bookkeeping_${one}`),
                `${one} is gone: ${what}`,
              );
          };
          const customize = async (
            work: (
              service: Awaited<
                ReturnType<typeof openCustomizeService>
              >['service'],
            ) => Promise<void>,
            more: object = {},
          ) => {
            const opened = await openCustomizeService({ ...at, ...more });
            try {
              await work(opened.service);
            } finally {
              await opened.close();
            }
          };
          const first = await startComposedApplication({
            ...at,
            compiledApplication: older as never,
            port: 0,
          });
          try {
            await namesEveryRight(pool);
            all(await page(first), 'as it was set up');
          } finally {
            await first.close();
          }
          if (changed)
            await customize(
              async (service) => {
                const drafted = await service.draft(
                  {
                    kind: 'addField',
                    entity: 'northstar.app:entity.party',
                    screens: 'record',
                    field: { type: 'text', label: 'Dock note' },
                  },
                  'visualBuilder',
                );
                assert.ok(
                  drafted.status === 'drafted',
                  JSON.stringify(drafted).slice(0, 900),
                );
                await service.approve(drafted.patchId);
                await service.activate(drafted.patchId);
                const option = await ownAct(service);
                const buttons = await service.draft(
                  {
                    kind: 'changeSet',
                    patches: OWN.map((label) =>
                      popupCommand([option], {
                        option: popupOptionId(option),
                        label,
                        inputs: option.fields.map(({ id }) => ({
                          binding: id,
                          source: 'entry',
                        })),
                      }),
                    ),
                  } as never,
                  'visualBuilder',
                );
                assert.ok(
                  buttons.status === 'drafted',
                  JSON.stringify(buttons).slice(0, 900),
                );
                await service.approve(buttons.patchId);
                await service.activate(buttons.patchId);
              },
              { compiledApplication: older as never },
            );

          // The next version starts: this company goes on with its own.
          const waits = await startComposedApplication({ ...at, port: 0 });
          try {
            assert.match(
              JSON.stringify(waits.runtime.customizationUpgrade),
              /So that no button is lost, the version you have goes on with every button/u,
            );
            all(await page(waits), 'while the next version waits');
            await customize(async (service) => {
              const screen = (form: Record<string, string> | null = null) =>
                renderCustomizeScreen(
                  service as never,
                  'http://page.local/?customize',
                  form as never,
                );
              const shown = await screen();
              assert.match(shown.html, /<form[^>]* data-keep-buttons/u);
              assert.match(shown.html, /each of them stands there twice/u);
              // Nothing else is drafted on the older version.
              await assert.rejects(
                service.draft(
                  {
                    kind: 'addField',
                    entity: 'northstar.app:entity.item',
                    screens: 'record',
                    field: { type: 'text', label: 'Shelf' },
                  },
                  'visualBuilder',
                ),
                /pending platform upgrade/u,
              );
              const keep = () =>
                screen({
                  action: 'draft',
                  kind: 'declareEnginePart',
                  keep: 'yes',
                });
              if (changed) {
                // No room for all: it says to take buttons off, and that goes.
                assert.match(
                  (await keep()).html,
                  /There is no room on this page for .*Take buttons off it/u,
                );
                const option = await ownAct(service);
                const button = option.existing.find(
                  ({ label }) => label.text === OWN[0],
                )!;
                const off = await screen({
                  action: 'draft',
                  kind: 'addPopupActionRevision',
                  popup: popupOptionId(option),
                  contract: option.target.contractVersion,
                  button: button.actionId,
                  predecessor: button.revisionId,
                  label: button.label.text,
                  retire: 'yes',
                });
                assert.ok(off.statusCode < 400, off.html.slice(0, 2_000));
                const taken = (await service.status()).patches.at(-1)!;
                assert.equal(taken.state, 'drafted');
                await service.approve(taken.patchId);
                await service.activate(taken.patchId);
              }
              const answer = await keep();
              assert.ok(answer.statusCode < 400, answer.html.slice(0, 2_000));
              const { patches } = await service.status();
              const drafted = patches.at(-1)!;
              assert.equal(drafted.state, 'drafted');
              await service.approve(drafted.patchId);
              await service.activate(drafted.patchId);
              const upgrade = await service.prepareUpgrade();
              assert.ok(
                upgrade.status === 'drafted',
                JSON.stringify(upgrade).slice(0, 1_500),
              );
              await service.approve(upgrade.upgradeId);
              await service.activate(upgrade.upgradeId);
            });
          } finally {
            await waits.close();
          }
          const after = await startComposedApplication({ ...at, port: 0 });
          try {
            const html = await page(after);
            all(html, 'on the new version', ['button']);
            // As buttons of its own now, each once.
            for (const { button } of ACTS)
              assert.equal(times(html, button), 1, button);
            assert.doesNotMatch(html, /:action\.bookkeeping_/u);
          } finally {
            await after.close();
          }
          // And back once: the version before, with its Tasks and what was kept.
          await customize(async (service) => {
            // The act of its own buttons need not be shown to this person, so
            // the design is asked for them.
            if (changed)
              assert.deepEqual(
                (await ownAct(service)).existing
                  .filter(({ status }) => status === 'active')
                  .map(({ label }) => label.text),
                OWN.slice(1),
                'its own buttons are not the ones it left there',
              );
            const status = await service.status();
            assert.ok(status.rollbackAvailable, JSON.stringify(status));
            await service.rollback();
          });
          const back = await startComposedApplication({ ...at, port: 0 });
          try {
            all(await page(back), 'gone back', ['task', 'button']);
          } finally {
            await back.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
    },
  );

test('the acts and statements looked at are all there are', () => {
  // CURRENCY-1 came after that version: no older page had a Task for its acts.
  const since = new Set(
    enginePart('northstar.ledger:part.other_currencies')!.acts,
  );
  assert.ok(since.size > 0);
  assert.deepEqual(
    ACTS.map(({ button }) => button).sort(),
    BOOKS_ACTS.filter(({ kind }) => !since.has(kind))
      .map(({ label }) => label)
      .sort(),
  );
  assert.equal(ACTS.length, 24);
  const { statements } = enginePart('northstar.ledger:part.books')!;
  assert.deepEqual(
    [...statements!(authoredBefore)].sort(),
    STATEMENTS.map((one) => `northstar.app:query.bookkeeping_${one}`).sort(),
  );
});

test('the one change that goes ahead of a new version is that one alone', () => {
  const part = {
    kind: 'declareEnginePart',
    part: 'northstar.ledger:part.bank',
    page: 'northstar.app:surface.legal_entity_detail',
    show: true,
  };
  const off = {
    kind: 'addPopupActionRevision',
    status: 'retired',
    surface: PAGE,
  };
  for (const one of [part, off, { kind: 'changeSet', patches: [off, part] }])
    assert.ok(onlyKeepsActs(authoredBefore, one), JSON.stringify(one));
  for (const other of [
    { ...part, show: false },
    { ...part, page: 'northstar.app:surface.item_detail' },
    { ...off, status: 'active' },
    { ...off, surface: 'northstar.app:surface.item_detail' },
    { kind: 'changeSet', patches: [off, { ...off, status: 'active' }] },
    { kind: 'changeSet', patches: [part, { kind: 'addField' }] },
    { kind: 'changeSet', patches: [] },
  ])
    assert.ok(!onlyKeepsActs(authoredBefore, other), JSON.stringify(other));
});
