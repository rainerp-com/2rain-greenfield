import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import type { OwnerClicks } from './owner-clicks.js';

/**
 * OWNER-JOURNEYS-5. The owner designs each record type on the Builder
 * (Customize on a record's page) by clicking: the record type, its link,
 * its lines, their fields and links, the stock action and any document
 * behaviour, each control found by the words a person reads. Then Save
 * draft and Send for review on the same page. Nothing is typed from storage
 * and nothing is posted beside the browser.
 */

/** A record type with lines (the Builder's "New record with lines"). */
export interface ClickedRecordDesign {
  readonly name: string;
  readonly header?: { readonly type: string; readonly name: string };
  readonly lines: string;
  readonly value: string;
  readonly valueType: string;
  readonly columns?: readonly (readonly [name: string, format: string])[];
  readonly line?: { readonly type: string; readonly name: string };
  /** The Stock action option, offered once the record is previewed. */
  readonly stock?: string;
  readonly limit?: string;
  readonly invoice?: {
    readonly name: string;
    readonly amount: string;
    readonly prefix: string;
  };
}

/** The owner's way to the Builder: a record's page, More, Customize. */
export async function openBuilder(o: OwnerClicks) {
  await o.home();
  await o.sidebar('Locations');
  await o.open('NORTH');
  await o.press('Customize');
  assert.equal(await o.heading(), 'Customize');
}

/**
 * The words that name a design on its request line on Customize and on its
 * row on Decisions (review round, ruling 4): the record type it creates and
 * what changes.
 */
export const designTitle = (name: string) => name + ': new record type';

/**
 * Save draft, then Send for review, on the previewed design; then wait on
 * the design's request line, which changes by itself (review round, ruling
 * 6: nothing is reloaded, Decisions is not asked), until it says it is ready
 * on Decisions. What it waits for is said on the line.
 */
async function saveAndSend(o: OwnerClicks, name: string) {
  const title = designTitle(name);
  await o.press('Save draft');
  const saved = await o.text();
  assert.match(saved, /Draft saved for review/u, name + ' not saved: ' + saved);
  await o.press('Send for review');
  const sent = await o.text();
  assert.match(sent, /Sent for review/u, name + ' not sent: ' + sent);
  // The page was read before the change was sent: its list says the change
  // appears in a moment and fills itself in.
  assert.match(
    sent,
    /The change you just sent appears here in a moment; this list changes by itself\./u,
    name + ': the sent page does not say the list fills itself in: ' + sent,
  );
  let line: string | undefined;
  for (const deadline = Date.now() + 90_000; ;) {
    line = await o.requestLine(title);
    assert.ok(
      line || Date.now() < deadline,
      name + ': Customize shows no request line ' + title + ' within 90 s',
    );
    if (!line) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    if (/^\S.*?: Ready (?:on|for a reviewer on) Decisions/u.test(line)) break;
    assert.doesNotMatch(line, /Refused: /u, name + ' was refused: ' + line);
    assert.match(
      line,
      /Waiting for: the staff worker to (?:finish )?prepar/u,
      name + ': the line does not say what it waits for: ' + line,
    );
    assert.ok(Date.now() < deadline, name + ' not prepared in 90 s: ' + line);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.match(
    line,
    /Waiting for: an approval on Decisions\./u,
    name + ': the ready line does not say what it waits for: ' + line,
  );
}

export async function clickRecordDesign(
  o: OwnerClicks,
  design: ClickedRecordDesign,
) {
  await openBuilder(o);
  const form = () => o.form('Preview record');
  await o.reveal('New record with lines');
  await o.fill('Record type name', design.name, form());
  if (design.header) {
    await o.reveal('Add a link to each record', form());
    await o.fill('Record link type', design.header.type, form());
    await o.fill('Record link name', design.header.name, form());
  }
  await o.fill('Line table name', design.lines, form());
  await o.fill('Line field name', design.value, form());
  await o.fill('Line field type', design.valueType, form());
  if (design.columns?.length) {
    await o.reveal('Required fields on each line', form());
    for (const [index, [name, format]] of design.columns.entries()) {
      await o.fill('Field ' + String(index + 1) + ' name', name, form());
      await o.fill('Field ' + String(index + 1) + ' format', format, form());
    }
  }
  if (design.line) {
    await o.reveal('Link each line to a record', form());
    await o.fill('Linked record type', design.line.type, form());
    await o.fill('Link name', design.line.name, form());
  }
  await o.press('Preview record');
  if (design.stock) {
    // The stock choices are offered once the record's links are previewed.
    await o.fill('Stock action', design.stock, form());
    // "Preview again after changing this choice": the slip limit and the
    // invoice are offered for the chosen stock action.
    if (design.limit || design.invoice) await o.press('Preview record');
    if (design.limit)
      await o.fill(
        'Limit per slip (optional field name)',
        design.limit,
        form(),
      );
    if (design.invoice) {
      await o.reveal('Customer invoice (optional)', form());
      await o.fill('Invoice record name', design.invoice.name, form());
      await o.fill('Invoice amount per line', design.invoice.amount, form());
      await o.fill('Invoice number prefix', design.invoice.prefix, form());
    }
    await o.press('Preview record');
  }
  await saveAndSend(o, design.name);
}

/** A supplier bill against a priced receipt (the Builder's charge form). */
export async function clickBillDesign(
  o: OwnerClicks,
  design: {
    readonly name: string;
    readonly receipt: string;
    readonly account: string;
    readonly product: string;
    readonly prefix: string;
    readonly comparison: string;
    /** The folded section that holds the form on Customize. */
    readonly section: string;
  },
) {
  await openBuilder(o);
  const form = () => o.form('Preview charge draft');
  await o.reveal(design.section);
  await o.fill('Charge record name', design.name, form());
  await o.fill('Priced receipt and request', design.receipt, form());
  await o.fill('Account record type', design.account, form());
  await o.tick(design.product, form());
  await o.fill('Bill prefix (optional)', design.prefix, form());
  await o.fill(
    'Original request · supplier link · unit price (optional)',
    design.comparison,
    form(),
  );
  await o.press('Preview charge draft');
  await saveAndSend(o, design.name);
}

/** A payment or receipt applied to a document type (settlement form). */
export async function clickSettlementDesign(
  o: OwnerClicks,
  design: {
    readonly button: 'Preview settlement' | 'Preview receipt';
    readonly nameLabel: string;
    readonly name: string;
    readonly targetLabel: string;
    readonly target: string;
    readonly prefixLabel: string;
    readonly prefix: string;
    readonly application: string;
    readonly section: string;
  },
) {
  await openBuilder(o);
  const form = () => o.form(design.button);
  await o.reveal(design.section);
  await o.fill(design.nameLabel, design.name, form());
  await o.fill(design.targetLabel, design.target, form());
  await o.fill(design.prefixLabel, design.prefix, form());
  await o.fill('Payment application record name', design.application, form());
  await o.press(design.button);
  await saveAndSend(o, design.name);
}

/**
 * The owner, on Customize, follows "Ready on Decisions" on the design's
 * request line (review round, ruling 5: a link to the configured Decisions
 * page; no address is typed).
 */
export async function openDecisionsFromCustomize(
  o: OwnerClicks,
  name: string,
  words:
    | 'Ready on Decisions'
    | 'Ready for a reviewer on Decisions' = 'Ready on Decisions',
) {
  await o.followRequestLine(designTitle(name), words);
}

/**
 * Anyone signed in to the ERP reaches Decisions from the account menu:
 * Manage sign-in, then Review a decision (no address is typed).
 */
export async function openDecisionsFromAccount(page: Page) {
  await page.getByLabel('Account and diagnostics', { exact: true }).click();
  await page.getByRole('link', { name: 'Manage sign-in', exact: true }).click();
  await page
    .getByRole('link', { name: 'Review a decision', exact: true })
    .click();
  await page.getByRole('heading', { name: 'Review a decision' }).waitFor();
}

/**
 * On Decisions: Find pending decisions, and the one row that reads exactly
 * "customize · " and the design's title (the record type and what changes,
 * ruling 4), never a cut diff text. The design is already prepared when its
 * request line says so; a second approver who was told may look before the
 * worker is done, so the list is asked again (at most 90 s, a few times).
 */
export async function pendingRow(page: Page, name: string) {
  const title = designTitle(name);
  const rows = page.getByRole('button').filter({ hasText: /^customize · / });
  const pick = rows.filter({
    hasText: new RegExp(
      '^customize · ' + title.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&') + '$',
      'u',
    ),
  });
  for (const deadline = Date.now() + 90_000; ;) {
    await page.getByRole('button', { name: 'Find pending decisions' }).click();
    await page.waitForTimeout(1000);
    if ((await pick.count()) > 0) break;
    assert.ok(
      Date.now() < deadline,
      'no pending change named ' +
        title +
        ' within 90 s; the page shows ' +
        JSON.stringify(await page.getByRole('button').allInnerTexts()),
    );
    await page.waitForTimeout(8000);
  }
  assert.equal(
    await pick.count(),
    1,
    'expected one pending change named ' +
      title +
      '; the page shows ' +
      JSON.stringify(await rows.allInnerTexts()),
  );
  return pick;
}

/**
 * The approver, on Decisions, picks the design's row by its words, reviews
 * the exact terms and approves with the passkey. For the author who is the
 * only person who may approve, the button reads "Approve my own change" and
 * the review says so.
 */
export async function approveOnDecisions(
  page: Page,
  name: string,
  own: boolean,
) {
  const pick = await pendingRow(page, name);
  await pick.click();
  await page.getByRole('button', { name: 'Review terms' }).click();
  await page
    .locator('#terms')
    .getByText('Proposed changes', { exact: true })
    .waitFor();
  if (own) await page.locator('#terms [data-own-approval]').waitFor();
  else
    assert.equal(
      await page.locator('#terms [data-own-approval]').count(),
      0,
      'a second approver was offered an own approval',
    );
  await page
    .getByRole('button', {
      name: own ? 'Approve my own change' : 'Confirm with passkey',
      exact: true,
    })
    .click();
  await page.getByText(/Confirmed\. Decision reference /u).waitFor();
}

/**
 * The owner sees the design live. Back from Decisions on home (typed, as
 * home is), opened again until the record type's entry is in the sidebar
 * (the staff worker makes approved designs live within seconds). Customize
 * is not opened meanwhile: opened while the worker switches the release it
 * answered "Page not found" once (F4). Then Customize's request line says
 * Live, as it now does by itself.
 */
export async function waitUntilLive(
  o: OwnerClicks,
  name: string,
  entry: string,
) {
  for (const deadline = Date.now() + 90_000; ;) {
    await o.home();
    if (await o.hasSidebarEntry(entry)) break;
    assert.ok(Date.now() < deadline, entry + ' did not go live within 90 s');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  await openBuilder(o);
  const title = designTitle(name);
  // The verification after the switch may still be running: the line says
  // what it waits for and changes by itself (nothing is reloaded).
  for (const deadline = Date.now() + 60_000; ;) {
    const line = await o.requestLine(title);
    if (/^\S.*?: Live: /u.test(line ?? '')) break;
    assert.match(
      line ?? '',
      /Waiting for: the staff worker to make it live\./u,
      name + ': live in the sidebar; its request line says: ' + line,
    );
    assert.ok(
      Date.now() < deadline,
      name + ': not Live on Customize in 60 s: ' + line,
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
