"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIVE_REVIEWED = exports.LIVE_OWN = exports.OWN_APPROVAL_HELP = exports.OWN_APPROVAL_NOTE = exports.designTitlePattern = void 0;
exports.openBuilder = openBuilder;
exports.saveAndSend = saveAndSend;
exports.clickRecordDesign = clickRecordDesign;
exports.clickRoleDesign = clickRoleDesign;
exports.clickApprovalDesign = clickApprovalDesign;
exports.clickAdditions = clickAdditions;
exports.clickBillDesign = clickBillDesign;
exports.clickBookingDesign = clickBookingDesign;
exports.clickSettlementDesign = clickSettlementDesign;
exports.openDecisionsFromCustomize = openDecisionsFromCustomize;
exports.openDecisionsFromAccount = openDecisionsFromAccount;
exports.pendingRow = pendingRow;
exports.approveOnDecisions = approveOnDecisions;
exports.waitUntilLive = waitUntilLive;
exports.assertOwnApprovals = assertOwnApprovals;
exports.clickFormDesign = clickFormDesign;
const index_js_1 = require("../../packages/customization/src/index.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_js_1 = require("./owner-clicks.js");
/** The owner's way to the Builder: a record's page, More, Customize. */
async function openBuilder(o) {
    await o.home();
    await o.sidebar('Locations');
    await o.open('NORTH');
    await o.press('Customize');
    strict_1.default.equal(await o.heading(), 'Customize');
}
/**
 * The words that name a design on its request line on Customize and on its
 * row on Decisions (review round, ruling 4; BATCH-250B review R7): every
 * record type it creates, then how many other changes it carries, e.g.
 * "Outgoing funds: new record type and 2 more changes".
 */
const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const designTitlePattern = (name) => new RegExp('^' +
    escaped(name) +
    '(?:(?:, | and )[^:]+)?: new (?:record types?|price rule)(?: and \\d+ more changes?)?$', 'u');
exports.designTitlePattern = designTitlePattern;
/**
 * BATCH-250B: how long the staff worker may take to prepare a sent design
 * for review (it compiles the candidate and stages its storage).
 * OWNER-JOURNEYS-5 waited 90 s, which one sale run on the lane's machine
 * (two journeys at once) exceeded; each run prints its measured times
 * (`PREPARED`), stated in the record.
 */
const PREPARE_WAIT = 180_000;
/**
 * Save draft, then Send for review, on the previewed design; then wait on
 * the design's request line, which changes by itself (review round, ruling
 * 6: nothing is reloaded, Decisions is not asked), until it says it is ready
 * on Decisions. What it waits for is said on the line. The line's title is
 * read as shown and must be exactly `title` (every record type the design
 * creates and the count of its other changes); it is returned, so Decisions
 * is searched by the same words.
 */
async function saveAndSend(o, name, title, pattern = (0, exports.designTitlePattern)(name)) {
    strict_1.default.match(title, pattern, 'a malformed expected title');
    // SHARED-NAMES-1: a second version of a design has the first one's title;
    // the line of the first is not the line this change is waited for on.
    const earlier = await o.requestLine(title);
    await o.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
    const saved = await o.text();
    strict_1.default.match(saved, /Draft saved for review/u, name + ' not saved: ' + saved);
    await o.press('Send for review');
    const sent = await o.text();
    strict_1.default.match(sent, /Sent for review/u, name + ' not sent: ' + sent);
    // The page was read before the change was sent: its list says the change
    // appears in a moment and fills itself in.
    strict_1.default.match(sent, /The change you just sent appears here in a moment; this list changes by itself\./u, name + ': the sent page does not say the list fills itself in: ' + sent);
    let line;
    const sentAt = Date.now();
    for (const deadline = sentAt + PREPARE_WAIT;;) {
        line = await o.requestLine(title);
        if (line === earlier)
            line = undefined;
        if (!line) {
            const shown = (await o.requestTitles()).filter((one) => pattern.test(one));
            strict_1.default.deepEqual(shown.filter((one) => one !== title), [], name + ': its request line is titled otherwise than ' + title);
        }
        strict_1.default.ok(line || Date.now() < deadline, name + ': Customize shows no request line ' + title + ' in time');
        if (!line) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            continue;
        }
        if (/^\S.*?: Ready (?:on|for a reviewer on) Decisions/u.test(line))
            break;
        strict_1.default.doesNotMatch(line, /Refused: /u, name + ' was refused: ' + line);
        strict_1.default.match(line, /Waiting for: the staff worker to (?:finish )?prepar/u, name + ': the line does not say what it waits for: ' + line);
        strict_1.default.ok(Date.now() < deadline, name + ' not prepared in ' + String(PREPARE_WAIT / 1000) + ' s: ' + line);
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    strict_1.default.match(line, /Waiting for: an approval on Decisions\./u, name + ': the ready line does not say what it waits for: ' + line);
    // For the record (BATCH-250B): how long the staff worker took.
    console.log('PREPARED ' +
        name +
        ' in ' +
        ((Date.now() - sentAt) / 1000).toFixed(1) +
        ' s');
    return title;
}
async function clickRecordDesign(o, design) {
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
    for (const box of design.boxes ?? [])
        await o.tick(box, form());
    await o.press('Preview record');
    if (design.stock) {
        // The stock choices are offered once the record's links are previewed.
        await o.fill('Stock action', design.stock, form());
        // "Preview again after changing this choice": the slip limit and the
        // invoice are offered for the chosen stock action.
        if (design.limit || design.invoice || design.stockBoxes)
            await o.press('Preview record');
        if (design.limit)
            await o.fill('Limit per slip (optional field name)', design.limit, form());
        if (design.invoice) {
            await o.reveal('Customer invoice (optional)', form());
            await o.fill('Invoice record name', design.invoice.name, form());
            await o.fill('Invoice amount per line', design.invoice.amount, form());
            if (design.invoice.price)
                await o.fill('Price per unit (bills what was taken)', design.invoice.price, form());
            await o.fill('Invoice number prefix', design.invoice.prefix, form());
            for (const stage of design.invoice.stages ?? [])
                await o.tick(stage, form());
            const { payment } = design.invoice;
            if (payment) {
                await o.fill('Payment record name', payment.name, form());
                await o.fill('Payment number prefix', payment.prefix, form());
                await o.fill('Payment application record name', payment.application, form());
            }
        }
        for (const box of design.stockBoxes ?? [])
            await o.tick(box, form());
        await o.press('Preview record');
    }
    return saveAndSend(o, design.name, design.title);
}
/**
 * OWNER-REPAIR-1: a staff role (the Builder's "Staff role"): its name and
 * exactly the permissions ticked by the words on the page. The preview must
 * list those permissions and no other.
 */
async function clickRoleDesign(o, role) {
    await openBuilder(o);
    const form = () => o.form('Preview role');
    await o.reveal('Staff role');
    await o.fill('Role name', role.name, form());
    for (const permission of role.permissions)
        await o.tick(permission, form());
    if (role.names)
        await o.tick(index_js_1.SHARED_NAMES_LABEL, form());
    for (const tick of role.ticks ?? [])
        await o.tick(index_js_1.ROLE_CHOICE_LABELS[tick], form());
    await o.press('Preview role');
    const shown = await o.text();
    strict_1.default.match(shown, role.changes ?? /Nobody holds it until an owner assigns it\./u, 'the role preview does not say who holds it: ' + shown);
    if (role.names)
        strict_1.default.match(shown, role.names, 'the names it opens');
    for (const sentence of role.says ?? [])
        strict_1.default.match(shown, sentence);
    const title = 'Staff role ' + role.name;
    return saveAndSend(o, role.name, title, new RegExp('^' + escaped(title) + '$', 'u'));
}
/**
 * APPROVAL-FORM-2: the approval of one move (the Builder's "Approval of a
 * move"): the move and who approves by the words on the page. The preview
 * must say `sentence`, which the design's reviewer reads too.
 */
async function clickApprovalDesign(o, design) {
    await openBuilder(o);
    const form = () => o.form('Preview approval');
    await o.reveal('Approval of a move');
    await o.fill('Move', design.move, form());
    await o.tick(design.needed ? 'It needs an approval' : 'It needs no approval', form());
    await o.fill('Who approves', design.who ?? 'Anyone who may approve it', form());
    await o.press('Preview approval');
    strict_1.default.match(await o.text(), design.sentence);
    return saveAndSend(o, design.title, design.title, new RegExp('^' + escaped(design.title) + '$', 'u'));
}
/**
 * BUILDER-EXISTING-1: on the Builder, "Add to <record type>": tick, fill in, preview, read what
 * happens to existing records, save and send.
 */
async function clickAdditions(o, design) {
    await openBuilder(o);
    await o.reveal('Add to ' + design.type);
    // Every type the owner built has its own section and button.
    const form = () => o
        .form('Preview additions')
        .filter({ has: o.valued('previewLabel', design.type) });
    for (const box of design.boxes)
        await o.tick(box, form());
    await o.reveal('Customer invoice for its lines', form());
    const { invoice } = design;
    await o.fill('Invoice record name', invoice.name, form());
    await o.fill('Bill this amount to this customer', invoice.from, form());
    await o.fill('Invoice number prefix', invoice.prefix, form());
    await o.fill('Payment record name', invoice.payment.name, form());
    await o.fill('Payment number prefix', invoice.payment.prefix, form());
    await o.fill('Payment application record name', invoice.payment.application, form());
    await o.press('Preview additions');
    const shown = await o.text();
    for (const sentence of design.says)
        strict_1.default.match(shown, sentence, 'the preview does not say it');
    return saveAndSend(o, invoice.name, design.title);
}
/** A supplier bill against a priced receipt (the Builder's charge form). */
async function clickBillDesign(o, design) {
    await openBuilder(o);
    const form = () => o.form('Preview charge draft');
    await o.reveal(design.section);
    await o.fill('Charge record name', design.name, form());
    await o.fill('Priced receipt and request', design.receipt, form());
    await o.fill('Account record type', design.account, form());
    await o.tick(design.product, form());
    await o.fill('Bill prefix (optional)', design.prefix, form());
    await o.fill('What a bill is compared with: the order, its supplier link and unit price, or the arrival alone (optional)', design.comparison, form());
    await o.press('Preview charge draft');
    return saveAndSend(o, design.name, design.title);
}
/**
 * UNIT-STOCK-2: a record type that is booked and is in stock, with the record
 * type that books it (the Builder's "Bookings that move stock").
 */
async function clickBookingDesign(o, design) {
    await openBuilder(o);
    const form = () => o.form('Preview booking');
    await o.reveal('Bookings that move stock');
    await o.fill('Record type that is booked', design.booked, form());
    await o.fill('Record type that books it', design.name, form());
    if (design.lateDays)
        await o.fill('Days a hand-over or return may be recorded late', design.lateDays, form());
    if (design.exchange)
        await o.tick('The booked one can be exchanged for another while the booking goes on', form());
    await o.press('Preview booking');
    return saveAndSend(o, design.booked, design.title);
}
/** A payment or receipt applied to a document type (settlement form). */
async function clickSettlementDesign(o, design) {
    await openBuilder(o);
    const form = () => o.form(design.button);
    await o.reveal(design.section);
    await o.fill(design.nameLabel, design.name, form());
    await o.fill(design.targetLabel, design.target, form());
    await o.fill(design.prefixLabel, design.prefix, form());
    await o.fill('Payment application record name', design.application, form());
    if (design.received)
        await o.fill('Money received', design.received.choice, form());
    await o.press(design.button);
    if (design.received)
        strict_1.default.match(await o.text(), design.received.says, design.name + ': the preview does not say where the money goes');
    return saveAndSend(o, design.name, design.title);
}
/**
 * The owner, on Customize, follows "Ready on Decisions" on the design's
 * request line (review round, ruling 5: a link to the configured Decisions
 * page; no address is typed).
 */
async function openDecisionsFromCustomize(o, title, words = 'Ready on Decisions') {
    await o.followRequestLine(title, words);
}
/**
 * Anyone signed in to the ERP reaches Decisions from the account menu:
 * Manage sign-in, then Review a decision (no address is typed).
 */
async function openDecisionsFromAccount(page) {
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
async function pendingRow(page, title) {
    const rows = page.getByRole('button').filter({ hasText: /^customize · / });
    const pick = rows.filter({
        hasText: new RegExp('^customize · ' + title.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&') + '$', 'u'),
    });
    for (const deadline = Date.now() + 90_000;;) {
        await page.getByRole('button', { name: 'Find pending decisions' }).click();
        await page.waitForTimeout(1000);
        if ((await pick.count()) > 0)
            break;
        strict_1.default.ok(Date.now() < deadline, 'no pending change named ' +
            title +
            ' within 90 s; the page shows ' +
            JSON.stringify(await page.getByRole('button').allInnerTexts()));
        await page.waitForTimeout(8000);
    }
    strict_1.default.equal(await pick.count(), 1, 'expected one pending change named ' +
        title +
        '; the page shows ' +
        JSON.stringify(await rows.allInnerTexts()));
    return pick;
}
/** SOLE-OWNER-APPROVAL-1: the own-approval note, as the page shows it. */
exports.OWN_APPROVAL_NOTE = 'You are the only person who can approve changes, so you are approving your own change. Nobody else has checked it. To have a second person check changes, name a reviewer.';
exports.OWN_APPROVAL_HELP = 'Invite the person on Staff first, then name them a reviewer here on Decisions.';
/** What the request line says once the design is live. */
exports.LIVE_OWN = 'Live: made live by the staff worker. Approved by you, its author: you were the owner and the only person who could approve changes, so nobody else checked it.';
exports.LIVE_REVIEWED = 'Live: approved and made live by the staff worker.';
/**
 * The approver, on Decisions, picks the design's row by its words, reviews
 * the exact terms and approves with the passkey. For the author who is the
 * only person who may approve, the button reads "Approve my own change" and
 * the review says so in the sentences read here word for word (BATCH-250B,
 * review R3).
 */
async function approveOnDecisions(page, title, own, 
/** Sentences the text the approval is bound to must carry. */
says = []) {
    const pick = await pendingRow(page, title);
    await pick.click();
    await page.getByRole('button', { name: 'Review terms' }).click();
    await page
        .locator('#terms')
        .getByText('Proposed changes', { exact: true })
        .waitFor();
    if (says.length) {
        const terms = (await page.locator('#terms').textContent()) ?? '';
        for (const sentence of says)
            strict_1.default.match(terms, sentence, 'the approver does not read it');
    }
    if (own) {
        const note = page.locator('#terms [data-own-approval]');
        await note.waitFor();
        strict_1.default.equal((await note.innerText()).replace(/\s+/gu, ' ').trim(), exports.OWN_APPROVAL_NOTE, 'the own-approval note does not say the owner approves alone');
        strict_1.default.equal((await page.locator('#terms [data-own-approval-help]').innerText()).trim(), exports.OWN_APPROVAL_HELP);
    }
    else
        strict_1.default.equal(await page.locator('#terms [data-own-approval]').count(), 0, 'a second approver was offered an own approval');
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
async function waitUntilLive(o, title, 
/** The sidebar entry it adds; none for a staff role. */
entry, own = true) {
    await openBuilder(o);
    let line;
    for (const deadline = Date.now() + 120_000;;) {
        line = await o.requestLine(title);
        if (/^\S.*?: Live: /u.test(line ?? ''))
            break;
        // Just after the approval the staff worker may not have applied it yet:
        // the line still reads ready on Decisions, and is watched (15 s).
        strict_1.default.match(line ?? '', /Waiting for: (?:the staff worker to make it live|an approval on Decisions)\./u, title + ': approved; its request line says: ' + line);
        strict_1.default.ok(Date.now() < deadline, title + ': not Live on Customize in 120 s: ' + line);
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    strict_1.default.equal(line, title + ': ' + (own ? exports.LIVE_OWN : exports.LIVE_REVIEWED), 'the live request line does not say who approved it');
    if (entry === undefined)
        return;
    await o.home();
    strict_1.default.ok(await o.hasSidebarEntry(entry), entry + ' is live on Customize but not in the sidebar');
}
/**
 * BATCH-250B (review R3): read only, the release approvals of this company
 * are `count` own approvals by the owner, the only person on Staff.
 */
async function assertOwnApprovals(pool, realm, count) {
    const people = await pool.query(`SELECT display_name AS name FROM platform.staff_accounts
      WHERE tenant_id=$1 AND environment_id=$2`, [realm.tenantId, realm.environmentId]);
    strict_1.default.equal(people.rows.length, 1, 'the owner is not alone on Staff');
    const { rows } = await pool.query(`SELECT u.display_name AS name, a.staff_own_approval->>'reason' AS own
       FROM platform.release_approvals a
       JOIN platform.staff_accounts u
         ON (u.tenant_id,u.environment_id,u.principal_id)
          = (a.tenant_id,a.environment_id,a.approving_human_id::uuid)
      WHERE a.tenant_id=$1 AND a.environment_id=$2`, [realm.tenantId, realm.environmentId]);
    strict_1.default.deepEqual(rows, Array.from({ length: count }, () => ({
        name: people.rows[0].name,
        own: 'sole-owner',
    })), "the approvals are not the owner's own");
}
/**
 * RENTAL-FORMS-1: one of the Builder's two booking forms, found by its folded
 * section and its Preview button; every value is typed or picked by its
 * words. The page then says what the change does (`says`), in order.
 */
async function clickFormDesign(o, design) {
    await openBuilder(o);
    await o.reveal(design.section);
    const form = o.form(design.button);
    // Several folded sections hold the same form: the one just opened.
    const opened = form.filter({ visible: true });
    for (const [label, value] of design.fields)
        await o.fill(label, value, opened);
    for (const label of design.ticks ?? [])
        await o.tick(label, opened);
    await o.press(design.button);
    const shown = await o.text();
    for (const line of design.says)
        strict_1.default.ok(shown.includes(line), design.name + ': the preview does not say "' + line + '": ' + shown);
    return saveAndSend(o, design.name, design.title);
}
