// postgres-suite: postgres-880 (estimate 60 s)
/**
 * COUNT-BUTTON-1 and -2: a button that can never work is not shown. A record
 * that is no line keeps one of a kind, so "Change how many" has no answer
 * there; on the lines of the same record it has. The design holds it on both:
 * here the pages are asked, at every place that offers a Task. Jobs and jigs
 * are test cases only: no runtime code knows them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  presentationMember,
  presentationTargets,
} from '../../packages/customization/src/presentation-revision.js';
import {
  COUNT_TASK as COUNT,
  JIG,
  JIG_KIND,
  JOB,
  JOB_LINE,
  OWN,
  OWN_BUTTON_STEPS,
} from '../helpers/kind-count-steps.js';
import { entity, N, type Json } from '../helpers/proof-names.js';
import { said, withRepairWorld } from '../helpers/proof2-repair-world.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const day = (n: number) =>
  `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T09:00`;
const interval = { kind: 'time', start: day(5), end: day(7) };
/** Every whole and broken answer a person can type into "How many now". */
const ANSWERS = ['0', '0.5', '1', '2', '3', '100000', '100001', '', 'one'];

const JOB_PAGE = `${N}surface.${JOB}_detail`;
/** Its buttons beside every row of the list too, and a code that finds a job. */
const STEPS: readonly Step[] = [
  ...OWN_BUTTON_STEPS,
  {
    name: 'Buttons beside each job',
    draft: (authored) => {
      const pages = presentationTargets(authored as never);
      const { buttons } = pages.find(
        (one) => one.surfaceId === JOB_PAGE,
      )!.page!;
      const shown = [COUNT, 'Cancel Jig by kind', OWN.count, OWN.cancel];
      return presentationMember(pages, {
        kind: 'addPresentationRevision',
        surface: JOB_PAGE,
        buttons: buttons
          .filter(({ label }) => shown.includes(label))
          .map(({ id }) => ({ button: id, at: 'rows' })),
      });
    },
  },
  {
    name: 'A job has a code',
    draft: () => ({
      kind: 'declareRecordCodes',
      entity: entity(JOB),
      codes: 'add',
    }),
  },
];

test(
  'a button is offered only where an answer can go through',
  { timeout: 600_000 },
  () =>
    withRepairWorld('count-button', STEPS, async (w) => {
      const kind = await w.create(JIG_KIND, { name: 'Frame jig' });
      const jigs: string[] = [];
      for (let at = 1; at <= 8; at += 1) {
        const jig = await w.create(JIG, { name: `J-${String(at)}` });
        jigs.push(jig);
        await w.press(`${JOB}_jig_kind_add`, {
          recordId: kind,
          expectedRevision: 1,
          arguments: { resourceId: jig, reason: 'Ours', asNow: true },
        });
      }
      const [first, second, third] = jigs as [string, string, string];
      const job = await w.create(JOB, { name: 'Gate' });
      const line = await w.create(
        JOB_LINE,
        { line_number: '1', what: 'Left wing' },
        { parent: job },
      );
      const asks = (type: string, recordId: string) => {
        const booking = async () =>
          (
            await w.pool.query<{ b: string; r: number; n: number }>(
              `SELECT f.booking_id::text AS b,f.revision AS r,f.quantity::int AS n
                 FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
                WHERE o.record_id=$1 AND f.state IN ('hold','confirmed')`,
              [recordId],
            )
          ).rows[0];
        const press = async (verb: string, args: Json) => {
          const now = await booking();
          return said(
            w.press(`${type}_jig_kind_${verb}`, {
              ...(await w.onRecord(type, recordId)),
              arguments: {
                ...(now && { bookingId: now.b, bookingRevision: now.r }),
                ...args,
              },
            }),
          );
        };
        return {
          hold: (quantity: string) =>
            press('hold', { resourceId: kind, quantity, interval }),
          count: (quantity: string) =>
            press('changecount', { quantity, reason: null }),
          many: async () => (await booking())?.n,
          page: () =>
            w.page(`${type}_detail`, {
              record: recordId,
              [`${N}parameter.${type}_get_legal_entity_scope`]: w.company,
            }),
        };
      };
      const onJob = asks(JOB, job);
      const onLine = asks(JOB_LINE, line);

      // The job has lines, and is none: still one only, as before.
      assert.match(await onJob.hold('2'), /booking\.kindNeedsLines/u);
      assert.equal(await onJob.hold('1'), 'done');
      for (const answer of ANSWERS)
        assert.match(
          await onJob.count(answer),
          /booking\.(?:kindNeedsLines|invalidQuantity)/u,
          `“${answer}” on the job`,
        );
      assert.equal(await onJob.many(), 1);

      // Its line asks for as many as it likes, and may think again.
      assert.equal(await onLine.hold('1'), 'done');
      for (const answer of ['2', '1'])
        assert.equal(await onLine.count(answer), 'done');
      assert.equal(await onLine.many(), 1);

      // The design has it on both, as it always had.
      const designed = (type: string) =>
        (w.authored.surfaces as Json[])
          .filter((s) => s.surfaceId === `${N}surface.${type}_detail`)
          .flatMap((s) => (s.composition as Json).actions as Json[]);
      for (const type of [JOB, JOB_LINE])
        assert.ok(designed(type).some(({ label }) => label === COUNT));

      // The page of the line offers it. The page of the job does not: not as
      // its Task, not as the company's own button, not bare.
      const linePage = await onLine.page();
      for (const one of ['Choose the Jig', COUNT])
        assert.ok(linePage.includes(one), linePage);
      const page = await onJob.page();
      for (const still of ['Choose the Jig', 'Cancel Jig by kind'])
        assert.ok(page.includes(still), page);
      for (const mine of [OWN.cancel, OWN.later])
        assert.ok(page.includes(mine), page);
      assert.ok(!page.includes(COUNT), 'the page of the job offers it');
      assert.ok(!page.includes(OWN.count), 'the own button is still drawn');

      // Nor beside its row in the list, where the others stand.
      const list = await w.page(`${JOB}_list`, {
        [`${N}parameter.${JOB}_list_legal_entity_scope`]: w.company,
      });
      for (const still of ['Cancel Jig by kind', OWN.cancel])
        assert.ok(list.includes(still), list);
      assert.ok(!list.includes(COUNT), 'a row of the list offers it');
      assert.ok(!list.includes(OWN.count), 'a row has the own button');

      // Pressed all the same, from a page that was open before: it does not
      // open. The company's two others start their Tasks as before.
      const manager = { cookie: 'northstar-demo-actor=manager' };
      const opened = async (
        type: string,
        recordId: string,
        actionId: string,
        more: Record<string, string> = {},
      ) => {
        const url = new URL('/', w.app.baseUrl);
        for (const [name, value] of [
          ['surface', `${N}surface.${type}_detail`],
          ['record', recordId],
          [`${N}parameter.${type}_get_legal_entity_scope`, w.company],
        ] as const)
          url.searchParams.set(name, value);
        const answer = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { ...manager, origin: url.origin },
          body: new URLSearchParams({ compositionAction: actionId, ...more }),
        });
        return answer.text();
      };
      const opens = async (...asked: Parameters<typeof opened>) =>
        /name="taskToken" value="[^"]+"/u.test(await opened(...asked));
      const taskOf = (type: string, label: string) =>
        String(designed(type).find((a) => a.label === label)!.actionId);
      const ownOf = (label: string) =>
        (
          (w.authored.surfaces as Json[]).find((s) => s.surfaceId === JOB_PAGE)!
            .popupActions as { actionId: string; label: { text: string } }[]
        ).find((one) => one.label.text === label)!.actionId;
      assert.equal(await opens(JOB_LINE, line, taskOf(JOB_LINE, COUNT)), true);
      assert.equal(await opens(JOB, job, taskOf(JOB, COUNT)), false);
      assert.equal(await opens(JOB, job, ownOf(OWN.count)), false);
      assert.equal(await opens(JOB, job, ownOf(OWN.cancel)), true);
      assert.equal(await opens(JOB, job, ownOf(OWN.later)), true);

      // A scan of the job, which the company let start its button, only goes
      // to the page.
      const { runtime } = w.app;
      await runtime.entry.run({ headers: manager }, (view) =>
        runtime.recordCodes.add(
          view,
          w.company,
          { entityId: entity(JOB), recordId: job },
          'GATE-1',
        ),
      );
      const scanned = await fetch(new URL('/?code=GATE-1', w.app.baseUrl), {
        redirect: 'manual',
        headers: manager,
      });
      const to = decodeURIComponent(scanned.headers.get('location') ?? '');
      assert.ok(to.includes(job) && !to.includes('start='), to);

      // SMALL-FIXES-1: a record that is no line takes one jig, by its name or by
      // kind. The second one is refused when it is asked for, whichever it is.
      const live = async (recordId: string) =>
        (
          await w.pool.query<{ slot: string }>(
            `SELECT CASE WHEN f.kind='class' THEN 'by kind' ELSE 'by name' END AS slot
               FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
              WHERE o.record_id=$1 AND f.state IN ('hold','confirmed') ORDER BY 1`,
            [recordId],
          )
        ).rows.map(({ slot }) => slot);
      const holds = async (type: string, recordId: string, jig?: string) =>
        said(
          w.press(`${type}_jig${jig ? '' : '_kind'}_hold`, {
            ...(await w.onRecord(type, recordId)),
            arguments: { resourceId: jig ?? kind, quantity: '1', interval },
          }),
        );
      assert.match(
        await holds(JOB, job, first),
        /booking\.kindBesideName/u,
        'a jig by name beside one asked for by kind',
      );
      const fence = await w.create(JOB, { name: 'Fence' });
      assert.equal(await holds(JOB, fence, first), 'done');
      assert.match(
        await holds(JOB, fence),
        /booking\.kindBesideName/u,
        'one asked for by kind beside a jig by name',
      );
      assert.deepEqual(await live(job), ['by kind']);
      assert.deepEqual(await live(fence), ['by name']);
      // Two people at the same moment: one of them gets it.
      const arch = await w.create(JOB, { name: 'Arch' });
      const both = await Promise.all([
        holds(JOB, arch, second),
        holds(JOB, arch),
      ]);
      assert.equal(both.filter((one) => one === 'done').length, 1, both.join());
      assert.equal((await live(arch)).length, 1);
      // A line may have both: what it asks for is picked onto its sisters.
      assert.equal(
        await holds(JOB_LINE, line, third),
        'done',
        'a line with one by kind was refused one by name',
      );
      assert.deepEqual(await live(line), ['by kind', 'by name']);

      // The Tasks of the job ask neither how many nor for another line; those of
      // the line ask both.
      const form = async (type: string, recordId: string, label: string) =>
        opened(type, recordId, taskOf(type, label));
      const spare = await w.create(JOB, { name: 'Spare' });
      const holding = await form(JOB, spare, 'Hold Jig by kind');
      assert.doesNotMatch(
        holding,
        /How many/u,
        'the job is asked how many, though only 1 goes through',
      );
      const choosing = await form(JOB, job, 'Choose the Jig');
      assert.match(choosing, /Which Jig/u);
      assert.doesNotMatch(
        choosing,
        /Onto another/u,
        'the job is asked for another line, which refuses every one',
      );
      assert.match(
        await form(JOB_LINE, line, 'Choose the Jig'),
        /Onto another/u,
      );

      // Sent as they stand, both go through: one asked for, then named.
      const presses = async (label: string, typed: Record<string, string>) => {
        const [task, open] = [
          taskOf(JOB, label),
          await form(JOB, spare, label),
        ];
        const sent = Object.fromEntries(
          [
            ...open.matchAll(
              /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
            ),
          ].map(([, name, value]) => [name!, value!]),
        );
        const token = /name="taskToken" value="([^"]+)"/u.exec(open)![1]!;
        const at = { ...sent, taskToken: token };
        const review = await opened(JOB, spare, task, {
          ...at,
          ...typed,
          taskStage: 'prepare',
        });
        const prepared = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
        assert.ok(prepared, review.replaceAll(/<[^>]*>/gu, ' ').slice(-1500));
        const answer = await opened(JOB, spare, task, {
          taskToken: token,
          preparedId: prepared,
          taskStage: 'confirm',
        });
        return answer
          .replaceAll(/<(script|style)[\s\S]*?<\/\1>|<[^>]*>/gu, ' ')
          .replaceAll(/\s+/gu, ' ');
      };
      const input = (name: string) => `${N}input.${JOB}_jig_kind_${name}`;
      await presses('Hold Jig by kind', {
        [`${input('when')}:start`]: interval.start,
        [`${input('when')}:end`]: interval.end,
        [input('which')]: kind,
      });
      assert.deepEqual(await live(spare), ['by kind']);
      const chose = await presses('Choose the Jig', {
        [input('chosen')]: jigs[3]!,
      });
      assert.deepEqual(await live(spare), ['by name'], chose);

      // Who may hold but may not see the bookings is told nothing of them: the
      // Hold goes through as it always did.
      const right = (value: string) =>
        w.pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
          [`${N}permission.${JOB}_bookings`],
        );
      assert.ok((await right('clock_timestamp()')).rowCount);
      assert.equal(
        await holds(JOB, spare),
        'done',
        'somebody was told of a booking they may not see',
      );
      assert.deepEqual(await live(spare), ['by kind', 'by name']);
    }),
);
