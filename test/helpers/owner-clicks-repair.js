"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TECHNICIAN = exports.JOB_ADDITIONS = exports.JOB_PLAIN = exports.JOB_DESIGN = void 0;
exports.inviteStaff = inviteStaff;
exports.linkStaffRecord = linkStaffRecord;
exports.giveRole = giveRole;
exports.takeRole = takeRole;
exports.clockedEntries = clockedEntries;
const strict_1 = __importDefault(require("node:assert/strict"));
/**
 * OWNER-REPAIR-1. A repair is only the example: every value here is a word
 * the owner types or an option picked by its visible text. One design makes
 * the job with its approval, clocked time, stock cost, customer invoice and
 * the payment applied to it.
 */
exports.JOB_DESIGN = {
    name: 'Jobs',
    title: 'Jobs and 3 more: new record types and 24 more changes',
    header: { type: 'Party', name: 'Customer' },
    lines: 'Work lines',
    value: 'Quantity',
    valueType: 'Decimal (up to 20 whole digits and 9 decimal places)',
    columns: [['Charge', 'Money in the record’s currency']],
    line: { type: 'Item', name: 'Product' },
    boxes: ['People clock in and out on each record'],
    stock: 'Plan outgoing stock · Take at moving average cost',
    stockBoxes: [
        'Opening a record needs an approval',
        'Record the cost of taken stock on each record',
    ],
    invoice: {
        name: 'Customer bill',
        amount: 'Charge',
        prefix: 'CB',
        payment: {
            name: 'Customer receipt',
            prefix: 'RC',
            application: 'Payment allocation',
        },
    },
};
/** BUILDER-EXISTING-1: the same job made with no box and no invoice. */
exports.JOB_PLAIN = {
    name: exports.JOB_DESIGN.name,
    title: 'Jobs: new record type and 7 more changes',
    header: exports.JOB_DESIGN.header,
    lines: exports.JOB_DESIGN.lines,
    value: exports.JOB_DESIGN.value,
    valueType: exports.JOB_DESIGN.valueType,
    columns: exports.JOB_DESIGN.columns,
    line: exports.JOB_DESIGN.line,
    stock: exports.JOB_DESIGN.stock,
};
/** BUILDER-EXISTING-1: what "Add to Jobs" then adds, in one design. */
exports.JOB_ADDITIONS = {
    type: 'Jobs',
    title: 'Customer bill, Customer receipt and Payment allocation: new record types and 17 more changes',
    boxes: [
        'People clock in and out on each record',
        'Record the cost of taken stock on each record',
    ],
    invoice: {
        name: 'Customer bill',
        from: 'Charge · Customer',
        prefix: 'CB',
        payment: {
            name: 'Customer receipt',
            prefix: 'RC',
            application: 'Payment allocation',
        },
    },
    says: [
        /They have no time from before this goes live\./u,
        /only stock taken after this goes live is counted\. Slips confirmed before keep the posting they had\./u,
        /check an older record before you press Bill lines\./u,
        /the take of these lines and its put back are refused after this goes live until the owner confirms the stock accounts again/u,
        /Nothing already stored on a record of Jobs changes when this goes live\./u,
    ],
};
/**
 * The technician's role, by the words on the page: the job and its time, the
 * parts slip, and the reads the costed take is checked against. No job
 * edit, approval, invoice, payment, books or setup.
 */
exports.TECHNICIAN = {
    name: 'Technician',
    permissions: [
        'Jobs read',
        'Work lines read',
        'Open (Jobs)',
        'Clock in on Jobs',
        'See Jobs time',
        'Take work lines from stock on Jobs',
        'Take and put back work lines on Jobs',
        'Jobs work lines slip read',
        'Lines read (Jobs work lines slip)',
        'legal_entity read',
        'item read',
        'location read',
        'inventory_movement read',
        'Source requests read',
        'Entries read (Source requests)',
        'Arrivals read',
        'Entries read (Arrivals)',
    ],
};
/** On Staff: invite a person; the link and the Staff ID the page shows. */
async function inviteStaff(page, f, name) {
    await page.goto(f.realm.identityOrigin + '/staff');
    await page.getByLabel('Staff name', { exact: true }).fill(name);
    await page.getByLabel('Verified recovery contact').fill('attended handoff');
    await page.getByRole('button', { name: 'Invite staff member' }).click();
    const link = await page.getByLabel('Enrollment link').inputValue();
    const token = link.split('#invite=')[1];
    strict_1.default.ok(token, 'the Staff page handed over no enrolment link');
    const said = await page.getByRole('status').first().innerText();
    const staffId = /Staff ID ([0-9a-f-]{36})/u.exec(said)?.[1];
    strict_1.default.ok(staffId, 'the Staff page shows no Staff ID: ' + said);
    return { token, staffId };
}
/** On Staff, still open: link the enrolled person to their contact record. */
async function linkStaffRecord(page, staffId, record) {
    await page.getByLabel('Staff ID', { exact: true }).fill(staffId);
    await page.getByLabel('Record ID to link to this staff ID').fill(record);
    await page.getByRole('button', { name: 'Link record', exact: true }).click();
    await page.getByText('Record linked.').waitFor();
}
/**
 * On Decisions: give `staffId` the company role `role`. The IDs are the ones
 * the Staff page and the company's address showed; the role is picked by name
 * and the terms name the person and the role before the passkey.
 */
async function giveRole(page, f, given) {
    // The sign-in takes 30 requests in 15 minutes from one address, and an owner
    // who has just approved several designs has used most of them; those minutes
    // pass on the test's clock.
    await f.pool.query("UPDATE platform.staff_attempts SET window_start=window_start-interval '16 minutes'");
    await page.goto(f.realm.identityOrigin + '/decisions');
    await page
        .locator('select[name=kind]')
        .selectOption({ label: 'Assign company staff role' });
    await page.getByLabel('Target IDs').fill(given.staffId);
    await page
        .getByLabel('Company ID for a company-scoped decision')
        .fill(given.company);
    await page.getByRole('button', { name: 'Find company staff roles' }).click();
    await page.getByRole('button', { name: given.role, exact: true }).click();
    await confirmRole(page, [given.person, given.role]);
}
/** On Decisions: take the company role `staffId` holds away again. */
async function takeRole(page, f, taken) {
    await page.goto(f.realm.identityOrigin + '/decisions');
    await page
        .locator('select[name=kind]')
        .selectOption({ label: 'Remove company staff role' });
    await page.getByLabel('Target IDs').fill(taken.staffId);
    await page
        .getByLabel('Company ID for a company-scoped decision')
        .fill(taken.company);
    await confirmRole(page, [taken.person]);
}
/** Review the terms, which name each of `names`; confirm; wait until applied. */
async function confirmRole(page, names) {
    await page.getByRole('button', { name: 'Review terms' }).click();
    await page.locator('#terms dt').first().waitFor();
    const terms = await page.locator('#terms').innerText();
    for (const named of names)
        strict_1.default.ok(terms.includes(named), 'the terms do not name ' + named);
    await page
        .getByRole('button', { name: 'Confirm with passkey', exact: true })
        .click();
    await page.getByText(/Confirmed\. Decision reference /u).waitFor();
    for (const deadline = Date.now() + 90_000;;) {
        await page.getByRole('button', { name: 'Find receipt' }).click();
        const status = page.getByRole('status').filter({ hasText: /\S/u });
        const shown = (await status.first().textContent()) ?? '';
        if (shown.startsWith('Decision recorded'))
            return;
        strict_1.default.doesNotMatch(shown, /^Not applied/u, shown);
        strict_1.default.ok(Date.now() < deadline, 'the decision was not applied: ' + shown);
        await page.waitForTimeout(2000);
    }
}
/** Read only: each clocked entry's person, record, note and end. */
async function clockedEntries(f) {
    const { rows } = await f.pool.query(`SELECT to_jsonb(r) AS entry, a.display_name AS person
       FROM platform.time_entry_heads h
       JOIN platform.time_entry_revisions r USING (tenant_id, environment_id, entry_id)
       JOIN platform.staff_accounts a
         ON (a.tenant_id,a.environment_id,a.principal_id)=(r.tenant_id,r.environment_id,r.principal_id)
      WHERE h.tenant_id=$1 AND h.environment_id=$2 AND r.revision=h.revision`, [f.realm.tenantId, f.realm.environmentId]);
    return rows;
}
