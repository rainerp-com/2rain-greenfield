import { completeTask, reviewTask } from './complete-task.js';
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
test('Buyer submits, Manager rejects and approves, then Buyer places and stages an amendment without changing quantities', async ({ page, }) => {
    test.setTimeout(480_000);
    page.setDefaultTimeout(30_000);
    const child = spawn(process.execPath, [
        '--import',
        'tsx',
        'test/helpers/order-entry-server.ts',
        '--serve',
        '--verify',
        '--approvals',
    ], {
        cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    const exited = once(child, 'exit');
    let output = '';
    const until = (pattern) => new Promise((resolve, reject) => {
        const observe = () => {
            const match = pattern.exec(output);
            if (match) {
                child.stdout.off('data', observe);
                resolve(match[1]);
            }
        };
        child.stdout.on('data', observe);
        child.once('exit', () => reject(new Error(output)));
        observe();
    });
    child.stdout.on('data', (chunk) => {
        output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
        output += chunk.toString();
    });
    try {
        const url = await until(/ORDER_ENTRY_URL=(.*)/u);
        child.stdin.write(`${JSON.stringify({ phase: 'approval_order' })}\n`);
        const order = JSON.parse(await until(/ORDER_ENTRY_MEASURED=(.*)/u));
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
        const finish = async (label) => {
            const dialog = page.getByRole('dialog');
            await completeTask(dialog, label);
            await expect(page.getByRole('status').first()).toContainText(`${label}: done`);
        };
        const switchPerson = async (person) => {
            // The person switch is in the avatar's menu (LOOK-1 round 3).
            const account = page.locator('details.shell-account');
            if ((await account.getAttribute('open')) === null)
                await account.locator(':scope > summary').click();
            await page.getByLabel('Acting as', { exact: true }).selectOption(person);
            await page
                .getByRole('button', { name: 'Switch person', exact: true })
                .click();
            await expect(page.getByLabel('Acting as', { exact: true })).toHaveValue(person);
        };
        const openRequest = async () => {
            // This company has made no list over the approvals: the address says so,
            // and names what waits for this person, each on its record.
            await page.goto(new URL('/?recordApprovals', url).href);
            const waits = page.locator(`[data-waits] a[href*="${order.recordId}"]`);
            if (await waits.count())
                await waits.first().click();
            return page
                .locator('li')
                .filter({ has: page.locator('form[data-record-approval-decide]') });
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
            await expect(page.getByRole('heading', { name: 'Approval requested' })).toBeVisible();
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
        await expect(page.locator('.composition-header')).toContainText('Receiving');
        await expect(page.locator('main')).toContainText('SUP-7781');
        const lines = page.locator('[data-composition-dataset$="dataset.purchasing_lines"]');
        const selectedLine = lines.locator('tbody tr').nth(1);
        const propose = async (value) => {
            await page.goto(orderUrl);
            await selectedLine
                .getByRole('link', { name: 'Select', exact: true })
                .click();
            await page
                .getByRole('button', {
                name: 'Request quantity amendment',
                exact: true,
            })
                .click();
            await page
                .getByLabel('New ordered quantity', { exact: true })
                .fill(value);
            const amendment = page.getByRole('dialog');
            await reviewTask(amendment, 'Review Request quantity amendment');
            await amendment
                .getByRole('button', { name: 'Request approval', exact: true })
                .click();
            await expect(page.getByRole('heading', { name: 'Approval requested' })).toBeVisible();
            await page.goto(orderUrl);
            await expect(selectedLine.locator('td[data-column-label="Ordered"]')).toHaveText('5');
        };
        await propose('8');
        await switchPerson('manager');
        request = await openRequest();
        const field = (label) => request
            .locator('dl > div')
            .filter({
            has: page.getByText(label, { exact: true }),
        })
            .locator('dd');
        await expect
            .soft(page.locator('body'), 'the company of the amended order')
            .toContainText(order.companyName);
        await expect
            .soft(field('Line'), 'amendment card target line')
            .toHaveText('2');
        await expect
            .soft(field('Product'), 'amendment card reviewed product')
            .toHaveText(order.secondItemName);
        await expect
            .soft(field('Quantity'), 'amendment card exact reviewed quantity')
            .toHaveText('8');
        await request
            .getByLabel('Reason', { exact: true })
            .fill('Keep the current quantity');
        await request.getByRole('button', { name: 'Decline', exact: true }).click();
        await expect(page.getByRole('status')).toContainText('Decision recorded.');
        const received = until(/ORDER_ENTRY_MEASURED=(\{"phase":"approval_receive"\})/u);
        child.stdin
            .write(`${JSON.stringify({ phase: 'approval_receive', subject: `${order.recordId},${order.lineIds[1]}` })}
`);
        await received;
        await switchPerson('buyer');
        await propose('1');
        await switchPerson('manager');
        request = await openRequest();
        await request
            .getByLabel('Reason', { exact: true })
            .fill('Try the proposed reduction');
        const response = await Promise.all([
            page.waitForResponse((reply) => reply.request().method() === 'POST' &&
                reply.url().includes('recordApprovals')),
            request.getByRole('button', { name: 'Approve', exact: true }).click(),
        ]);
        expect(response[0].status(), 'receipt-floor refusal is an answer in words').toBe(200);
        await expect(page.getByRole('status')).toContainText('already received 2.');
        request = await openRequest();
        await expect(field('Quantity')).toHaveText('1');
        await request
            .getByLabel('Reason', { exact: true })
            .fill('Two units have arrived');
        await request.getByRole('button', { name: 'Decline', exact: true }).click();
        await expect(page.getByRole('status')).toContainText('Decision recorded.');
        await expect(await openRequest()).toHaveCount(0);
        await page.goto(orderUrl);
        await expect(selectedLine.locator('td[data-column-label="Ordered"]')).toHaveText('5');
    }
    finally {
        child.stdin.end();
        child.kill('SIGTERM');
        const [code] = await exited;
        expect(code, output).toBe(0);
    }
});
