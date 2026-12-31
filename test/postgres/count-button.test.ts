// postgres-suite: postgres-233 (estimate 60 s)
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
      for (const name of ['J-1', 'J-2', 'J-3'])
        await w.press(`${JOB}_jig_kind_add`, {
          recordId: kind,
          expectedRevision: 1,
          arguments: {
            resourceId: await w.create(JIG, { name }),
            reason: 'Ours',
            asNow: true,
          },
        });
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
      const opens = async (
        type: string,
        recordId: string,
        actionId: string,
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
          body: new URLSearchParams({ compositionAction: actionId }),
        });
        return /name="taskToken" value="[^"]+"/u.test(await answer.text());
      };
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
    }),
);
