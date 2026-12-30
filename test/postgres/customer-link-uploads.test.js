"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-273 (estimate 380 s)
/**
 * X14 slice 2 · Submit files. A named, enrolled contact with a live file
 * request stages a photo for a requested slot, the separate scanner process
 * (its own database login) inspects the staged bytes, and publication rechecks
 * the live grant before one clean version is published on the record and
 * counted for exactly that grant, category and version. The dispatcher sees
 * the version, its submitter and can run the X3-guarded Delivered move.
 *
 * Two tenants, two companies in one tenant and several records in one company.
 * Contact calls run as north_star_contact, verdicts as
 * north_star_document_scanner; races use independent connections.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_zlib_1 = require("node:zlib");
const node_test_1 = __importDefault(require("node:test"));
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const contact_http_js_1 = require("../../apps/api/src/contact-http.js");
const contact_upload_http_js_1 = require("../../apps/api/src/contact-upload-http.js");
const staged_scanner_client_js_1 = require("../../apps/api/src/staged-scanner-client.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const id = (suffix) => 'northstar.app:' + suffix;
const local = 'custom_drop_stop';
const stop = id('entity.' + local);
const nameField = id('field.' + local + '_name');
const receiver = id('relation.' + local + '_receiver');
const proof = id('field.' + local + '_delivery_proof');
const photo = id('category.' + local + '_delivery_photo');
const damage = id('category.' + local + '_damage_photo');
const driver = id('category.' + local + '_driver_photo');
const definition = id('link.' + local + '_delivery_photos');
const deliverMessage = 'Add a delivery photo before delivering.';
let seed = 0;
/** A distinct, valid one-pixel PNG per call. */
function png() {
    seed++;
    const chunk = (type, data) => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
        const sum = Buffer.alloc(4);
        sum.writeUInt32BE((0, node_zlib_1.crc32)(body));
        return Buffer.concat([length, body, sum]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(1, 0);
    header.writeUInt32BE(1, 4);
    header[8] = 8;
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', header),
        chunk('IDAT', (0, node_zlib_1.deflateSync)(Buffer.from([0, seed % 256]))),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}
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
const category = (categoryId, label, visibility) => ({
    kind: 'addUploadCategory',
    schemaVersion: 'northstar.document-category/v1',
    entityId: stop,
    fieldId: proof,
    categoryId,
    label,
    contentTypes: ['image/jpeg', 'image/png'],
    maxBytes: 1024 * 1024,
    maxCount: 4,
    required: false,
    retentionClass: 'northstar.documents:retention.manual',
    visibility,
    documentExpiryDate: null,
});
const requestLink = (categoryIds) => ({
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: definition,
    label: 'Send delivery photos',
    entityId: stop,
    contactRelationId: receiver,
    maximumLifetimeHours: 4,
    purpose: { kind: 'submitFiles', fieldId: proof, categoryIds },
});
(0, node_test_1.default)('a named contact submits requested files through the staged scanner', { timeout: 900000 }, async () => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('contact-upload', async (f) => {
        const { tenantId, environmentId } = f.staff;
        await f.live({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Drop Stop',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLink',
                    entity: stop,
                    target: id('entity.party'),
                    label: 'Receiver',
                    recipientScope: 'tenantShared',
                    required: false,
                },
                {
                    kind: 'declareLifecycle',
                    entity: stop,
                    initial: 'Open',
                    states: [{ label: 'Open' }, { label: 'Delivered' }],
                    transitions: [{ label: 'Deliver', from: 'Open', to: 'Delivered' }],
                },
                {
                    kind: 'addDocumentField',
                    schemaVersion: 'northstar.document-field/v1',
                    type: 'files',
                    entityId: stop,
                    fieldId: proof,
                    label: 'Delivery proof',
                    maxCount: 12,
                    required: false,
                    allowedCategoryIds: [photo, damage, driver],
                },
                category(photo, 'Delivery photo', 'customer'),
                category(damage, 'Damage photo', 'customer'),
                category(driver, 'Driver photo', 'internal'),
                requestLink([photo, damage]),
            ],
        });
        // A9: the staff Delivered move is guarded by a photo in the dedicated
        // photo-only field (X3 evidence present).
        const v = formula_validation_js_1.VALIDATION_NODE_VERSION;
        await f.live({
            kind: 'addValidation',
            rule: {
                kind: 'validationRule',
                schemaVersion: v,
                ruleId: id('rule.' + local + '_deliver_guard'),
                targetId: stop,
                boundOperationIds: [id('operation.' + local + '_action_deliver')],
                trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
                absence: { kind: 'validationThreeValued', schemaVersion: v },
                effect: 'refuse',
                existingRecords: 'grandfather',
                message: deliverMessage,
                fieldAnchors: [proof],
                predicate: {
                    schemaVersion: v,
                    kind: 'required',
                    operand: {
                        schemaVersion: v,
                        kind: 'field',
                        fieldId: proof,
                        select: 'value',
                    },
                },
            },
        });
        // The installer grants the issuer upload on the new record type.
        await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
        SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [
            tenantId,
            environmentId,
            f.principalId,
            id('permission.document_attach_' + local),
            stop,
        ]);
        const otherCompany = (0, node_crypto_1.randomUUID)();
        const created = await f.world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
                [id('field.legal_entity_code')]: 'X14-S2',
                [id('field.legal_entity_name')]: 'Second depot',
                [id('field.legal_entity_is_default')]: false,
                [id('field.legal_entity_status')]: id('option.legal_entity_status_active'),
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        const createStop = async (person, co = customer_link_fixture_js_1.company, recordId = (0, node_crypto_1.randomUUID)()) => {
            const result = await f.world.invoke(local + '_create', {
                recordId,
                legalEntityId: co,
                values: { [nameField]: 'Stop ' + recordId.slice(0, 8) },
                relations: { [receiver]: person },
            });
            strict_1.default.ok(result.readBack, JSON.stringify(result));
            return {
                recordId,
                co,
                revision: result.readBack.revision,
            };
        };
        const deliver = async (record) => {
            try {
                const result = await f.world.invoke(local + '_action_deliver', {
                    recordId: record.recordId,
                    expectedRevision: record.revision,
                });
                return result.outcome;
            }
            catch (error) {
                return String(error.message ?? error);
            }
        };
        const storage = (await f.pool.query(`SELECT ent->>'physicalTableName' AS tab, rel #>> '{relationColumn,physicalName}' AS col,
          ent #>> '{legalEntity,column}' AS company FROM platform.document_storage($1,$2) storage,
          jsonb_array_elements(storage->'entities') ent,jsonb_array_elements(storage->'relations') rel
          WHERE ent->>'entityId'=$3 AND rel->>'relationId'=$4`, [tenantId, environmentId, stop, receiver])).rows[0];
        for (const identifier of Object.values(storage))
            strict_1.default.match(String(identifier), /^[a-z][a-z0-9_]+$/u);
        const assign = (record, person) => f.pool.query(`UPDATE north_star_module."${storage.tab}" SET "${storage.col}"=$1
          WHERE tenant_id=$2 AND environment_id=$3 AND "${storage.company}"=$4 AND record_id=$5`, [person, tenantId, environmentId, record.co, record.recordId]);
        // Contacts enroll once per company; requests are separate grants.
        await f.enroll();
        const first = await createStop(f.morgan);
        const taylorStop = await createStop(f.taylor);
        await f.enroll(taylorStop.recordId, 'enroll-start', customer_link_fixture_js_1.company, definition);
        const remote = await createStop(f.morgan, otherCompany);
        await f.enroll(remote.recordId, 'enroll-start', otherCompany, definition);
        const request = async (record, prior = null) => {
            const result = await f.staffAction(prior ? 'reissue' : 'issue', record.recordId, null, prior, record.co, definition);
            strict_1.default.ok(result.contactInvitation);
            const token = new URLSearchParams(new URL(result.contactInvitation).hash.slice(1)).get('invite');
            return {
                url: result.contactInvitation,
                claims: f.identity.invitations.read(token, f.realm.origin),
            };
        };
        const open = async (record, person = f.morgan) => {
            const invitation = await request(record);
            const handle = await f.redeem(invitation, await f.account(person, record.co), record.co);
            strict_1.default.ok(handle, 'the named contact redeemed the file request');
            return { handle, grant: invitation.claims.grant, record };
        };
        const scope = (s, t = tenantId, e = environmentId) => [
            t,
            e,
            (0, staff_protocol_js_1.digest)(s.handle),
            f.realm.generation,
            s.grant,
        ];
        const stage = async (s, key, slot, bytes, t = tenantId, e = environmentId) => (await f.reader.query('SELECT * FROM platform.contact_upload_stage($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [...scope(s, t, e), key, slot, 'photo.png', 'image/png', bytes])).rows[0];
        const scan = (staged, bytes) => f.stagedScanner.scanStaged({
            tenantId,
            environmentId,
            principalId: staged.principal,
            uploadId: staged.upload,
            digest: createDigest(bytes),
        }, AbortSignal.timeout(30000));
        const publish = async (s, key, policy = f.stagedScanner.policyVersion) => (await f.reader.query('SELECT platform.contact_upload_publish($1,$2,$3,$4,$5,$6,$7) AS receipt', [...scope(s), key, policy])).rows[0].receipt;
        const status = async (s) => (await f.reader.query('SELECT * FROM platform.contact_upload_status($1,$2,$3,$4,$5)', scope(s))).rows;
        const submit = async (s, slot, bytes = png()) => {
            const key = (0, node_crypto_1.randomUUID)();
            const staged = await stage(s, key, slot, bytes);
            strict_1.default.ok(staged, 'staged');
            strict_1.default.equal(await scan(staged, bytes), true, 'clean verdict');
            return { key, receipt: await publish(s, key), bytes };
        };
        const versions = async (record) => (await f.pool.query(`SELECT count(*)::int AS count FROM platform.document_versions
            WHERE entity_id=$1 AND record_id=$2 AND owner_scope=$3 AND field_id=$4`, [stop, record.recordId, record.co, proof])).rows[0].count;
        const submissions = async (grant) => (await f.pool.query('SELECT count(*)::int AS count FROM platform.contact_submissions WHERE grant_id=$1', [grant])).rows[0].count;
        const held = async (grant) => (await f.pool.query(`SELECT count(*)::int AS count,coalesce(sum(z.byte_length),0)::int AS bytes
            FROM platform.contact_upload_stages y JOIN platform.document_upload_staging z USING(tenant_id,environment_id,upload_id)
            WHERE y.grant_id=$1 AND z.retired_at IS NULL`, [grant])).rows[0];
        const staffUpload = (record, bytes = png()) => f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.upload(view, {
            surfaceId: id('surface.' + local + '_detail'),
            recordId: record.recordId,
            companyId: customer_link_fixture_js_1.company,
        }, {
            retryKey: (0, node_crypto_1.randomUUID)(),
            fieldId: proof,
            categoryId: photo,
            contentType: 'image/png',
            fileName: 'driver.png',
        }, async () => bytes, new AbortController().signal));
        const allVersions = async () => (await f.pool.query('SELECT count(*)::int AS count FROM platform.document_versions WHERE entity_id=$1', [stop])).rows[0].count;
        await verify('the issuer reviews a file request without a publication', async () => {
            const review = await f
                .staffAction('issue', first.recordId, f.publication.versionId, null, customer_link_fixture_js_1.company, definition)
                .catch(() => null);
            strict_1.default.equal(review, null, 'a file request accepted a publication');
        });
        const main = await open(first);
        await verify('a clean, requested photo publishes once with its receipt', async () => {
            strict_1.default.match(await deliver(first), new RegExp(deliverMessage, 'u'));
            const before = await f.events(main.grant, 'submit');
            const done = await submit(main, photo);
            strict_1.default.ok(done.receipt, 'a clean requested photo was refused');
            strict_1.default.equal(done.receipt.category, photo);
            strict_1.default.equal(await versions(first), 1);
            strict_1.default.equal(await f.events(main.grant, 'submit'), before + 1);
            const version = await f.pool.query('SELECT actor_id,category_id,scan_policy_version,generated_source FROM platform.document_versions WHERE version_id=$1', [done.receipt.version]);
            strict_1.default.deepEqual(version.rows[0], {
                actor_id: await f.account(f.morgan),
                category_id: photo,
                scan_policy_version: 'clamd/ci-fixture',
                generated_source: null,
            });
            const slots = await status(main);
            strict_1.default.deepEqual(slots.map((slot) => [slot.category, slot.receipt?.version ?? null]), [
                [photo, done.receipt.version],
                [damage, null],
            ], 'one slot of two is complete');
            // Retry after commit: the same key returns the contact's own receipt.
            strict_1.default.deepEqual(await publish(main, done.key), done.receipt);
            const again = await stage(main, done.key, photo, done.bytes);
            strict_1.default.deepEqual(again?.receipt, done.receipt);
            strict_1.default.equal(await versions(first), 1, 'a retry published twice');
            strict_1.default.equal(await submissions(main.grant), 1);
            // Slice 1's read refuses a file request's session (no publication).
            const read = await f.reader.query('SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)', scope(main));
            strict_1.default.equal(read.rowCount, 0, 'a file request disclosed a file');
            // A second photo for a filled slot is refused at staging.
            strict_1.default.equal(await stage(main, (0, node_crypto_1.randomUUID)(), photo, png()), undefined);
            // X3: the customer's published photo is evidence for Delivered.
            strict_1.default.equal(await deliver(first), 'succeeded');
        });
        await verify('pending and rejected scans never publish', async () => {
            const pending = (0, node_crypto_1.randomUUID)(), bytes = png();
            strict_1.default.ok(await stage(main, pending, damage, bytes));
            strict_1.default.equal(await publish(main, pending), null, 'a pending scan published');
            f.scan.reply = 'stream: Eicar-Test-Signature FOUND\0';
            try {
                const rejected = (0, node_crypto_1.randomUUID)(), infected = png();
                const staged = await stage(main, rejected, damage, infected);
                strict_1.default.ok(staged);
                strict_1.default.equal(await scan(staged, infected), false);
                strict_1.default.equal(await publish(main, rejected), null, 'a rejected upload published');
                strict_1.default.equal(await stage(main, rejected, damage, infected), undefined);
            }
            finally {
                f.scan.reply = 'stream: OK\0';
            }
            strict_1.default.equal(await versions(first), 1, 'a rejected upload created a version');
            strict_1.default.equal(await submissions(main.grant), 1);
        });
        await verify('an unavailable scanner prevents publication', async () => {
            f.scan.reply = 'unexpected';
            try {
                const key = (0, node_crypto_1.randomUUID)(), bytes = png();
                const staged = await stage(main, key, damage, bytes);
                strict_1.default.ok(staged);
                await strict_1.default.rejects(scan(staged, bytes), { status: 503 });
                strict_1.default.equal(await publish(main, key), null);
                const offline = (0, staged_scanner_client_js_1.stagedScannerClient)('/nonexistent/scanner', 'ci-fixture');
                await strict_1.default.rejects(offline.scanStaged({
                    tenantId,
                    environmentId,
                    principalId: staged.principal,
                    uploadId: staged.upload,
                    digest: createDigest(bytes),
                }, AbortSignal.timeout(5000)), { status: 503 });
                strict_1.default.equal(await publish(main, key), null);
            }
            finally {
                f.scan.reply = 'stream: OK\0';
            }
            strict_1.default.equal(await versions(first), 1, 'publication without a scanner');
        });
        await verify('an unrequested or internal category never satisfies completion', async () => {
            strict_1.default.equal(await stage(main, (0, node_crypto_1.randomUUID)(), driver, png()), undefined, 'internal category staged');
            strict_1.default.equal(await stage(main, (0, node_crypto_1.randomUUID)(), id('category.custom_bench_card_other'), png()), undefined);
            strict_1.default.equal(await versions(first), 1);
            strict_1.default.ok((await status(main)).some((slot) => slot.receipt === null));
        });
        await verify('a sibling grant never publishes another grant’s stage', async () => {
            const sibling = await open(first);
            const key = (0, node_crypto_1.randomUUID)(), bytes = png();
            const staged = await stage(main, key, damage, bytes);
            strict_1.default.ok(staged);
            strict_1.default.equal(await scan(staged, bytes), true);
            strict_1.default.equal(await publish(sibling, key), null, 'a sibling grant published another grant’s stage');
            strict_1.default.equal(await submissions(sibling.grant), 0);
            // The session is bound to its own grant: naming another grant fails.
            strict_1.default.equal(await publish({ ...sibling, grant: main.grant }, key), null);
            strict_1.default.equal(await versions(first), 1);
            // The staging grant itself can still complete its slot.
            strict_1.default.ok(await publish(main, key));
            strict_1.default.equal(await versions(first), 2);
            strict_1.default.ok((await status(main)).every((slot) => slot.receipt !== null), 'both requested slots complete');
            strict_1.default.ok((await status(sibling)).every((slot) => slot.receipt === null));
        });
        await verify('a second contact never completes another contact’s request', async () => {
            const taylor = await open(taylorStop, f.taylor);
            const done = await submit(taylor, photo);
            strict_1.default.ok(done.receipt);
            strict_1.default.equal(await versions(taylorStop), 1);
            strict_1.default.equal(await submissions(main.grant), 2);
            const pending = await open(await createStop(f.morgan));
            strict_1.default.ok((await status(pending)).every((slot) => slot.receipt === null));
            // Taylor's session cannot read or use Morgan's request.
            strict_1.default.equal(await stage({ ...taylor, grant: pending.grant }, (0, node_crypto_1.randomUUID)(), photo, png()), undefined);
            strict_1.default.deepEqual(await status({ ...taylor, grant: pending.grant }), []);
        });
        await verify('a prior staff photo satisfies Delivered while the customer request stays open', async () => {
            const staffed = await createStop(f.morgan);
            const customer = await open(staffed);
            await staffUpload(staffed);
            strict_1.default.equal(await deliver(staffed), 'succeeded');
            strict_1.default.ok((await status(customer)).every((slot) => slot.receipt === null), 'a staff photo completed the customer request');
            strict_1.default.equal(await submissions(customer.grant), 0);
        });
        await verify('Revocation during scan leaves zero published versions', async () => {
            const target = await createStop(f.morgan);
            const s = await open(target);
            const key = (0, node_crypto_1.randomUUID)(), bytes = png();
            const pending = await stage(s, (0, node_crypto_1.randomUUID)(), damage, png());
            strict_1.default.ok(pending);
            const staged = await stage(s, key, photo, bytes);
            strict_1.default.ok(staged);
            let release;
            f.scan.hold = new Promise((resolve) => (release = resolve));
            try {
                const inspected = f.scan.inspected;
                const verdict = scan(staged, bytes);
                while (f.scan.inspected === inspected ||
                    !(await scanWaiting(f.pool)))
                    await new Promise((resolve) => setTimeout(resolve, 50));
                await f.staffAction('revoke', target.recordId, null, s.grant, customer_link_fixture_js_1.company, definition);
                release();
                strict_1.default.equal(await verdict, true);
            }
            finally {
                f.scan.hold = undefined;
                release();
            }
            strict_1.default.equal(await publish(s, key), null, 'Revocation during scan published a version');
            strict_1.default.equal(await versions(target), 0, 'Revocation during scan published a version');
            strict_1.default.equal(await submissions(s.grant), 0);
            // Revocation freed the grant's unpublished stage (the one under the
            // running scan was skipped and expires with the grant).
            strict_1.default.equal((await f.pool.query('SELECT FROM platform.document_upload_staging WHERE upload_id=$1 AND retired_at IS NOT NULL', [pending.upload])).rowCount, 1, 'a revoked grant kept its staged bytes');
            strict_1.default.ok((await f.events(s.grant, 'refuse')) >= 1);
            // A retry after revocation reads no receipt either.
            strict_1.default.deepEqual(await status(s), []);
        });
        await verify('two clean uploads for one slot fill it once', async () => {
            const target = await createStop(f.morgan);
            const s = await open(target);
            // A newer upload for a slot retires the slot's earlier stage.
            const replaced = await stage(s, (0, node_crypto_1.randomUUID)(), photo, png());
            strict_1.default.ok(replaced);
            const firstKey = (0, node_crypto_1.randomUUID)(), firstBytes = png();
            const first = await stage(s, firstKey, photo, firstBytes);
            strict_1.default.ok(first);
            strict_1.default.equal((await f.pool.query('SELECT FROM platform.document_upload_staging WHERE upload_id=$1 AND retired_at IS NOT NULL', [replaced.upload])).rowCount, 1, 'a replaced stage kept its bytes');
            // A stage held by its running scan is not retired, so a second upload
            // for the same slot stages beside it and both scan clean.
            const secondKey = (0, node_crypto_1.randomUUID)(), secondBytes = png();
            let second;
            let release;
            f.scan.hold = new Promise((resolve) => (release = resolve));
            try {
                const inspected = f.scan.inspected;
                const verdict = scan(first, firstBytes);
                while (f.scan.inspected === inspected || !(await scanWaiting(f.pool)))
                    await new Promise((resolve) => setTimeout(resolve, 50));
                second = await stage(s, secondKey, photo, secondBytes);
                release();
                strict_1.default.equal(await verdict, true);
            }
            finally {
                f.scan.hold = undefined;
                release();
            }
            strict_1.default.ok(second, 'a second upload stages while the first is scanned');
            // The first fills the slot while the second's scan still holds its
            // stage, so publication cannot retire it; only the slot check stands
            // between the second clean verdict and a second submission.
            const settle = (key) => publish(s, key).then((receipt) => (receipt ? 'published' : 'refused'), (error) => 'failed: ' + error.message);
            const outcomes = [];
            f.scan.hold = new Promise((resolve) => (release = resolve));
            try {
                const inspected = f.scan.inspected;
                const verdict = scan(second, secondBytes);
                while (f.scan.inspected === inspected || !(await scanWaiting(f.pool)))
                    await new Promise((resolve) => setTimeout(resolve, 50));
                outcomes.push(await settle(firstKey));
                release();
                strict_1.default.equal(await verdict, true);
            }
            finally {
                f.scan.hold = undefined;
                release();
            }
            outcomes.push(await settle(secondKey));
            strict_1.default.deepEqual(outcomes.sort(), ['published', 'refused'], 'two uploads filled one slot');
            strict_1.default.equal(await versions(target), 1);
            strict_1.default.equal(await submissions(s.grant), 1);
            strict_1.default.equal(await f.events(s.grant, 'submit'), 1);
            strict_1.default.equal((await held(s.grant)).count, 0, 'a filled slot kept a stage');
        });
        await verify('FILE-OFF-1: a file that is taken off gives the customer its place; the customer keeps the receipt', async () => {
            await (0, count_books_world_js_1.openStockDifferences)(f.pool, true, 'takeOffFiles');
            const target = await createStop(f.morgan);
            const at = {
                surfaceId: id('surface.' + local + '_detail'),
                recordId: target.recordId,
                companyId: customer_link_fixture_js_1.company,
            };
            const off = (linkId) => f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.turnFile(view, at, {
                linkId,
                off: true,
                reason: 'wrong stop',
                seen: 0,
            }));
            const [one] = [
                await staffUpload(target),
                await staffUpload(target),
                await staffUpload(target),
                await staffUpload(target),
            ];
            const s = await open(target);
            strict_1.default.equal((await submit(s, photo)).receipt, null, 'a fifth of 4');
            await off(one.linkId);
            const sent = (await submit(s, photo)).receipt;
            strict_1.default.ok(sent, 'the freed place is not given to the customer');
            // Nobody of the company added it, so who holds all rights takes it off.
            const { rows } = await f.pool.query('SELECT link_id::text AS link FROM platform.document_versions WHERE version_id=$1', [sent.version]);
            await off(rows[0].link);
            strict_1.default.equal((await status(s)).find(({ category: slot }) => slot === photo)
                ?.receipt?.version, sent.version, 'the customer lost the receipt of what was sent');
        });
        await verify('a contact’s repeated rejected uploads never block a staff upload', async () => {
            const target = await createStop(f.morgan);
            // Exactly the category's 1 MB limit.
            const large = () => {
                const head = png();
                return Buffer.concat([
                    head,
                    (0, node_crypto_1.randomBytes)(1024 * 1024 - head.length),
                ]);
            };
            const rejectAll = async (s, attempts) => {
                f.scan.reply = 'stream: Eicar-Test-Signature FOUND\0';
                try {
                    const staged = [];
                    for (let attempt = 0; attempt < attempts; attempt++) {
                        const bytes = large();
                        const one = await stage(s, (0, node_crypto_1.randomUUID)(), attempt % 2 ? damage : photo, bytes);
                        if (one)
                            strict_1.default.equal(await scan(one, bytes), false);
                        staged.push(Boolean(one));
                    }
                    return staged;
                }
                finally {
                    f.scan.reply = 'stream: OK\0';
                }
            };
            // A contact may replace a rejected file; the grant holds one staged
            // file per open slot, and revocation frees them.
            const s = await open(target);
            strict_1.default.deepEqual(await rejectAll(s, 6), [true, true, true, true, true, true], 'a contact could not replace a rejected file');
            strict_1.default.deepEqual(await held(s.grant), { count: 2, bytes: 2 * 1024 * 1024 }, 'a grant held more than one staged file per open slot');
            await f.staffAction('revoke', target.recordId, null, s.grant, customer_link_fixture_js_1.company, definition);
            strict_1.default.equal((await held(s.grant)).count, 0);
            // Staff uploads in progress hold the pool but for room for two of
            // the contact's files; the contact never takes that room.
            const pooled = async () => (await f.pool.query('SELECT coalesce(sum(byte_length),0) AS bytes FROM platform.document_upload_staging WHERE (tenant_id,environment_id)=($1,$2)', [tenantId, environmentId])).rows[0].bytes;
            const room = 40 * 1024 * 1024 - 2 * 1024 * 1024 - Number(await pooled());
            const filler = await f.pool.query(`INSERT INTO platform.document_upload_staging(tenant_id,environment_id,upload_id,principal_id,owner_scope,entity_id,
              record_id,field_id,category_id,file_name,content_type,digest,bytes)
            SELECT $1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,$8,'held.png','image/png',encode(sha256(b),'hex'),b
            FROM (SELECT decode(repeat('00',n),'hex') AS b FROM unnest($9::int[]) n) x RETURNING upload_id`, [
                tenantId,
                environmentId,
                f.principalId,
                customer_link_fixture_js_1.company,
                stop,
                target.recordId,
                proof,
                photo,
                [Math.floor(room / 2), room - Math.floor(room / 2)],
            ]);
            try {
                await rejectAll(await open(target), 3);
                const stored = await staffUpload(target).then(() => 'stored', (error) => error.message);
                strict_1.default.equal(stored, 'stored', 'a contact’s rejected uploads blocked a staff upload');
            }
            finally {
                await f.pool.query('UPDATE platform.document_upload_staging SET bytes=NULL,retired_at=clock_timestamp() WHERE upload_id=ANY($1::uuid[])', [filler.rows.map((row) => row.upload_id)]);
            }
        });
        await verify('a demo verdict, another scanner policy or a new policy epoch never publishes', async () => {
            const target = await createStop(f.morgan);
            const s = await open(target);
            const staged = async () => {
                const key = (0, node_crypto_1.randomUUID)(), bytes = png();
                const one = await stage(s, key, photo, bytes);
                strict_1.default.ok(one);
                return { key, bytes, one };
            };
            // A verdict recorded under the local demo policy.
            const demo = await staged();
            await f.pool.query('SELECT platform.record_document_scan($1,$2,$3,$4,$5,$6,true)', [
                tenantId,
                environmentId,
                demo.one.principal,
                demo.one.upload,
                createDigest(demo.bytes),
                'northstar.document-scanner.local-demo/v1',
            ]);
            strict_1.default.equal(await publish(s, demo.key, 'northstar.document-scanner.local-demo/v1'), null, 'the demo scanner policy published');
            // A clean verdict, presented under another scanner policy.
            const other = await staged();
            strict_1.default.equal(await scan(other.one, other.bytes), true);
            strict_1.default.equal(await publish(s, other.key, 'clamd/another-policy'), null, 'a verdict under another scanner policy published');
            // A policy change between stage and publish.
            const epoch = await staged();
            strict_1.default.equal(await scan(epoch.one, epoch.bytes), true);
            await f.pool.query('UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE (tenant_id,environment_id)=($1,$2)', [tenantId, environmentId]);
            strict_1.default.equal(await publish(s, epoch.key), null, 'a stage from an earlier policy epoch published');
            strict_1.default.equal(await versions(target), 0);
            strict_1.default.ok((await submit(s, photo)).receipt);
            strict_1.default.equal(await versions(target), 1);
        });
        await verify('reassignment and withdrawn issuer authority stop publication', async () => {
            const target = await createStop(f.morgan);
            const s = await open(target);
            const stagedScan = async () => {
                const key = (0, node_crypto_1.randomUUID)(), bytes = png();
                const staged = await stage(s, key, photo, bytes);
                strict_1.default.ok(staged);
                strict_1.default.equal(await scan(staged, bytes), true);
                return key;
            };
            const reassigned = await stagedScan();
            await assign(target, f.taylor);
            strict_1.default.equal(await publish(s, reassigned), null, 'reassigned recipient published');
            await assign(target, f.morgan);
            const withdrawn = await stagedScan();
            const revoked = await f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
           WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') AND revoked_at IS NULL
           RETURNING role_id`, [tenantId, environmentId]);
            strict_1.default.ok(revoked.rowCount);
            try {
                strict_1.default.equal(await publish(s, withdrawn), null, 'withdrawn issuer authority published');
            }
            finally {
                await f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
             WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') AND role_id=ANY($3::uuid[])`, [tenantId, environmentId, revoked.rows.map((r) => r.role_id)]);
            }
            strict_1.default.equal(await versions(target), 0);
            // The policy change also retired the stage's authority epoch. The
            // surviving grant completes with a fresh upload once authority returns.
            strict_1.default.equal(await publish(s, withdrawn), null);
            strict_1.default.ok((await submit(s, photo)).receipt);
            strict_1.default.equal(await versions(target), 1);
        });
        await verify('the company ceiling holds for a contact enrolled in two companies', async () => {
            // The same record ID in both companies, the second depot's first.
            const shared = (0, node_crypto_1.randomUUID)();
            const there = await createStop(f.morgan, otherCompany, shared);
            const here = await createStop(f.morgan, customer_link_fixture_js_1.company, shared);
            const s = await open(here);
            const remoteSession = await open(there);
            const key = (0, node_crypto_1.randomUUID)(), bytes = png();
            const staged = await stage(s, key, photo, bytes);
            strict_1.default.ok(staged);
            strict_1.default.equal(await scan(staged, bytes), true);
            await assign(here, f.taylor);
            strict_1.default.equal(await publish(s, key), null, 'a reassigned record received a published version through another company');
            strict_1.default.equal(await versions(here), 0, 'a reassigned record received a published version through another company');
            // The other company's account and grant act only in that company.
            strict_1.default.notEqual(await f.account(f.morgan, otherCompany), await f.account(f.morgan));
            strict_1.default.equal(await publish({ ...remoteSession, grant: s.grant }, key), null);
            const done = await submit(remoteSession, photo);
            strict_1.default.ok(done.receipt);
            strict_1.default.equal(await versions(there), 1);
            strict_1.default.equal(await versions(here), 0);
        });
        await verify('a session never crosses tenant or environment', async () => {
            const target = await createStop(f.morgan);
            const s = await open(target);
            const secondTenant = (0, node_crypto_1.randomUUID)(), secondEnvironment = (0, node_crypto_1.randomUUID)();
            await f.pool.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)', [secondTenant]);
            for (const [tenant, env] of [
                [secondTenant, environmentId],
                [tenantId, secondEnvironment],
            ]) {
                await f.pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text) ON CONFLICT DO NOTHING', [tenant, env]);
                strict_1.default.equal(await stage(s, (0, node_crypto_1.randomUUID)(), photo, png(), tenant, env), undefined);
                strict_1.default.equal((await f.reader.query('SELECT * FROM platform.contact_upload_status($1,$2,$3,$4,$5)', scope(s, tenant, env))).rowCount, 0);
            }
            strict_1.default.equal(await versions(target), 0);
        });
        await verify('the phone page uploads through the served contact origin', async () => {
            const target = await createStop(f.morgan);
            const s = await open(target);
            const server = (0, node_http_1.createServer)((0, contact_http_js_1.contactHandler)({ ...f.realm, tenantId, environmentId }, f.reader, () => Promise.reject(new Error('no ceremony in this test')), [], (0, contact_upload_http_js_1.contactUploads)({ ...f.realm, tenantId, environmentId }, f.reader, f.stagedScanner)));
            await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
            try {
                const page = await call(server, 'GET', '/task/' + s.grant, s.handle);
                strict_1.default.equal(page.status, 200);
                strict_1.default.match(page.body, /<h1>Send delivery photos<\/h1>/u);
                strict_1.default.match(page.body, /capture="environment"/u);
                strict_1.default.match(page.body, /<script src="\/contact-upload.js" defer>/u);
                const csrf = /<meta name="csrf" content="([^"]+)">/u.exec(page.body)[1];
                const script = await call(server, 'GET', '/contact-upload.js', s.handle);
                strict_1.default.match(script.body, /x-upload-key/u);
                const bytes = png();
                const headers = {
                    'content-type': 'image/png',
                    'x-contact-csrf': csrf,
                    'x-upload-category': photo,
                    'x-upload-name': encodeURIComponent('dock photo.png'),
                };
                const forged = await call(server, 'POST', '/upload/' + s.grant, s.handle, bytes, {
                    ...headers,
                    'x-contact-csrf': 'forged',
                    'x-upload-key': (0, node_crypto_1.randomUUID)(),
                });
                strict_1.default.equal(forged.status, 403);
                f.scan.reply = 'unexpected';
                try {
                    const offline = await call(server, 'POST', '/upload/' + s.grant, s.handle, bytes, {
                        ...headers,
                        'x-upload-key': (0, node_crypto_1.randomUUID)(),
                    });
                    strict_1.default.equal(offline.status, 503);
                }
                finally {
                    f.scan.reply = 'stream: OK\0';
                }
                strict_1.default.equal(await versions(target), 0, 'an unavailable scanner published');
                // A forged cookie and its matching csrf value hold no upload slot:
                // both are refused before any body byte is read.
                const forgedHandle = (0, node_crypto_1.randomBytes)(32).toString('base64url');
                const holders = [0, 1].map(() => holdOpen(server, '/upload/' + s.grant, forgedHandle, {
                    ...headers,
                    'x-contact-csrf': (0, staff_protocol_js_1.csrf)(forgedHandle),
                    'x-upload-key': (0, node_crypto_1.randomUUID)(),
                }));
                const refusals = await Promise.race([
                    Promise.all(holders.map((holder) => holder.status)),
                    new Promise((resolve) => setTimeout(resolve, 3000, null)),
                ]);
                const key = (0, node_crypto_1.randomUUID)();
                const sent = await call(server, 'POST', '/upload/' + s.grant, s.handle, bytes, {
                    ...headers,
                    'x-upload-key': key,
                });
                holders.forEach((holder) => holder.close());
                strict_1.default.equal(sent.status, 200, 'a forged session held an upload slot · ' + sent.body);
                strict_1.default.deepEqual(refusals, [403, 403]);
                const receipt = JSON.parse(sent.body);
                strict_1.default.equal(receipt.fileName, 'dock photo.png');
                const retry = await call(server, 'POST', '/upload/' + s.grant, s.handle, bytes, {
                    ...headers,
                    'x-upload-key': key,
                });
                strict_1.default.deepEqual(JSON.parse(retry.body), receipt);
                strict_1.default.equal(await versions(target), 1);
                const after = await call(server, 'GET', '/task/' + s.grant, s.handle);
                strict_1.default.ok(after.body.includes('receipt ' + receipt.receipt));
                // Staff: the photo is on the Record, its submitter in the activity.
                const access = await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.contactAccess(view, {
                    surfaceId: id('surface.' + local + '_detail'),
                    recordId: target.recordId,
                    companyId: customer_link_fixture_js_1.company,
                }));
                const submitted = access.events.find((e) => e.event === 'submit');
                strict_1.default.ok(submitted, JSON.stringify(access.events));
                strict_1.default.equal(submitted.actorLabel, 'Morgan Ellison');
                strict_1.default.ok(access.commands.some((c) => c.definitionId === definition && c.request));
                const files = await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.list(view, {
                    surfaceId: id('surface.' + local + '_detail'),
                    recordId: target.recordId,
                    companyId: customer_link_fixture_js_1.company,
                }));
                strict_1.default.deepEqual(files.map((file) => [file.categoryId, file.fileName]), [[photo, 'dock photo.png']]);
            }
            finally {
                await new Promise((resolve) => server.close(() => resolve()));
            }
        });
        strict_1.default.ok((await allVersions()) >= 1 && f.scan.inspected > 0, 'the scanner inspected the staged bytes');
    });
});
function createDigest(bytes) {
    return (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
}
async function scanWaiting(pool) {
    const { rows } = await pool.query("SELECT EXISTS(SELECT FROM pg_stat_activity WHERE usename='north_star_document_scanner' AND state='idle in transaction') AS waiting");
    return rows[0].waiting;
}
function call(server, method, path, handle, body, headers = {}) {
    const address = server.address();
    return new Promise((resolve, reject) => {
        const req = (0, node_http_1.request)({
            host: '127.0.0.1',
            port: address.port,
            method,
            path,
            headers: {
                host: 'contact.customer.test',
                origin: 'https://contact.customer.test',
                cookie: '__Host-contact-session=' + handle,
                ...headers,
            },
        }, (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => resolve({
                status: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString('utf8'),
            }));
            res.on('error', reject);
        });
        req.on('error', reject);
        req.end(body);
    });
}
/** A POST that sends its headers and a first chunk, then never finishes. */
function holdOpen(server, path, handle, headers) {
    const address = server.address();
    const req = (0, node_http_1.request)({
        host: '127.0.0.1',
        port: address.port,
        method: 'POST',
        path,
        headers: {
            host: 'contact.customer.test',
            origin: 'https://contact.customer.test',
            cookie: '__Host-contact-session=' + handle,
            'content-length': String(1024 * 1024),
            ...headers,
        },
    });
    const status = new Promise((resolve) => {
        req.on('response', (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
        });
        req.on('error', () => resolve(-1));
    });
    req.write(Buffer.alloc(16));
    return { status, close: () => req.destroy() };
}
