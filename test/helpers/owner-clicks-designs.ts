import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import type pg from 'pg';
import { COMPILE_WAIT, type OwnerClicks } from './owner-clicks.js';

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
  /** Its request line's and Decisions row's words (designTitlePattern). */
  readonly title: string;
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
 * row on Decisions (review round, ruling 4; BATCH-250B review R7): every
 * record type it creates, then how many other changes it carries, e.g.
 * "Outgoing funds: new record type and 2 more changes".
 */
const escaped = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
export const designTitlePattern = (name: string) =>
  new RegExp(
    '^' +
      escaped(name) +
      '(?:(?:, | and )[^:]+)?: new record types?(?: and \\d+ more changes?)?$',
    'u',
  );

/**
 * BATCH-250B: how long the staff worker may take to prepare a sent design
 * for review (it compiles the candidate and stages its storage).
 * OWNER-JOURNEYS-5 waited 90 s, which one sale run on the lane's machine
 * (two journeys at once) exceeded; each run prints its measured times
 * (`PREPARED`), stated in the record.
 */
const PREPARE_WAIT = 180_000;

/** Save draft on the previewed design. */
async function save(o: OwnerClicks, name: string) {
  await o.press('Save draft', COMPILE_WAIT);
  const saved = await o.text();
  assert.match(saved, /Draft saved for review/u, name + ' not saved: ' + saved);
}

/**
 * Save draft, then Send for review, on the previewed design; then wait on
 * the design's request line, which changes by itself (review round, ruling
 * 6: nothing is reloaded, Decisions is not asked), until it says it is ready
 * on Decisions. What it waits for is said on the line. The line's title is
 * read as shown and must be exactly `title` (every record type the design
 * creates and the count of its other changes); it is returned, so Decisions
 * is searched by the same words.
 */
async function saveAndSend(o: OwnerClicks, name: string, title: string) {
  assert.match(title, designTitlePattern(name), 'a malformed expected title');
  await save(o, name);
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
  return untilReady(o, name, title);
}

/** Watches the request line on Customize until it is ready on Decisions. */
async function untilReady(o: OwnerClicks, name: string, title: string) {
  let line: string | undefined;
  const sentAt = Date.now();
  for (const deadline = sentAt + PREPARE_WAIT; ;) {
    line = await o.requestLine(title);
    if (!line) {
      const shown = (await o.requestTitles()).filter((one) =>
        designTitlePattern(name).test(one),
      );
      assert.deepEqual(
        shown.filter((one) => one !== title),
        [],
        name + ': its request line is titled otherwise than ' + title,
      );
    }
    assert.ok(
      line || Date.now() < deadline,
      name + ': Customize shows no request line ' + title + ' in time',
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
    assert.ok(
      Date.now() < deadline,
      name + ' not prepared in ' + String(PREPARE_WAIT / 1000) + ' s: ' + line,
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.match(
    line,
    /Waiting for: an approval on Decisions\./u,
    name + ': the ready line does not say what it waits for: ' + line,
  );
  // For the record (BATCH-250B): how long the staff worker took.
  console.log(
    'PREPARED ' +
      name +
      ' in ' +
      ((Date.now() - sentAt) / 1000).toFixed(1) +
      ' s',
  );
  return title;
}

export async function clickRecordDesign(
  o: OwnerClicks,
  design: ClickedRecordDesign,
  /** STAFF-PUBLISH-SET-1: saved only, maybe built on a saved design. */
  keep?: { readonly on?: string },
) {
  await openBuilder(o);
  if (keep?.on) {
    await o.press('Build on ' + keep.on);
    assert.match(await o.text(), /Building on your saved designs/u);
  }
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
  if (keep) {
    await save(o, design.name);
    return design.title;
  }
  return saveAndSend(o, design.name, design.title);
}

/**
 * STAFF-PUBLISH-SET-1: on Customize the owner ticks these saved designs,
 * reads them in order with the text the reviewer reads, and sends them as
 * one review; then waits on its one request line as for a single design.
 */
export async function clickTogether(
  o: OwnerClicks,
  designs: readonly { readonly name: string; readonly title: string }[],
) {
  await openBuilder(o);
  const panel = o.form('Review together');
  for (const { title } of designs) await o.tick(title, panel);
  await o.press('Review together', COMPILE_WAIT);
  const count = String(designs.length);
  assert.equal(await o.heading(), 'Review ' + count + ' designs together');
  assert.ok(
    (await o.text()).includes(
      'This review holds ' +
        count +
        ' designs. They go live together or not at all, in this order: ' +
        designs.map(({ title }) => title).join(' '),
    ),
    'the review page does not list the designs in order: ' + (await o.text()),
  );
  await o.press('Send these ' + count + ' designs as one review');
  assert.equal(await o.heading(), 'Sent for review');
  await o.press('Back to Customize');
  return untilReady(
    o,
    designs[0]!.name,
    designs.map(({ name }) => name).join(', ') +
      ': ' +
      count +
      ' designs in one review',
  );
}

/** A supplier bill against a priced receipt (the Builder's charge form). */
export async function clickBillDesign(
  o: OwnerClicks,
  design: {
    readonly name: string;
    readonly title: string;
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
  return saveAndSend(o, design.name, design.title);
}

/** A payment or receipt applied to a document type (settlement form). */
export async function clickSettlementDesign(
  o: OwnerClicks,
  design: {
    readonly button: 'Preview settlement' | 'Preview receipt';
    readonly nameLabel: string;
    readonly name: string;
    readonly title: string;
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
  return saveAndSend(o, design.name, design.title);
}

/**
 * The owner, on Customize, follows "Ready on Decisions" on the design's
 * request line (review round, ruling 5: a link to the configured Decisions
 * page; no address is typed).
 */
export async function openDecisionsFromCustomize(
  o: OwnerClicks,
  title: string,
  words:
    | 'Ready on Decisions'
    | 'Ready for a reviewer on Decisions' = 'Ready on Decisions',
) {
  await o.followRequestLine(title, words);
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
export async function pendingRow(page: Page, title: string) {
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

/** SOLE-OWNER-APPROVAL-1: the own-approval note, as the page shows it. */
export const OWN_APPROVAL_NOTE =
  'You are the only person who can approve changes, so you are approving your own change. Nobody else has checked it. To have a second person check changes, name a reviewer.';
export const OWN_APPROVAL_HELP =
  'Invite the person on Staff first, then name them a reviewer here on Decisions.';
/** What the request line says once the design is live. */
export const LIVE_OWN =
  'Live: made live by the staff worker. Approved by you, its author: you were the owner and the only person who could approve changes, so nobody else checked it.';
export const LIVE_REVIEWED =
  'Live: approved and made live by the staff worker.';

/**
 * The approver, on Decisions, picks the design's row by its words, reviews
 * the exact terms and approves with the passkey. For the author who is the
 * only person who may approve, the button reads "Approve my own change" and
 * the review says so in the sentences read here word for word (BATCH-250B,
 * review R3).
 */
export async function approveOnDecisions(
  page: Page,
  title: string,
  own: boolean,
  /** STAFF-PUBLISH-SET-1: the designs the review must list, in order. */
  designs: readonly string[] = [],
) {
  const pick = await pendingRow(page, title);
  await pick.click();
  await page.getByRole('button', { name: 'Review terms' }).click();
  await page
    .locator('#terms')
    .getByText('Proposed changes', { exact: true })
    .waitFor();
  assert.deepEqual(
    await page.locator('#terms [data-designs] li').allInnerTexts(),
    designs,
    'the review does not list the designs it is about',
  );
  if (own) {
    const note = page.locator('#terms [data-own-approval]');
    await note.waitFor();
    assert.equal(
      (await note.innerText()).replace(/\s+/gu, ' ').trim(),
      OWN_APPROVAL_NOTE,
      'the own-approval note does not say the owner approves alone',
    );
    assert.equal(
      (
        await page.locator('#terms [data-own-approval-help]').innerText()
      ).trim(),
      OWN_APPROVAL_HELP,
    );
  } else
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
 * The owner sees the design live, waiting where the product says to wait
 * (BATCH-250B, review R4): back from Decisions on home (typed, as home is),
 * then Customize the owner's way, where the design's request line changes by
 * itself (nothing is reloaded), through "Waiting for: the staff worker to
 * make it live", to the Live sentence, read word for word (review R3). Then the
 * record type's entry is in the sidebar.
 */
export async function waitUntilLive(
  o: OwnerClicks,
  title: string,
  entry: string,
  own = true,
) {
  await openBuilder(o);
  let line: string | undefined;
  for (const deadline = Date.now() + 120_000; ;) {
    line = await o.requestLine(title);
    if (/^\S.*?: Live: /u.test(line ?? '')) break;
    // Just after the approval the staff worker may not have applied it yet:
    // the line still reads ready on Decisions, and is watched (15 s).
    assert.match(
      line ?? '',
      /Waiting for: (?:the staff worker to make it live|an approval on Decisions)\./u,
      title + ': approved; its request line says: ' + line,
    );
    assert.ok(
      Date.now() < deadline,
      title + ': not Live on Customize in 120 s: ' + line,
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.equal(
    line,
    title + ': ' + (own ? LIVE_OWN : LIVE_REVIEWED),
    'the live request line does not say who approved it',
  );
  await o.home();
  assert.ok(
    await o.hasSidebarEntry(entry),
    entry + ' is live on Customize but not in the sidebar',
  );
}

/**
 * BATCH-250B (review R3): read only, the release approvals of this company
 * are `count` own approvals by the owner, the only person on Staff.
 */
export async function assertOwnApprovals(
  pool: pg.Pool,
  realm: { tenantId: string; environmentId: string },
  count: number,
) {
  const people = await pool.query<{ name: string }>(
    `SELECT display_name AS name FROM platform.staff_accounts
      WHERE tenant_id=$1 AND environment_id=$2`,
    [realm.tenantId, realm.environmentId],
  );
  assert.equal(people.rows.length, 1, 'the owner is not alone on Staff');
  const { rows } = await pool.query<{ name: string; own: string | null }>(
    `SELECT u.display_name AS name, a.staff_own_approval->>'reason' AS own
       FROM platform.release_approvals a
       JOIN platform.staff_accounts u
         ON (u.tenant_id,u.environment_id,u.principal_id)
          = (a.tenant_id,a.environment_id,a.approving_human_id::uuid)
      WHERE a.tenant_id=$1 AND a.environment_id=$2`,
    [realm.tenantId, realm.environmentId],
  );
  assert.deepEqual(
    rows,
    Array.from({ length: count }, () => ({
      name: people.rows[0]!.name,
      own: 'sole-owner',
    })),
    "the approvals are not the owner's own",
  );
}
