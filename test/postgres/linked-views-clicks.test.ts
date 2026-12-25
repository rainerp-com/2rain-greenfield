// postgres-suite: postgres-422 (estimate 200 s)
/**
 * SMALL-GAPS-271, REPAIR S20 by clicking, in a real browser: an owner saves
 * the view "My open tasks" in Customize, without the tasks of draft jobs,
 * reads what it does, puts it live, and opens it from its tab.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  JOB,
  linkedRelease,
  listOf,
  OPEN_TASKS,
  PROGRESS,
  TASK,
  TASK_JOB,
} from '../helpers/linked-view-fixture.js';
import { move } from '../helpers/three-in-one.js';
import { timeWorld } from '../helpers/time-clock-world.js';

test('an owner saves a view without the tasks of draft jobs, and it follows the job', async () => {
  const compiledApplication = linkedRelease(false);
  const w = await timeWorld('linked-views-clicks', compiledApplication);
  const add = async (
    type: string,
    name: string,
    values: Record<string, string> = {},
    links: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    const made = await w.world.invoke(`${type}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: { [`${NS}:field.${type}_name`]: name, ...values },
      relations: links,
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
  };
  const todo = { [PROGRESS]: `${NS}:option.custom_task_progress_to_do` };
  const draft = await add(JOB, 'Pump of Birch Dairy');
  await add(TASK, 'Weld the frame', todo, { [TASK_JOB]: draft });
  await add(TASK, 'Sweep the floor', todo);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication,
  });
  const { o, page, close } = await clicksOn(app.baseUrl);
  try {
    page.setDefaultTimeout(180_000);
    await page.goto(`${app.baseUrl}/?customize`);
    const choose = page.locator('[data-customize-form="saveListView"]');
    await choose.getByLabel('List').selectOption(listOf(TASK));
    await choose.getByRole('button', { name: 'Set up view' }).click();
    const form = page.locator('[data-customize-form="savedView"]');
    await form.getByLabel('View name').fill(OPEN_TASKS);
    await form.getByLabel('Progress').last().selectOption({ label: 'To do' });
    const stages = form.getByRole('group', { name: 'Job: Status' });
    await stages.getByLabel('Show').selectOption({ label: 'all but these' });
    await stages.getByLabel('Draft').check();
    if (process.env.LINKED_SHOTS)
      await page.screenshot({
        path: `${process.env.LINKED_SHOTS}-form.png`,
        fullPage: true,
      });
    await form.getByRole('button', { name: 'Draft view' }).click();
    const said = (
      await page.locator('[data-customize-diff]').innerText()
    ).replace(/\s+/gu, ' ');
    assert.match(
      said,
      /Filter: Progress is To do\. It leaves out records whose Job has Status Draft\. One without a Job stays\. Who may not see the Job records cannot open this view\./u,
    );
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('button', { name: 'Activate now' }).click();
    await page.locator('[data-customize-result="activated"]').waitFor();

    const url = `${app.baseUrl}/?${new URLSearchParams({
      surface: listOf(TASK),
      [`${NS}:parameter.${TASK}_list_legal_entity_scope`]: COMPANY,
    }).toString()}`;
    const open = async (expected: readonly string[]) => {
      await o.visit(url);
      const tab = page
        .getByRole('navigation', { name: 'Views' })
        .getByRole('link', { name: new RegExp(`^${OPEN_TASKS}\\b`, 'u') });
      assert.equal(
        await tab.locator('[data-view-count]').innerText(),
        String(expected.length),
      );
      await tab.click();
      const text = await o.text();
      assert.match(
        text,
        /This view leaves out records whose Job has Status Draft\./u,
      );
      for (const task of ['Weld the frame', 'Sweep the floor'])
        assert.equal(text.includes(task), expected.includes(task), task);
    };
    await open(['Sweep the floor']);
    if (process.env.LINKED_SHOTS)
      await page.screenshot({
        path: `${process.env.LINKED_SHOTS}-list.png`,
        fullPage: true,
      });
    // The job is opened by its own button: its task is on the list at once.
    await o.visit(
      `${app.baseUrl}/?${new URLSearchParams({
        surface: `${NS}:surface.${JOB}_detail`,
        record: draft,
        [`${NS}:parameter.${JOB}_get_legal_entity_scope`]: COMPANY,
      }).toString()}`,
    );
    await move(o, 'Open');
    await open(['Weld the frame', 'Sweep the floor']);
  } finally {
    await close();
    await app.close();
  }
});
