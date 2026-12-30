"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-346 (estimate 335 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
async function verify(behavior, run) {
    try {
        await run();
    }
    catch (error) {
        throw new Error(behavior +
            ' · ' +
            (error instanceof Error ? error.message : String(error)), { cause: error });
    }
}
(0, node_test_1.default)('one named contact reads one published version', { timeout: 600000 }, async () => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('contact-view', async (f) => {
        await f.enroll();
        // Reassignment can precede enrollment of the new contact.
        const displaced = await f.issue();
        const relation = (await f.pool.query(`SELECT ent->>'physicalTableName' AS tab, rel #>> '{relationColumn,physicalName}' AS col,
          ent #>> '{legalEntity,column}' AS company FROM platform.document_storage($1,$2) storage,
          jsonb_array_elements(storage->'entities') ent,jsonb_array_elements(storage->'relations') rel
          WHERE ent->>'entityId'=$3 AND rel->>'relationId'=$4`, [
            f.staff.tenantId,
            f.staff.environmentId,
            f.link.entityId,
            f.link.contactRelationId,
        ])).rows[0];
        for (const identifier of Object.values(relation))
            strict_1.default.match(String(identifier), /^[a-z][a-z0-9_]+$/u);
        const assign = (person) => f.pool.query(`UPDATE north_star_module."${relation.tab}" SET "${relation.col}"=$1
          WHERE tenant_id=$2 AND environment_id=$3 AND "${relation.company}"=$4 AND record_id=$5`, [
            person,
            f.staff.tenantId,
            f.staff.environmentId,
            customer_link_fixture_js_1.company,
            f.job.recordId,
        ]);
        await assign(f.taylor);
        const revoke = {
            action: 'revoke',
            company: customer_link_fixture_js_1.company,
            record: f.job.recordId,
            version: null,
            definition: f.link.definitionId,
            predecessor: displaced.claims.grant,
        };
        const preview = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.review(c, f.staffSession, revoke));
        strict_1.default.equal(preview.terms.recipient, f.morgan);
        strict_1.default.equal(preview.terms.version, f.publication.versionId);
        strict_1.default.equal(preview.deadline, displaced.claims.exp);
        const target = {
            surfaceId: 'northstar.app:surface.' + f.local + '_detail',
            recordId: f.job.recordId,
            companyId: customer_link_fixture_js_1.company,
        };
        const recordPublication = () => f.app.runtime.entry.run({}, async (view) => {
            const access = await f.app.runtime.documents.contactAccess(view, target);
            return access.commands
                .flatMap((command) => command.grants)
                .find((grant) => grant.id === displaced.claims.grant)?.publication;
        });
        strict_1.default.equal(await recordPublication(), f.publication.fileName);
        strict_1.default.equal(preview.terms.file, f.publication.fileName);
        // The PDF uses company branding. Losing its source still permits withdrawal from the job.
        const policy = [
            f.staff.tenantId,
            f.staff.environmentId,
            'northstar.app:permission.legal_entity_read',
        ];
        const revoked = await f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
         WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL
           AND role_id IN (SELECT role_id FROM platform.current_policy_memberships
             WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL)
         RETURNING role_id`, [...policy, f.principalId]);
        strict_1.default.ok(revoked.rowCount);
        try {
            const documents = await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.list(view, target));
            strict_1.default.ok(!documents.some((doc) => doc.versionId === f.publication.versionId));
            const restricted = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.review(c, f.staffSession, revoke));
            strict_1.default.deepEqual({ record: await recordPublication(), preview: restricted.terms.file }, { record: f.publication.versionId, preview: f.publication.versionId }, 'withdrawal labels must hide the filename when the publication source is withheld');
            await f.staffAction('revoke', f.job.recordId, null, displaced.claims.grant);
        }
        finally {
            await f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
           WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND role_id=ANY($4::uuid[])`, [...policy, revoked.rows.map((grant) => grant.role_id)]);
        }
        await assign(f.morgan);
        strict_1.default.equal(await f.redeem(displaced, await f.account(f.morgan)), null, 'withdrawn invitation revived on reassignment');
        await f.enroll(f.other.recordId);
        const recipient = await f.account(f.morgan), other = await f.account(f.taylor);
        await verify('the independent scanner withholds rejected and unscanned publications', async () => {
            strict_1.default.ok(f.scan.inspected >= 2, 'fixture PDFs never reached byte inspection');
            const count = async () => Number((await f.pool.query('SELECT count(*) FROM platform.document_versions')).rows[0].count);
            const before = await count();
            const upload = () => f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.upload(view, {
                surfaceId: 'northstar.app:surface.' + f.local + '_detail',
                recordId: f.job.recordId,
                companyId: customer_link_fixture_js_1.company,
            }, {
                retryKey: (0, node_crypto_1.randomUUID)(),
                fileName: 'handoff.png',
                fieldId: null,
                categoryId: null,
                contentType: 'image/png',
            }, async () => Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGOoBwAAgQCA05RTSgAAAABJRU5ErkJggg==', 'base64'), new AbortController().signal));
            try {
                f.scan.reply = 'stream: CI fixture FOUND\0';
                const rejected = await upload().then(() => null, (error) => error);
                strict_1.default.equal(await count(), before, 'rejected upload created a version');
                strict_1.default.ok(rejected &&
                    typeof rejected === 'object' &&
                    'status' in rejected &&
                    rejected.status === 422);
                f.scan.reply = 'stream: scanner unavailable ERROR\0';
                await strict_1.default.rejects(f.publish(f.job.recordId), { status: 503 });
                await strict_1.default.rejects(upload(), { status: 503 });
                strict_1.default.equal(await count(), before, 'scanner outage published a PDF or upload');
            }
            finally {
                f.scan.reply = 'stream: OK\0';
            }
        });
        const choice = {
            action: 'issue',
            company: customer_link_fixture_js_1.company,
            definition: f.link.definitionId,
            record: f.job.recordId,
            version: f.publication.versionId,
            predecessor: null,
        };
        const review = await (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.review(c, f.staffSession, choice));
        const commit = () => (0, staff_identity_js_1.scoped)(f.identityPool, f.staff, (c) => f.identity.confirm(c, f.staffSession, choice, review.deadline, review.reviewed, review.requestId));
        const first = await commit();
        const repeated = await commit();
        strict_1.default.deepEqual(repeated, first, 'retrying one review issued a second invitation');
        const invitation = await f.issue();
        const flow = 'a'.repeat(43);
        const token = new URLSearchParams(new URL(invitation.url).hash.slice(1)).get('invite');
        const canceled = await f.identity.begin(flow, token, false);
        const retried = await f.identity.begin(flow, token, false);
        strict_1.default.notEqual(retried.challenge, canceled.challenge);
        const challenges = await f.pool.query('SELECT challenge FROM platform.contact_ceremonies WHERE browser_digest=$1 AND consumed_at IS NULL', [(0, staff_protocol_js_1.digest)(flow)]);
        strict_1.default.deepEqual(challenges.rows, [{ challenge: retried.challenge }]);
        await verify('forwarded invitation creates zero sessions', async () => {
            const forwarded = await f.issue();
            await f.redeem(forwarded, other);
            const sessions = await f.pool.query('SELECT FROM platform.contact_sessions WHERE grant_id=$1', [forwarded.claims.grant]);
            strict_1.default.equal(sessions.rowCount, 0, 'forwarded invitation created a contact session');
        });
        const co = (0, node_crypto_1.randomUUID)();
        strict_1.default.equal(await f.redeem(invitation, recipient, co), null, 'a foreign company redeemed the invitation');
        await strict_1.default.rejects(f.issue(f.other.recordId, f.publication.versionId));
        await strict_1.default.rejects(f.issue(f.job.recordId, f.otherPublication.versionId));
        await verify('one named person enrolled in two companies has separate accounts', async () => {
            const companyRecord = await f.world.invoke('legal_entity_create', {
                recordId: co,
                values: {
                    'northstar.app:field.legal_entity_code': 'X14-B',
                    'northstar.app:field.legal_entity_name': 'Other office',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(companyRecord.outcome, 'succeeded');
            const job = f.job.recordId;
            const result = await f.world.invoke(f.local + '_create', {
                recordId: job,
                legalEntityId: co,
                values: { [f.statusField]: 'Second office only' },
                relations: { [f.link.contactRelationId]: f.morgan },
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            await f.enroll(job, 'enroll-start', co);
            const otherAccount = await f.account(f.morgan, co);
            strict_1.default.notEqual(otherAccount, recipient);
            strict_1.default.equal(await f.redeem(invitation, otherAccount, co), null);
            strict_1.default.equal(await f.events(invitation.claims.grant, 'disclose'), 0);
        });
        await verify('staff activity follows the record and company', async () => {
            const access = async (co, record) => f.app.runtime.entry.run({}, (v) => f.app.runtime.documents.contactAccess(v, {
                surfaceId: 'northstar.app:surface.' + f.local + '_detail',
                recordId: record,
                companyId: co,
            }));
            const observer = await f.pool.connect();
            try {
                await observer.query('BEGIN');
                await observer.query('SET LOCAL ROLE north_star_runtime');
                await observer.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [f.staff.tenantId, f.staff.environmentId, (0, node_crypto_1.randomUUID)()]);
                const outside = await observer.query('SELECT * FROM platform.contact_record_activity($1,$2,$3)', [customer_link_fixture_js_1.company, f.link.entityId, f.job.recordId]);
                strict_1.default.equal(outside.rowCount, 0, 'unassigned staff saw a contact access event');
            }
            finally {
                await observer.query('ROLLBACK');
                observer.release();
            }
            const events = await access(customer_link_fixture_js_1.company, f.job.recordId);
            strict_1.default.ok(events.events.some((event) => event.grant === invitation.claims.grant &&
                event.event === 'issue'), 'staff record did not show its issued grant');
            strict_1.default.ok(!(await access(customer_link_fixture_js_1.company, f.other.recordId)).events.some((event) => event.grant === invitation.claims.grant));
            const b = await access(co, f.job.recordId);
            strict_1.default.ok(b.events.some((e) => e.event === 'enroll'));
            strict_1.default.ok(!b.events.some((e) => e.grant === invitation.claims.grant), "company B saw company A's invitation");
        });
        const handles = await Promise.all([
            f.redeem(invitation, recipient),
            f.redeem(invitation, recipient),
        ]);
        strict_1.default.equal(handles.filter(Boolean).length, 1, 'two redemptions created more than one session');
        const handle = handles.find((h) => Boolean(h));
        const allowed = (await f.read(handle)).rows[0];
        strict_1.default.equal(allowed.version, f.publication.versionId);
        strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(allowed.bytes), /Seal kit due Thursday/u);
        strict_1.default.equal(await f.events(invitation.claims.grant, 'disclose'), 1, 'a delivered PDF has no committed access event');
        const proof = await f.pool.query(`SELECT k.account_id FROM platform.contact_access_events ev JOIN platform.contact_sessions s USING(authentication_id)
        JOIN platform.contact_ceremonies c USING(authentication_id) JOIN platform.contact_credentials k ON k.credential_id=s.credential_id
        WHERE ev.event_id=$1 AND c.grant_id=ev.grant_id AND c.consumed_at IS NOT NULL`, [allowed.receipt]);
        strict_1.default.equal(proof.rows[0]?.account_id, recipient, 'the disclosure has no verified named-contact credential');
        await verify('two jobs for the same contact have independent versions and receipts', async () => {
            const sibling = await f.world.create(f.local, { name: 'Other repair for Morgan' }, { recipient: f.morgan });
            const published = await f.publish(sibling.recordId);
            await strict_1.default.rejects(f.issue(f.job.recordId, published.versionId));
            await strict_1.default.rejects(f.issue(sibling.recordId, f.publication.versionId));
            const separate = await f.issue(sibling.recordId, published.versionId);
            const secondHandle = await f.redeem(separate, recipient);
            strict_1.default.ok(secondHandle);
            const own = (await f.read(secondHandle)).rows[0];
            const wrongRead = await f.reader.query('SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)', [
                f.staff.tenantId,
                f.staff.environmentId,
                (0, staff_protocol_js_1.digest)(secondHandle),
                f.realm.generation,
                invitation.claims.grant,
            ]);
            strict_1.default.equal(wrongRead.rowCount, 0, 'the earlier Task read the other publication');
            const wrongTask = await f.reader.query('SELECT * FROM platform.contact_task($1,$2,$3,$4,$5)', [
                f.staff.tenantId,
                f.staff.environmentId,
                (0, staff_protocol_js_1.digest)(secondHandle),
                f.realm.generation,
                invitation.claims.grant,
            ]);
            strict_1.default.equal(wrongTask.rowCount, 0, 'the earlier Task opened the other publication');
            strict_1.default.equal(own.version, published.versionId);
            strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(own.bytes), /Other repair for Morgan/u);
            strict_1.default.equal(await f.events(separate.claims.grant, 'disclose'), 1);
            strict_1.default.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
        });
        await strict_1.default.rejects(f.reader.query('SELECT * FROM platform.staff_sessions'), { code: '42501' });
        await strict_1.default.rejects(f.reader.query('SELECT * FROM platform.document_blobs'), { code: '42501' });
        await verify('withdrawn publication field returns zero bytes', async () => {
            const perm = f.statusField.replace(':field.', ':permission.customer_disclose_');
            const revoke = await f.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1', [perm]);
            strict_1.default.ok(revoke.rowCount);
            try {
                const rows = (await f.read(handle)).rows;
                strict_1.default.equal(rows.reduce((n, r) => n + r.bytes.length, 0), 0, 'reclassified job note disclosed the private marker');
                strict_1.default.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
            }
            finally {
                await f.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [perm]);
            }
        });
        await verify('reassignment of the stored contact withholds an existing session', async () => {
            const setRecipient = async (recipient) => {
                const storage = (await f.pool.query('SELECT platform.document_storage($1,$2) AS storage', [f.staff.tenantId, f.staff.environmentId])).rows[0].storage;
                const e = storage.entities.find((v) => v.entityId === f.link.entityId);
                const r = storage.relations.find((v) => v.relationId === f.link.contactRelationId);
                const physical = (name) => {
                    strict_1.default.match(name, /^[a-z][a-z0-9_]+$/u);
                    return '"' + name + '"';
                };
                await f.pool.query('UPDATE north_star_module.' +
                    physical(e.physicalTableName) +
                    ' SET ' +
                    physical(r.relationColumn.physicalName) +
                    '=$1 WHERE tenant_id=$2 AND environment_id=$3 AND record_id=$4 AND ' +
                    physical(e.legalEntity.column) +
                    '=$5', [
                    recipient,
                    f.staff.tenantId,
                    f.staff.environmentId,
                    f.job.recordId,
                    customer_link_fixture_js_1.company,
                ]);
            };
            await setRecipient(f.taylor);
            try {
                strict_1.default.equal((await f.read(handle)).rowCount, 0, 'a reassigned recipient still received the publication');
            }
            finally {
                await setRecipient(f.morgan);
            }
            strict_1.default.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
        });
        await verify('the reader fixes tenant and environment at its own boundary', async () => {
            const secondTenant = (0, node_crypto_1.randomUUID)(), secondEnvironment = (0, node_crypto_1.randomUUID)();
            await f.pool.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)', [secondTenant]);
            const deployments = [
                [secondTenant, f.staff.environmentId],
                [f.staff.tenantId, secondEnvironment],
            ];
            const before = await f.events(invitation.claims.grant, 'disclose');
            for (const [tenant, env] of deployments) {
                await f.pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)', [tenant, env]);
                await f.pool.query('INSERT INTO platform.contact_realms(tenant_id,environment_id,origin,rp_id,restore_generation) VALUES($1,$2,$3,$4,$5)', [tenant, env, f.realm.origin, f.realm.rpId, f.realm.generation]);
                strict_1.default.equal((await f.reader.query('SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)', [
                    tenant,
                    env,
                    (0, staff_protocol_js_1.digest)(handle),
                    f.realm.generation,
                    invitation.claims.grant,
                ])).rowCount, 0, 'contact session crossed its deployment scope');
            }
            strict_1.default.equal(await f.events(invitation.claims.grant, 'disclose'), before);
        });
        await verify('failed audit withholds the publication', async () => {
            await f.pool.query(`CREATE FUNCTION public.fail_contact_access() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected audit failure'; END $$`);
            await f.pool.query("CREATE TRIGGER reject_read BEFORE INSERT ON platform.contact_access_events FOR EACH ROW WHEN(NEW.event_type='disclose') EXECUTE FUNCTION public.fail_contact_access()");
            try {
                await strict_1.default.rejects(f.read(handle), /injected audit failure/u);
            }
            finally {
                await f.pool.query('DROP TRIGGER reject_read ON platform.contact_access_events');
                await f.pool.query('DROP FUNCTION public.fail_contact_access()');
            }
            strict_1.default.equal(await f.events(invitation.claims.grant, 'disclose'), 1);
        });
        strict_1.default.equal((await f.read(handle, (0, node_crypto_1.randomUUID)())).rowCount, 0);
        await verify('one active predecessor yields one successor', async () => {
            const replacements = await Promise.allSettled([
                f.issue(f.job.recordId, f.publication.versionId, invitation.claims.grant),
                f.issue(f.job.recordId, f.publication.versionId, invitation.claims.grant),
            ]);
            strict_1.default.equal(replacements.filter((r) => r.status === 'fulfilled').length, 1);
            strict_1.default.equal((await f.read(handle)).rowCount, 0, 'reissued predecessor returned bytes');
        });
        await verify('redemption racing revocation cannot leave a usable session', async () => {
            const contested = await f.issue();
            const [winner] = await Promise.all([
                f.redeem(contested, recipient),
                f.staffAction('revoke', f.job.recordId, null, contested.claims.grant),
            ]);
            if (winner)
                strict_1.default.equal((await f.read(winner)).rowCount, 0);
            strict_1.default.equal(await f.redeem(contested, recipient), null);
            strict_1.default.equal(await f.events(contested.claims.grant, 'revoke'), 1);
            strict_1.default.equal(await f.events(contested.claims.grant, 'disclose'), 0);
        });
        const fresh = await f.issue(), h = await f.redeem(fresh, recipient);
        strict_1.default.ok(h);
        await f.staffAction('revoke', f.job.recordId, null, fresh.claims.grant);
        strict_1.default.equal((await f.read(h)).rowCount, 0, 'revoked grant returned bytes');
        const recovery = await f.issue(), old = await f.redeem(recovery, recipient);
        strict_1.default.ok(old);
        await f.enroll(f.job.recordId, 'recover');
        strict_1.default.equal((await f.read(old)).rowCount, 0, 'recovered account kept an old session');
        const timed = await f.issue(), live = await f.redeem(timed, recipient);
        strict_1.default.ok(live);
        const originalClock = (await f.pool.query("SELECT pg_get_functiondef('platform.staff_observed_time()'::regprocedure) AS sql")).rows[0].sql;
        try {
            const deadline = '2099-12-01 10:00:00+00';
            await f.pool.query("UPDATE platform.contact_grants SET issued_at=$2::timestamptz-interval '1 hour',expires_at=$2 WHERE grant_id=$1", [timed.claims.grant, deadline]);
            await f.pool.query("UPDATE platform.contact_sessions SET expires_at=$2::timestamptz+interval '1 hour' WHERE grant_id=$1", [timed.claims.grant, deadline]);
            for (const [time, count] of [
                ['09:59:59.999999', 1],
                ['10:00:00', 0],
                ['10:00:00.000001', 0],
            ]) {
                await f.pool.query(`CREATE OR REPLACE FUNCTION platform.staff_observed_time() RETURNS timestamptz LANGUAGE sql AS $$ SELECT timestamptz '2099-12-01 ${time}+00' $$`);
                strict_1.default.equal((await f.read(live)).rowCount, count, count
                    ? 'live grant was refused before expiry'
                    : 'expired grant returned bytes');
            }
        }
        finally {
            await f.pool.query(originalClock);
        }
        await verify('a round trip to the original release keeps the old grant fenced', async () => {
            const issued = await f.issue(), session = await f.redeem(issued, recipient);
            strict_1.default.ok(session);
            const updated = await f.live({
                kind: 'addRecordType',
                label: 'Counter Ticket',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            });
            strict_1.default.ok(updated);
            strict_1.default.equal((await f.read(session)).rowCount, 0);
            await f.customize.service.rollback();
            strict_1.default.equal((await f.read(session)).rowCount, 0, 'rollback revived an earlier customer grant');
            await strict_1.default.rejects(f.issue(f.job.recordId, f.publication.versionId, issued.claims.grant), 'a fenced predecessor was reissued');
        });
        const fenced = await f.issue(), fh = await f.redeem(fenced, recipient);
        strict_1.default.ok(fh);
        await f.pool.query('UPDATE platform.contact_realms SET restore_generation=$1 WHERE tenant_id=$2 AND environment_id=$3', [(0, node_crypto_1.randomUUID)(), f.staff.tenantId, f.staff.environmentId]);
        strict_1.default.equal((await f.read(fh)).rowCount, 0, 'restore revived an old session');
        strict_1.default.equal((await f.reader.query('SELECT * FROM platform.contact_task($1,$2,$3,$4,$5)', [
            f.staff.tenantId,
            f.staff.environmentId,
            (0, staff_protocol_js_1.digest)(fh),
            f.realm.generation,
            fenced.claims.grant,
        ])).rowCount, 0);
        const restored = (await f.pool.query('SELECT restore_generation FROM platform.contact_realms WHERE tenant_id=$1 AND environment_id=$2', [f.staff.tenantId, f.staff.environmentId])).rows[0].restore_generation;
        strict_1.default.equal((await f.read(fh, restored)).rowCount, 0, 'new restore generation admitted a retained session');
        f.realm.generation = restored;
        await strict_1.default.rejects(f.issue(), 'a restored credential authorized a new invitation');
        await f.enroll(f.job.recordId, 'recover');
        strict_1.default.ok((await f.issue()).claims.grant);
        strict_1.default.equal(await f.events(fenced.claims.grant, 'disclose'), 0);
    });
});
