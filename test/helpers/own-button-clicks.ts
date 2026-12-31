/** BUTTON-ACTS-2: a person presses a company's own button in a browser: the
 * button by the words of the company, the form, the review, the yes. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

import { chromium, type Locator } from '@playwright/test';

/** Presses a button in a menu of a page as a person does: its own menu is opened
 * and the others are closed, for two open ones lie over each other. */
export async function pressInMenu(
  main: Locator,
  name: string,
  exact = true,
): Promise<void> {
  const button = main
    .getByRole('button', { name, exact, includeHidden: true })
    .first();
  await button.evaluate((one) => {
    for (const menu of one.closest('main')!.querySelectorAll('details'))
      menu.open = menu.contains(one);
  });
  await button.click();
}

export async function clicksAt(baseUrl: string, actor = 'manager') {
  const browser = await chromium.launch(
    existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
  );
  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport: { width: 1280, height: 900 },
  });
  await context.addCookies([
    { name: 'northstar-demo-actor', value: actor, url: baseUrl },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const main = page.locator('main');
  const text = async () => (await main.innerText()).replace(/\s+/gu, ' ');
  /** The company's buttons of that page, in the order they stand. */
  const buttons = async (at: string) => {
    await page.goto(at);
    await main.evaluate((whole) => {
      for (const one of whole.querySelectorAll('details')) one.open = true;
    });
    return (
      await page
        .locator('form:has(input[name="stepButton"]) button')
        .allInnerTexts()
    ).map((one) => one.trim());
  };
  /** Reads the review; whatever stands there instead is told. */
  const reviewed = async () => {
    await main.getByRole('button', { name: 'Review', exact: true }).click();
    await page
      .locator('[data-step-review]')
      .waitFor()
      .catch(async () => assert.fail(`no review: ${await text()}`));
    return text();
  };
  return {
    page,
    text,
    buttons,
    reviewed,
    /** Presses the button and picks a record that is looked for by its name. */
    async choose(
      at: string,
      label: string,
      ask: string,
      { search, value }: { readonly search: string; readonly value: string },
    ) {
      assert.ok((await buttons(at)).includes(label), `no button “${label}”`);
      await pressInMenu(main, label);
      await page
        .locator(`[name^="search:${ask}"], [name="find:${ask}"]`)
        .fill(search);
      await main.getByRole('button', { name: 'Search', exact: true }).click();
      const field = page.locator(`select[name="ask:${ask}"]`);
      await field
        .locator(`option[value="${value}"]`)
        .waitFor({ state: 'attached' });
      await field.selectOption(value);
    },
    /** The review is refused; why. */
    async refused() {
      await main.getByRole('button', { name: 'Review', exact: true }).click();
      await page.locator('[data-step-refused]').waitFor();
      return text();
    },
    /** Up to the review, and what stands on it. */
    async review(
      at: string,
      label: string,
      answers: Readonly<Record<string, string>>,
    ) {
      assert.ok((await buttons(at)).includes(label), `no button “${label}”`);
      await pressInMenu(main, label);
      for (const [ask, value] of Object.entries(answers)) {
        const field = page.locator(`[name="ask:${ask}"]`);
        if ((await field.evaluate(({ tagName }) => tagName)) === 'SELECT')
          await field.selectOption(value);
        else await field.fill(value);
      }
      return reviewed();
    },
    /** The yes, by the company's word for it. */
    async yes(word: string) {
      await main.getByRole('button', { name: word, exact: true }).click();
      await page.locator('[data-step-done]').first().waitFor();
      return text();
    },
    close: () => browser.close(),
  };
}
