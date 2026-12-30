// postgres-suite: postgres-859 (estimate 120 s)
/**
 * BOOKS-PARTS-1 on PostgreSQL: a company that was set up while the books' acts
 * were Tasks of its page keeps every one of them. The next version is not taken
 * before the company has added them itself; the page says so, one press writes
 * the change, and after its yes the version is taken with all of them. Once for
 * a company that never changed anything, and once for one that did.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import { onlyKeepsActs } from '../../packages/customization/src/acts-that-go.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksActCalled, calledAct } from '../helpers/books-act-press.js';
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

const ACTS = [
  'Set books start',
  'Put account',
  'Set up chart',
  'Close books through',
  'Deposit receipts',
  'Start bank reconciliation',
  'Set intercompany accounts',
];
/** What their buttons are called on the new version. */
const NOW = ACTS.map((act) => calledAct(booksActCalled(act)!.kind));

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
        async ({ connection: c }) => {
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
          const all = (html: string, what: string, acts = ACTS) => {
            for (const act of acts)
              assert.ok(html.includes(`>${act}<`), `${act} is gone: ${what}`);
            assert.match(html, /surface\.bookkeeping_draft_list/u, what);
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
          all(await page(first), 'as it was set up');
          await first.close();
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
              const answer = await screen({
                action: 'draft',
                kind: 'declareEnginePart',
                keep: 'yes',
              });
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
            all(html, 'on the new version', NOW);
            // As buttons of its own now, each once.
            for (const act of NOW)
              assert.equal(html.split(`>${act}<`).length - 1, 1, act);
            assert.doesNotMatch(html, /:action\.bookkeeping_/u);
          } finally {
            await after.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
    },
  );

test('the one change that goes ahead of a new version is that one alone', () => {
  const part = {
    kind: 'declareEnginePart',
    part: 'northstar.ledger:part.bank',
    page: 'northstar.app:surface.legal_entity_detail',
    show: true,
  };
  assert.ok(onlyKeepsActs(authoredBefore, part));
  for (const other of [
    { ...part, show: false },
    { ...part, page: 'northstar.app:surface.item_detail' },
    { kind: 'changeSet', patches: [part, { kind: 'addField' }] },
    { kind: 'changeSet', patches: [] },
  ])
    assert.ok(!onlyKeepsActs(authoredBefore, other), JSON.stringify(other));
});
