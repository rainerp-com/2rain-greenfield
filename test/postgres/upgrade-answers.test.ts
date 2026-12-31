// postgres-suite: postgres-956 (estimate 560 s)
/**
 * UPGRADE-REPAIR-1, slice 2: a company answers what stops its platform upgrade.
 * Saved values stay through "put away", a second upgrade and the step back.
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
  answerUpgradePage,
  upgradeQuestionsForm,
} from '../../apps/web/src/customize-upgrade-answers.js';
import { recordUpgradeRefusal } from '../../packages/postgres-provider/src/upgrade-refusal.js';
import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { worldOver } from '../agent/agent-world.js';
import {
  answersOf,
  bakeryVersions,
  changedToFit,
  CRATES,
  leftOut,
  newItem,
  ownPart,
  publish,
  RULE_SAYS,
  ruleOnShelfLife,
  sent,
  SHELF_LIFE,
  text,
} from '../helpers/bakery.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { shippedVersion, withOurs } from '../helpers/shipped-version.js';

test('what stops an upgrade is answered, approved and live, holds in the next one, and one step back shows all again', async () => {
  await withEphemeralPostgres(
    'upgrade-answers',
    async ({ connection, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'bakery',
      };
      const { first, next } = bakeryVersions();
      const on = async (
        version: { readonly envelope: unknown },
        work: (
          opened: Awaited<ReturnType<typeof openCustomizeService>>,
          world: ReturnType<typeof worldOver>,
          app: Awaited<ReturnType<typeof startComposedApplication>>,
        ) => Promise<void>,
      ) => {
        const at = { ...options, compiledApplication: version.envelope };
        const app = await startComposedApplication({ ...at, port: 0 });
        // The application is open; what the company is asked comes behind it.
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
      const loaf = newItem('LOAF', { [CRATES]: '7', [SHELF_LIFE]: '3' });
      const actor = { actor: 'buyer' } as const;
      // The row as the database holds it, whatever the design shows of it.
      const stored = async () => {
        const tables = await pool.query<{ name: string }>(
          `SELECT c.oid::regclass::text AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='north_star_module' AND c.relkind='r'`,
        );
        for (const { name } of tables.rows) {
          const { rows } = await pool.query<{ said: string }>(
            `SELECT to_jsonb(one)::text AS said FROM ${name} one WHERE to_jsonb(one)::text LIKE '%"LOAF"%'`,
          );
          if (rows[0]) return rows[0].said;
        }
        return '';
      };

      await on(first, async (opened, world) => {
        await ownPart(opened);
        await ruleOnShelfLife(opened);
        await publish(opened, text('Crate count'));
        assert.equal(
          (await world.invoke('item_create', loaf, actor)).outcome,
          'succeeded',
        );
        await assert.rejects(
          () =>
            world.invoke(
              'item_create',
              newItem('STALE', { [SHELF_LIFE]: '0' }),
              actor,
            ),
          { message: RULE_SAYS },
        );
      });

      let chosen = '';
      await on(next, async (opened, world, app) => {
        assert.equal(app.runtime.customizationUpgrade?.status, 'rejected');
        assert.ok(
          !('asks' in app.runtime.customizationUpgrade),
          'the application waited for the questions before it opened',
        );
        const questions = await opened.service.upgradeQuestions();
        assert.ok(questions);
        assert.deepEqual(
          questions.asks.map(({ title, leaveOut }) => [
            title,
            'cannot' in leaveOut ? 'cannot' : leaveOut.decides,
          ]),
          [
            ['Arranges a page (Item): the place of “Shelf life”', false],
            [`Adds a validation “${RULE_SAYS}” (Item)`, true],
            ['Adds the field “Crate count” (Item)', false],
          ],
        );
        // Who may not change the application is asked nothing and answers
        // nothing, by whichever door.
        const { tenantId, environmentId } = app.runtime.identity;
        const stranger = await trustedContext({
          tenantId,
          environmentId,
          principalId: randomUUID(),
        });
        const closed = async (instead?: string) => {
          assert.equal(
            await opened.service.upgradeQuestions(stranger, instead),
            null,
          );
          const refused = await opened.service.answerUpgrade(
            {
              ...answersOf(
                questions,
                questions.asks.map((ask) => leftOut(questions, ask)),
              ),
              ...(instead && { instead }),
            },
            stranger,
          );
          assert.equal(
            'code' in refused ? refused.code : refused.status,
            'CUSTOMIZE_AUTHOR_REQUIRED',
          );
        };
        await closed();
        const crates = questions.asks[2]!;
        assert.deepEqual(crates.saved, [{ label: 'Crate count', records: 1 }]);
        assert.deepEqual(crates.stuck, []);

        // Everything else is refused in words, and changes nothing.
        const answers = questions.asks.map((ask) => leftOut(questions, ask));
        const [layout, rule, field] = answers;
        const refusal = async (
          given: readonly unknown[],
          code: string,
          over: object = {},
        ) => {
          const refused = await opened.service.answerUpgrade({
            ...answersOf(questions, answers),
            answers: given,
            ...over,
          });
          assert.equal(
            'code' in refused ? refused.code : refused.status,
            code,
            `an answer was taken that is refused with ${code}`,
          );
        };
        await refusal([layout, rule], 'CUSTOMIZE_ANSWER_MISSING');
        await refusal([layout, rule, field], 'CUSTOMIZE_ANSWER_WORDS', {
          read: [],
        });
        // An answer holds for one finding of one change, and names what goes
        // with it as it was listed.
        for (const [other, code] of [
          [{ findings: field!.findings }, 'CUSTOMIZE_ANSWER_NOT_ASKED'],
          [
            { patchId: field!.patchId, member: field!.member },
            'CUSTOMIZE_ANSWER_NOT_ASKED',
          ],
          [
            {
              answer: {
                do: 'leaveOut',
                with: [{ patchId: field!.patchId, member: field!.member }],
              },
            },
            'CUSTOMIZE_ANSWER_DEPENDENTS',
          ],
        ] as const)
          await refusal([layout, { ...rule, ...other }, field], code);
        assert.deepEqual(
          (await opened.service.status()).upgrades,
          [],
          'a refused answer was kept',
        );

        // On the page: the second name is taken as well, and the person reads
        // which question it is and why, in words.
        const pressed = await answerUpgradePage(
          opened.service,
          sent(upgradeQuestionsForm(questions), {
            'q0.do': 'leaveOut',
            'q1.do': 'leaveOut',
            'q2.do': 'change',
            'q2.word.field.label': 'Tray count',
          }),
          () => 'never',
        );
        assert.match(
          pressed!.body,
          /does not fit yet\. Adds the field “Crate count” \(Item\): This name is taken in the new version too\. Choose another one\./u,
        );
        assert.doesNotMatch(pressed!.body, /first-party|field ID/u);
        assert.deepEqual((await opened.service.status()).upgrades, []);

        // The rule goes, the page goes on without the move, and the bakery's
        // own field gets another name.
        const given = [
          layout!,
          rule!,
          changedToFit(questions, crates, {
            ...(crates.change as unknown as Record<string, unknown>),
            field: { type: 'text', label: 'Trays' },
          }),
        ];
        const drafted = await opened.service.answerUpgrade(
          answersOf(questions, given),
        );
        assert.ok(
          drafted.status === 'drafted',
          JSON.stringify(drafted).slice(0, 1_500),
        );
        assert.match(drafted.renderedDiff, /Left out: Adds a validation/u);
        assert.match(
          drafted.renderedDiff,
          /Changed to fit: Adds the field “Crate count”\. In its place: Adds the field “Trays”\./u,
        );
        // The second of two people is told.
        const second = await opened.service.answerUpgrade(
          answersOf(questions, answers),
        );
        assert.ok('code' in second);
        assert.equal(second.code, 'CUSTOMIZE_ANSWERED_ALREADY');
        assert.match(second.message, /Left out: Adds a validation/u);
        await closed(drafted.upgradeId);
        // Answered again before anybody approved: other answers, another
        // version; the first answers once more, the first version again.
        const once = await opened.service.upgradeQuestions(
          undefined,
          drafted.upgradeId,
        );
        assert.deepEqual(once?.asks, questions.asks);
        const another = await opened.service.answerUpgrade({
          ...answersOf(questions, answers),
          instead: drafted.upgradeId,
        });
        assert.ok(another.status === 'drafted', JSON.stringify(another));
        assert.notEqual(another.upgradeId, drafted.upgradeId);
        const back = await opened.service.answerUpgrade({
          ...answersOf(questions, given),
          instead: another.upgradeId,
        });
        assert.ok(back.status === 'drafted', JSON.stringify(back));
        assert.equal(back.upgradeId, drafted.upgradeId);
        assert.equal(back.renderedDiff, drafted.renderedDiff);
        // A start that failed writes its report over the one that stands there.
        const runtimePool = new pg.Pool({
          ...pool.options,
          user: 'north_star_runtime',
        });
        await recordUpgradeRefusal(
          runtimePool,
          await trustedContext(app.runtime.identity),
          {
            status: 'refused',
            code: 'CUSTOMIZE_UPGRADE_FAILED',
            message: 'The upgrade could not be prepared.',
            sourceReleaseId: questions.sourceReleaseId as never,
            baseReleaseRoot: questions.baseReleaseRoot,
          },
        );
        await runtimePool.end();
        // One design stands in one row: the one that was pressed last is the
        // one that is offered, also where it is read again.
        assert.equal(
          (await opened.service.status()).upgrades.at(-1)?.upgradeId,
          drafted.upgradeId,
          'the answers before the last press are offered',
        );
        const read = await opened.service.prepareUpgrade();
        assert.ok(read.status === 'drafted', JSON.stringify(read));
        assert.equal(read.upgradeId, drafted.upgradeId);

        chosen = drafted.upgradeId;
        // An answer that is altered in its row afterwards is approved by nobody.
        const alter = async (sql: string, ...values: unknown[]) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            const { rowCount } = await client.query(sql, [chosen, ...values]);
            assert.equal(rowCount, 1);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        const asItWas = (
          await pool.query<{ payload: Buffer; payload_digest: string }>(
            'SELECT payload, payload_digest FROM platform.customization_upgrades WHERE upgrade_id=$1',
            [chosen],
          )
        ).rows[0]!;
        await alter(
          `UPDATE platform.customization_upgrades u SET payload=n.payload, payload_digest=encode(sha256(n.payload),'hex')
             FROM (SELECT convert_to(replace(convert_from(payload,'UTF8'),'"Trays"','"Trolleys"'),'UTF8') AS payload
               FROM platform.customization_upgrades WHERE upgrade_id=$1) n WHERE u.upgrade_id=$1 AND u.payload<>n.payload`,
        );
        assert.match(
          await opened.service.approve(chosen).then(
            () => 'approved',
            (error: unknown) => String(error),
          ),
          /no recorded change/u,
          'an answer that was altered in its row was approved',
        );
        await alter(
          'UPDATE platform.customization_upgrades SET payload=$2, payload_digest=$3 WHERE upgrade_id=$1',
          asItWas.payload,
          asItWas.payload_digest,
        );
        await opened.service.approve(chosen);
        await opened.service.activate(chosen);
        assert.ok((await stored()).includes('"7"'), 'the saved value is gone');
        // The text that was approved names the very answers of the row. Where it
        // names others, what is live is not what somebody approved.
        const replaced = (from: string, to: string) =>
          alter(
            `UPDATE platform.release_activation_preparations p
                SET (reviewed_diff,rendered_diff_evidence_digest)=(
                  SELECT said, sha256(convert_to('northstar.customization-rendered-diff/v1','UTF8')||decode('00','hex')||convert_to(said,'UTF8'))
                    FROM (SELECT regexp_replace(p.reviewed_diff,$2,$3) AS said) of_it)
               FROM platform.release_approvals a
              WHERE a.customization_upgrade_id=$1 AND a.preparation_id=p.preparation_id`,
            from,
            to,
          );
        await replaced('\nAnswers ([0-9a-f]{64})$', '\nAnswers 0\\1');
        assert.equal(
          (await opened.service.status()).historyUnavailable,
          true,
          'answers that nobody approved are taken for the approved ones',
        );
        await replaced('\nAnswers 0([0-9a-f]{64})$', '\nAnswers \\1');
        // What was left out is live no more, and Customize says so.
        const after = await opened.service.status();
        assert.equal(after.activeChain.length, 3);
        assert.deepEqual(
          after.patches.map(({ answered }) => answered),
          [undefined, 'leftOut', 'leftOut', 'changed'],
        );
        const fresh = newItem('ROLL', {
          [CRATES]: '9',
          'northstar.app:field.item_crate_count': 'ours',
        });
        assert.equal(
          (await world.invoke('item_create', fresh, actor)).outcome,
          'succeeded',
        );
        // One step back: all of it is there again, with what was saved.
        await opened.service.rollback();
        const back2 = await opened.service.status();
        assert.equal(back2.activeChain.length, 4);
        assert.ok(back2.patches.every(({ answered }) => !answered));
        assert.match(
          JSON.stringify(await world.read('item', loaf.recordId)),
          /"7"/u,
        );
        // The answered version stands there for a yes, and goes live again.
        assert.equal(
          back2.upgrades.find(({ upgradeId }) => upgradeId === chosen)?.state,
          'drafted',
        );
        await opened.service.approve(chosen);
        await opened.service.activate(chosen);
        // The next change is drafted on the answered design.
        const shelf = await publish(opened, text('Shelf'));
        assert.ok(shelf);
      });

      // A second upgrade: the answers hold on, and nothing is asked again.
      const third = shippedVersion(
        withOurs(
          [
            { label: 'Shelf life', type: 'decimal', gone: true },
            { label: 'Crate count' },
            { label: 'Tray count' },
            { label: 'Gate' },
          ],
          '1.2.0',
        ),
        next,
      );
      await on(third, async (opened, world, app) => {
        const prepared = app.runtime.customizationUpgrade;
        assert.ok(
          prepared?.status === 'drafted',
          JSON.stringify(prepared).slice(0, 1_500),
        );
        await opened.service.approve(prepared.upgradeId);
        await opened.service.activate(prepared.upgradeId);
        const item = await world.read('item', loaf.recordId);
        assert.match(JSON.stringify(item), /"7"/u);
        await publish(opened, text('Oven'));
      });

      // A third one brings "Trays" as well: the very same change is asked about
      // again, as it stands today, and answered a second time. The application
      // starts again before anybody has approved it.
      const brings = (names: readonly string[], version: string) =>
        withOurs(
          [
            { label: 'Shelf life', type: 'decimal', gone: true },
            ...names.map((label) => ({ label })),
          ],
          version,
        );
      const fourth = shippedVersion(
        brings(['Crate count', 'Tray count', 'Gate', 'Trays'], '1.3.0'),
        third,
      );
      let again = '';
      await on(fourth, async (opened, _world, app) => {
        assert.equal(app.runtime.customizationUpgrade?.status, 'rejected');
        const questions = await opened.service.upgradeQuestions();
        assert.ok(questions);
        assert.deepEqual(
          questions.asks.map(({ title }) => title),
          ['Adds the field “Trays” (Item)'],
          'the question speaks of the change as it was first drafted',
        );
        assert.deepEqual(questions.asks[0]!.fit?.words, [
          { path: 'field.label', value: 'Trays' },
        ]);
        const drafted = await opened.service.answerUpgrade(
          answersOf(questions, [
            changedToFit(questions, questions.asks[0]!, {
              ...(questions.asks[0]!.change as unknown as Record<
                string,
                unknown
              >),
              field: { type: 'text', label: 'Boxes' },
            }),
          ]),
        );
        assert.ok(
          drafted.status === 'drafted',
          JSON.stringify(drafted).slice(0, 1_500),
        );
        again = drafted.upgradeId;
      });
      await on(fourth, async (opened, world, app) => {
        const prepared = app.runtime.customizationUpgrade;
        assert.ok(
          prepared?.status === 'drafted' && prepared.upgradeId === again,
          `the second answer to one place is lost: ${JSON.stringify(prepared).slice(0, 1_500)}`,
        );
        const asked = await opened.service.upgradeQuestions(undefined, again);
        assert.equal(asked?.last[0]?.answer.do, 'change');
        await opened.service.approve(again);
        await opened.service.activate(again);
        assert.match(
          JSON.stringify(await world.read('item', loaf.recordId)),
          /"7"/u,
        );
      });
      // And one more that touches none of it: both answers hold on.
      const fifth = shippedVersion(
        brings(['Crate count', 'Tray count', 'Gate', 'Trays', 'Dock'], '1.4.0'),
        fourth,
      );
      await on(fifth, async (opened, _world, app) => {
        const prepared = app.runtime.customizationUpgrade;
        assert.ok(
          prepared?.status === 'drafted',
          JSON.stringify(prepared).slice(0, 1_500),
        );
        await opened.service.approve(prepared.upgradeId);
        await opened.service.activate(prepared.upgradeId);
      });
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
