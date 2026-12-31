// postgres-suite: postgres-918 (estimate 420 s)
/**
 * UPGRADE-REPAIR-1, slice 2: what can come between a company's answers and its
 * new version. Two people at once, two starts at once, a change of the company,
 * a still newer version of ours, the answers of another company. And what had to
 * be filled in does not stop a new record once it is put away.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { worldOver } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  answersOf,
  changedToFit,
  leftOut,
  publish,
  text,
} from '../helpers/bakery.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withOurs } from '../helpers/shipped-version.js';

const NS = 'northstar.app:';

test('answers stand through two people, two starts, a change of the company and a newer version, and hold for no other company', async () => {
  await withEphemeralPostgres(
    'upgrade-answers-between',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const type = (label: string) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      });
      // A version of ours that brings types which a company may have made
      // itself already.
      const ours = (brings: readonly string[]) => {
        const start = withOurs([], '1.0.0');
        const made = applyCustomizationPatches(
          start,
          brings.map((label) => {
            const parsed = parseCustomizationPatch(type(label));
            assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
            return parsed.patch;
          }),
        );
        assert.ok(
          made.status === 'applied',
          JSON.stringify(made).slice(0, 900),
        );
        return JSON.parse(
          JSON.stringify({
            ...(made.authored as object),
            package: start.package,
          }).replaceAll(/custom_(bay|gate)/gu, 'custom_our_$1'),
        ) as Record<string, unknown>;
      };
      const after = (previous: unknown, design: Record<string, unknown>) =>
        nextPlatformRelease(previous, design, customPermissionBindings(design));
      const first = after(
        readCompiledRelease('apps/web/release/app.compiled'),
        withOurs([], '1.0.0'),
      );
      const next = after(first, ours(['Bay']));
      const third = after(next, ours(['Bay', 'Gate']));
      const at = (tenantSlug: string, version: typeof first) => ({
        databaseUrl,
        tenantSlug,
        compiledApplication: version,
      });
      const boot = async (options: ReturnType<typeof at>) => {
        const runtime = await openComposedApplicationRuntime(options);
        try {
          return runtime.customizationUpgrade;
        } finally {
          await runtime.close();
        }
      };
      const customize = async <Out>(
        options: ReturnType<typeof at>,
        work: (
          opened: Awaited<ReturnType<typeof openCustomizeService>>,
        ) => Promise<Out>,
      ) => {
        const opened = await openCustomizeService(options);
        try {
          return await work(opened);
        } finally {
          await opened.close();
        }
      };

      const delivered = (
        app: Awaited<ReturnType<typeof startComposedApplication>>,
        name: string,
      ) =>
        worldOver(app.runtime, String(connection.database)).create(
          'custom_delivery',
          { name },
        );

      // Two companies with a type “Bay” of their own; in the bakery every
      // delivery has to say which bay it goes to.
      for (const company of ['bakery', 'brewery']) {
        const app = await startComposedApplication({
          ...at(company, first),
          port: 0,
        });
        try {
          await customize(at(company, first), async (opened) => {
            await publish(
              opened,
              company === 'brewery'
                ? type('Bay')
                : {
                    kind: 'changeSet',
                    patches: [
                      type('Bay'),
                      type('Delivery'),
                      {
                        kind: 'addLink',
                        entity: `${NS}entity.custom_delivery`,
                        label: 'Goes to',
                        target: `${NS}entity.custom_bay`,
                        required: true,
                      },
                    ],
                  },
            );
          });
          if (company === 'bakery')
            await assert.rejects(
              () => delivered(app, 'Without a bay'),
              'what has to be filled in can be left empty',
            );
        } finally {
          await app.close();
        }
      }

      for (const company of ['bakery', 'brewery'])
        assert.equal((await boot(at(company, next)))?.status, 'rejected');
      const { mine, answers, prepared } = await customize(
        at('bakery', next),
        async ({ service }) => {
          const mine = await service.upgradeQuestions();
          assert.ok(mine);
          assert.deepEqual(
            mine.asks.map(({ title }) => title),
            ['Adds the record type “Bay”'],
          );
          const [bay] = mine.asks;
          assert.ok(bay && !('cannot' in bay.leaveOut));
          assert.deepEqual(
            bay.leaveOut.with.map(({ title }) => title),
            ['Adds the link “Goes to” (Delivery)'],
          );
          const answers = answersOf(mine, [leftOut(mine, bay)]);
          // Two people press at the same moment, each with an answer of their
          // own: one version is prepared, and the other person is told.
          const both = await Promise.all(
            [
              answers,
              answersOf(mine, [
                changedToFit(mine, bay, {
                  ...(bay.change as unknown as object),
                  label: 'Berth',
                }),
              ]),
            ].map((given) =>
              service.answerUpgrade(given).catch((error: unknown) => error),
            ),
          );
          const [prepared] = both.filter(
            (one) => (one as { status?: string }).status === 'drafted',
          ) as { upgradeId: string }[];
          assert.ok(prepared, JSON.stringify(both).slice(0, 1_500));
          assert.deepEqual(
            both
              .map((one) => (one as { code?: string }).code ?? 'drafted')
              .toSorted(),
            ['CUSTOMIZE_ANSWERED_ALREADY', 'drafted'],
          );
          return { mine, answers, prepared };
        },
      );

      // Another company's answers say nothing here.
      await customize(at('brewery', next), async ({ service }) => {
        const theirs = await service.upgradeQuestions();
        assert.ok(theirs);
        assert.equal(theirs.asks.length, 1);
        for (const [given, code] of [
          [answers, 'CUSTOMIZE_DRAFT_STALE'],
          [
            {
              ...answers,
              sourceReleaseId: theirs.sourceReleaseId,
              answers: [leftOut(mine, mine.asks[0]!)],
            },
            'CUSTOMIZE_ANSWER_NOT_ASKED',
          ],
        ] as const) {
          const refused = await service.answerUpgrade(given);
          assert.equal(
            'code' in refused ? refused.code : refused.status,
            code,
            'the answers of one company were used for another one',
          );
        }
        assert.deepEqual((await service.status()).upgrades, []);
      });

      // Started again in the middle, two at once: the answered version stands,
      // once, and nothing is asked again.
      const again = await Promise.all([
        boot(at('bakery', next)),
        boot(at('bakery', next)),
      ]);
      for (const one of again) {
        assert.ok(one?.status === 'drafted', JSON.stringify(one).slice(0, 900));
        assert.equal(one.upgradeId, prepared.upgradeId);
      }
      await customize(at('bakery', next), async (opened) => {
        const { service } = opened;
        assert.equal(await service.upgradeQuestions(), null);
        assert.equal((await service.status()).upgrades.length, 1);
        // The company goes on: what was answered is prepared again with it.
        await publish(opened, text('Shelf'));
        await assert.rejects(() => service.approve(prepared.upgradeId));
      });
      const later = await boot(at('bakery', next));
      assert.ok(
        later?.status === 'drafted',
        JSON.stringify(later).slice(0, 1_500),
      );
      assert.notEqual(later.upgradeId, prepared.upgradeId);
      assert.match(later.renderedDiff, /Left out: Adds the record type “Bay”/u);

      // A still newer version of ours comes before anybody approved: the same
      // answers fit the same findings, and the version between goes.
      const app = await startComposedApplication({
        ...at('bakery', third),
        port: 0,
      });
      try {
        const newest = app.runtime.customizationUpgrade;
        assert.ok(
          newest?.status === 'drafted',
          JSON.stringify(newest).slice(0, 1_500),
        );
        await customize(at('bakery', third), async ({ service }) => {
          await assert.rejects(() => service.approve(later.upgradeId));
          await service.approve(newest.upgradeId);
          await service.activate(newest.upgradeId);
          assert.equal((await service.status()).activeChain.length, 2);
          // No bay is asked of a new delivery any more.
          assert.ok((await delivered(app, 'After')).recordId);
          // Back on the version before, it is asked again.
          await service.rollback();
          await assert.rejects(
            () => delivered(app, 'Back'),
            'what is shown again is not asked again',
          );
        });
      } finally {
        await app.close();
      }
      // Nothing of the brewery moved.
      const { rows } = await pool.query<{ many: string }>(
        `SELECT count(DISTINCT tenant_id) AS many FROM platform.customization_upgrades`,
      );
      assert.equal(rows[0]?.many, '1');
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
