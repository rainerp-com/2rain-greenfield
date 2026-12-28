/**
 * SMALL-CURES-1 (G): every page the company's menu leads to, as a person reads
 * it: each list, its form for a new record, and its first record with the form
 * to change it. What a page folds away for whoever looks after the application
 * ("Technical details", "Diagnostics") is not read: it is folded.
 */
import type { Shop } from './three-in-one.js';

/** An ID, or the name of a part of the program. */
export const CODE =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\bnorthstar\.[a-z_]+[:.][^\s"“”,)]*|\b[a-z]+:[a-z_]+\.[a-z_.]+/giu;

export async function codesOnPages({ o, page }: Shop): Promise<{
  readonly pages: number;
  readonly codes: readonly string[];
}> {
  const codes = new Set<string>();
  const seen = new Set<string>();
  const main = page.locator('main').first();
  const linkTo = async (name: string) => {
    const link = main
      .locator('a')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') })
      .first();
    return (await link.count())
      ? new URL((await link.getAttribute('href'))!, page.url()).href
      : null;
  };
  const read = async (address: string | null) => {
    if (address === null || seen.has(address)) return false;
    seen.add(address);
    await o.visit(address);
    const boxes = await main
      .locator(
        'input:not([type=hidden], [type=checkbox], [type=radio]), textarea',
      )
      .evaluateAll((all) =>
        all
          .filter((one) => (one as HTMLElement).offsetParent !== null)
          .map((one) => (one as HTMLInputElement).value),
      );
    // The words of a closed list of choices are not in the text of the page.
    const choices = await main.locator('option').allTextContents();
    const text = [
      await main.innerText(),
      await page
        .getByRole('navigation', { name: 'Release navigation' })
        .innerText(),
      ...boxes,
      ...choices,
    ].join('\n');
    const heading = await o.heading();
    for (const [code] of text.matchAll(CODE)) codes.add(`${heading}: ${code}`);
    return true;
  };
  await o.home();
  const menu = await page
    .getByRole('navigation', { name: 'Release navigation' })
    .locator('a')
    .evaluateAll((all) => all.map((one) => (one as HTMLAnchorElement).href));
  for (const address of [...new Set(menu)]) {
    if (!(await read(address))) continue;
    const fresh = await linkTo('New');
    const row = main.locator('tbody tr a').first();
    const record = (await row.count())
      ? new URL((await row.getAttribute('href'))!, page.url()).href
      : null;
    await read(fresh);
    if (await read(record)) await read(await linkTo('Edit'));
  }
  return { pages: seen.size, codes: [...codes].sort() };
}
