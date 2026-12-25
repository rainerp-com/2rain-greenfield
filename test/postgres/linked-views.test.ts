// postgres-suite: postgres-421 (estimate 206 s)
/**
 * SMALL-GAPS-271, REPAIR S20 on PostgreSQL: a list, the count on its tab, the
 * card on Today and the CSV leave out the open tasks of draft jobs, and a hire
 * firm sees the deliveries of its monthly hires. A row changes sides with the
 * record it links to; who may not see that record is told nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  DELIVERY,
  DELIVERY_HIRE,
  HIRE,
  JOB,
  linkedRelease,
  listOf,
  MONTHLY,
  OPEN_TASKS,
  PROGRESS,
  TASK,
  TASK_JOB,
  TERMS,
  viewId,
} from '../helpers/linked-view-fixture.js';
import { withoutPermission } from '../helpers/without-permission.js';
import { timeWorld } from '../helpers/time-clock-world.js';

const TODO = `${NS}:option.custom_task_progress_to_do`;
const DONE = `${NS}:option.custom_task_progress_finished`;

test('lists cut by the record their rows link to', async (t) => {
  const compiledApplication = linkedRelease();
  const w = await timeWorld('linked-views', compiledApplication);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication,
  });
  try {
    const add = async (
      type: string,
      name: string,
      values: Record<string, string> = {},
      links: Record<string, string> = {},
      company = COMPANY,
    ) => {
      const recordId = randomUUID();
      const made = await w.world.invoke(`${type}_create`, {
        recordId,
        legalEntityId: company,
        values: { [`${NS}:field.${type}_name`]: name, ...values },
        relations: links,
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      return recordId;
    };
    const revisionOf = (type: string, recordId: string) =>
      w.world.read(type, recordId).then(({ revision }) => revision);
    const move = async (type: string, recordId: string, action: string) => {
      const done = await w.world.invoke(`${type}_action_${action}`, {
        recordId,
        expectedRevision: await revisionOf(type, recordId),
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const get = async (
      parameters: Record<string, string>,
      actor: DemoActor = 'manager',
    ) => {
      const response = await fetch(
        `${app.baseUrl}/?${new URLSearchParams(parameters).toString()}`,
        { headers: { cookie: `northstar-demo-actor=${actor}` } },
      );
      return { status: response.status, body: await response.text() };
    };
    const page = (type: string, view?: string, actor?: DemoActor, more = {}) =>
      get(
        {
          surface: listOf(type),
          [`${NS}:parameter.${type}_list_legal_entity_scope`]: COMPANY,
          ...(view && { view: viewId(type, view) }),
          ...more,
        },
        actor,
      );
    const names = (html: string, all: readonly string[]) =>
      all.filter((name) => html.includes(`>${name}<`));
    const tab = (html: string, type: string, view: string) =>
      new RegExp(
        `data-view-id="${viewId(type, view)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`,
        'u',
      ).exec(html)?.[1];

    await t.test('open tasks, without those of draft jobs', async () => {
      const draft = await add(JOB, 'Job in draft');
      const open = await add(JOB, 'Job open');
      await move(JOB, open, 'open');
      const todo = { [PROGRESS]: TODO };
      await add(TASK, 'Weld', todo, { [TASK_JOB]: draft });
      // Empty by its condition alone: that is not "no records yet".
      const cut = await page(TASK, OPEN_TASKS);
      assert.match(cut.body, /No records match this view\./u);
      assert.doesNotMatch(cut.body, /No records yet/u);
      await add(TASK, 'Drain', todo, { [TASK_JOB]: open });
      await add(TASK, 'Sweep the floor', todo);
      await add(TASK, 'Measure', { [PROGRESS]: DONE }, { [TASK_JOB]: open });
      const all = ['Drain', 'Weld', 'Sweep the floor', 'Measure'];
      const shown = async (expected: readonly string[]) => {
        const count = String(expected.length);
        const { status, body } = await page(TASK, OPEN_TASKS);
        assert.equal(status, 200);
        assert.deepEqual(names(body, all), expected);
        assert.equal(tab(body, TASK, OPEN_TASKS), count, 'the tab');
        assert.match(
          body,
          /This view leaves out records whose Job has Status Draft\./u,
        );
        // Counted from another view of the list, and on Today.
        const plain = await page(TASK);
        assert.deepEqual(names(plain.body, all), all);
        assert.equal(tab(plain.body, TASK, OPEN_TASKS), count, 'other tab');
        const today = await get({
          surface: `${NS}:surface.inventory_today`,
        });
        assert.match(
          today.body.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' '),
          new RegExp(`Open tasks ${count}\\b|${count} Open tasks\\b`, 'u'),
        );
      };
      await shown(['Drain', 'Sweep the floor']);
      await move(JOB, draft, 'open');
      await shown(['Drain', 'Weld', 'Sweep the floor']);
      await move(JOB, draft, 'back_to_draft');
      await shown(['Drain', 'Sweep the floor']);
      // Searching and sorting stay inside the view.
      const found = await page(TASK, OPEN_TASKS, 'manager', { q: 'Weld' });
      assert.deepEqual(names(found.body, all), []);
      assert.equal(tab(found.body, TASK, OPEN_TASKS), '0');
    });

    await t.test('deliveries of monthly hires only', async () => {
      const terms = (one: string) => ({
        [TERMS]: `${NS}:option.custom_hire_terms_${one}`,
      });
      const monthly = await add(HIRE, 'Hire M', terms('monthly'));
      const weekly = await add(HIRE, 'Hire W', terms('weekly'));
      const unsaid = await add(HIRE, 'Hire without terms');
      for (const [name, hire] of [
        ['Pump out', monthly],
        ['Saw out', weekly],
        ['Lamp out', unsaid],
        ['Loose trip', undefined],
      ] as const)
        await add(DELIVERY, name, {}, hire ? { [DELIVERY_HIRE]: hire } : {});
      const all = ['Pump out', 'Saw out', 'Lamp out', 'Loose trip'];
      const { body } = await page(DELIVERY, MONTHLY);
      assert.deepEqual(names(body, all), ['Pump out']);
      assert.equal(tab(body, DELIVERY, MONTHLY), '1');
      assert.match(
        body,
        /This view keeps only records whose Hire has Terms Monthly\./u,
      );
    });

    await t.test(
      'who may not see the jobs is refused the view, and told no count',
      async () => {
        const restore = await withoutPermission(
          w,
          w.ben,
          `${NS}:permission.${JOB}_read`,
        );
        try {
          const view = await page(TASK, OPEN_TASKS, 'buyer');
          assert.deepEqual(
            names(view.body, ['Drain', 'Weld', 'Sweep the floor']),
            [],
            'a view told which jobs are drafts to somebody who may not see them',
          );
          assert.match(
            view.body,
            /This view chooses its rows by Job, which you may not see, so it cannot be shown to you\./u,
          );
          const plain = await page(TASK, undefined, 'buyer');
          assert.deepEqual(
            names(plain.body, ['Drain', 'Weld', 'Sweep the floor']),
            ['Drain', 'Weld', 'Sweep the floor'],
          );
          assert.equal(
            tab(plain.body, TASK, OPEN_TASKS),
            undefined,
            'the count of a view told of jobs somebody may not see',
          );
          const today = await get(
            { surface: `${NS}:surface.inventory_today` },
            'buyer',
          );
          assert.doesNotMatch(today.body, /Open tasks/u);
          // Asked directly, the gateway itself refuses.
          await assert.rejects(
            w.run('buyer', (view) =>
              w.world.runtime.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId: `${NS}:query.${TASK}_list`,
                arguments: {
                  includeArchived: false,
                  [`${NS}:parameter.${TASK}_list_legal_entity_scope`]: COMPANY,
                  list: {
                    schemaVersion: 'northstar.shared-list-query/v1',
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 10,
                    relationLabels: [],
                    search: '',
                    sort: [],
                    linkedFilters: [
                      {
                        relationId: TASK_JOB,
                        queryId: `${NS}:query.${JOB}_list`,
                        fieldId: `${NS}:derived_state_field.machine.${JOB}`,
                        values: [`${NS}:state.${JOB}_draft`],
                      },
                    ],
                  },
                },
              } as never),
            ),
            { name: 'SemanticQueryPolicyDeniedError' },
          );
        } finally {
          await restore();
        }
        const again = await page(TASK, OPEN_TASKS, 'buyer');
        assert.deepEqual(names(again.body, ['Drain', 'Weld']), ['Drain']);
      },
    );
  } finally {
    await app.close();
  }
});
