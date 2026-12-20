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

/** Save draft, then Send for review, on the previewed design. */
async function saveAndSend(o: OwnerClicks, what: string) {
  await o.press('Save draft');
  const saved = await o.text();
  assert.match(saved, /Draft saved for review/u, what + ' not saved: ' + saved);
  await o.press('Send for review');
  const sent = await o.text();
  assert.match(sent, /Sent for review/u, what + ' not sent: ' + sent);
  // The change's line on Customize says when the staff worker has prepared
  // it for review; the owner opens the page again until it does (Decisions
  // is not asked meanwhile: its requests share a small allowance).
  for (const deadline = Date.now() + 90_000; ;) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await o.reload();
    const shown = await o.text();
    const line =
      /Your review requests (.*?)(?:Changes approved by their own author|$)/u.exec(
        shown,
      )?.[1];
    assert.ok(line, what + ': Customize shows no review requests: ' + shown);
    // The newest request is the first line.
    const newest = line.split(/(?=Linked change: )/u)[0] ?? '';
    if (/Ready (?:on|for a reviewer on) Decisions/u.test(newest)) return;
    assert.doesNotMatch(newest, /Refused: /u, what + ' was refused: ' + newest);
    assert.ok(Date.now() < deadline, what + ' not prepared in 90 s: ' + newest);
  }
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
 * The approver opens Decisions (the identity service's page, by its
 * address), finds the pending decisions, picks the change by the words its
 * row shows, reviews the exact terms and approves with the passkey. For the
 * author who is the only person who may approve, the button reads "Approve
 * my own change" and the review says so.
 */
/**
 * Decisions (the identity service's page, by its address): Find pending
 * decisions, again until the change's row appears, and the one row that
 * names `row`. A pending change's row reads "customize · " and what it
 * changes, which names the record type (for example: Entries of "Source
 * requests" ...). The staff worker prepares a sent change within seconds.
 */
export async function pendingRow(
  page: Page,
  identityOrigin: string,
  row: string,
) {
  await page.goto(identityOrigin + '/decisions');
  const rows = page.getByRole('button').filter({ hasText: /^customize · / });
  const pick = rows.filter({ hasText: row });
  for (const deadline = Date.now() + 90_000; ;) {
    await page.getByRole('button', { name: 'Find pending decisions' }).click();
    await page.waitForTimeout(1000);
    if ((await pick.count()) > 0) break;
    assert.ok(
      Date.now() < deadline,
      'no pending change naming ' +
        row +
        ' within 90 s; the page shows ' +
        JSON.stringify(await page.getByRole('button').allInnerTexts()),
    );
    await page.waitForTimeout(2000);
  }
  assert.equal(
    await pick.count(),
    1,
    'expected one pending change naming ' +
      row +
      '; the page shows ' +
      JSON.stringify(await rows.allInnerTexts()),
  );
  return pick;
}

export async function approveOnDecisions(
  page: Page,
  identityOrigin: string,
  row: string,
  own: boolean,
) {
  const pick = await pendingRow(page, identityOrigin, row);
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
 * The owner sees the design live: the record type's entry appears in the
 * sidebar of the signed-in home page, which the owner opens again until it
 * does (the staff worker makes approved designs live within seconds).
 */
export async function waitUntilLive(o: OwnerClicks, entry: string) {
  for (const deadline = Date.now() + 90_000; ;) {
    await o.home();
    if (await o.hasSidebarEntry(entry)) return;
    assert.ok(Date.now() < deadline, entry + ' did not go live within 90 s');
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
