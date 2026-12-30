"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-317 (estimate 356 s)
/**
 * SHARED-NAMES-1: the box "Sees the names of items, contacts and locations
 * shared by every company" on the role form, from the preview to the review,
 * the published version, who may write and give it, and taking it off again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
const LABEL = 'Bench hand';
const reads = ['item', 'location', 'party'].map((type) => `${ns}permission.${type}_read`);
const MARK = [index_js_1.SHARED_NAMES_PERMISSION_ID, index_js_1.SHARED_NAMES_RESOURCE_ID];
(0, node_test_1.default)('a role is given the shared names by one reviewed box, and loses them the same way', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const review = f.review;
        const { realm: r, pool } = f;
        const { tenantId, environmentId } = r;
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { context, page: ownerPage } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const cookie = (await context.cookies(r.erpOrigin)).find((entry) => entry.name === '__Host-erp-session');
            strict_1.default.ok(cookie?.value);
            const approve = await (0, staff_passkey_review_js_1.inviteReviewer)(f, browser, ownerPage, 'browser');
            const session = await (0, staff_planning_session_js_1.planningSessionFor)(f, cookie.value);
            const { visit, builder, handle } = session;
            const owner = session.actor.principalId;
            const catalog = async () => (await pool.query(`SELECT role_key, label, version::text, grants
                 FROM north_star_internal.staff_role_catalog($1,$2) ORDER BY role_key`, [tenantId, environmentId])).rows;
            const termsOf = async (patch, client = pool) => (await client.query(`SELECT preparation_id::text AS preparation,
                      north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
                 FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch])).rows[0];
            const form = async (names, permissions = reads) => {
                const body = new URLSearchParams({
                    _csrf: (0, staff_protocol_js_1.csrf)(handle),
                    previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
                    previewLabel: LABEL,
                    ...(names ? { previewRoleSharedNames: 'yes' } : {}),
                });
                for (const id of permissions)
                    body.append('previewRolePermission', id);
                return body;
            };
            /** Preview, save and send; the page as previewed, and the patch. */
            const send = async (names) => {
                const body = await form(names);
                const previewed = await visit(builder, body);
                strict_1.default.equal(previewed.status, 200, previewed.html.slice(0, 2000));
                body.set('previewSave', (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave'));
                const saved = await visit(builder, body);
                body.delete('previewSave');
                const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewRoleReview');
                body.set('previewRoleReview', token);
                strict_1.default.match((await visit(builder, body)).html, /Sent for review/u);
                return {
                    html: previewed.html,
                    patch: token.split('.')[0],
                };
            };
            const before = await catalog();
            // The box is offered, off; a role that needs it and lacks it says so.
            const opened = (await visit(builder)).html;
            strict_1.default.match(opened, /name="previewRoleSharedNames" value="yes"> Sees the names of items, contacts and locations shared by every company/u);
            const off = await visit(builder, await form(false));
            strict_1.default.match(off.html, /data-role-shared-names="off"/u);
            strict_1.default.match(off.html, /has no effect on the records every company shares until you tick/u);
            strict_1.default.match(opened, /Record types you built stay hidden, unless this role may read them\. The same goes for their lines\./u);
            const on = await send(true);
            const opens = /also the names of your other companies(?:'|&#39;) customers and suppliers/u;
            strict_1.default.match(on.html, /data-role-shared-names="on"/u);
            strict_1.default.match(on.html, opens, 'the preview does not name customers');
            strict_1.default.match(on.html, /Every other field stays hidden: credit limits/u);
            const { preparation, terms } = await termsOf(on.patch);
            strict_1.default.ok(terms, 'the marked role is not reviewable');
            strict_1.default.match(terms.diff, /Access change: Sees the name and the code/u);
            strict_1.default.match(terms.diff, opens, 'the reviewer is not told');
            strict_1.default.match(terms.diff, /credit limits and holds, costs, prices/u);
            // Its author must read everywhere what it names, or see the names
            // through a role that is marked itself: one company's rights without
            // the mark do not reach. Shaped in a transaction that is undone.
            {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SET LOCAL session_replication_role='replica'");
                    const moved = await client.query(`UPDATE platform.current_policy_memberships SET legal_entity_id=$4
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)
                  AND legal_entity_id IS NULL AND revoked_at IS NULL RETURNING role_id::text`, [tenantId, environmentId, owner, f.company]);
                    strict_1.default.ok(moved.rows.length);
                    // As the request asks it, before any review of the change exists.
                    const refusal = async () => {
                        await client.query('SAVEPOINT unprepared');
                        await client.query(`DELETE FROM platform.release_activation_preparations
                  WHERE (tenant_id,environment_id,preparation_id)=($1,$2,$3)`, [tenantId, environmentId, preparation]);
                        const { code } = (await client.query(`SELECT north_star_internal.staff_review_refusal($1,$2,q,NULL,NULL,false) AS code
                     FROM platform.staff_customize_review_requests q
                    WHERE (q.tenant_id,q.environment_id,q.patch_id)=($1,$2,$3)`, [tenantId, environmentId, on.patch])).rows[0];
                        await client.query('ROLLBACK TO SAVEPOINT unprepared');
                        return code;
                    };
                    // The author grant itself is asked for every company; put it back
                    // on its own, so only the role's own rule answers here.
                    await client.query(`WITH role AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
                 VALUES ($1,$2,gen_random_uuid(),'author-alone') RETURNING role_id),
               granted AS (INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT $1,$2,role_id,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application' FROM role)
               INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
                 SELECT $1,$2,gen_random_uuid(),$3,role_id,NULL FROM role`, [tenantId, environmentId, owner]);
                    const readable = async () => (await termsOf(on.patch, client)).terms !== null;
                    strict_1.default.equal(await readable(), false, 'an author with one company wrote a role that sees every name');
                    const refused = await refusal();
                    for (const { role_id } of moved.rows)
                        await client.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                  VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, role_id, ...MARK]);
                    strict_1.default.equal(await readable(), true, 'a holder may write it');
                    strict_1.default.deepEqual([refused, await refusal()], ['ROLE_NOT_DELEGABLE', null], 'the request does not ask the author rule');
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            }
            await approve(preparation, owner);
            strict_1.default.equal((await review.activate(on.patch)).status, 'activated');
            const live = await catalog();
            const marked = live.find((role) => role.label === LABEL);
            strict_1.default.deepEqual(marked.grants.filter(([permission]) => [...reads, MARK[0]].includes(permission)), [
                ...reads.map((id) => [
                    id,
                    id.replace('permission.', 'entity.').replace(/_read$/u, ''),
                ]),
                MARK,
            ].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
            // No other role changed by a byte, its version included.
            strict_1.default.deepEqual(live.filter((role) => role.label !== LABEL), before);
            // Who may give it: a person who holds all of it, the names included.
            const person = (0, node_crypto_1.randomUUID)();
            const give = async (key, grants) => {
                const role = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`, [tenantId, environmentId, role, key]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT $1,$2,$3,pair->>0,pair->>1 FROM jsonb_array_elements($4::jsonb) pair`, [tenantId, environmentId, role, JSON.stringify(grants)]);
                await pool.query(`INSERT INTO platform.current_policy_memberships
               (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment,staff_assignment_revision,granted_at)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,true,1,now())`, [tenantId, environmentId, person, role, f.company]);
            };
            const mayGive = async () => (await pool.query(`SELECT north_star_internal.staff_membership_within_ceiling($1,$2,$3,$4,$5::jsonb) AS may`, [
                tenantId,
                environmentId,
                person,
                f.company,
                JSON.stringify(marked.grants),
            ])).rows[0].may;
            const leave = () => pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`, [tenantId, environmentId, person]);
            await give('all-but-the-names', marked.grants.filter(([id]) => id !== MARK[0]));
            strict_1.default.equal(await mayGive(), false, 'a person gave names that they do not see themselves');
            await leave();
            await give('all-of-it', marked.grants);
            strict_1.default.equal(await mayGive(), true);
            await leave();
            // A holder, by the rows the assignment consumer (0118) writes.
            await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version)
           VALUES ($1,$2,$3,$4,true)`, [
                tenantId,
                environmentId,
                marked.version,
                `staff-business:${marked.role_key}:${marked.version}`,
            ]);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT $1,$2,$3,pair->>0,pair->>1 FROM jsonb_array_elements($4::jsonb) pair`, [
                tenantId,
                environmentId,
                marked.version,
                JSON.stringify(marked.grants),
            ]);
            await pool.query(`INSERT INTO platform.current_policy_memberships
             (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment,staff_assignment_revision,granted_at)
           VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,true,1,now())`, [tenantId, environmentId, person, marked.version, f.company]);
            // The form reopens nothing by itself; without the box the names go.
            const taken = await send(false);
            strict_1.default.match(taken.html, /Removed from the current role: the names every company shares/u);
            strict_1.default.match(taken.html, /1 person who holds this role loses:<\/p><ul><li>The names of records every company shares <code>[^<]*<\/code>: 1 person/u, 'the preview does not say who loses the names');
            const without = await termsOf(taken.patch);
            strict_1.default.match(without.terms.diff, /removes the names every company shares/u);
            strict_1.default.equal(without.terms.roleHolders, '1 person who holds this role now loses what this change removes when it goes live.', 'the reviewer is not told who loses the names');
            await approve(without.preparation, owner);
            strict_1.default.equal((await review.activate(taken.patch)).status, 'activated');
            const plain = (await catalog()).find((role) => role.label === LABEL);
            strict_1.default.ok(!plain.grants.some(([id]) => id === MARK[0]));
            strict_1.default.deepEqual((await pool.query(`SELECT role_id::text AS role FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [tenantId, environmentId, person])).rows, [{ role: plain.version }], 'the holder kept the names, or did not land on the published version');
        }
        finally {
            await browser.close();
        }
    }, { drafts: true });
});
