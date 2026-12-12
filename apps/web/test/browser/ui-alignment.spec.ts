import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

/**
 * UI-POLISH-1 (owner, 2026-12-10: "make sure fields are aligned
 * everywhere"): a geometric check of the shared renderers, run on the
 * order-entry fixture's List, record, new-order form and Today, and on the
 * Customize screen, at 1360x860 and 390x844. Every rule is measured from
 * painted boxes, so a stylesheet change that breaks one fails here:
 *
 * - controls sharing a line in a filter row, form or button row have the
 *   same top and bottom (within 1px);
 * - a numeric column's header text and its figures end at the same x;
 * - a status pill sits on its row's centre line;
 * - a field grid's labels start at the same x in each column, and the labels
 *   and values of one grid row share their tops;
 * - every card's content starts the same distance inside its edge.
 */

const VIEWPORTS = [
  { width: 1360, height: 860, name: 'desktop' },
  { width: 390, height: 844, name: 'phone' },
] as const;

test('the shared renderers keep their controls, figures and fields aligned at 1360 and 390', async ({
  page,
}) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(30_000);
  await fixture(async (listUrl) => {
    await page.goto(listUrl);
    const base = new URL(page.url());
    const href = async (selector: string) =>
      new URL(
        (await page.locator(selector).first().getAttribute('href'))!,
        base,
      ).href;
    const pages = {
      list: page.url(),
      record: await href('main table a.record-link'),
      form: await href('main .surface-heading__actions a.primary-action'),
      today: await href('#shell-work-queues a'),
      customize: new URL('/?customize', base).href,
    };
    const failures: string[] = [];
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      for (const [name, url] of Object.entries(pages)) {
        await page.goto(url);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        if (name === 'list' && viewport.name === 'phone') {
          // The phone folds the List's controls behind one Filter summary,
          // ahead of the records.
          const filter = page.locator('details[data-list-filter] > summary');
          await expect(filter).toBeVisible();
          const records = page.locator('main tr[data-compact-card]').first();
          expect(
            (await filter.boundingBox())!.y,
            'Filter comes before the records',
          ).toBeLessThan((await records.boundingBox())!.y);
          await expect(
            page.locator('.list-controls input[type=search]'),
          ).toBeHidden();
          await filter.click();
          await expect(
            page.locator('.list-controls input[type=search]'),
          ).toBeVisible();
        }
        if (name === 'record')
          // Quiet fields are measured too: open each block's disclosure.
          for (const toggle of await page
            .locator('details.show-all-fields > summary')
            .all())
            await toggle.click();
        const found = await page.evaluate(measureAlignment);
        failures.push(
          ...found.map((failure) => `${viewport.name} ${name}: ${failure}`),
        );
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});

/** Runs in the page: every misalignment found, as one line each. */
function measureAlignment(): string[] {
  const failures: string[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  // A closed disclosure's content is skipped -- except the List's filter,
  // whose content is painted on a wide screen (measured by its box).
  const skipped = (element: Element) => {
    const closed = element.closest(
      'details:not([open]):not([data-list-filter])',
    );
    return (
      !!closed && !closed.querySelector(':scope > summary')?.contains(element)
    );
  };
  const visible = (element: Element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return (
      // A visually hidden heading (1px, clipped) is for assistive tech only.
      box.width > 1 &&
      box.height > 1 &&
      style.visibility !== 'hidden' &&
      !element.closest('[hidden]') &&
      !skipped(element)
    );
  };
  const describe = (element: Element) =>
    `${element.tagName.toLowerCase()}${element.getAttribute('name') ? `[name=${element.getAttribute('name')}]` : ''}${element.className && typeof element.className === 'string' ? `.${element.className.split(' ')[0]}` : ''} "${(element.textContent ?? '').trim().slice(0, 24)}"`;
  const ink = (element: Element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
  };
  /** Controls that overlap vertically are on one line: same top and bottom. */
  const sameLine = (where: string, controls: Element[]) => {
    const shown = controls.filter(visible);
    for (let i = 0; i < shown.length; i++)
      for (let j = i + 1; j < shown.length; j++) {
        const a = shown[i]!.getBoundingClientRect();
        const b = shown[j]!.getBoundingClientRect();
        const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlap <= 0) continue;
        if (!near(a.top, b.top) || !near(a.bottom, b.bottom))
          failures.push(
            `${where}: ${describe(shown[i]!)} [${a.top.toFixed(1)}-${a.bottom.toFixed(1)}] and ${describe(shown[j]!)} [${b.top.toFixed(1)}-${b.bottom.toFixed(1)}] share a line but not a top and bottom`,
          );
      }
  };

  // 1. Filter rows: search, filters, sort, Apply, Clear and Export.
  // The List's row holds Export beside the form (`.list-bar`); the map's
  // filter row is a `.list-controls` of its own.
  for (const row of document.querySelectorAll('.list-bar, .list-controls'))
    sameLine('filter row', [
      ...row.querySelectorAll('input:not([type=hidden]), select, button, a'),
    ]);
  // Button rows: a heading's actions, a command bar, a form's save row.
  for (const row of document.querySelectorAll(
    '.surface-heading__actions, .list-controls__actions, [data-save-boundary], .customize-actions, form[data-customize-form] > div',
  ))
    sameLine('button row', [
      ...row.querySelectorAll(
        ':scope > :is(a, button), :scope > form > button',
      ),
    ]);

  // 2. Numeric columns: the header's text ends where the figures end; the
  // figures use tabular digits.
  for (const table of document.querySelectorAll('main table')) {
    if (!visible(table)) continue;
    const head = table.querySelector('thead');
    if (!head || getComputedStyle(head).position === 'absolute') continue;
    const headers = [...head.querySelectorAll('th')];
    headers.forEach((th, index) => {
      if (th.getAttribute('data-cell-kind') !== 'number') return;
      const cells = [...table.querySelectorAll('tbody tr')]
        .map((row) => row.children[index])
        .filter(
          (cell): cell is Element =>
            !!cell && visible(cell) && (cell.textContent ?? '').trim() !== '',
        );
      for (const cell of cells) {
        if (!near(ink(cell).right, ink(th).right))
          failures.push(
            `numeric column "${th.textContent?.trim()}": header ends at ${ink(th).right.toFixed(1)}, figure "${cell.textContent?.trim()}" at ${ink(cell).right.toFixed(1)}`,
          );
        if (!getComputedStyle(cell).fontVariantNumeric.includes('tabular-nums'))
          failures.push(
            `numeric column "${th.textContent?.trim()}" does not use tabular figures`,
          );
      }
    });
  }

  // 3. Status pills sit on their row's centre line.
  for (const pill of document.querySelectorAll('main td .status-pill')) {
    if (!visible(pill)) continue;
    const row = pill.closest('tr')!;
    if (getComputedStyle(row).display !== 'table-row') continue;
    const a = pill.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    if (Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 1)
      failures.push(
        `status pill "${pill.textContent?.trim()}" is ${((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2).toFixed(1)}px off its row's centre`,
      );
  }

  // 4. Field grids: labels start together per column; a grid row's labels
  // and values share their tops.
  for (const grid of document.querySelectorAll(
    'main :is(dl.record-fields, dl.composition-header-facts, dl.key-fact-grid, .form-fields:not(table))',
  )) {
    if (!visible(grid) || getComputedStyle(grid).display !== 'grid') continue;
    const items = [...grid.children].filter(visible);
    const label = (item: Element) =>
      item.matches('div')
        ? item.querySelector(':scope > dt')
        : item.querySelector(':scope label, :scope .form-field__label');
    const value = (item: Element) =>
      item.matches('div')
        ? item.querySelector(':scope > dd')
        : item.querySelector(':scope input:not([type=hidden]), :scope select');
    const columns = new Map<number, number[]>();
    const rows = new Map<number, Element[]>();
    for (const item of items) {
      const box = item.getBoundingClientRect();
      const key = Math.round(box.left);
      const labelElement = label(item);
      if (!labelElement || !visible(labelElement)) continue;
      columns.set(key, [
        ...(columns.get(key) ?? []),
        labelElement.getBoundingClientRect().left,
      ]);
      const top = Math.round(box.top);
      rows.set(top, [...(rows.get(top) ?? []), item]);
    }
    for (const [left, lefts] of columns)
      if (lefts.some((x) => !near(x, lefts[0]!)))
        failures.push(
          `field grid column at ${left}: label lefts ${lefts.map((x) => x.toFixed(1)).join(', ')}`,
        );
    for (const [top, row] of rows) {
      const labels = row.map(label).filter((e): e is Element => !!e);
      const values = row
        .map(value)
        .filter((e): e is Element => !!e && visible(e));
      for (const set of [labels, values])
        if (
          set.some(
            (e) =>
              !near(
                e.getBoundingClientRect().top,
                set[0]!.getBoundingClientRect().top,
              ),
          )
        )
          failures.push(
            `field grid row at ${top}: ${set.map(describe).join(', ')} do not share a top`,
          );
    }
  }
  // A required mark stays on its label's line.
  for (const mark of document.querySelectorAll(
    'main label abbr[title], main [data-required-mark]',
  )) {
    if (!visible(mark)) continue;
    const labelBox = mark.closest('label, .form-field__label')!;
    const lines = labelBox.getClientRects();
    if (
      mark.getBoundingClientRect().top >
      (lines[0]?.top ?? 0) + parseFloat(getComputedStyle(labelBox).lineHeight)
    )
      failures.push(`required mark of ${describe(labelBox)} wraps below it`);
  }

  // 5. Cards: a card's heading starts the same distance inside its edge in
  // every card (a card that nests its padding, such as the linked-documents
  // rail, is measured at its own heading).
  const insets = new Map<number, string>();
  for (const panel of document.querySelectorAll('main section.panel')) {
    if (!visible(panel) || panel.parentElement?.closest('section.panel'))
      continue;
    const heading = [
      ...panel.querySelectorAll(
        ':scope > :is(h2, h3, header, .panel__heading, .composition-collection-heading) , :scope > :is(header, .panel__heading, .composition-collection-heading) :is(h2, h3)',
      ),
    ].find(
      (element) =>
        visible(element) && getComputedStyle(element).position !== 'absolute',
    );
    if (!heading) continue;
    const inset = Math.round(
      ink(heading).left - panel.getBoundingClientRect().left,
    );
    insets.set(inset, describe(heading));
  }
  if (insets.size > 1)
    failures.push(
      `cards start their headings at different insets: ${[...insets].map(([inset, where]) => `${inset} (${where})`).join(', ')}`,
    );
  return failures;
}

async function fixture(run: (url: string) => Promise<void>) {
  // A fixture already serving (UI_ALIGNMENT_URL, its ORDER_ENTRY_URL) is
  // measured as it is, for a quick local re-check.
  const served = process.env.UI_ALIGNMENT_URL;
  if (served) return run(served);
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      'test/helpers/order-entry-fixture.ts',
      '--serve',
      '--distributor',
      '--order-volume=12',
    ],
    {
      cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  let output = '';
  const exited = once(child, 'exit');
  const ready = new Promise<string>((resolve, reject) => {
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      const match = /ORDER_ENTRY_URL=(.*)/u.exec(output);
      if (match) resolve(match[1]!);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.once('exit', () => reject(new Error(output)));
  });
  try {
    await run(await ready);
  } finally {
    child.stdin.end();
    child.kill('SIGTERM');
    const [code] = await exited;
    expect(code, output).toBe(0);
  }
}

test('control: the filter-row check fails when the Apply button is shifted', async ({
  page,
}) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(30_000);
  await fixture(async (listUrl) => {
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(listUrl);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const search = page.locator('.list-controls input[type=search]');
    const apply = page.locator('.list-controls__actions button');
    const exportLink = page.locator('.list-bar > .list-export');
    // One row at desktop: search, Apply and Export share a top and bottom.
    const boxes = [
      await search.boundingBox(),
      await apply.boundingBox(),
      await exportLink.boundingBox(),
    ];
    for (const box of boxes) expect(box).not.toBeNull();
    expect(new Set(boxes.map((box) => Math.round(box!.height))).size).toBe(1);
    expect(await page.evaluate(measureAlignment)).toEqual([]);
    // Expected red: the same measurement names the shifted Apply button.
    // (CSSOM, not a style tag: the page's CSP refuses inline style.)
    await page.evaluate(() => {
      for (const button of document.querySelectorAll<HTMLElement>(
        '.list-controls__actions button',
      ))
        button.style.transform = 'translateY(5px)';
    });
    const found = await page.evaluate(measureAlignment);
    expect(found.join('\n')).toMatch(/filter row.*Apply/u);
  });
});

test('the sidebar starts with only the current and the top group open and remembers per person', async ({
  page,
}) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(30_000);
  await fixture(async (listUrl) => {
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(listUrl);
    const nav = page.locator('nav[data-nav-memory]');
    const principal = await nav.getAttribute('data-principal');
    expect(principal).toBeTruthy();
    const groups = nav.locator('details.navigation-group');
    const total = await groups.count();
    expect(total).toBeGreaterThan(2);
    const state = () =>
      groups.evaluateAll((all) =>
        all.map((group) => [
          group.querySelector('.nav-group-label')?.textContent,
          (group as HTMLDetailsElement).open,
          group.hasAttribute('data-current'),
        ]),
      );
    for (const [index, [, open, current]] of (await state()).entries())
      expect(open, `group ${index}`).toBe(index === 0 || current === true);
    // Open another group; it stays open after a reload, keyed by principal.
    const other = (await state()).findIndex(([, open]) => !open);
    await groups.nth(other).locator(':scope > summary .nav-arrow').click();
    await expect(groups.nth(other)).toHaveJSProperty('open', true);
    await expect
      .poll(() =>
        page.evaluate(
          (key) => localStorage.getItem(key),
          `northstar-nav:${principal}`,
        ),
      )
      .toContain('true');
    await page.reload();
    await expect(groups.nth(other)).toHaveJSProperty('open', true);
  });
});

test('the map filter row keeps one height and 44px controls on a tablet', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'test/helpers/planner-map-fixture.ts', '--serve'],
    {
      cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  );
  const exit = once(child, 'exit');
  const ready = new Promise<string>((resolve, reject) => {
    let output = '';
    child.stdout.on('data', (bytes) => {
      output += String(bytes);
      const match = /PLANNER_MAP_URL=([^\n]+)\n/u.exec(output);
      if (match) resolve(match[1]!);
    });
    child.once('exit', (code) =>
      reject(new Error('Map fixture exited ' + code)),
    );
  });
  try {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(await ready);
    const controls = page.locator(
      '.map-filters :is(input:not([type=hidden]), select, button)',
    );
    expect(await controls.count()).toBeGreaterThan(1);
    const boxes = await controls.evaluateAll((all) =>
      all.map((element) => {
        const box = element.getBoundingClientRect();
        return [box.top, box.bottom];
      }),
    );
    for (const [top, bottom] of boxes) {
      expect(bottom! - top!).toBeGreaterThanOrEqual(43.5);
      expect(Math.abs(top! - boxes[0]![0]!)).toBeLessThanOrEqual(1);
      expect(Math.abs(bottom! - boxes[0]![1]!)).toBeLessThanOrEqual(1);
    }
    const found = await page.evaluate(measureAlignment);
    expect(found.filter((line) => line.startsWith('filter row'))).toEqual([]);
    // Expected red: a shifted button is named by the same measurement.
    await page.evaluate(() => {
      for (const button of document.querySelectorAll<HTMLElement>(
        '.map-filters button',
      ))
        button.style.transform = 'translateY(5px)';
    });
    expect((await page.evaluate(measureAlignment)).join('\n')).toMatch(
      /filter row/u,
    );
  } finally {
    child.stdin.end();
    child.kill('SIGTERM');
    await exit;
  }
});
