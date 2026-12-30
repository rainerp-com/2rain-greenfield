"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-778 (estimate 420 s)
/**
 * READ-LINK-90-1. A quote sent on 1 June with 14 days to answer and 90 to read:
 * answered until 15 June, read until 30 August, and then like an address that
 * never existed. What it shows is the paper as it was sent. The clicks are in
 * read-link-clicks.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const contact_http_js_1 = require("../../apps/api/src/contact-http.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const ended_links_js_1 = require("../helpers/ended-links.js");
const links_again_js_1 = require("../helpers/links-again.js");
const read_link_world_js_1 = require("../helpers/read-link-world.js");
const HOUR = 3_600_000;
const SENT = (0, read_link_world_js_1.at)('06-01');
(0, node_test_1.default)('READ-LINK-90-1', { timeout: 1_200_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('read-link', async (f) => {
        const w = await (0, read_link_world_js_1.readLinkWorld)(f);
        const targets = (await f.customize.service.targets()).customerLinkTargets;
        const links = [
            w.linkChoice('Approve quote', true, {
                maximumLifetimeDays: 14,
                readableDays: 90,
            }),
            w.linkChoice('Look at quote', false, { readableDays: 90 }),
            w.linkChoice('Answer today', true, { readableDays: 90 }),
        ].map((choice) => (0, customer_link_js_1.draftCustomerLink)(targets, choice));
        await f.live({ kind: 'changeSet', patches: links });
        const [ASK, LOOK, TODAY] = links.map((link) => link.definitionId);
        const server = (0, node_http_1.createServer)((0, contact_http_js_1.contactHandler)(f.realm, f.reader, async (path, input) => path === '/contact/begin'
            ? (await f.identity.begin(String(input.flow), input.token, false))
            : Promise.reject(new Error('no passkey here'))));
        await new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
            resolve();
        }));
        const { port } = server.address();
        const call = (method, path, cookie = '', body, csrf = '') => new Promise((resolve, reject) => {
            const req = (0, node_http_1.request)({
                host: '127.0.0.1',
                port,
                method,
                path,
                headers: {
                    host: new URL(f.realm.origin).host,
                    cookie,
                    ...(body !== undefined && {
                        origin: f.realm.origin,
                        'content-type': 'application/json',
                        'x-contact-csrf': csrf,
                    }),
                },
            }, (res) => {
                let text = '';
                res.setEncoding('utf8');
                res.on('data', (part) => (text += part));
                res.on('end', () => {
                    const headers = { ...res.headers };
                    delete headers.date;
                    resolve({ status: res.statusCode, headers, body: text });
                });
            });
            req.on('error', reject);
            req.end(body === undefined ? undefined : JSON.stringify(body));
        });
        const page = (grant, handle = (0, staff_protocol_js_1.secret)()) => call('GET', '/task/' + grant, '__Host-contact-session=' + handle);
        const prompt = async (token) => {
            const front = await call('GET', '/');
            return call('POST', '/begin', String(front.headers['set-cookie']).split(';')[0], { token, enroll: false }, /name="csrf" content="([^"]+)"/u.exec(front.body)[1]);
        };
        const putBack = async (rows) => {
            for (const grant of rows)
                await f.pool.query('INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants,$1)', [JSON.stringify(grant)]);
        };
        /** Withdrawn or over: nothing tells it from a link nobody ever made. */
        const likeNever = async (name, sent, handle) => {
            const invented = (0, node_crypto_1.randomUUID)();
            const never = f.identity.invitations.issue({
                ...sent.claims,
                grant: invented,
            });
            strict_1.default.deepEqual(await prompt(sent.token), await prompt(never), name + ' still asks for a passkey');
            const nobody = await page(invented);
            strict_1.default.equal(nobody.status, 403);
            strict_1.default.deepEqual(await page(sent.claims.grant, handle), nobody, name + ' answers in its own way');
            strict_1.default.equal(await w.open(sent), null, name + ' opened');
        };
        try {
            await w.clock(SENT);
            const first = await w.quote('Lift repair');
            await f.staffAction('enroll-start', first.record, null, null, customer_link_fixture_js_1.company, ASK);
            // The database stands in for the passkey's own ceremony, as elsewhere.
            await f.enroll(first.record, 'recover', customer_link_fixture_js_1.company, ASK);
            await f.enroll(f.other.recordId);
            await t.test('answered until 15 June, readable on 20 June without an answer, like an address that never existed on 30 August', async () => {
                await w.clock(SENT);
                const inTime = await w.quote('In time');
                const sent = await w.send(first.record, first.version, ASK);
                const taken = await w.send(inTime.record, inTime.version, ASK);
                strict_1.default.ok(Math.abs(sent.claims.exp * 1000 - (0, read_link_world_js_1.at)('08-30')) < 120_000, 'it does not end on 30 August');
                const paper = await w.seen((await w.open(sent)));
                strict_1.default.ok(paper);
                // The last hour of the time to answer.
                await w.clock((0, read_link_world_js_1.at)('06-15', '09:00'));
                strict_1.default.ok(await w.answer(taken, (await w.open(taken))));
                await w.clock((0, read_link_world_js_1.at)('06-15', '09:55'));
                const early = (await w.open(sent));
                const open = await page(sent.claims.grant, early);
                strict_1.default.match(open.body, /You can answer until Tuesday, June 15, 2027, 10:0\d \(America\/Toronto\)\./u);
                strict_1.default.match(open.body, /value="approve"/u);
                // The answer is offered before the end and pressed after it.
                const offered = await w.proofs(sent, early);
                await w.clock((0, read_link_world_js_1.at)('06-15', '10:05'));
                strict_1.default.equal(await w.decide(sent, early, 'approve', offered), false, 'an answer was taken after its time');
                // The record moves on; the paper does not.
                await w.reprice(first, '900');
                await w.removeLine(first);
                await w.clock((0, read_link_world_js_1.at)('06-20'));
                const late = (await w.open(sent));
                strict_1.default.ok(late, 'it does not open on 20 June');
                const shown = await page(sent.claims.grant, late);
                strict_1.default.equal(shown.status, 200);
                strict_1.default.match(shown.body, /You could answer until Tuesday, June 15, 2027, 10:0\d \(America\/Toronto\)\. Ask for a new one\./u);
                strict_1.default.match(shown.body, /Sent on Tuesday, June 1, 2027\./u);
                strict_1.default.doesNotMatch(shown.body, /value="(?:approve|decline)"|has changed/u, 'the record of today is told after the time to answer');
                strict_1.default.equal(await w.seen(late), paper, 'another paper is shown');
                for (const choice of ['approve', 'decline'])
                    strict_1.default.equal(await w.answer(sent, late, choice), false, 'an answer was taken on 20 June');
                await w.clock(sent.claims.exp * 1000 - 60_000);
                const last = (await w.open(sent));
                strict_1.default.equal(await w.seen(last), paper, 'the last minute is not read');
                await w.clock(sent.claims.exp * 1000 + 1000);
                strict_1.default.equal(await w.seen(last), null, 'read after its last day');
                await likeNever('a link past its days', sent, last);
            });
            await t.test('a newer paper ends the answer of the earlier link, which stays readable and says so; the same paper sent again ends the earlier link', async () => {
                await w.clock(SENT);
                const q = await w.quote('Sent twice');
                const old = await w.send(q.record, q.version, ASK);
                const paper = await w.seen((await w.open(old)));
                await w.clock((0, read_link_world_js_1.at)('06-05'));
                await w.reprice(q, '500');
                const second = await w.print(q.record);
                const handle = (await w.open(old));
                const offered = await w.proofs(old, handle);
                const newer = await w.send(q.record, second, ASK);
                strict_1.default.deepEqual(await w.stateOf(old), {
                    revoked: false,
                    overtaken: true,
                });
                const shown = await page(old.claims.grant, handle);
                strict_1.default.match(shown.body, /A newer one was sent to you on Saturday, June 5, 2027\./u);
                strict_1.default.doesNotMatch(shown.body, /value="approve"/u);
                strict_1.default.equal(await w.seen(handle), paper);
                strict_1.default.equal(await w.decide(old, handle, 'approve', offered), false);
                // The same paper again: a lost message, one link stays.
                const again = await w.send(q.record, second, ASK);
                strict_1.default.equal((await w.stateOf(newer)).revoked, true);
                await likeNever('the same paper sent again', newer);
                strict_1.default.ok(await w.answer(again, (await w.open(again))));
                // Printed again with nothing changed: only the overtaking refuses it.
                const twice = await w.quote('Printed twice');
                const before = await w.send(twice.record, twice.version, ASK);
                const by = (await w.open(before));
                const ready = await w.proofs(before, by);
                await w.send(twice.record, await w.print(twice.record), ASK);
                strict_1.default.equal(await w.decide(before, by, 'approve', ready), false, 'the overtaken paper was answered');
                // One that only looks says it too, by whichever link it came.
                const look = await w.send(q.record, q.version, LOOK);
                await w.clock((0, read_link_world_js_1.at)('06-06'));
                await w.send(q.record, second, LOOK);
                strict_1.default.equal((await w.beside(look, (await w.open(look))))?.newer, 'Sunday, June 6, 2027');
                // No longer named once the company took the newer one back.
                const other = await w.quote('Taken back');
                const kept = await w.send(other.record, other.version, ASK);
                await w.reprice(other, '501');
                const wrong = await w.send(other.record, await w.print(other.record), ASK);
                await w.withdraw(wrong);
                const said = await w.beside(kept, (await w.open(kept)));
                strict_1.default.equal(said?.newer, undefined);
                strict_1.default.equal(said?.asks, 'overtaken', 'the old one can be answered');
            });
            await t.test('what the page says: an answer given through another link, and nothing to press when the office moved the record on', async () => {
                await w.clock((0, read_link_world_js_1.at)('06-02'));
                const q = await w.quote('Answered once');
                const one = await w.send(q.record, q.version, ASK);
                strict_1.default.ok(await w.answer(one, (await w.open(one))));
                await w.clock((0, read_link_world_js_1.at)('06-04'));
                // The same person, by a second link to the same paper.
                const two = await w.send(q.record, q.version, ASK);
                const same = await page(two.claims.grant, (await w.open(two)));
                strict_1.default.match(same.body, /You approved this on Wednesday, June 2, 2027\./u);
                strict_1.default.doesNotMatch(same.body, /value="approve"/u);
                // Another person hears that it was answered, not by whom or how.
                await w.giveTo(q.record, f.taylor);
                const third = await w.send(q.record, q.version, ASK);
                const taylor = (await w.open(third, f.taylor));
                const other = await page(third.claims.grant, taylor);
                strict_1.default.match(other.body, /This has already been answered\./u);
                strict_1.default.doesNotMatch(other.body, /You approved|Morgan|June 2|value="approve"/u);
                strict_1.default.equal(await w.answer(third, taylor), false);
                // Agreed by telephone: the paper alone, and no answer to press.
                const phone = await w.quote('By telephone');
                const sent = await w.send(phone.record, phone.version, ASK);
                const handle = (await w.open(sent));
                strict_1.default.equal((await w.beside(sent, handle))?.open, true);
                await w.approve(phone);
                strict_1.default.equal((await w.beside(sent, handle))?.open, undefined);
                strict_1.default.equal(await w.answer(sent, handle), false);
            });
            await t.test('eight hours to answer and 90 days to read is a link of days', async () => {
                await w.clock(SENT);
                const q = await w.quote('Answer today');
                const sent = await w.send(q.record, q.version, TODAY);
                strict_1.default.match((await page(sent.claims.grant, (await w.open(sent)))).body, /You can answer until Tuesday, June 1, 2027, 18:0\d/u);
                await w.clock(SENT + 9 * HOUR);
                const later = (await w.open(sent));
                strict_1.default.ok(later, 'it opened only once');
                strict_1.default.equal((await w.beside(sent, later))?.asks, 'past', 'the eight hours did not end');
                strict_1.default.equal(await w.answer(sent, later), false);
                await w.clock((0, read_link_world_js_1.at)('08-01'));
                strict_1.default.ok(await w.seen((await w.open(sent))));
            });
            await t.test('a paper with a line that is gone is still read, and never sent anew; a field that may no longer be shown closes it', async () => {
                await w.clock(SENT);
                const q = await w.quote('Line gone');
                const sent = await w.send(q.record, q.version, LOOK);
                await w.removeLine(q);
                const handle = (await w.open(sent));
                strict_1.default.ok(await w.seen(handle));
                const anew = await w
                    .send(q.record, q.version, LOOK)
                    .then(() => true)
                    .catch(() => false);
                strict_1.default.equal(anew, false, 'it was sent anew');
                const shown = await f.pool.query(`DELETE FROM platform.current_policy_permission_grants WHERE tenant_id=$1 AND environment_id=$2
              AND permission_id LIKE '%:permission.customer_disclose_custom_repair_quote_lines_amount' RETURNING *`, w.scope);
                strict_1.default.ok(shown.rows.length);
                strict_1.default.equal(await w.seen(handle), null, 'an amount that may not be shown is read');
                await putBack(shown.rows);
                strict_1.default.ok(await w.seen(handle));
            });
            await t.test('the old amount is refused while there is still time, whatever the frozen paper shows', async () => {
                for (const change of [
                    (q) => w.reprice(q, '900'),
                    w.removeLine,
                ]) {
                    await w.clock((0, read_link_world_js_1.at)('06-02'));
                    const q = await w.quote('Changed ' + (0, node_crypto_1.randomUUID)().slice(0, 4));
                    const sent = await w.send(q.record, q.version, ASK);
                    const handle = (await w.open(sent));
                    await change(q);
                    strict_1.default.ok(await w.seen(handle), 'the paper is closed');
                    strict_1.default.equal((await w.beside(sent, handle))?.asks, 'changed');
                    strict_1.default.equal(await w.answer(sent, handle), false, 'the old amount was accepted');
                }
            });
            await t.test('an answered link opens again until its days are over, and shows the answer and its day', async () => {
                await w.clock(SENT);
                const q = await w.quote('Answered');
                const sent = await w.send(q.record, q.version, ASK);
                await w.clock((0, read_link_world_js_1.at)('06-03'));
                const given = (await w.open(sent));
                strict_1.default.ok(await w.answer(sent, given, 'decline'));
                for (const day of ['06-20', '08-01']) {
                    await w.clock((0, read_link_world_js_1.at)(day));
                    const handle = (await w.open(sent));
                    strict_1.default.ok(handle, 'an answered link does not open on ' + day);
                    const shown = await page(sent.claims.grant, handle);
                    strict_1.default.match(shown.body, /You declined this on Thursday, June 3, 2027\./u);
                    strict_1.default.doesNotMatch(shown.body, /You could answer|value="approve"/u);
                    strict_1.default.ok(await w.seen(handle));
                    strict_1.default.equal(await w.answer(sent, handle), false, 'it was answered twice');
                }
                await w.clock((0, read_link_world_js_1.at)('08-31'));
                await likeNever('an answered link past its days', sent);
            });
            await t.test('on day 60 it is one person, one page, one day at a time, and ends when it is withdrawn', async () => {
                await w.clock(SENT);
                const q = await w.quote('Only to look');
                const sent = await w.send(q.record, q.version, LOOK);
                const paper = await w.seen((await w.open(sent)));
                await w.reprice(q, '900');
                await w.removeLine(q);
                await w.clock((0, read_link_world_js_1.at)('07-31'));
                const one = (await w.open(sent));
                strict_1.default.equal(await w.seen(one), paper, 'another paper is shown');
                strict_1.default.equal((await w.beside(sent, one))?.answerUntil, undefined);
                const two = (await w.open(sent));
                strict_1.default.equal(await w.seen(one), null, 'two pages stayed open');
                strict_1.default.equal(await w.open(sent, f.taylor), null, 'another person opened it');
                await w.clock((0, read_link_world_js_1.at)('07-31') + 24.1 * HOUR);
                strict_1.default.equal(await w.seen(two), null, 'a page outlived 24 hours');
                const third = (await w.open(sent));
                strict_1.default.ok(await w.seen(third));
                await w.withdraw(sent);
                strict_1.default.equal(await w.seen(third), null, 'withdrawn and still read');
                await likeNever('a withdrawn link', sent, third);
            });
            await t.test('the sender reads how long it can be read and answered, and the database writes both by itself', async () => {
                await w.clock(SENT);
                const q = await w.quote('Reviewed');
                const review = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.review(c, f.staffSession, {
                    action: 'issue',
                    company: customer_link_fixture_js_1.company,
                    definition: ASK,
                    record: q.record,
                    version: q.version,
                    predecessor: null,
                }));
                strict_1.default.deepEqual([review.terms.hours, review.terms.answerHours], [2160, 336]);
                strict_1.default.equal(review.terms.earlier, undefined);
                const sent = await w.send(q.record, q.version, ASK);
                // The next paper: the sender reads that the first stays open.
                await w.clock((0, read_link_world_js_1.at)('06-05'));
                const right = await w.print(q.record);
                const next = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.review(c, f.staffSession, {
                    action: 'issue',
                    company: customer_link_fixture_js_1.company,
                    definition: ASK,
                    record: q.record,
                    version: right,
                    predecessor: null,
                }));
                strict_1.default.deepEqual(next.terms.earlier, [
                    { sent: 'Tuesday, June 1, 2027', until: 'Monday, August 30, 2027' },
                ]);
                await w.send(q.record, right, ASK);
                const standing = (await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.contactAccess(view, {
                    surfaceId: (0, read_link_world_js_1.id)(`surface.${read_link_world_js_1.TYPE}_detail`),
                    recordId: q.record,
                    companyId: customer_link_fixture_js_1.company,
                }))).commands
                    .find((command) => command.definitionId === ASK)
                    .grants.map((grant) => grant.standing);
                strict_1.default.match(String(standing[0]), /^sent on Tuesday, June 1, 2027, only to read, can be read until Monday, August 30, 2027/u, 'the overtaken one stands as open to an answer');
                strict_1.default.match(String(standing[1]), /^sent on Saturday, June 5, 2027, can be answered until Saturday, June 19, 2027/u);
                await w.clock(SENT);
                const files = await f.issue();
                const copy = (from, changes) => f.pool.query(`INSERT INTO platform.contact_grants SELECT (jsonb_populate_record(g,jsonb_build_object('grant_id',gen_random_uuid())||$2::jsonb)).*
              FROM platform.contact_grants g WHERE grant_id=$1
              RETURNING readable_days AS days,abs(extract(epoch FROM answers_until-issued_at)-336*3600)<120 AS ends`, [from.claims.grant, JSON.stringify(changes)]);
                await strict_1.default.rejects(copy(files, {
                    readable_days: 90,
                    expires_at: new Date(SENT + 48 * HOUR),
                }), /lasts at most 24 hours|contact_grants_check/u, 'a link without days in its design was readable for days');
                await strict_1.default.rejects(copy(sent, { expires_at: new Date((0, read_link_world_js_1.at)('08-31')) }), /lasts at most 24 hours|contact_grants_/u, 'it was readable longer than its design says');
                await strict_1.default.rejects(f.pool.query(`UPDATE platform.contact_grants SET answers_until=issued_at+interval '337 hours' WHERE grant_id=$1`, [sent.claims.grant]), /contact_grants_answers/u);
                const { rows } = await copy(sent, {
                    answers_until: null,
                    readable_days: 5,
                });
                strict_1.default.equal(rows[0].days, 90, 'the caller chose the days');
                strict_1.default.equal(rows[0].ends, true, 'the caller chose the time to answer');
            });
            await t.test('the real sign-in keeps the days closed', async () => {
                for (const [patch, waits] of [
                    [{ maximumLifetimeHours: 24 }, false],
                    [{ maximumLifetimeHours: 8 }, false],
                    [{ maximumLifetimeHours: 8, readableDays: 90 }, true],
                    [{ maximumLifetimeHours: 336, readableDays: 90 }, true],
                ]) {
                    const change = {
                        kind: 'changeSet',
                        patches: [{ kind: 'declareCustomerLink', ...patch }],
                    };
                    const { rows } = await f.pool.query('SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits', [...w.scope, JSON.stringify(change)]);
                    strict_1.default.equal(rows[0].waits, waits, 'in SQL');
                    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)(['declareCustomerLink'])), waits, 'in the worker');
                }
            });
            await t.test('a new passkey and a sender who may no longer send end the reading', async () => {
                await w.clock(SENT);
                const q = await w.quote('Ends early');
                const sent = await w.send(q.record, q.version, LOOK);
                const handle = (await w.open(sent));
                const right = await f.pool.query(`DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`, w.scope);
                strict_1.default.equal(await w.seen(handle), null, 'read without the right');
                await putBack(right.rows);
                strict_1.default.ok(await w.seen(handle));
                // Closed or archived it stops, and goes on when that is undone.
                const staff = (status) => f.pool.query('UPDATE platform.staff_accounts SET status=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)', [...w.scope, f.principalId, status]);
                for (const [what, stop, undo] of [
                    [
                        'the sender is closed',
                        () => staff('inactive'),
                        () => staff('active'),
                    ],
                    [
                        'the record is archived',
                        () => w.archived(read_link_world_js_1.TYPE, q.record, true),
                        () => w.archived(read_link_world_js_1.TYPE, q.record, false),
                    ],
                    [
                        'the contact is archived',
                        () => w.archived('party', f.morgan, true),
                        () => w.archived('party', f.morgan, false),
                    ],
                ]) {
                    await stop();
                    strict_1.default.equal(await w.seen(handle), null, 'read while ' + what);
                    await undo();
                    strict_1.default.ok(await w.seen(handle), 'not read again after ' + what);
                }
                await f.enroll(q.record, 'recover', customer_link_fixture_js_1.company, LOOK);
                strict_1.default.equal(await w.seen(handle), null, 'the old passkey still reads');
                strict_1.default.equal(await w.open(sent), null);
            });
            // Last: the published change ends every link that stands.
            await t.test('how many links to send again is told only to who may send them', async () => {
                // A change goes live only over the tables the product knows.
                await w.clockBack();
                const q = await w.quote('Ended by a change');
                await w.send(q.record, q.version, LOOK);
                await f.live({
                    kind: 'addRecordType',
                    label: 'Unrelated Note',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                });
                // SMART-LIST-1: the list that tells them, as a company makes it.
                const again = (0, links_again_js_1.linksAgain)(f, customer_link_fixture_js_1.company);
                await again.make();
                const count = async () => (await again.read()).length;
                const all = await count();
                strict_1.default.ok(all > 0, 'the change ended no link');
                const inDatabase = () => (0, ended_links_js_1.linksCounted)(f.pool, [w.scope[0], w.scope[1]], f.principalId, customer_link_fixture_js_1.company, (0, read_link_world_js_1.id)('entity.' + read_link_world_js_1.TYPE));
                strict_1.default.ok((await inDatabase()) > 0);
                const right = await f.pool.query(`DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`, w.scope);
                // The right is given back before the answer is judged: a red here
                // must not leave the rest of the file without it.
                let without = null;
                let counted = null;
                try {
                    without = await count().catch(() => null);
                    counted = await inDatabase();
                }
                finally {
                    await putBack(right.rows);
                }
                strict_1.default.equal(without, null, 'the list opened for a person who may not send its links');
                // The list asks the right before the database; the database too.
                strict_1.default.equal(counted, 0, 'a person who may not send these links read how many there are');
                strict_1.default.equal(await count(), all);
            });
        }
        finally {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(() => resolve()));
        }
    });
});
