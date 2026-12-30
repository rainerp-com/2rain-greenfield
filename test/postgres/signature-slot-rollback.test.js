"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-94 (estimate 565 s)
/**
 * SIGN-SLOT-CUSTOMIZE slice S1 on PostgreSQL: the Roll back guard runs the
 * same lineage rules as publish, so one click can never bring a consent
 * revision back with new words or delete a signature slot signatures may refer
 * to (design note section 4.1, edges 1 and 2). Rolling back a retire is
 * allowed (same consent, same revision). The revert after a failed activation
 * stays unguarded on purpose (edge 3): a failed activation must stay
 * recoverable. A staff decision activates through the kernel without
 * Customize (edge 5, fix round 1 F1) and runs the same guard, live release to
 * candidate. test/evidence/SIGN-SLOT-CUSTOMIZE-S1.expected-red.json names the
 * controls.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const postgres_js_1 = require("../helpers/postgres.js");
const id = (suffix) => 'northstar.app:' + suffix;
const local = 'custom_hire_docket';
const entity = id('entity.' + local);
const relation = id('relation.' + local + '_guarantor');
const fieldId = id('field.' + local + '_guarantor_signature');
const templateId = id('template.' + local + '_sheet');
const revisionId = id('revision.' + local + '_sheet_1');
const words = 'By typing my name and pressing Sign I agree to the attached hire docket.';
const waiver = 'By typing my name and pressing Sign I agree to the attached hire docket, including the damage waiver.';
const title = 'Hire docket consent';
const amend = (fromRevision, revision, text) => ({
    kind: 'amendSignatureConsent',
    schemaVersion: 'northstar.signature-consent-amend/v1',
    fieldId,
    fromRevision,
    revision,
    locale: 'en-CA',
    title,
    text,
});
(0, node_test_1.default)('SIGN-SLOT-CUSTOMIZE-S1: Roll back never deletes a signature slot or lowers its consent', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('signature-slot-rollback', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'signature-slot-rollback',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const { service } = opened;
            const live = async (change) => {
                const draft = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
                strict_1.default.equal((await service.status()).activeReleaseRoot, draft.releaseRoot);
                return draft.releaseRoot;
            };
            const refusedRollback = async (expected, harm) => {
                const before = (await service.status()).activeReleaseRoot;
                await strict_1.default.rejects(() => service.rollback(), (error) => {
                    strict_1.default.equal(error.code, 'CUSTOMIZE_SIGNATURE_SLOT_KEPT', `${harm}: ${String(error.message)}`);
                    strict_1.default.equal(error.message, expected);
                    return true;
                }, harm);
                strict_1.default.equal((await service.status()).activeReleaseRoot, before, 'the refused rollback moved the live release');
            };
            // One change: the record type, its contact link, the template and the slot.
            await live({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Hire docket',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text', required: true }],
                    },
                    {
                        kind: 'addLink',
                        entity,
                        target: id('entity.party'),
                        label: 'Guarantor',
                        recipientScope: 'tenantShared',
                        required: false,
                    },
                    {
                        kind: 'addDocumentTemplateRevision',
                        schemaVersion: 'northstar.document-template-revision/v1',
                        templateId,
                        revisionId,
                        previousRevisionId: null,
                        entityId: entity,
                        label: 'Hire docket',
                        documentKind: 'workOrder',
                        headerQueryId: id('query.' + local + '_get'),
                        identityFieldId: id('field.' + local + '_name'),
                        currencyFieldId: null,
                        format: {
                            locale: 'en-CA',
                            timeZone: 'America/Edmonton',
                            currency: 'CAD',
                            dateStyle: 'medium',
                            numberGrouping: true,
                            pageSize: 'LETTER',
                        },
                        layout: [
                            { kind: 'heading', text: 'Hire docket' },
                            {
                                kind: 'field',
                                label: 'Docket',
                                fieldId: id('field.' + local + '_name'),
                            },
                        ],
                        pageNumbers: true,
                    },
                    {
                        kind: 'addDocumentField',
                        schemaVersion: 'northstar.document-field/v1',
                        type: 'signature',
                        entityId: entity,
                        fieldId,
                        label: 'Guarantor signature',
                        source: { kind: 'template', templateId },
                        consent: {
                            consentId: id('consent.' + local + '_guarantor_signature'),
                            revision: 1,
                            locale: 'en-CA',
                            title,
                            text: words,
                        },
                        order: 'sequential',
                        signers: [
                            {
                                position: 1,
                                roleId: id('signer.' + local + '_guarantor'),
                                label: 'Guarantor',
                                party: { kind: 'contact', relationId: relation },
                                capacityLabel: 'Authorized representative',
                            },
                        ],
                        completion: { kind: 'none' },
                    },
                ],
            });
            // Scenario B (section 7.9): the slot was added; Roll back would delete it.
            await refusedRollback('Rolling back would delete the signature slot “Guarantor signature”, which signatures may refer to; retire the slot instead.', 'a rollback deleted a signature slot (R1)');
            // Scenario A: the damage-waiver wording is published as revision 3.
            await live(amend(1, 3, waiver));
            await refusedRollback('Rolling back would return “Hire docket consent” to revision 1 after revision 3 was published; use Change consent wording to save the words you want as a new revision.', 'a rollback lowered a published consent revision (R2)');
            // A Roll back that returns the same consent is allowed: the retire
            // of the slot is undone (K4).
            const amended = (await service.status()).activeReleaseRoot;
            await live({
                kind: 'retireSignatureSlot',
                schemaVersion: 'northstar.signature-slot-retire/v1',
                fieldId,
            });
            await service.rollback();
            strict_1.default.equal((await service.status()).activeReleaseRoot, amended, 'the Roll back of a retire was refused');
            // Edge 5 (fix round 1, F1): a staff decision activates through the
            // kernel without Customize. A candidate drafted at revision 3 is
            // approved, then revision 4 is published with other words; the
            // stale candidate would bring revision 4 back with its own words.
            const stale = await service.draft(amend(3, 4, waiver + ' Stale.'), 'visualBuilder');
            strict_1.default.ok(stale.status === 'drafted', JSON.stringify(stale));
            const staleApproval = await service.approve(stale.patchId);
            await live(amend(3, 4, waiver + ' Current.'));
            // Edge 3, unguarded on purpose: a failed activation of revision 5
            // is reverted to revision 4 even though that lowers the revision.
            const before = await service.status();
            const drafted = await service.draft(amend(4, 5, waiver + ' Updated.'), 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            const approved = await service.approve(drafted.patchId);
            await pool.query(`
            ALTER FUNCTION platform.read_tenant_release_artifacts(uuid) RENAME TO read_all_test_artifacts;
            CREATE FUNCTION platform.read_tenant_release_artifacts(uuid)
            RETURNS TABLE (artifact_kind text, content_hash text, domain_tag text, media_type text, canonical_bytes bytea)
            LANGUAGE sql STABLE AS $fn$
              SELECT artifact.* FROM platform.read_all_test_artifacts($1) AS artifact
               WHERE artifact.artifact_kind <> 'releaseManifest' OR NOT EXISTS (
                 SELECT 1 FROM platform.active_release_pointers AS p JOIN platform.tenant_releases AS r USING (tenant_id, environment_id, release_id)
                  WHERE r.release_id=$1 AND r.content_hash='${drafted.releaseRoot}')
            $fn$`);
            await strict_1.default.rejects(service.activate(drafted.patchId), /SWAPPED_VERIFICATION_FAILED/u);
            const recovered = await service
                .recover('revert', {
                attemptId: approved.activationAttemptId,
                fence: String(before.activeFence + 1),
            })
                .catch((error) => strict_1.default.fail(`the revert after a failed activation was refused: ${String(error.message)}`));
            strict_1.default.equal(recovered.releaseId, before.activeReleaseId, 'the revert after a failed activation was refused');
            // Edge 5, activated: the verifier holds its kernel grants only in a
            // pilot store. This store is a demo, so the pilot grant set is
            // applied with the function the pilot claim runs; it also ends
            // Customize's own writes, so this runs last. Live is revision 4
            // with other words again.
            await pool.query("SELECT north_star_internal.staff_configure_store_writers('pilot')");
            const current = (await service.status()).activeReleaseRoot;
            const scope = (await pool.query(`SELECT tenant_id, environment_id
                 FROM platform.release_activation_attempts
                WHERE activation_attempt_id = $1`, [staleApproval.activationAttemptId])).rows[0];
            const verifier = new pg_1.default.Pool({
                ...connection,
                user: 'north_star_activation_verifier',
            });
            try {
                await strict_1.default.rejects(() => (0, staff_decisions_js_1.activateDecisionAttempt)(verifier, {
                    tenantId: scope.tenant_id,
                    environmentId: scope.environment_id,
                }, staleApproval.activationAttemptId), (error) => {
                    strict_1.default.equal(error.code, 'CUSTOMIZE_SIGNATURE_SLOT_KEPT', `a staff decision activated a candidate that rewords a published consent revision: ${String(error.message)}`);
                    strict_1.default.equal(error.message, 'Consent revision 4 of “Hire docket consent” is already published; change the wording with Change consent wording, which saves it as revision 5.');
                    return true;
                }, 'a staff decision activated a candidate that rewords a published consent revision');
            }
            finally {
                await verifier.end();
            }
            strict_1.default.equal((await service.status()).activeReleaseRoot, current, 'the refused staff activation moved the live release');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
