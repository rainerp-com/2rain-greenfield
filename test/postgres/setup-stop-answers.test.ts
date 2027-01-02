// postgres-suite: postgres-348 (estimate 90 s)
/**
 * STOP-1: a new version of ours that the company answers one way fits, and answered
 * another way does not. The page of each says what is true of that one, and the one
 * that was pressed last is the one that waits. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { fitted } from '../../packages/customization/src/change-to-fit.js';
import { setUpStop } from '../../packages/postgres-provider/src/setup-stop.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { answersOf, changedToFit } from '../helpers/bakery.js';
import { hireBase, hireRelease } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

/** Ours: the boat leaves by other actions in the newer version, and one needs a yes. */
const shipped = (...boat: Parameters<typeof stages>[1][]) => [
  type('Boat'),
  stages('boat', ...boat),
  type('Trip'),
  link('trip', 'Boat', 'boat', true),
  stages('trip', ['Planned', 'Out', 'Leave']),
];
const first = hireRelease(designOf(shipped(['Moored', 'At sea', 'Cast off'])));
const OURS = designOf([
  ...shipped(['Moored', 'At sea', 'Push off'], ['Moored', 'Adrift', 'Let go']),
  { kind: 'requireApproval', entity: entity('boat'), action: 'Let go' },
]);
const next = nextPlatformRelease(
  first as never,
  { ...OURS, package: hireBase().package },
  customPermissionBindings(OURS),
);

test(
  'each answer to a new version is checked by itself, and the one pressed last is the one that waits',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'setup-stop-answers',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'setup-stop-answers',
        };
        const stops = { setUpStop: setUpStop() };
        const start = { ...options, compiledApplication: first as never };
        const runtime = await openComposedApplicationRuntime(start);
        const before = await openCustomizeService({ ...start, ...stops });
        try {
          const made = await before.service.draft(
            {
              kind: 'addLinkedStep',
              entity: entity('trip'),
              action: 'Leave',
              link: relation('trip_boat'),
              operation: operation('boat_action_cast_off'),
            },
            'visualBuilder',
          );
          assert.ok(made.status === 'drafted', JSON.stringify(made));
          await before.service.approve(made.patchId);
          await before.service.activate(made.patchId);
        } finally {
          await before.close();
          await runtime.close();
        }

        const newer = { ...options, compiledApplication: next as never };
        const second = await openComposedApplicationRuntime(newer);
        await second.customizationQuestions;
        const on = await openCustomizeService({ ...newer, ...stops });
        try {
          const { service } = on;
          const answered = async (by: string, instead?: string) => {
            const questions = await service.upgradeQuestions(
              undefined,
              instead,
            );
            assert.ok(questions, 'the new version asks nothing');
            const answers = questions.asks.map((ask) => {
              const part = ask.fit?.instead[0];
              const option = part?.options.find(({ label }) => label === by);
              assert.ok(
                ask.fit && part && option,
                `${ask.title}: ${by} is no choice: ${JSON.stringify(ask).slice(0, 1_500)}`,
              );
              return changedToFit(
                questions,
                ask,
                fitted(ask.change, ask.fit, {
                  words: new Map(),
                  instead: new Map([[part.id, option.value]]),
                }),
              );
            });
            const drafted = await service.answerUpgrade({
              ...answersOf(questions, answers),
              ...(instead && { instead }),
            });
            assert.ok(
              drafted.status === 'drafted',
              JSON.stringify(drafted).slice(0, 1_500),
            );
            return drafted.upgradeId;
          };
          const page = async (
            form: Record<string, string> | null,
            url = '/?customize',
          ) => {
            for (let tries = 0; ; tries += 1) {
              const { html } = await renderCustomizeScreen(
                service as never,
                url,
                form,
                '',
              );
              if (!html.includes('="notInTime"')) return html;
              assert.ok(tries < 30, 'the check takes too long');
            }
          };
          const read = (patchId: string) =>
            page({ action: 'reviewUpgrade', patchId });
          const waits = () => page(null, '/?customize&setup=version');
          const yes = /data-customize-action="approve"/u;
          const SAYS = /data-setup-stops="1".*“Leave”.*“Let go”/su;

          const fits = await answered('Push off');
          const faulty = await answered('Let go', fits);
          assert.notEqual(fits, faulty);
          assert.match(await waits(), SAYS);
          assert.match(await read(faulty), SAYS);
          assert.doesNotMatch(await read(faulty), yes);
          const right = await read(fits);
          assert.match(right, yes, 'a version that fits was held back');
          assert.doesNotMatch(right, SAYS);
          // Refused, it says what it is of this one.
          const refused = await page({ action: 'approve', patchId: faulty });
          assert.match(refused, /did not go live/u);
          assert.match(refused, SAYS);

          // The first answer again is the same version, and now it is the one.
          assert.equal(await answered('Push off', faulty), fits);
          assert.equal(await service.versionWaits(), fits);
          assert.doesNotMatch(await waits(), SAYS);
          assert.match(
            await page({ action: 'approve', patchId: faulty }),
            SAYS,
            'a refusal says what another version brings',
          );
          await service.approve(fits);
          await service.activate(fits);
          assert.equal(await service.versionWaits(), null);
        } finally {
          await on.close();
          await second.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
