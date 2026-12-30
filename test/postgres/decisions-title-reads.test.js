"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-537 (estimate 229 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
// BATCH-250B (OWNER-JOURNEYS-5 review R9). Decisions names each pending
// Customize design by reading the terms this person's review would show. That
// read takes a share lock on the release pointer; it runs only after the
// listing's own transaction committed (the database listing keeps its share
// lock until then), in a transaction of its own, so when it starts nobody
// holds the pointer and a release switch is not held off by the title reads.
// (The bound of DECISION_TITLE_READS reads per listing: test/unit.)
(0, node_test_1.default)('Decisions reads a design title only once the listing released the release pointer', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, handle, visit, builder, tenantId, environmentId } = session;
        const owner = session.actor.principalId;
        const count = 1;
        for (let i = 1; i <= count; i++) {
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
                previewLabel: `Bill ${String(i)}`,
                previewType: 'text',
                previewPayableTarget: ns + 'entity.party',
                previewBillPrefix: 'B' + String.fromCharCode(64 + i),
                previewPayment: `Payment ${String(i)}`,
                previewPaymentPrefix: 'P' + String.fromCharCode(64 + i),
                previewAllocation: `Allocation ${String(i)}`,
            });
            const preview = await visit(builder, form);
            form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
            const saved = await visit(builder, form);
            form.delete('previewSave');
            form.set('previewReview', (0, staff_preview_client_js_1.field)(saved.html, 'previewReview'));
            strict_1.default.match((await visit(builder, form)).html, /Sent for review/u);
        }
        // The owner's identity session, as the passkey sign-in stores it.
        const identityHandle = (0, node_crypto_1.randomBytes)(32).toString('base64url');
        await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [
            tenantId,
            environmentId,
            owner,
            (0, staff_protocol_js_1.digest)(identityHandle),
            (0, node_crypto_1.randomBytes)(32),
            (0, node_crypto_1.randomBytes)(32),
        ]);
        // Just before each title read, another session can lock the release
        // pointer for an update at once (NOWAIT): nothing holds it.
        const between = [];
        const probe = async () => {
            const other = await pool.connect();
            try {
                await other.query('BEGIN');
                await other.query(`SELECT 1 FROM platform.active_release_pointers
              WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE NOWAIT`, [tenantId, environmentId]);
                between.push('free');
            }
            catch (error) {
                between.push(error.message);
            }
            finally {
                await other.query('ROLLBACK');
                other.release();
            }
        };
        const watched = new Proxy(f.identity.pool, {
            get(target, key) {
                if (key === 'connect')
                    return async () => {
                        const client = await target.connect();
                        return new Proxy(client, {
                            get(inner, name) {
                                if (name === 'query')
                                    return async (...args) => {
                                        if (typeof args[0] === 'string' &&
                                            args[0].includes('staff_review_decision'))
                                            await probe();
                                        return inner.query(...args);
                                    };
                                const value = Reflect.get(inner, name);
                                return typeof value === 'function'
                                    ? value.bind(inner)
                                    : value;
                            },
                        });
                    };
                const value = Reflect.get(target, key);
                return typeof value === 'function'
                    ? value.bind(target)
                    : value;
            },
        });
        const identity = new staff_identity_js_1.StaffIdentity(watched, f.realm, (0, node_crypto_1.randomBytes)(32));
        const rows = (await identity.choices(identityHandle)).filter((row) => row.kind === 'customize');
        strict_1.default.equal(rows.length, count, 'every pending design is listed');
        strict_1.default.equal(rows[0].label, 'Bill 1, Payment 1 and Allocation 1: new record types and 12 more changes');
        strict_1.default.deepEqual(between, ['free'], 'the release pointer was held when a title read started');
    }, { drafts: true });
});
