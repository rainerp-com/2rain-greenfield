"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-676 (estimate 260 s)
/**
 * LINK-SET-LATER S3, B5: a paper names the one it was made for. When the
 * record goes to somebody else, no customer's link offers or opens a paper of
 * before, the open links stop, and the person who changes it is told how many.
 * Inside the company the paper stays.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
(0, node_test_1.default)('the papers of the one before', { timeout: 900_000 }, (t) => (0, customer_link_fixture_js_1.withCustomerLink)('link-later-papers', async (f) => {
    const own = (kind, name) => `northstar.app:${kind}.${f.local}_${name}`;
    const card_ = `northstar.app:entity.${f.local}`;
    const filesLink = own('link', 'files_wanted');
    await f.live({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addLink',
                entity: card_,
                target: 'northstar.app:entity.party',
                label: 'Customer',
                required: false,
            },
            {
                kind: 'addDocumentField',
                schemaVersion: 'northstar.document-field/v1',
                type: 'files',
                entityId: card_,
                fieldId: own('field', 'files'),
                label: 'Files',
                maxCount: 4,
                required: false,
                allowedCategoryIds: [own('category', 'photo')],
            },
            {
                kind: 'addUploadCategory',
                schemaVersion: 'northstar.document-category/v1',
                entityId: card_,
                fieldId: own('field', 'files'),
                categoryId: own('category', 'photo'),
                label: 'Photo',
                contentTypes: ['image/png'],
                maxBytes: 1024,
                maxCount: 4,
                required: false,
                retentionClass: 'northstar.documents:retention.manual',
                visibility: 'customer',
                documentExpiryDate: null,
            },
            {
                kind: 'declareCustomerLink',
                schemaVersion: 'northstar.customer-link/v1',
                definitionId: filesLink,
                label: 'Send us photos',
                entityId: card_,
                contactRelationId: own('relation', 'recipient'),
                maximumLifetimeHours: 4,
                purpose: {
                    kind: 'submitFiles',
                    fieldId: own('field', 'files'),
                    categoryIds: [own('category', 'photo')],
                },
            },
        ],
    });
    await f.live((0, link_later_change_js_1.mayChange)(f.local, ['recipient', 'customer']));
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: (_actor, body) => f.app.runtime.entry.run({}, body),
        gateway: f.app.runtime.linkChanges,
    });
    const card = (await f.world.create(f.local, { name: 'Quote for Morgan' }, { recipient: f.morgan })).recordId;
    const offered = async () => {
        const client = await f.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`SELECT set_config('north_star.tenant_id',$1,true),
                  set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`, [f.staff.tenantId, f.staff.environmentId, f.principalId]);
            await client.query('SET LOCAL ROLE north_star_runtime');
            return (await client.query('SELECT version_id::text AS id FROM platform.contact_publications($1,$2,$3,$4)', [
                customer_link_fixture_js_1.company,
                `northstar.app:entity.${f.local}`,
                card,
                f.link.definitionId,
            ])).rows.map(({ id }) => id);
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    const forMorgan = (await f.publish(card)).versionId;
    strict_1.default.deepEqual(await offered(), [forMorgan]);
    await f.enroll(card);
    const invite = await f.issue(card, forMorgan);
    const reads = await f.redeem(invite, await f.account(f.morgan));
    strict_1.default.ok(reads);
    strict_1.default.equal((await f.read(reads)).rows.length, 1);
    const at = pages.ask(f.local, 'recipient', card, f.taylor, customer_link_fixture_js_1.company);
    await t.test('another customer, the same contact: his links and papers stop', async () => {
        const { recordId } = await f.world.create(f.local, { name: 'Quote for Morgan’s firm' }, { recipient: f.morgan, customer: f.morgan });
        const paper = (await f.publish(recordId)).versionId;
        await f.issue(recordId, paper);
        await f.staffAction('issue', recordId, null, null, customer_link_fixture_js_1.company, filesLink);
        /** The grants of the record that are live, by what they are for. */
        const live = async () => {
            const client = await f.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(`SELECT set_config('north_star.tenant_id',$1,true),
                      set_config('north_star.environment_id',$2,true),
                      set_config('north_star.principal_id',$3,true)`, [f.staff.tenantId, f.staff.environmentId, f.principalId]);
                const { rows } = await client.query(`SELECT CASE WHEN g.version_id IS NULL THEN 'files' ELSE 'paper' END AS is
                 FROM platform.contact_grants g
                WHERE g.record_id=$1 AND (platform.contact_live_grant(g.grant_id,g.restore_generation)).grant_id IS NOT NULL
                ORDER BY 1`, [recordId]);
                return rows.map((row) => row.is);
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        strict_1.default.deepEqual(await live(), ['files', 'paper']);
        const other = pages.ask(f.local, 'customer', recordId, f.taylor, customer_link_fixture_js_1.company);
        const seen = await pages.look(other);
        strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
        const { stops, papers } = seen;
        strict_1.default.deepEqual({ stops, papers }, { stops: 2, papers: 1 });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(other, seen)), 'changed');
        strict_1.default.deepEqual(await live(), [], 'a link of the customer before goes on working');
    });
    await t.test('the review tells what stops', async () => {
        const seen = await pages.look(at);
        strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
        const { stops, papers } = seen;
        strict_1.default.deepEqual({ stops, papers }, { stops: 1, papers: 1 });
        // A look stops nothing.
        strict_1.default.equal((await f.read(reads)).rows.length, 1);
        strict_1.default.deepEqual(await offered(), [forMorgan]);
    });
    await t.test('after it neither is offered nor opened', async () => {
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(at)), 'changed');
        strict_1.default.deepEqual(await offered(), [], 'the paper of before is offered');
        strict_1.default.equal((await f.read(reads)).rows.length, 0, 'the paper of before is opened');
        await strict_1.default.rejects(f.issue(card, forMorgan));
        // Inside the company it is there as before.
        const { rows } = await f.pool.query('SELECT FROM platform.document_versions WHERE version_id=$1', [forMorgan]);
        strict_1.default.equal(rows.length, 1);
    });
    await t.test('a new paper goes to the new one', async () => {
        const forTaylor = (await f.publish(card)).versionId;
        strict_1.default.deepEqual(await offered(), [forTaylor], 'the paper of before is offered');
        // Back again: neither the one of before nor this one.
        const back = pages.ask(f.local, 'recipient', card, f.morgan, customer_link_fixture_js_1.company);
        const seen = await pages.look(back);
        strict_1.default.equal(seen.papers, 1);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(back)), 'changed');
        strict_1.default.deepEqual(await offered(), []);
        // His link of then has the right contact again, and an old paper.
        strict_1.default.equal((await f.read(reads)).rows.length, 0, 'an old link opens the paper of before');
    });
    await t.test('a yes that is not the one of the page', async () => {
        const own = (await f.world.create(f.local, { name: 'Another' }, { recipient: f.morgan })).recordId;
        const other = pages.ask(f.local, 'recipient', own, f.taylor, customer_link_fixture_js_1.company);
        const seen = (await pages.look(other));
        const { digest } = seen.confirmation;
        const changed = {
            ...seen,
            confirmation: {
                ...seen.confirmation,
                digest: digest.replace(/.$/u, (one) => (one === 'A' ? 'Q' : 'A')),
            },
        };
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(other, changed)), 'moved');
        const { rowCount } = await f.pool.query(`SELECT FROM platform.trust_business_change_documents
          WHERE record_id=$1 AND action_id LIKE '%_set_recipient'`, [own]);
        strict_1.default.equal(rowCount, 0);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.yes(other, seen)), 'changed');
    });
}));
