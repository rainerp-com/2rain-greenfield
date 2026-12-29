import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../../api/src/composition-root.js';
import type {
  ConversationEntry,
  ModelAdapter,
} from '../../../../packages/operations-agent/src/index.js';
import { trustedContextForRequestRuntimeView } from '../../../../packages/runtime/src/request-runtime-view.js';
import {
  ADD_LIMIT,
  COMPANY_PAGE,
  LIFT_LIMIT,
  notAnOwner,
} from '../../../../test/helpers/not-an-owner.js';
import { withEphemeralPostgres } from '../../../../test/helpers/postgres.js';

/**
 * AI-BASE-1: many chats in the panel (CHAT-1.md, section 1a), on the local
 * demo. The model is made up: it goes by what it reads, as the chats work side
 * by side and nobody knows which asks first.
 */

type Call = { name: string; input: object };
interface Read {
  /** The last words that came in. */
  readonly said: string;
  /** What the tools answered since then. */
  readonly results: readonly Record<string, never>[];
}
function read(conversation: readonly ConversationEntry[]): Read {
  const last = conversation.findLastIndex(({ role }) => role === 'user');
  const entry = conversation[last]!;
  return {
    said: (entry.role === 'user' ? entry.text : '')
      .split('\n\nContext (JSON)')[0]!
      .split('\n\n')
      .at(-1)!,
    results: conversation
      .slice(last)
      .flatMap((one) =>
        one.role === 'tool'
          ? one.results.map(
              ({ content }) => JSON.parse(content) as Record<string, never>,
            )
          : [],
      ),
  };
}

let calls = 0;
function madeUp(
  think: (
    what: Read,
    say: (words: string) => void,
  ) => Promise<Call[] | string> | Call[] | string,
): ModelAdapter {
  return {
    modelId: 'made-up',
    async next({ conversation, onText, signal }) {
      const answer = await Promise.race([
        think(read(conversation), (words) => onText?.(words)),
        new Promise<never>((_, fail) =>
          signal?.addEventListener('abort', () => fail(new Error('aborted'))),
        ),
      ]);
      const text = typeof answer === 'string' ? answer : '';
      if (text) onText?.(text);
      return {
        text,
        toolCalls: (typeof answer === 'string' ? [] : answer).map((call) => ({
          ...call,
          id: `call-${String((calls += 1))}`,
        })),
        stop: text ? 'end' : 'tools',
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      };
    },
  };
}

/** A door that a slow job waits at. */
const door = () => {
  let open!: () => void;
  const opened = new Promise<void>((done) => {
    open = done;
  });
  return { open, opened };
};

const parts = (page: Page) => {
  const panel = page.locator('[data-assistant-panel]');
  const list = panel.getByRole('navigation', { name: 'Chats' });
  const tasks = panel.getByRole('region', { name: 'Tasks' });
  return {
    panel,
    list,
    tasks,
    box: panel.getByRole('textbox', { name: 'Ask the assistant' }),
    log: panel.locator('[data-assistant-log]'),
    name: panel.locator('[data-assistant-name]'),
    step: panel.locator('[data-assistant-step]'),
    group: (group: string) =>
      list.locator(`[data-assistant-group=${group}] .assistant-chat-name`),
    open: (name: string) =>
      list.locator('.assistant-chat', { hasText: name }).first().click(),
    say: async (text: string) => {
      await panel
        .getByRole('textbox', { name: 'Ask the assistant' })
        .fill(text);
      await panel.getByRole('button', { name: 'Send' }).click();
    },
    newChat: () => panel.getByRole('button', { name: 'New chat' }).click(),
  };
};

/** Pictures for a person to look at; without the setting, nothing. */
async function shoot(page: Page, name: string) {
  const out = process.env.LOOK_EVIDENCE_OUT;
  if (!out) return;
  mkdirSync(resolve(out), { recursive: true });
  const was = page.viewportSize()!;
  for (const [width, height, scheme] of [
    [1440, 900, 'light'],
    [1440, 900, 'dark'],
    [390, 844, 'light'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    await page.screenshot({
      path: resolve(out, `${name}-${String(width)}-${scheme}.png`),
    });
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.setViewportSize(was);
}

const inside = async (page: Page, inner: Locator) => {
  const box = (await inner.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
};

/** The shipped application with the two buttons for limits; compiled by tsx, as
 * the Node suites do. */
const withLimitButtons = () =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '-e',
        `const { applicationWithAiLimits } = require('./test/helpers/ai-limit-buttons.ts');
process.stdout.write(JSON.stringify(applicationWithAiLimits()));`,
      ],
      {
        cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      },
    ),
  ) as unknown;

async function withDemo(
  name: string,
  model: ModelAdapter,
  work: (demo: {
    app: Awaited<ReturnType<typeof startComposedApplication>>;
    baseUrl: string;
    pool: Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0]['pool'];
  }) => Promise<void>,
  more: Partial<Parameters<typeof startComposedApplication>[0]> = {},
) {
  await withEphemeralPostgres(name, async ({ connection, pool }) => {
    const app = await startComposedApplication({
      ...more,
      databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
      port: 0,
      tenantSlug: name,
      assistantModel: () => Promise.resolve(model),
    });
    try {
      await work({ app, baseUrl: app.baseUrl, pool });
    } finally {
      await app.close();
    }
  });
}

test('many chats: side by side, stopped, closed and opened again, talking to each other', async ({
  page,
}) => {
  test.setTimeout(900_000);
  page.setDefaultTimeout(20_000);
  const slow = door();
  const later = door();
  const helper = door();
  const model = madeUp(async ({ said, results }, say) => {
    if (said.startsWith('Check the trailers')) {
      say('Looking at the first ten');
      await slow.opened;
      return results.length === 0
        ? [{ name: 'tasks_list', input: {} }]
        : 'All ten are fine.';
    }
    if (said.startsWith('Never ending')) return new Promise(() => undefined);
    if (said.startsWith('Compare the prices')) {
      say('Comparing');
      await later.opened;
      return 'Cascade is cheaper.';
    }
    if (said.startsWith('Plan the move')) {
      const [task, opened] = results;
      if (!task)
        return [
          {
            name: 'task_change',
            input: { change: 'add', title: 'Tell the customer' },
          },
        ];
      if (!opened)
        return [
          {
            name: 'chat_open',
            input: {
              name: 'Look for a truck',
              request: 'Find a truck that is free on Tuesday.',
            },
          },
        ];
      return results.length === 2
        ? [{ name: 'chat_wait', input: { chat: opened.chat } }]
        : 'Waited.';
    }
    if (said.includes('Find a truck that is free')) {
      await helper.opened;
      return 'Truck **T-4** is free.';
    }
    if (said.includes('T-4')) return 'The move can go on Tuesday with T-4.';
    return `Heard: ${said}`;
  });
  await withDemo('assistant-chats', model, async ({ baseUrl }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(baseUrl);
    await page.getByRole('button', { name: 'Assistant', exact: true }).click();
    const at = parts(page);
    // Room for the list beside the talk.
    await at.panel.getByRole('button', { name: 'Full width' }).click();
    await expect(at.list).toBeVisible();
    await expect(at.list).toContainText('No chats yet');

    // Two at once, and a box that always takes a message.
    await at.say('Check the trailers');
    await expect(at.log).toContainText('Looking at the first ten');
    await expect(at.name).toHaveText('Check the trailers');
    await expect(at.group('working')).toHaveText(['Check the trailers']);
    await at.box.fill('not sent yet');
    await at.newChat();
    await expect(at.log).toBeEmpty();
    await expect(at.box).toHaveValue('');
    await at.say('Hello there');
    await expect(at.log).toContainText('Heard: Hello there');
    await expect(at.group('resting')).toHaveText(['Hello there']);
    await expect(at.group('working')).toHaveText(['Check the trailers']);
    await at.open('Check the trailers');
    await expect(at.box).toHaveValue('not sent yet');
    await expect(at.log).toContainText('Looking at the first ten');
    await expect(at.log).not.toContainText('Hello there');
    await at.say('and the two vans');
    await expect(at.log.locator('[data-assistant-said]')).toHaveText([
      'Check the trailers',
      'and the two vans',
    ]);
    await at.box.fill('a thought');
    slow.open();
    await expect(at.log).toContainText('Heard: and the two vans');
    await expect(at.box).toHaveValue('a thought');
    await at.box.fill('');

    // Stop, and a word that takes it up again.
    await at.newChat();
    await at.say('Never ending job');
    await expect(at.group('working')).toHaveText(['Never ending job']);
    await at.list
      .getByRole('button', { name: 'Stop Never ending job' })
      .click();
    await expect(at.group('working')).toHaveCount(0);
    await expect(at.log).toContainText(/stopped/iu);
    await at.say('Only this then');
    await expect(at.log).toContainText('Heard: Only this then');

    // A name of one's own.
    await at.panel.getByRole('button', { name: 'Rename' }).click();
    const name = at.panel.getByRole('textbox', { name: 'Name of this chat' });
    await expect(name).toHaveValue('Never ending job');
    await name.fill('Yard work');
    await name.press('Enter');
    await expect(at.name).toHaveText('Yard work');
    await expect(at.group('resting').first()).toHaveText('Yard work');

    // Closed, gone from the page, and all there again; also in a new window
    // that remembers nothing.
    await at.newChat();
    await at.say('Compare the prices');
    await expect(at.log).toContainText('Comparing');
    await at.panel.getByRole('button', { name: 'Close the assistant' }).click();
    await page.goto('about:blank');
    const window = await page.context().newPage();
    window.setDefaultTimeout(20_000);
    await window.setViewportSize({ width: 1440, height: 900 });
    await window.goto(baseUrl);
    await window
      .getByRole('button', { name: 'Assistant', exact: true })
      .click();
    const there = parts(window);
    await there.panel.getByRole('button', { name: 'Full width' }).click();
    await expect(there.group('working')).toHaveText(['Compare the prices']);
    await expect(there.group('resting')).toHaveCount(3);
    await there.open('Compare the prices');
    await expect(there.log).toContainText('Comparing');
    later.open();
    await expect(there.log).toContainText('Cascade is cheaper.');
    await expect(there.group('working')).toHaveCount(0);
    await expect(there.log.locator('[data-assistant-reply]')).toHaveCount(1);

    // One chat opens another, and is told what it found.
    await there.newChat();
    await there.say('Plan the move');
    // Either may have written last.
    await expect(there.group('working')).toHaveCount(2);
    for (const name of ['Look for a truck', 'Plan the move'])
      await expect(
        there.group('working').filter({ hasText: name }),
      ).toHaveCount(1);
    const told = there.log.locator('[data-assistant-between]');
    await expect(told).toHaveText([
      /Opened the chat Look for a truck.*Find a truck/su,
    ]);
    await there.panel.getByRole('button', { name: /^Tasks/u }).click();
    await expect(there.tasks.locator('li')).toHaveCount(1);
    await expect(there.tasks).toContainText('Tell the customer');
    await shoot(window, 'chats');
    helper.open();
    await expect(told.nth(1)).toHaveText(
      /From the chat Look for a truck.*Truck T-4 is free/su,
    );
    await expect(there.log).toContainText('The move can go on Tuesday');
    await expect(there.group('done')).toHaveText(['Look for a truck']);
    await told
      .first()
      .getByRole('button', { name: 'Look for a truck' })
      .click();
    await expect(there.name).toHaveText('Look for a truck');
    await expect(there.box).toBeHidden();
    await expect(there.panel.locator('[data-assistant-over]')).toContainText(
      'Go on in the chat Plan the move',
    );
    await there.panel
      .locator('[data-assistant-over]')
      .getByRole('button')
      .click();
    await expect(there.box).toBeVisible();

    // The tasks: add, order, tick, open again, drop.
    const { tasks } = there;
    const titles = tasks.locator('ol .assistant-task-name');
    const field = tasks.getByRole('textbox', { name: 'New task' });
    for (const title of ['Book the crane', 'Pack the tools']) {
      await field.fill(title);
      await field.press('Enter');
      await expect(titles.last()).toHaveText(title);
    }
    await tasks
      .getByRole('button', { name: 'Move up: Pack the tools' })
      .click();
    await expect(titles).toHaveText([
      'Tell the customer',
      'Pack the tools',
      'Book the crane',
    ]);
    // The keyboard stays on the button that moved with its task.
    await expect(
      tasks.getByRole('button', { name: 'Move up: Pack the tools' }),
    ).toBeFocused();
    await tasks
      .getByRole('button', { name: 'Move down: Tell the customer' })
      .click();
    await expect(titles).toHaveText([
      'Pack the tools',
      'Tell the customer',
      'Book the crane',
    ]);
    await tasks.getByRole('checkbox', { name: 'Book the crane' }).click();
    await expect(titles).toHaveCount(2);
    await tasks.getByText('Over (1)').click();
    await tasks.getByRole('button', { name: 'Reopen: Book the crane' }).click();
    await expect(titles).toHaveCount(3);
    await tasks.getByRole('button', { name: 'Drop: Book the crane' }).click();
    await expect(titles).toHaveCount(2);
    await expect(there.panel.locator('[data-assistant-task-count]')).toHaveText(
      '2',
    );
    await shoot(window, 'tasks');
  });
});

test('a chat that needs a yes is seen from everywhere; long lists; the phone and the keyboard', async ({
  page,
}) => {
  test.setTimeout(900_000);
  page.setDefaultTimeout(20_000);
  const model = madeUp(({ said, results }) => {
    if (said.startsWith('Never ending')) return new Promise(() => undefined);
    if (!said.startsWith('Archive')) return `Heard: ${said}`;
    const [found, planned] = results as unknown as {
      records?: { recordId: string }[];
      approval?: string;
    }[];
    if (!found)
      return [
        { name: 'erp_query', input: { queryId: 'party_list', arguments: {} } },
      ];
    if (!planned)
      return [
        {
          name: 'erp_plan',
          input: {
            intents: [
              {
                operationId: 'party_archive',
                target: found.records![0]!.recordId,
              },
            ],
          },
        },
      ];
    return `It is ${String(planned.approval)}.`;
  });
  await withDemo(
    'assistant-many',
    model,
    async ({ app, baseUrl, pool }) => {
      // The owner sets a limit on the page of the company, by its own buttons.
      const company = `${baseUrl}/?${new URLSearchParams({
        surface: COMPANY_PAGE,
        record: COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
      }).toString()}`;
      await page.setViewportSize({ width: 1440, height: 900 });
      const as = (actor: string) =>
        page
          .context()
          .addCookies([
            { name: 'northstar-demo-actor', value: actor, url: baseUrl },
          ]);
      await as('manager');
      await page.goto(company);
      await expect(page.locator('main')).toContainText('No limit is set.');
      const add = page.getByRole('button', { name: ADD_LIMIT });
      // A company that wants it in the row above moves it there in Customize.
      const show = async () => {
        await page.getByLabel('More record actions', { exact: true }).click();
        await page.getByText('Custom actions', { exact: true }).click();
      };
      await show();
      await add.click();
      await page
        .locator('select[name="ask:deeds"]')
        .selectOption({ label: 'Removing and archiving' });
      await page.getByRole('button', { name: 'Review' }).click();
      await expect(page.locator('main')).toContainText(
        'Removing and archiving',
      );
      await add.click();
      await expect(page.locator('main')).toContainText('This holds now.');
      await page.goto(company);
      const limits = page.getByRole('row', { name: /Removing and archiving/u });
      await expect(limits).toContainText('Asks first');
      await expect(
        page.getByRole('button', { name: LIFT_LIMIT }).first(),
      ).toBeVisible();
      await limits.scrollIntoViewIfNeeded();
      await shoot(page, 'limits');

      // On one step of one kind of record, by the amount that the record has.
      await show();
      await add.click();
      const steps = page.locator('select[name="ask:steps.0.step"]');
      await page
        .locator('select[name="ask:records"]')
        .selectOption({ label: 'Purchase order' });
      await expect(steps.locator('option')).toHaveCount(1);
      await page
        .getByRole('button', { name: 'Update the choices below' })
        .click();
      await steps.selectOption({ label: 'Place order' });
      await page.locator('input[name="ask:above"]').fill('5000');
      await page
        .locator('select[name="ask:goesBy"]')
        .selectOption({ label: 'Total with taxes and charges' });
      await shoot(page, 'limit-on-a-step');
      await page.getByRole('button', { name: 'Review' }).click();
      await expect(page.locator('main')).toContainText('What happens');
      await shoot(page, 'limit-on-a-step-review');
      await add.click();
      await expect(page.locator('main')).toContainText(
        'Asks first before Place order on purchase orders, above 5,000.00 CAD by Total with taxes and charges. This holds now.',
      );
      await page.goto(company);
      const onStep = page.getByRole('row', { name: /Place order/u });
      await expect(onStep).toContainText('Total with taxes and charges');
      await onStep.scrollIntoViewIfNeeded();
      await shoot(page, 'limits-by');
      await onStep.getByRole('button', { name: LIFT_LIMIT }).click();
      await page.getByRole('button', { name: LIFT_LIMIT }).click();
      await expect(page.locator('main')).toContainText('It does not hold');
      await page.goto(company);

      // Who is no owner sees it, and has neither button.
      const buyer = await app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=buyer' } },
        (view) =>
          Promise.resolve(
            trustedContextForRequestRuntimeView(view).principalId,
          ),
      );
      await notAnOwner(pool, app.runtime.identity, buyer);
      await as('buyer');
      await page.goto(company);
      await expect(limits).toContainText('Asks first');
      // Nor hidden under More.
      for (const name of [ADD_LIMIT, LIFT_LIMIT])
        await expect(page.locator('button', { hasText: name })).toHaveCount(0);
      await as('manager');

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(baseUrl);
      const toggle = page.locator('[data-assistant-toggle]');
      await toggle.click();
      const at = parts(page);
      await inside(page, at.panel);
      // A narrow page shows one thing at a time.
      await expect(at.list).toBeHidden();
      await at.say('Archive the first customer');
      const plan = at.log.locator('[data-assistant-plan]');
      await expect(plan).toContainText(
        'Your company wants a person to say yes',
      );
      await expect(at.step).toHaveText(/yes|answer/iu);
      await at.newChat();
      await at.say('Hello from the phone');
      await expect(at.log).toContainText('Heard: Hello from the phone');
      await expect(at.panel.locator('[data-assistant-needs]')).toHaveText('1');
      await at.panel
        .getByRole('button', { name: 'Close the assistant' })
        .click();
      await expect(toggle.locator('[data-assistant-badge]')).toHaveText('1');
      await toggle.click();

      // Many of them, one by one as a person would have begun them.
      await page.evaluate(async () => {
        for (let no = 1; no <= 40; no += 1)
          await fetch('/?assistant=say', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-northstar-assistant': '1',
            },
            body: JSON.stringify({
              startId: crypto.randomUUID(),
              text: `Job ${String(no)} with a name that is much longer than there is room for in the list`,
              page: '',
              screen: null,
            }),
          });
      });
      await at.panel.getByRole('button', { name: /^Chats/u }).click();
      await expect(at.list).toBeVisible();
      await expect(at.group('needsYou')).toHaveText([
        'Archive the first customer',
      ]);
      await expect(at.list.getByText('Show all 41')).toBeVisible();
      await inside(page, at.list);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(390);
      for (const button of await at.list.locator('.assistant-chat').all())
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await shoot(page, 'many');

      // Without a mouse: down the list, into a chat, and back out of the list.
      const first = at.list.locator('.assistant-chat').first();
      await first.focus();
      await page.keyboard.press('ArrowDown');
      await expect(at.list.locator('.assistant-chat').nth(1)).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(first).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(at.list).toBeHidden();
      await expect(
        at.panel.getByRole('button', { name: /^Chats/u }),
      ).toBeFocused();
      await page.keyboard.press('Enter');
      await at.list
        .getByRole('searchbox', { name: 'Find a chat' })
        .fill('job 17');
      await expect(at.list.locator('.assistant-chat')).toHaveCount(1);
      await at.list.getByRole('searchbox', { name: 'Find a chat' }).fill('');
      await at.open('Archive the first customer');
      await expect(at.list).toBeHidden();
      await expect(plan.locator('[data-assistant-yes]')).toBeEnabled();
      // The record by number and name, with its page; never by its id.
      await expect(plan).toContainText(/On: P-1001 · \S/u);
      await expect(plan).not.toContainText('71000000-');
      await expect(
        plan.getByRole('link', { name: /^P-1001 · /u }),
      ).toHaveAttribute('href', /[?&]record=71000000-/u);
      await shoot(page, 'needs-you');

      // Something else instead of a yes is a no, and is what comes next.
      await at.say('Leave it');
      await expect(plan).toContainText('Not done.');
      await expect(at.log).toContainText('Heard: Leave it');
      await at.say('Archive the first customer now');
      await expect(plan).toHaveCount(2);
      await at.say('yes');
      await expect(at.log).toContainText('It is approved by the person.');
      await expect(toggle.locator('[data-assistant-badge]')).toBeHidden();

      // Stop all: only what runs.
      await at.newChat();
      await at.say('Never ending one');
      await at.newChat();
      await at.say('Never ending two');
      await at.panel.getByRole('button', { name: /^Chats/u }).click();
      await expect(at.group('working')).toHaveCount(2);
      await at.list.getByRole('button', { name: 'Stop all' }).click();
      await expect(at.group('working')).toHaveCount(0);
      await expect(
        at.list.getByRole('button', { name: 'Stop all' }),
      ).toBeHidden();
    },
    { compiledApplication: withLimitButtons() },
  );
});
