import { completeTask, reviewTask } from './complete-task.js';
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

test('Buyer submits, Manager rejects and approves, then Buyer places and stages an amendment without changing quantities', async ({
  page,
}) => {
  test.setTimeout(480_000);
  page.setDefaultTimeout(30_000);
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      'test/helpers/order-entry-fixture.ts',
      '--serve',
      '--verify',
      '--approvals',
    ],
    {
      cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  const exited = once(child, 'exit');
  let output = '';
  const until = (pattern: RegExp) =>
    new Promise<string>((resolve, reject) => {
      const observe = () => {
        const match = pattern.exec(output);
        if (match) {
          child.stdout.off('data', observe);
          resolve(match[1]!);
        }
      };
      child.stdout.on('data', observe);
      child.once('exit', () => reject(new Error(output)));
      observe();
    });
  child.stdout.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  try {
    const url = await until(/ORDER_ENTRY_URL=(.*)/u);
    child.stdin.write(`${JSON.stringify({ phase: 'approval_order' })}\n`);
    const order = JSON.parse(await until(/ORDER_ENTRY_MEASURED=(.*)/u)) as {
      number: string;
      recordId: string;
    };
    await page.goto(url);
    const nav = page.getByRole('navigation', { name: 'Release navigation' });
    await nav.getByText('Purchasing', { exact: true }).click();
    await nav
      .getByRole('link', { name: 'Purchase orders', exact: true })
      .click();
    await page
      .getByRole('link', {
        name: `Open Purchase orders ${order.number}`,
        exact: true,
      })
      .click();
    const orderUrl = page.url();
    const finish = async (label: string) => {
      const dialog = page.getByRole('dialog');
      await completeTask(dialog, label);
      await expect(page.getByRole('status').first()).toContainText(
        `${label}: done`,
      );
    };
    const switchPerson = async (person: string) => {
      // The person switch is in the avatar's menu (LOOK-1 round 3).
      const account = page.locator('details.shell-account');
      if ((await account.getAttribute('open')) === null)
        await account.locator(':scope > summary').click();
      await page.getByLabel('Acting as', { exact: true }).selectOption(person);
      await page
        .getByRole('button', { name: 'Switch person', exact: true })
        .click();
      await expect(page.getByLabel('Acting as', { exact: true })).toHaveValue(
        person,
      );
    };
    const openRequest = async () => {
      await page.goto(new URL('/?recordApprovals', url).href);
      return page
        .locator('[data-record-approval]')
        .filter({ hasText: order.recordId });
    };
    const place = async () => {
      await page.goto(orderUrl);
      await page
        .getByRole('button', { name: /^(?:Next action: )?Place order$/u })
        .click();
      await page
        .getByLabel('Supplier reference', { exact: true })
        .fill('SUP-7781');
      return page.getByRole('dialog');
    };
    const requestPlacement = async () => {
      const dialog = await place();
      await reviewTask(dialog, 'Review Place order');
      await dialog
        .getByRole('button', { name: 'Request approval', exact: true })
        .click();
      await expect(
        page.getByRole('heading', { name: 'Approval requested' }),
      ).toBeVisible();
    };
    await expect(page.getByLabel('Acting as')).toHaveValue('buyer');
    await requestPlacement();
    await expect(await openRequest()).toHaveCount(0);
    await switchPerson('manager');
    let request = await openRequest();
    await expect(request).toContainText('SUP-7781');
    await request
      .getByLabel('Reason', { exact: true })
      .fill('Please confirm the supplier terms');
    await request.getByRole('button', { name: 'Decline', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Decision recorded.');
    await switchPerson('buyer');
    await requestPlacement();
    await switchPerson('manager');
    request = await openRequest();
    await expect(request).toContainText('SUP-7781');
    await request
      .getByLabel('Reason', { exact: true })
      .fill('Supplier terms checked');
    await request.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Decision recorded.');
    await switchPerson('buyer');
    await place();
    await finish('Place order');
    await page.goto(orderUrl);
    await expect(page.locator('.composition-header')).toContainText(
      'Receiving',
    );
    await expect(page.locator('main')).toContainText('SUP-7781');
    const lines = page.locator(
      '[data-composition-dataset$="dataset.purchasing_lines"]',
    );
    await lines
      .locator('tbody tr')
      .first()
      .getByRole('link', { name: 'Select', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Request quantity amendment', exact: true })
      .click();
    await page.getByLabel('New ordered quantity', { exact: true }).fill('8');
    const amendment = page.getByRole('dialog');
    await reviewTask(amendment, 'Review Request quantity amendment');
    await amendment
      .getByRole('button', { name: 'Request approval', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Approval requested' }),
    ).toBeVisible();
    await page.goto(orderUrl);
    await expect(
      lines
        .locator('tbody tr')
        .first()
        .locator('td[data-column-label="Ordered"]'),
    ).toHaveText('5');
    await switchPerson('manager');
    request = await openRequest();
    await expect(request).toContainText('8');
    await request
      .getByLabel('Reason', { exact: true })
      .fill('Keep the current quantity');
    await request.getByRole('button', { name: 'Decline', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Decision recorded.');
    await page.goto(orderUrl);
    await expect(
      lines
        .locator('tbody tr')
        .first()
        .locator('td[data-column-label="Ordered"]'),
    ).toHaveText('5');
  } finally {
    child.stdin.end();
    child.kill('SIGTERM');
    const [code] = await exited;
    expect(code, output).toBe(0);
  }
});
