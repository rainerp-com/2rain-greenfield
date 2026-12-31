// postgres-suite: postgres-886 (estimate 330 s)
/**
 * UPGRADE-REPAIR-1: "Change it to fit" with another part in the place of one
 * that a new version of ours has no more. A rule goes on with another field; a
 * link leads to another record type, where it is a new one and begins empty,
 * and what was saved in the old one is there again after the step back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { fitted } from '../../packages/customization/src/change-to-fit.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { putAway } from '../../packages/customization/src/put-away.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  answersOf,
  changedToFit,
  newItem,
  publish,
  RULE_SAYS,
  ruleOnShelfLife,
  SHELF_LIFE,
} from '../helpers/bakery.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { oursOnItem, withOurs } from '../helpers/shipped-version.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
const entity = (name: string) => `${NS}entity.custom_${name}`;
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
});
const ours = (label: string): Json => {
  const parsed = parseCustomizationPatch(type(label));
  assert.ok(parsed.status === 'parsed');
  const made = applyCustomizationPatches(firstPartyAuthored, [parsed.patch]);
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 900));
  return {
    ...(made.authored as Json),
    package: (firstPartyAuthored as Json).package,
  };
};

test('a rule goes on with another field, and a link leads to another record type', async () => {
  await withEphemeralPostgres(
    'upgrade-answers-instead',
    async ({ connection }) => {
      const after = (previous: unknown, design: Json) =>
        nextPlatformRelease(previous, design, customPermissionBindings(design));
      const life = { label: 'Shelf life', type: 'decimal' } as const;
      const oven = withOurs([life], '1.0.0', ours('Oven'));
      const first = after(
        readCompiledRelease('apps/web/release/app.compiled'),
        oven,
      );
      // Ours takes the Oven and the "Shelf life" away and brings others.
      const furnace = withOurs(
        [
          { ...life, gone: true },
          { label: 'Keeps for', type: 'decimal' },
        ],
        '1.0.0',
        ours('Furnace'),
      );
      putAway(
        furnace,
        oven,
        normalizeApplicationPackage(
          structuredClone(oven) as never,
        ) as unknown as Json,
      );
      const next = after(first, furnace);
      const on = async (
        version: typeof first,
        work: (
          opened: Awaited<ReturnType<typeof openCustomizeService>>,
          world: ReturnType<typeof worldOver>,
          app: Awaited<ReturnType<typeof startComposedApplication>>,
        ) => Promise<void>,
      ) => {
        const at = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'instead',
          compiledApplication: version,
        };
        const app = await startComposedApplication({ ...at, port: 0 });
        await app.runtime.customizationQuestions;
        const opened = await openCustomizeService(at);
        try {
          await work(
            opened,
            worldOver(app.runtime, String(connection.database)),
            app,
          );
        } finally {
          await opened.close();
          await app.close();
        }
      };
      /** The page of a delivery, as whoever works there reads it. */
      const page = async (
        app: Awaited<ReturnType<typeof startComposedApplication>>,
        record: string,
      ) => {
        const read = await fetch(
          `${app.baseUrl}/?${new URLSearchParams({
            surface: `${NS}surface.custom_delivery_detail`,
            record,
            [`${NS}parameter.custom_delivery_get_legal_entity_scope`]: COMPANY,
          }).toString()}`,
          { headers: { cookie: 'northstar-demo-actor=manager' } },
        );
        const html = await read.text();
        assert.equal(
          read.status,
          200,
          html
            .slice(html.indexOf('<main'))
            .replaceAll(/<[^>]*>/gu, ' ')
            .slice(0, 900),
        );
        return html;
      };
      const item = (
        world: ReturnType<typeof worldOver>,
        sku: string,
        values: Record<string, string>,
      ) =>
        world.invoke('item_create', newItem(sku, values), { actor: 'buyer' });

      let old = '';
      await on(first, async (opened, world, app) => {
        await ruleOnShelfLife(opened);
        await publish(opened, {
          kind: 'changeSet',
          patches: [
            type('Delivery'),
            {
              kind: 'addLink',
              entity: entity('delivery'),
              label: 'Goes to',
              target: entity('oven'),
              required: true,
            },
          ],
        });
        // It names the link, and was made before anybody answered.
        await publish(opened, {
          kind: 'declareLinkLater',
          entity: entity('delivery'),
          links: [`${NS}relation.custom_delivery_goes_to`],
          change: 'yes',
        });
        const { recordId: stone } = await world.create('custom_oven', {
          name: 'Stone',
        });
        old = (
          await world.create(
            'custom_delivery',
            { name: 'Monday' },
            { goes_to: stone },
          )
        ).recordId;
        assert.match(await page(app, old), /Stone/u);
        await assert.rejects(() => item(world, 'OLD', { [SHELF_LIFE]: '0' }), {
          message: RULE_SAYS,
        });
      });

      await on(next, async (opened, world, app) => {
        assert.equal(app.runtime.customizationUpgrade?.status, 'rejected');
        const questions = await opened.service.upgradeQuestions();
        assert.ok(questions);
        const instead = (label: string, by: string) => {
          const ask = questions.asks.find(({ title }) => title.includes(label));
          const part = ask?.fit?.instead[0];
          const option = part?.options.find((one) => one.label === by);
          assert.ok(ask?.fit && part && option, `${label}: ${by} is no choice`);
          return changedToFit(
            questions,
            ask,
            fitted(ask.change, ask.fit, {
              words: new Map(),
              instead: new Map([[part.id, option.value]]),
            }),
          );
        };
        const answers = answersOf(questions, [
          instead(RULE_SAYS, 'Keeps for'),
          instead('Goes to', 'Furnace'),
        ]);
        const unread = await opened.service.answerUpgrade({
          ...answers,
          read: [],
        });
        assert.equal(
          'code' in unread ? unread.code : unread.status,
          'CUSTOMIZE_ANSWER_WORDS',
          'a rule was led to another field by somebody who did not read what is lost',
        );
        const drafted = await opened.service.answerUpgrade(answers);
        assert.ok(
          drafted.status === 'drafted',
          JSON.stringify(drafted).slice(0, 1_500),
        );
        await opened.service.approve(drafted.upgradeId);
        await opened.service.activate(drafted.upgradeId);

        await assert.rejects(
          () => item(world, 'STALE', { [oursOnItem('keeps_for')]: '0' }),
          { message: RULE_SAYS },
          'the rule does not go on with the other field',
        );
        await item(world, 'FRESH', { [oursOnItem('keeps_for')]: '2' });
        const { recordId: hot } = await world.create('custom_furnace', {
          name: 'Big',
        });
        const { recordId } = await world.create(
          'custom_delivery',
          { name: 'Tuesday' },
          { goes_to_furnace: hot },
        );
        assert.match(
          await page(app, recordId),
          /Big/u,
          'the link does not lead to the other record type',
        );
        // The delivery of before is there, says nothing of an oven, and asks
        // for no furnace.
        assert.doesNotMatch(await page(app, old), /Stone/u);
        await world.create('custom_delivery', { name: 'Wednesday' });
        // The change that let people change the link later speaks of the new
        // one: there it can be taken off.
        const off = await opened.service.draft(
          {
            kind: 'declareLinkLater',
            entity: entity('delivery'),
            links: [`${NS}relation.custom_delivery_goes_to_furnace`],
            change: 'no',
          },
          'visualBuilder',
        );
        assert.equal(
          off.status,
          'drafted',
          `what was made before the answer did not follow: ${JSON.stringify(off).slice(0, 900)}`,
        );
        await opened.service.rollback();
        assert.match(
          await page(app, old),
          /Stone/u,
          'what was saved in the old link is gone',
        );
      });
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
