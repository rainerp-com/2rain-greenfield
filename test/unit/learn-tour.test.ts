/**
 * LEARN-1 S2: guided tours over the real screens. Claims and controls:
 * docs/execution/packets/LEARN-1-S2.md; expected reds:
 * test/evidence/LEARN-1-S2.expected-red.json.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  GUIDE_TOUR_CSP_HASH,
  GUIDE_TOUR_SCRIPT,
  guideTourCookie,
  guideTourDestination,
  guideTourHref,
  parseGuideTourCookie,
  parseGuideTourValue,
  safeReturnPath,
  withGuideTourBanner,
} from '../../apps/web/src/guide-tour.js';
import {
  renderGuideTourBanner,
  renderRoleGuidePage,
} from '../../apps/web/src/surface-runtime.js';
import { buildRoleGuide } from '../../packages/customization/src/learn-guide.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const lineage = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
);
const guide = buildRoleGuide({
  release: lineage.applications.at(-1)!,
  predecessor: lineage.applications.at(-2) ?? null,
  roleKey: 'admin',
})!;
const task = guide.document.tasks.find(
  (candidate) =>
    candidate.operationId === 'northstar.app:operation.legal_entity_create',
)!;

test('LEARN-1 S2: the tour place lives in one cookie, and only a well-formed one is read', () => {
  const state = { roleKey: 'admin', taskId: task.taskId, step: 2 };
  const set = guideTourCookie(state);
  assert.match(set, /HttpOnly; SameSite=Lax$/u);
  assert.deepEqual(
    parseGuideTourCookie(`other=1; ${set.split(';')[0]!}`),
    state,
  );
  assert.match(guideTourCookie(null), /Max-Age=0/u);
  for (const bad of [
    'admin|task:x|1|extra',
    'Admin|task:x|1',
    'admin|step:x|1',
    'admin|task:x|01',
    'admin|task:x|-1',
    'admin|task:x|',
  ])
    assert.equal(parseGuideTourValue(bad), null, bad);
  assert.equal(parseGuideTourCookie(undefined), null);
});

test('LEARN-1 S2: a tour only returns to a same-origin shell page', () => {
  assert.equal(safeReturnPath('/?surface=x'), '/?surface=x');
  for (const bad of [
    '//evil.example/?x',
    'https://evil.example/',
    '/\\evil',
    '/admin',
    null,
  ])
    assert.equal(safeReturnPath(bad), null, String(bad));
  assert.equal(
    guideTourDestination(task, 0, null),
    `/?surface=${encodeURIComponent(task.steps[0]!.anchor.surfaceId!)}`,
  );
  assert.equal(guideTourDestination(task, 1, '/?surface=y'), '/?surface=y');
  assert.equal(guideTourDestination(task, 1, null), '/');
});

test('LEARN-1 S2: the banner names the step and its real anchor, and moves without writing', () => {
  const here = '/?surface=northstar.app%3Asurface.legal_entity_list';
  const first = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: 0 },
    here,
  );
  assert.match(first, /data-guide-tour-anchor="nav"/u);
  assert.match(
    first,
    /data-guide-tour-target="northstar\.app:surface\.legal_entity_list"/u,
  );
  assert.match(first, /step 1 of \d+/u);
  assert.doesNotMatch(first, />Back</u);
  assert.match(first, /data-guide-tour-end/u);
  assert.doesNotMatch(first, /<form|<button|method=/u);
  const input = task.steps.findIndex((step) => step.kind === 'input');
  const typed = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: input },
    here,
  );
  assert.match(typed, /data-guide-tour-anchor="field"/u);
  assert.match(typed, />Back</u);
  const press = task.steps.findIndex((step) => step.kind === 'press');
  const pressed = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: press },
    here,
  );
  assert.match(
    pressed,
    /data-guide-tour-anchor="action" data-guide-tour-target="northstar\.app:operation\.legal_entity_create"/u,
  );
  const last = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: task.steps.length - 1 },
    here,
  );
  assert.match(last, />Finish</u);
  assert.ok(
    first.includes(
      guideTourHref(
        { roleKey: 'admin', taskId: task.taskId, step: 1 },
        here,
      ).replaceAll('&', '&amp;'),
    ),
  );
});

test('LEARN-1 S2: the highlight script only points: no click, focus, submit or write', () => {
  assert.equal(
    GUIDE_TOUR_CSP_HASH,
    `sha256-${createHash('sha256').update(GUIDE_TOUR_SCRIPT).digest('base64')}`,
  );
  assert.doesNotMatch(
    GUIDE_TOUR_SCRIPT,
    /\.click\(|\.submit\(|requestSubmit|\.focus\(|dispatchEvent|fetch\(|XMLHttpRequest|sendBeacon|\.value\s*=|location|cookie|innerHTML/u,
  );
  const page = withGuideTourBanner(
    {
      html: '<html><body class="x"><main>a</main></body></html>',
      statusCode: 200,
    },
    '<aside data-guide-tour></aside>',
  );
  assert.equal(
    page.html,
    `<html><body class="x"><aside data-guide-tour></aside><main>a</main><script>${GUIDE_TOUR_SCRIPT}</script></body></html>`,
  );
});

test('LEARN-1 S2: every task on the guide page has a "Show me" that starts its tour', () => {
  const html = renderRoleGuidePage({
    kind: 'guide',
    roles: [],
    guide,
    pendingRoleUpdate: false,
  }).html;
  assert.equal(
    (html.match(/data-guide-show-me/gu) ?? []).length,
    guide.document.tasks.length,
  );
});

/** The opening tag of the `<button` at `at`, `${…}` interpolations included. */
function openingTag(source: string, at: number): string {
  let depth = 0;
  for (let index = at; index < source.length; index += 1) {
    if (source.startsWith('${', index)) {
      depth += 1;
      index += 1;
    } else if (depth > 0 && source[index] === '{') depth += 1;
    else if (depth > 0 && source[index] === '}') depth -= 1;
    else if (depth === 0 && source[index] === '>')
      return source.slice(at, index + 1);
  }
  return source.slice(at);
}

/**
 * Review item 5: the whole inventory of `<button>`s in the shell renderers.
 * `anchored` counts those carrying `data-action-id`; every other button is
 * listed by its opening tag (whitespace collapsed, first 72 code units). The
 * record names which of them are data-changing commands owed an anchor. A
 * new button, a lost anchor or a new anchor changes this map and fails.
 */
const BUTTON_INVENTORY: Record<string, Record<string, number>> = {
  'apps/web/src/component-registry.ts': {
    '<button class="secondary-action bulk-ready" type="reset">': 2,
    // BILL-CONTROL-1: keeps the list to the ticked rows; it changes nothing.
    '<button class="secondary-action bulk-ready" type="submit" formmethod="ge': 1,
    '<button type="submit" form="${escapeHtml(taskLookupFormId(context.surfac': 1,
    // SCREENS-UPGRADE-1: Save, on a list row edited in place.
    '<button type="submit" class="primary-action" aria-label="${escapeHtml(`S': 1,
    // NEW-BESIDE-1: "Use this one", for a record that is there already; and,
    // hidden, what Enter presses: Save, not the "+ New" that stands before it.
    '<button type="submit" class="secondary-action" name="${BESIDE_USE}" valu': 1,
    '<button type="submit" class="sr-only" tabindex="-1" aria-hidden="true">': 2,
    anchored: 3,
    // Includes separate refund preview, draft and review controls, and the
    // same three for a staff role (ROLE-PUBLISH-SIGNED-1), three for the
    // booked record and price rule forms (RENTAL-FORMS-1), and the preview of
    // bookings that move stock (UNIT-STOCK-2).
    // BUILDER-EXISTING-1: + Preview additions, on Add to a record type.
    // AI-NEW-RECORD-1: "Fill in the form" on the Builder; it saves nothing.
    // STARTER-INSTALL-1 adds one: Preview step on the starter app's panel.
    // AGEING-STATEMENTS-1 adds Show, on the open accounts page.
    // OWNER-PURCHASE-2 adds one: Preview credit note.
    // APPROVAL-FORM-1, -2: + preview, draft and review of a move's approval.
    // SHARED-NAMES-1: Search on the names page of a shared record type.
    // SERVICE-DUE-1: one of these is the Due page's Show.
    // RETURN-CREDIT-1: on a return's page, the button of the record its goods
    // came back from; it opens that record's own Task.
    // SUPPLIER-CREDIT-1: + Preview goods back, on Add to a record type.
    // MAKE-STOCK-1: + Preview finished goods, on Add to a record type.
    // SEND-MAIL-1 adds five: Send by email, Change it and Read and approve
    // here; Review the email and Yes, send it below. No declared Task has them.
    // SALES-TAX-T8: Show, on the tax report. SALES-TAX-T5: Find, above the proofs.
    // CREDIT-LIMIT-2: + Preview change, on the form of the rule.
    // DROP-SHIP-1: + Preview, on the form that lets a supplier deliver.
    // MONEY-ASKS-1: + Review bill it again, on a voided invoice's page.
    // ONE-SHOP-ROLE-1: Show, on the result of one's own shop.
    // SMART-LIST-1 takes two away: Show, on the pages Late and Due, which are
    // ordinary lists now. TICK-ACT-1 takes one: Send, on the page Reminders.
    // SCREENS-UPGRADE-1: + Show, on a list's Display menu.
    '<button type="submit">': 44,
    // SALES-TAX-T2: the steps of the "Sales tax" page; no step of a declared
    // Task, so no tour names them.
    '<button class="primary-action" type="submit" name="taxStep" value="revie': 1,
    '<button class="primary-action" type="submit" name="taxStep" value="confi': 1,
    '<button class="secondary-action" type="submit" name="taxStep" value="mor': 1,
    // SALES-TAX-T5: Find a customer, on the form of a proof.
    '<button class="secondary-action" type="submit" name="taxStep" value="fin': 1,
    '<button class="primary-action" type="submit">': 2,
    // SIGNIN-CARE-1: Review the reversal, on a posted journal; it opens the
    // review and saves nothing.
    '<button class="secondary-action" type="submit">': 2,
    // STAFF-APPROVAL-MERGE-1: "Withdraw" a pending review request; a
    // data-changing command owed an anchor (listed by BATCH-248).
    // MERGE-RECORDS-1: + Search for the record that stays, and the one Merge.
    // SCAN-1: + Look, in a part of a record page that shows not all its rows.
    '<button type="submit" class="secondary-action">': 2,
    // BUTTON-ACTS-1: Give numbers and Move the line left with their pages.
    '<button type="button" data-documents-more hidden>': 1,
    // FILE-OFF-1: a file of the record, and the question for the reason
    // (its yes is one of the plain submits below).
    '<button type="button" class="files-tile__action" data-file-put-back>': 1,
    '<button type="button" class="files-tile__action" data-file-take-off>': 1,
    '<button type="button" class="secondary-action" data-files-off-keep>': 1,
    '<button type="button">': 1,
    '<button>': 5,
    '<button type="submit" form="${form}">': 1,
  },
  // BUTTON-ACTS-1: the one form and review of every engine's act. Anchored is
  // the company's own button; the yes, the same yes again, Go on, Review, Edit, Look again, Search
  // and More lines are steps of the page it opens.
  'apps/web/src/step-button.ts': {
    anchored: 1,
    '<button class="primary-action" name="stepStage" value="review">': 1,
    // Review, yes, and to go on with an act done in parts.
    '<button class="primary-action">': 3,
    // TIME-RULES-1: another act that has to come first, offered filled in.
    // BUTTON-ACTS-2: one more way back.
    '<button class="secondary-action">': 5,
    // EXCEL-OUT-1: the yes of an act that answers with a file, as Excel.
    '<button class="secondary-action" name="fileFormat" value="xlsx">': 1,
    // AI-BASE-1: “Update the choices below”, beside an ask others depend on.
    '<button class="secondary-action" name="stepStage" value="edit" formnoval': 3,
  },
  'apps/web/src/surface-composition.ts': {
    // DEFERRED-REVENUE-1: the review door of a reviewed Task.
    anchored: 3,
    '<button type="button" data-task-open>': 1,
    '<button type="button" class="secondary-action" data-task-close hidden ar': 1,
    '<button name="taskStage" value="requestApproval">': 1,
    // TASKS-SURVIVE-1: the refused-journal review keeps Edit and Confirm;
    // an unfinished Task's Finish on its record page.
    // UNIT-EXCHANGE-1 adds one: Edit inputs beside a refused exchange, which
    // saves nothing. HIRE-CORRECT-1 adds two: the same beside refused dates
    // and beside a refused correction. COUNT-BOOKS-1 adds one: beside a review
    // that asks what found stock cost. EXCHANGE-ASKS-1 adds one.
    // RENT-STOPS-1 adds one: beside a moment that cannot be put right so.
    '<button class="secondary-action" name="taskStage" value="edit">': 10,
    '<button name="taskStage" value="confirm">': 3,
    '<button name="taskStage" value="finish">': 1,
    // TASKS-SURVIVE-3 (M3): Dismiss on the record page's unfinished-task box
    // and its confirmation (BATCH-249B pins them; neither is anchored).
    '<button class="secondary-action" name="taskStage" value="dismiss">': 1,
    '<button name="taskStage" value="dismissConfirm">': 1,
    // COUNT-BOOKS-1: + Retry, where a later step was refused.
    '<button name="taskStage" value="retry">': 3,
    // COUNT-ORDER-2: a way out that a refused review offers.
    '<button name="taskStage" value="way">': 1,
    // FILL-FROM-FILE-2: fill, undo and the mark on a filled field; none saves.
    '<button type="button" class="secondary-action" data-fill-pick>': 1,
    // CARD-1: the same with the camera of a phone.
    '<button type="button" class="secondary-action" data-fill-photo hidden>': 1,
    '<button type="button" class="secondary-action" data-fill-again>': 1,
    '<button type="button" class="link-action" data-fill-undo hidden>': 1,
    '<button type="button" class="form-fill__mark" data-fill-mark>': 1,
    '<button type="submit" class="secondary-action" name="taskStage" value="f': 1,
    '<button type="submit" class="sr-only" name="taskStage" value="${stage}" ': 1,
    '<button name="decision" value="APPROVED">': 1,
    '<button name="decision" value="DECLINED">': 1,
    '<button name="taskStage" value="${stage}">': 1,
    // LOT-SERIAL-2: and Find on "Where did this number go".
    // SHOP-STOCK-1 adds six: Show for a company, the days, a pick list's day
    // and its ticked records, Save the date, and the yes to an expired lot.
    // PICK-LIST-1: Show for the days and place of the list.
    // CLOCKS-1 adds two: Clock in on work a person names, and End the day with
    // the clock on a job, once it was asked.
    // BOOKS-REPORT-1: the buttons of the pick list and of the list of lots left
    // with those pages.
    '<button type="submit">': 6,
    // SHOP-STOCK-1: the owner adds the pick list, takes it off, and turns the
    // dates of one item on or off.
    // PICK-LIST-1: the owner puts a kind of record on the list, or off it.
    '<button type="submit" class="primary-action">': 1,
    '<button type="submit" class="secondary-action">': 2,
    // TIME-RULES-1: ends a running break in the top bar where the company took
    // breaks off meanwhile.
    '<button type="submit" name="breakOnly" value="yes">': 1,
  },
  'apps/web/src/surface-runtime.ts': {
    // SCREENS-UPGRADE-1: light or dark, in the page's menu; kept in the
    // browser, so no step of a declared Task.
    '<button type="button" value="">': 1,
    '<button type="button" value="light">': 1,
    '<button type="button" value="dark">': 1,
    '<button>': 2,
    '<button name="everywhere" value="true">': 1,
    // SCAN-1: a choice when a scan names several; the script copies it.
    '<button type="button" class="secondary-action" data-scan-choice>': 1,
    // BUILDER-UNAPPLY-FORM-1: one Release per verified applied row.
    // RENTAL-FORMS-1: one price review per price rule of the record.
    // BILL-AT-CAP-1: the press of Ready to bill and, on a held record, Bill
    // this again; neither is a step of a declared Task, so no tour names it.
    '<button type="submit" class="secondary-action" name="${PICK}${row.record': 1,
    // BOOKS-MONTH-1: + Show, for another period of the cash flow.
    // BILLED-STANDS-1: + Go on, with the reason why the rest is never billed.
    '<button type="submit">': 5,
    // BOOKS-MONTH-1: a journal set up to repeat, its drafts, its change and its
    // end. No step of a declared Task.
    '<button type="submit" name="${BOOKS_STEP}" value="${form.step}">': 1,
    '<button type="submit" name="${BOOKS_STEP}" value="byRun">': 1,
    '<button type="submit" name="${BOOKS_STEP}" value="change">': 1,
    '<button type="submit" name="${BOOKS_STEP}" value="make">': 1,
    '<button type="submit" name="${BOOKS_STEP}" value="stop">': 1,
    // DELIVER-UNIT-1: "Use this time" on the review of an action; it only
    // reads the review again.
    '<button class="secondary-action" type="submit" name="${WHEN_USE}" value=': 1,
    '<button name="cardRecover" value="\' + escapeHtml(r.inbox) + \'">': 1,
    '<button name="cardQueue" value="next-\' + String(offset + 64) + \'">': 1,
    anchored: 1,
    '<button type="submit" name="\' + name + \'" value="\' + escapeHtml(value) +': 1,
    // Review the selected balance and amount before the separate confirmation.
    // CREDIT-PART-1: + Review held money, one per held amount.
    '<button type="submit" class="primary-action">': 2,
    // Choose a credit for review, then confirm on a separate page.
    // TASKS-SURVIVE-1: Review again on an expired review.
    // OWNER-REPAIR-1: + Ask for approval, on a move that needs one.
    // MONEY-TO-BANK-1: + Review, after picking the cash account.
    // PREPAID-SPREAD-1: + Review the rest, after picking a cost to end early.
    // MONEY-ASKS-1: + Bill it again, on that review.
    // RECORD-FOLLOWS-1: + Confirm, on a save that changes records that follow.
    // LOST-UNIT-1B adds one: the review of an action that asks for fields,
    // which is no step of a declared Task.
    '<button class="primary-action" type="submit">': 9,
    '<button name="taskStage" value="retry">': 1,
    '<button name="templateAction" value="${value}">': 1,
    '<button name="${escapeHtml(name)}" value="${escapeHtml(value)}">': 1,
    '<button formnovalidate name="more\' + i + \'" value="\' + escapeHtml(page.c': 1,
    '<button name="showDay" value="yes" formnovalidate>': 1,
    '<button name="review" value="yes">': 1,
  },
  'apps/web/src/document-editor.ts': {
    '<button form="draft-editor-form" class="link-action draft-line__remove" ': 1,
    // NUMBERS-MANY-1: take the listed numbers of a line off again.
    // SCAN-1: + Undo, of the last scan. No step of a declared Task.
    '<button form="draft-editor-form" class="link-action" name="draftAction" ': 2,
    '<button form="draft-editor-form" name="draftAction" value="${buffer.pend': 1,
    // PARTNER-CODES-1: + Remember a code. No step of a declared Task.
    '<button form="draft-editor-form" class="secondary-action" name="draftAct': 6,
    '<button form="draft-editor-form" name="draftAction" value="saveThen">': 1,
    '<button form="draft-editor-form" name="draftAction" value="save">': 1,
    '<button class="sr-only" name="draftAction" value="refresh" tabindex="-1"': 1,
  },
  'apps/web/src/editor-controls.ts': {
    '<button class="link-action reference-clear" ${action(\'clear\')} data-refe': 1,
    '<button class="secondary-action" ${action(\'search\')} data-reference-subm': 1,
    '<button class="reference-option" role="option" id="${h(id)}-option-${pos': 1,
    '<button class="link-action reference-more" role="option" id="${h(id)}-op': 1,
    '<button class="reference-create" role="option" id="${h(id)}-option-creat': 1,
    '<button type="submit" name="draftCreate" value="submit">': 1,
    '<button type="button" class="link-action" data-task-close hidden aria-la': 1,
    '<button type="button" class="secondary-action" data-task-open>': 1,
    '<button type="submit" name="draftCreate" value="cancel" formnovalidate c': 1,
  },
  'apps/web/src/board.ts': {
    '<button id="move-${h(r.recordId)}"${r.recordId === focusRecordId ? \' aut': 1,
    '<button>': 2,
  },
  'apps/web/src/files-fields.ts': {
    '<button type="button" class="files-tile__button" disabled aria-described': 1,
    '<button type="button" class="files-tile__button" data-files-add hidden a': 1,
  },
  'apps/web/src/calendar.ts': {
    '<button>': 2,
  },
  'apps/web/src/surface-launcher.ts': {
    '<button type="submit" form="${h(launcherScanFormId(surface))}">': 1,
  },
  // TICK-ACT-1: the buttons over ticked rows, reading what will happen and the
  // yes. They are a company's own, so no tour names them.
  'apps/web/src/tick-actions.ts': {
    '<button class="primary-action bulk-ready" type="submit" name="${TICK_BUT': 1,
    '<button class="primary-action" type="submit" name="${STEP}" value="look"': 1,
    '<button class="primary-action" type="submit" name="${STEP}" value="press': 2,
    '<button class="secondary-action" type="submit" name="${STEP}" value="ope': 1,
    '<button class="secondary-action" type="submit" name="${STEP}" value="pre': 1,
    '<button class="primary-action" type="submit" name="${STEP}" value="revie': 1,
  },
  'apps/web/src/map-view.ts': {
    '<button type="submit">': 1,
  },
};

test('LEARN-1 S2 conformance: every button in the shell renderers is anchored or listed (amendment 5, review item 5)', () => {
  const found: Record<string, Record<string, number>> = {};
  for (const path of Object.keys(BUTTON_INVENTORY)) {
    const source = readFileSync(resolve(path), 'utf8');
    const counts: Record<string, number> = {};
    for (
      let at = source.indexOf('<button');
      at >= 0;
      at = source.indexOf('<button', at + 1)
    ) {
      const tag = openingTag(source, at).replace(/\s+/gu, ' ');
      const key = /data-action-id=/u.test(tag) ? 'anchored' : tag.slice(0, 72);
      counts[key] = (counts[key] ?? 0) + 1;
    }
    found[path] = counts;
  }
  assert.deepEqual(found, BUTTON_INVENTORY);
  const anchored = Object.values(found).reduce(
    (sum, counts) => sum + (counts.anchored ?? 0),
    0,
  );
  // DEFERRED-REVENUE-1 adds the seventh: the review door of a reviewed Task.
  // BUTTON-ACTS-1 adds the eighth: the button a company places on an act.
  assert.equal(
    anchored,
    8,
    'the eight anchored renderer sites the records name',
  );
  const registry = readFileSync(
    resolve('apps/web/src/component-registry.ts'),
    'utf8',
  );
  const design = registry.slice(
    registry.indexOf('function bookedRecordForm('),
    registry.indexOf('function starterStepForm('),
  );
  assert.deepEqual(
    [
      ...[...design.matchAll(/<button type="submit">([^<$]+)<\/button>/gu)].map(
        (match) => match[1],
      ),
      ...[...design.matchAll(/^\s+'(Save draft|Send for review)',$/gmu)].map(
        (match) => match[1],
      ),
    ],
    [
      'Preview booking record',
      'Preview price rule',
      'Preview additions',
      // MAKE-STOCK-1: what a record makes goes into stock.
      'Preview finished goods',
      'Preview delivery by the supplier',
      // SUPPLIER-CREDIT-1: goods of an arrival can go back to the supplier.
      'Preview goods back',
      'Save draft',
      'Send for review',
    ],
    'the Builder must list each distinct booking and price rule decision',
  );
  const starter = registry.slice(
    registry.indexOf('function starterStepForm('),
    registry.indexOf('function refundForm('),
  );
  assert.deepEqual(
    [...starter.matchAll(/<button type="submit">([^<]+)<\/button>/gu)].map(
      (match) => match[1],
    ),
    ['Preview step'],
    'the starter app adds one button; saving and sending stay the Builder’s',
  );
  const refund = registry.slice(
    registry.indexOf('function refundForm('),
    registry.indexOf('function roleForm('),
  );
  assert.deepEqual(
    [...refund.matchAll(/<button type="submit">([^<]+)<\/button>/gu)].map(
      (match) => match[1],
    ),
    ['Preview refund', 'Save draft', 'Send for review'],
    'the Builder must list three distinct refund decisions',
  );
  const role = registry.slice(
    registry.indexOf('function roleForm('),
    registry.indexOf('function renderFieldPreview('),
  );
  assert.deepEqual(
    [...role.matchAll(/<button type="submit">([^<]+)<\/button>/gu)].map(
      (match) => match[1],
    ),
    ['Preview role', 'Save draft', 'Send for review'],
    'the Builder must list three distinct staff role decisions',
  );
  // APPROVAL-FORM-2: preview, save and review are separate decisions.
  const approval = registry.slice(
    registry.indexOf('export function approvalForm('),
    registry.indexOf('const designOptions = ('),
  );
  assert.deepEqual(
    [...approval.matchAll(/<button type="submit">([^<]+)<\/button>/gu)].map(
      (match) => match[1],
    ),
    ['Preview approval', 'Save draft', 'Send for review'],
    'the Builder must list three distinct approval decisions',
  );
  assert.match(
    registry,
    /data-record-form-save\$\{operationId \? ` data-action-id=/u,
  );
  const runtime = readFileSync(
    resolve('apps/web/src/surface-runtime.ts'),
    'utf8',
  );
  assert.match(
    runtime,
    /<a href="\/\?\$\{parameters\.toString\(\)\}"\$\{current \? ' aria-current="page"' : ''\} data-nav-id=/u,
  );
  assert.match(runtime, /class="surface-grid"[^`]*data-surface-id=/u);
});

test('LEARN-1 S2 item 6: a non-create tour opens the list, then follows the person to the record and its button', () => {
  const archive = guide.document.tasks.find(
    (candidate) =>
      candidate.operationId === 'northstar.app:operation.legal_entity_archive',
  )!;
  const list = '/?surface=northstar.app%3Asurface.legal_entity_list';
  const record = `/?surface=northstar.app%3Asurface.legal_entity_detail&record=r1`;
  assert.deepEqual(
    archive.steps.map((step) => step.kind),
    ['open', 'open', 'press', 'approve', 'result'],
  );
  assert.equal(guideTourDestination(archive, 0, null), list);
  // The record step never invents a record: the person stays where they are.
  assert.equal(guideTourDestination(archive, 1, list), list);
  assert.equal(guideTourDestination(archive, 2, record), record);
  const state = { roleKey: 'admin', taskId: archive.taskId, step: 1 };
  const opening = renderGuideTourBanner(archive, state, list);
  assert.match(
    opening,
    /data-guide-tour-anchor="surface" data-guide-tour-target="northstar\.app:surface\.legal_entity_detail"/u,
  );
  assert.match(opening, /Open one from the list, and the tour follows you\./u);
  const pressing = renderGuideTourBanner(
    archive,
    { ...state, step: 2 },
    record,
  );
  assert.match(
    pressing,
    /data-guide-tour-anchor="action" data-guide-tour-target="northstar\.app:operation\.legal_entity_archive"/u,
  );
});

test('LEARN-1 S2 item 6: the tasks a tour cannot take to their button are those a composition action runs', () => {
  const definition = JSON.parse(
    new TextDecoder().decode(
      lineage.applications.at(-1)!.normalizedDefinitionBytes,
    ),
  ) as {
    surfaces: {
      composition?: {
        actions?: { steps?: { operation?: { targetId: string } }[] }[];
      };
    }[];
  };
  const viaAction = new Set(
    definition.surfaces.flatMap((surface) =>
      (surface.composition?.actions ?? []).flatMap((action) =>
        (action.steps ?? []).flatMap((step) =>
          step.operation ? [step.operation.targetId] : [],
        ),
      ),
    ),
  );
  // Their button carries the composition action's id, not the operation's,
  // and sits on the composition's screen; the record names them as owed.
  const unreached = guide.document.tasks.filter((candidate) =>
    viaAction.has(candidate.operationId),
  );
  for (const name of [
    'bookkeeping_books_close',
    'bookkeeping_books_reopen',
    'bookkeeping_intercompany_designate',
  ]) {
    assert.ok(
      unreached.some(
        (candidate) =>
          candidate.operationId === `northstar.app:operation.${name}`,
      ),
      name,
    );
  }
  // OWNER-SEAT-1 (owner ruling 1): the Admin role's "all" no longer includes
  // the explicit-only "Set up stock accounting" task, so its guide has one
  // composition-run task fewer (55, 177 before the ruling).
  // Batch 245: DEFERRED-REVENUE-1's Recognize revenue and Reverse last
  // recognition (2) and BANK-RECONCILIATION-1's eight bank Tasks (8), all
  // composition-run on the company page (57, 179 before).
  // ENGINE-GRANTS-EXPLICIT-1: intercompany post/reverse and the eight bank
  // Tasks are explicit-only too, so Admin's guide has none of them (ten
  // composition-run tasks fewer: 67, 189 before).
  for (const name of [
    'bookkeeping_intercompany_post',
    'bookkeeping_intercompany_reverse',
    'bookkeeping_bank_deposit',
    'bookkeeping_bank_deposit_void',
    'bookkeeping_bank_statement',
    'bookkeeping_bank_match',
    'bookkeeping_bank_line_post',
    'bookkeeping_bank_complete',
    'bookkeeping_bank_reopen',
    'bookkeeping_bank_discard',
  ])
    assert.ok(
      !guide.document.tasks.some(
        (candidate) =>
          candidate.operationId === `northstar.app:operation.${name}`,
      ),
      "Admin's guide offers " + name,
    );
  // BUILT-IN-OUT-1: the tasks of the built-in orders, slips, invoices and
  // bills went with them (57, 179 before).
  assert.deepEqual([unreached.length, guide.document.tasks.length], [29, 93]);
});
