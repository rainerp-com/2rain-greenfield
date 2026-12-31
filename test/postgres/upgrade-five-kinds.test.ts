// postgres-suite: postgres-917 (estimate 600 s)
/**
 * UPGRADE-REPAIR-1, slice 5; ADR-0085, step 3: one company with a field that
 * holds saved values, a rule, a narrowed permission, a page of its own and a
 * workflow, all together. A new version of ours that touches none of them goes
 * live without a word of theirs and all five go on. The next one takes away what
 * four of them stand on: it asks, they answer, it goes live and is used; the
 * workflow stops no version and rests, as was ruled in batch 284, and says so.
 * One step back, and all five are there again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  answersOf,
  changedToFit,
  CRATES,
  leftOut,
  newItem,
  ownPart,
  publish,
  RULE_SAYS,
  ruleOnShelfLife,
  SHELF_LIFE,
  text,
} from '../helpers/bakery.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { automationDesk } from '../helpers/happened-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withOurs } from '../helpers/shipped-version.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
const OVEN = `${NS}entity.custom_oven`;
const AIR = 'custom_oven_action_air';
/** The role of the demo's manager; the buyer has another one. */
const ROLE = 'local-demo-manager';
const FOLLOW_UP = {
  entity: `${NS}entity.custom_follow_up`,
  name: `${NS}field.custom_follow_up_name`,
  link: `${NS}relation.custom_follow_up_oven`,
  source: OVEN,
};

/** Our application with an Oven, which can be aired or not. */
function ours(air: boolean): Json {
  const oven = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Oven',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: OVEN,
        initial: 'Cold',
        states: [
          { label: 'Cold', role: 'inProgress' },
          { label: 'Hot', role: 'success' },
        ],
        transitions: [
          { from: 'Cold', to: 'Hot', label: 'Heat' },
          ...(air ? [{ from: 'Hot', to: 'Cold', label: 'Air' }] : []),
        ],
      },
    ],
  });
  assert.ok(oven.status === 'parsed', JSON.stringify(oven));
  const made = applyCustomizationPatches(firstPartyAuthored, [oven.patch]);
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 900));
  return {
    ...(made.authored as Json),
    package: (firstPartyAuthored as Json).package,
  };
}
const life = { label: 'Shelf life', type: 'decimal' } as const;
function versions() {
  const after = (previous: unknown, authored: Json) =>
    nextPlatformRelease(previous, authored, customPermissionBindings(authored));
  const first = after(
    readCompiledRelease('apps/web/release/app.compiled'),
    withOurs([life], '1.0.0', ours(true)),
  );
  const fits = after(
    first,
    withOurs([life, { label: 'Dock note' }], '1.0.0', ours(true)),
  );
  const breaks = after(
    fits,
    withOurs(
      [
        { ...life, gone: true },
        { label: 'Dock note' },
        { label: 'Crate count' },
      ],
      '1.0.0',
      ours(false),
    ),
  );
  return { first, fits, breaks };
}

test('five customizations of one company go through a version that fits, through one that takes away what they stand on, and one step back', async () => {
  await withEphemeralPostgres(
    'upgrade-five-kinds',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const { first, fits, breaks } = versions();
      const on = async (
        version: ReturnType<typeof nextPlatformRelease>,
        work: (at: Awaited<ReturnType<typeof open>>) => Promise<void>,
      ) => {
        const at = await open(version);
        try {
          await work(at);
        } finally {
          await at.opened.close();
          await at.app.close();
        }
      };
      const open = async (version: ReturnType<typeof nextPlatformRelease>) => {
        const at = {
          databaseUrl,
          tenantSlug: 'five-kinds',
          compiledApplication: version,
        };
        const app = await startComposedApplication({ ...at, port: 0 });
        const opened = await openCustomizeService(at);
        return {
          app,
          opened,
          world: worldOver(app.runtime, String(connection.database)),
        };
      };
      type At = Awaited<ReturnType<typeof open>>;
      const deskOf = ({ app, opened }: At) =>
        automationDesk(
          pool,
          databaseUrl,
          app.runtime.identity,
          opened.service,
          [COMPANY],
          FOLLOW_UP,
        );
      const buyer = { actor: 'buyer' } as const;
      const loaf = newItem('LOAF', { [CRATES]: '7', [SHELF_LIFE]: '3' });
      let sku = 0;
      const press = async (
        { world }: At,
        action: string,
        recordId: string,
        actor: 'buyer' | 'manager',
      ) =>
        world.invoke(
          action,
          {
            recordId,
            expectedRevision: (await world.read('custom_oven', recordId))
              .revision,
          },
          { actor },
        );
      /** What each of the five does for a person who works there. */
      const allFive = async (at: At) => {
        const { world, app } = at;
        assert.match(
          JSON.stringify(await world.read('item', loaf.recordId)),
          /"7"/u,
          'the saved value is not shown',
        );
        sku += 1;
        await assert.rejects(
          () =>
            world.invoke(
              'item_create',
              newItem(`STALE-${String(sku)}`, { [SHELF_LIFE]: '0' }),
              buyer,
            ),
          { message: RULE_SAYS },
        );
        assert.equal(
          (
            await world.invoke(
              'item_create',
              newItem(`GOOD-${String(sku)}`, {
                [SHELF_LIFE]: '2',
                [CRATES]: String(sku),
              }),
              buyer,
            )
          ).outcome,
          'succeeded',
        );
        const page = await fetch(
          `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}surface.item_detail`, record: loaf.recordId }).toString()}`,
          { headers: { cookie: 'northstar-demo-actor=manager' } },
        );
        const html = await page.text();
        assert.equal(page.status, 200, html.slice(0, 600));
        assert.ok(html.includes('Baking'), 'the part of their own is gone');

        const { recordId } = await world.create('custom_oven', {
          name: `Oven ${String(sku)}`,
        });
        await press(at, 'custom_oven_action_heat', recordId, 'manager');
        await assert.rejects(
          () => press(at, AIR, recordId, 'manager'),
          { name: 'SemanticOperationPolicyDeniedError' },
          'the role can do again what was kept from it',
        );
        const desk = await deskOf(at);
        try {
          const before = (await desk.followUps()).length;
          await press(at, AIR, recordId, 'buyer');
          await desk.work();
          assert.equal(
            (await desk.followUps()).length,
            before + 1,
            'the workflow did not do its work',
          );
        } finally {
          await desk.close();
        }
      };
      const recorded = async () =>
        (
          await pool.query<{ row: string }>(
            `SELECT to_jsonb(p)::text AS row FROM platform.customization_patches p ORDER BY created_at, patch_id`,
          )
        ).rows.map(({ row }) => row);

      let theirs: string[] = [];
      await on(first, async (at) => {
        const { opened, world } = at;
        await ownPart(opened);
        await ruleOnShelfLife(opened);
        await publish(opened, text('Crate count'));
        await publish(opened, {
          kind: 'narrowPermission',
          roleKey: ROLE,
          target: { kind: 'operation', id: `${NS}operation.${AIR}` },
        });
        await publish(opened, {
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Follow up',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text' }],
            },
            {
              kind: 'addLink',
              entity: FOLLOW_UP.entity,
              label: 'Oven',
              target: OVEN,
              required: false,
            },
          ],
        });
        const desk = await deskOf(at);
        try {
          await desk.automate({
            workflowId: 'after-airing',
            trigger: {
              kind: 'recordTransitioned',
              triggerVersion: 'v1',
              recordTypeId: OVEN,
              fromStateId: `${NS}state.custom_oven_hot`,
              toStateId: `${NS}state.custom_oven_cold`,
            },
            name: 'Check the seal',
            key: 'recordId',
            job: true,
          });
        } finally {
          await desk.close();
        }
        assert.equal(
          (await world.invoke('item_create', loaf, buyer)).outcome,
          'succeeded',
        );
        await allFive(at);
        theirs = await recorded();
      });

      // A version that fits: nobody is asked anything, and no change of theirs
      // is written anew.
      await on(fits, async (at) => {
        const { app, opened } = at;
        const prepared = app.runtime.customizationUpgrade;
        assert.ok(
          prepared?.status === 'drafted',
          JSON.stringify(prepared).slice(0, 1_500),
        );
        assert.equal(await opened.service.upgradeQuestions(), null);
        await opened.service.approve(prepared.upgradeId);
        await opened.service.activate(prepared.upgradeId);
        assert.deepEqual(await recorded(), theirs);
        await allFive(at);
      });

      // One that takes away what they stand on.
      await on(breaks, async (at) => {
        const { app, opened, world } = at;
        assert.equal(app.runtime.customizationUpgrade?.status, 'rejected');
        await app.runtime.customizationQuestions;
        const questions = await opened.service.upgradeQuestions();
        assert.ok(questions);
        assert.deepEqual(
          questions.asks.map(({ change, leaveOut }) => [
            change.kind,
            'cannot' in leaveOut ? 'cannot' : leaveOut.decides,
          ]),
          [
            ['addLayoutRevision', false],
            ['addValidation', true],
            ['addField', false],
            ['narrowPermission', true],
          ],
        );
        const [layout, rule, field, narrowed] = questions.asks;
        const drafted = await opened.service.answerUpgrade(
          answersOf(questions, [
            leftOut(questions, layout!),
            leftOut(questions, rule!),
            changedToFit(questions, field!, {
              ...(field!.change as unknown as Json),
              field: { type: 'text', label: 'Trays' },
            }),
            leftOut(questions, narrowed!),
          ]),
        );
        assert.ok(
          drafted.status === 'drafted',
          JSON.stringify(drafted).slice(0, 1_500),
        );
        assert.match(
          drafted.renderedDiff,
          /The workflow “after-airing” rests/u,
          'nobody is told that the workflow does nothing any more',
        );
        await opened.service.approve(drafted.upgradeId);
        await opened.service.activate(drafted.upgradeId);
        assert.deepEqual(await recorded(), theirs);

        // Used by the people who work there: what was saved, a new item without
        // the rule, our new field and theirs under its new name, the oven.
        assert.match(
          JSON.stringify(await world.read('item', loaf.recordId)),
          /"7"/u,
        );
        assert.equal(
          (
            await world.invoke(
              'item_create',
              newItem('AFTER', {
                [CRATES]: '9',
                [`${NS}field.item_crate_count`]: 'ours',
              }),
              buyer,
            )
          ).outcome,
          'succeeded',
        );
        const { recordId } = await world.create('custom_oven', {
          name: 'Oven after',
        });
        await press(at, 'custom_oven_action_heat', recordId, 'manager');
        await assert.rejects(() => press(at, AIR, recordId, 'buyer'));
        const desk = await deskOf(at);
        try {
          const before = (await desk.followUps()).length;
          await desk.work();
          assert.equal((await desk.followUps()).length, before);
        } finally {
          await desk.close();
        }

        // One step back: all five are there again.
        assert.equal((await opened.service.rollback()).status, 'rolledBack');
        await allFive(at);
        assert.deepEqual(await recorded(), theirs);
      });
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
