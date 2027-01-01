// postgres-suite: postgres-616 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: the button that puts a saved line on another
 * section. A9 of LINK-SET-LATER is lifted for this one link: only the page of
 * the work order carries the action, a person reads both sections, the day and
 * the cost and says yes, and what was read is read again under the locks.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  engineForm,
  engineGateway,
  engineHttp,
  placedButton,
} from '../helpers/engine-press.js';
import { sectionWorld } from '../helpers/parts-by-section.js';
import { RECIPE, RECIPE_STEPS } from '../helpers/parts-by-section-steps.js';
import { JOB, PART, SECTION } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { refused, workshop } from '../helpers/proof2-make-world.js';
import { N, entity, field, relation, words } from '../helpers/proof-world.js';

const MANAGER = { cookie: 'northstar-demo-actor=manager' };

test('a saved line goes to another section by one button and one yes', (t) =>
  withMakeWorld('parts-by-section-button', RECIPE_STEPS, async (company) => {
    const w = await workshop(company);
    await w.enableAll();
    const s = sectionWorld(w);
    const bracket = await w.item('BRACKET');
    const bought = await (await w.buy([[bracket, '10', '7.25']])).receive();
    const p = await s.project('Stairs');
    const frame = await s.section('Frame', p);
    const gate = await s.section('Gate', p);
    const rail = await s.section('Rail', await s.project('Fence'));
    const job = await w.job('W-1', [], {}, { project: p }, false);
    const first = await s.line(job.id, 1, bracket, '3', frame);
    await s.line(job.id, 2, bracket, '1', gate);
    await w.move(JOB, job.id, 'open');
    await w.take(job.id);
    const { runtime, baseUrl } = w.app;
    const stands = async (on: string) =>
      assert.equal(await s.sectionOf(first), on);
    const preview = async (to: string) => {
      const seen = await s.lookAt(first, to);
      assert.ok(seen.kind === 'preview', JSON.stringify(seen));
      return seen.confirmation;
    };

    /** A work order of its own with one line for the frame. */
    const alone = async (name: string) => {
      const { id } = await w.job(name, [], {}, { project: p }, false);
      return { id, line: await s.line(id, 1, bracket, '1', frame) };
    };

    await t.test('no other door carries it, a valid yes included', async () => {
      const { line } = await alone('W-0');
      const input = {
        recordId: line,
        expectedRevision: await w.revision(PART, line),
        target: gate,
      };
      const operationId = `${N}operation.${PART}_for_section_set`;
      for (const channel of ['UI', 'API', 'AGENT'] as const)
        assert.match(
          await refused(
            runtime.entry.run({ headers: MANAGER }, (view) =>
              runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant:
                    runtime.operationMediation.issueConfirmationGrant(
                      view,
                      operationId,
                      input,
                    ),
                },
                runtime.operationMediation.issueInvocation(
                  view,
                  channel,
                  COMPANY,
                ),
              ),
            ),
          ),
          /only from the page of its record/u,
        );
      assert.equal(await s.sectionOf(line), frame);
    });
    await t.test(
      'a work order that changes after the last look moves nothing',
      async () => {
        const { id, line } = await alone('W-00');
        const seen = await s.lookAt(line, gate);
        assert.ok(seen.kind === 'preview', JSON.stringify(seen));
        const table = await s.scoped(async (db, release) => {
          const { rows } = await db.query<{ host_tab: string }>(
            'SELECT host_tab FROM north_star_internal.line_cost_rules($1)',
            [release],
          );
          return rows[0]!.host_tab;
        });
        const other = await w.pool.connect();
        try {
          await other.query('BEGIN');
          const { rows } = await other.query<{ pid: number }>(
            'SELECT pg_backend_pid() AS pid',
          );
          await other.query(
            `UPDATE north_star_module."${table}" SET revision=revision+1 WHERE record_id=$1`,
            [id],
          );
          // The last look still reads the work order as it was; the write waits.
          const answer = s.agree(line, gate, seen.confirmation);
          for (let turn = 0; ; turn += 1) {
            const { rows: waiting } = await w.pool.query(
              'SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',
              [rows[0]!.pid],
            );
            if (waiting.length) break;
            assert.ok(turn < 200, 'the move never waited for its work order');
            await new Promise((done) => setTimeout(done, 50));
          }
          await other.query('COMMIT');
          assert.deepEqual(await answer, {
            kind: 'refused',
            reason: 'changed',
          });
        } finally {
          await other.query('ROLLBACK');
          other.release();
        }
        assert.equal(await s.sectionOf(line), frame);
      },
    );
    await t.test(
      'only sections of the same job are offered, and no other is taken',
      async () => {
        const seen = await s.lookAt(first, null);
        assert.ok(seen.kind === 'choose', JSON.stringify(seen));
        assert.deepEqual(
          seen.choices.map((one) => one.label),
          ['Sections Gate'],
        );
        assert.deepEqual(await s.agree(first, rail, await preview(gate)), {
          kind: 'refused',
          reason: 'otherRecord',
        });
        // The yes to one section is no yes to another one.
        const other = await s.section('Post', p);
        assert.deepEqual(await s.agree(first, other, await preview(gate)), {
          kind: 'refused',
          reason: 'changed',
        });
        await stands(frame);
      },
    );
    await t.test(
      'a cost that came since, or a changed work order, is looked at again',
      async () => {
        const costed = await preview(gate);
        await s.addCost(await w.outside(null, '1'), '1', bought);
        assert.deepEqual(await s.agree(first, gate, costed), {
          kind: 'refused',
          reason: 'changed',
        });
        const before = await preview(gate);
        await w.edit(JOB, job.id, { name: 'W-1b' });
        assert.deepEqual(await s.agree(first, gate, before), {
          kind: 'refused',
          reason: 'changed',
        });
        await stands(frame);
      },
    );
    await t.test(
      'the button, the page and the yes, as a person presses them',
      async () => {
        const { open, post, review: reviewed } = engineHttp(baseUrl, MANAGER);
        const record = await (
          await fetch(w.urlOf(JOB, job.id), { headers: MANAGER })
        ).text();
        // The button stands beside the line, under the name the design has.
        const [, path, actionId, label] = [
          ...record.matchAll(
            /<form method="post" class="step-button" action="([^"]+)"><input type="hidden" name="stepButton" value="([^"]+)"><button[^>]*>([^<]+)</gu,
          ),
        ].find((m) => m[1]!.includes(first))!;
        assert.equal(label, 'Change “For section”');
        const line = path!.replaceAll('&amp;', '&');
        const choose = await open(line, actionId!);
        assert.match(words(choose.html), /Counts for Sections Frame/u);
        assert.match(choose.html, />Sections Gate<\/option>/u);
        const review = await reviewed(line, actionId!, { to: gate });
        assert.match(
          words(review.html),
          /Counts for Sections Frame Sections Gate.*CAD 22\.05, what its parts have cost so far, leaves Sections Frame and comes to Sections Gate\. It counts from \d+ \w+ \d{4}\. The months before stay/u,
        );
        const form = engineForm(review.html, 'review');
        assert.equal(
          (await post(line, form, 'https://elsewhere.example')).status,
          400,
        );
        await stands(frame);
        // Pressed twice at the same moment: it moves once, and both answers say
        // where the line stands now. None says that nothing was done.
        const both = await Promise.all([post(line, form), post(line, form)]);
        for (const { status, html } of both) {
          assert.equal(status, 200, words(html));
          assert.match(words(html), /ine.* counts for Sections Gate now/u);
        }
        assert.ok(
          both.some(({ html }) =>
            /Line 1 of .* counts for Sections Gate now/u.test(words(html)),
          ),
        );
        await stands(gate);
        assert.deepEqual(await s.parts(SECTION, gate), ['29.40']);
        // The answer was lost and the same form comes again: it says what it
        // did, and nothing moves again.
        assert.match(
          words((await post(line, form)).html),
          /done already by this very form\. Nothing was done a second time\. The line counts for Sections Gate now/u,
        );
        // Another form finds the line there.
        assert.match(
          words((await post(line, { ...form, stepKey: randomUUID() })).html),
          /stands there already/u,
        );
        assert.deepEqual(await s.parts(SECTION, gate), ['29.40']);
      },
    );
    await t.test(
      'where an edit of the line is refused, so is this',
      async () => {
        const next = await w.job('W-2', [], {}, { project: p }, false);
        const line = await s.line(next.id, 1, bracket, '1', frame);
        await w.move(JOB, next.id, 'open');
        await w.press(`${PART}_stock_draft_take`, { recordId: next.id });
        const seen = await s.lookAt(line, gate);
        assert.ok(seen.kind === 'preview', JSON.stringify(seen));
        const waits = await s.agree(line, gate, seen.confirmation);
        assert.ok(waits.kind === 'refused', JSON.stringify(waits));
        assert.match(waits.sentence!, /slip .* is waiting/u);
        await w.move(JOB, job.id, 'close');
        const closed = await s.agree(first, frame, await preview(frame));
        assert.deepEqual(closed, { kind: 'refused', reason: 'state' });
        await stands(gate);
      },
    );
    await t.test(
      'parts of 58.80 go from the first section to the second: 58.80 less there, 58.80 more here, the job unchanged',
      async () => {
        const hinge = await w.item('HINGE');
        await (await w.buy([[hinge, '10', '14.7']])).receive();
        const porch = await s.project('Porch');
        const one = await s.section('One', porch);
        const two = await s.section('Two', porch);
        const order = await w.job('W-58', [], {}, { project: porch }, false);
        const parts = await s.line(order.id, 1, hinge, '4', one);
        await w.move(JOB, order.id, 'open');
        await w.take(order.id);
        assert.deepEqual(await s.parts(SECTION, one), ['58.80']);
        const together = await s.parts(JOB, order.id);
        assert.deepEqual(together, ['58.80']);
        const seen = await s.moveLine(parts, two);
        assert.deepEqual(seen.cost, [{ currency: 'CAD', amount: '58.80' }]);
        assert.deepEqual(await s.parts(SECTION, one), [], 'nothing is left');
        assert.deepEqual(await s.parts(SECTION, two), ['58.80']);
        assert.deepEqual(await s.parts(JOB, order.id), together);
      },
    );
    await t.test(
      'KIND-1-CURE-2: filled lines go to the only section, and the page refuses none of them',
      async () => {
        const recipe = await w.create(RECIPE, { name: 'Step' });
        await w.create(
          `${RECIPE}_lines`,
          { line_number: '1', note: 'Tread', needed: '2' },
          { parent: recipe, product: bracket },
        );
        const gateway = engineGateway(runtime);
        /** The page of the button on a new work order of this project. */
        const page = async (name: string, project: string) => {
          const { id } = await w.job(
            name,
            [],
            { how_many: '1' },
            { project, recipe },
            false,
          );
          const at = {
            surfaceId: `${N}surface.${JOB}_detail`,
            actionId: placedButton('fillLines', JOB, 'detail'),
            ...{ company: COMPANY, recordId: id, rowId: null },
          };
          const answers = { from: `${N}operation.${JOB}_fill_recipe` };
          const as = <T>(run: Parameters<typeof runtime.entry.run<T>>[1]) =>
            runtime.entry.run({ headers: MANAGER }, run);
          const seen = await as((view) => gateway.read(view, at, answers));
          assert.ok(seen?.kind === 'review', JSON.stringify(seen));
          assert.match(
            JSON.stringify(seen),
            /“Charge” is looked up when the lines are added\./u,
          );
          return {
            yes: () => as((view) => gateway.agree(view, at, answers, seen)),
            lines: async () =>
              (
                await w.world.list(`${N}query.${PART}_list`, {
                  parentScope: {
                    recordId: id,
                    relationId: relation(`${PART}_parent`),
                  },
                })
              ).map(({ values }) => values[field(`${PART}_charge`)]),
          };
        };
        const loft = await s.project('Loft');
        await w.create(
          SECTION,
          { name: 'Only', charge: '7' },
          { project: loft },
        );
        const one = await page('W-70', loft);
        const done = await one.yes();
        assert.equal(done?.kind, 'done', JSON.stringify(done));
        assert.deepEqual(await one.lines(), ['7.00']);
        // Two sections: nobody says which, and the write refuses it.
        await w.create(
          SECTION,
          { name: 'Other', charge: '8' },
          { project: loft },
        );
        const two = await page('W-71', loft);
        assert.match(
          await refused(two.yes()),
          /MODULE_STARTING_VALUE_REFUSED/u,
        );
        assert.deepEqual(await two.lines(), []);
      },
    );
    await t.test('without the right to edit the line: no button', async () => {
      const permission = `${N}permission.${PART}_update`;
      const set = (at: string) =>
        w.pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`,
          [permission],
        );
      await set('now()');
      try {
        assert.deepEqual(await s.lookAt(first, frame), {
          kind: 'refused',
          reason: 'notAllowed',
        });
      } finally {
        await set('NULL');
      }
      assert.equal(entity(PART), `${N}entity.${PART}`);
    });
  }));
