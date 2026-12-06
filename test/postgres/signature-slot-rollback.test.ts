// postgres-suite: postgres-composed-relation-install
/**
 * SIGN-SLOT-CUSTOMIZE slice S1 on PostgreSQL: the Roll back guard runs the
 * same lineage rules as publish, so one click can never bring a consent
 * revision back with new words or delete a signature slot signatures may refer
 * to (design note section 4.1, edges 1 and 2). Rolling back a retire is
 * allowed (same consent, same revision). The revert after a failed activation
 * stays unguarded on purpose (edge 3): a failed activation must stay
 * recoverable. test/evidence/SIGN-SLOT-CUSTOMIZE-S1.expected-red.json names
 * the control.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const local = 'custom_hire_docket';
const entity = id('entity.' + local);
const relation = id('relation.' + local + '_guarantor');
const fieldId = id('field.' + local + '_guarantor_signature');
const templateId = id('template.' + local + '_sheet');
const revisionId = id('revision.' + local + '_sheet_1');
const words =
  'By typing my name and pressing Sign I agree to the attached hire docket.';
const waiver =
  'By typing my name and pressing Sign I agree to the attached hire docket, including the damage waiver.';
const title = 'Hire docket consent';

const amend = (fromRevision: number, revision: number, text: string) => ({
  kind: 'amendSignatureConsent',
  schemaVersion: 'northstar.signature-consent-amend/v1',
  fieldId,
  fromRevision,
  revision,
  locale: 'en-CA',
  title,
  text,
});

type Refusal = { code?: string; message?: string };

test(
  'SIGN-SLOT-CUSTOMIZE-S1: Roll back never deletes a signature slot or lowers its consent',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'signature-slot-rollback',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'signature-slot-rollback',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const live = async (change: unknown) => {
            const draft = await service.draft(change, 'visualBuilder');
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
            assert.equal(
              (await service.status()).activeReleaseRoot,
              draft.releaseRoot,
            );
            return draft.releaseRoot;
          };
          const refusedRollback = async (expected: string) => {
            const before = (await service.status()).activeReleaseRoot;
            await assert.rejects(
              () => service.rollback(),
              (error: Refusal) => {
                assert.equal(
                  error.code,
                  'CUSTOMIZE_SIGNATURE_SLOT_KEPT',
                  `a rollback that breaks a signature lineage rule was not refused: ${String(error.message)}`,
                );
                assert.equal(error.message, expected);
                return true;
              },
              'a rollback lowered a published consent revision or deleted a signature slot',
            );
            assert.equal(
              (await service.status()).activeReleaseRoot,
              before,
              'the refused rollback moved the live release',
            );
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
          await refusedRollback(
            'Rolling back would delete the signature slot “Guarantor signature”, which signatures may refer to; retire the slot instead.',
          );

          // Scenario A: the damage-waiver wording is published as revision 3.
          await live(amend(1, 3, waiver));
          await refusedRollback(
            'Rolling back would return “Hire docket consent” to revision 1 after revision 3 was published; use Change consent wording to save the words you want as a new revision.',
          );

          // A Roll back that returns the same consent is allowed: the retire
          // of the slot is undone (K4).
          const amended = (await service.status()).activeReleaseRoot;
          await live({
            kind: 'retireSignatureSlot',
            schemaVersion: 'northstar.signature-slot-retire/v1',
            fieldId,
          });
          await service.rollback();
          assert.equal(
            (await service.status()).activeReleaseRoot,
            amended,
            'the Roll back of a retire was refused',
          );

          // Edge 3, unguarded on purpose: a failed activation of revision 4
          // is reverted to revision 3 even though that lowers the revision.
          const before = await service.status();
          const drafted = await service.draft(
            amend(3, 4, waiver + ' Updated.'),
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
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
          await assert.rejects(
            service.activate(drafted.patchId),
            /SWAPPED_VERIFICATION_FAILED/u,
          );
          const recovered = await service
            .recover('revert', {
              attemptId: approved.activationAttemptId,
              fence: String(before.activeFence + 1),
            })
            .catch((error: Refusal) =>
              assert.fail(
                `the revert after a failed activation was refused: ${String(error.message)}`,
              ),
            );
          assert.equal(
            recovered.releaseId,
            before.activeReleaseId,
            'the revert after a failed activation was refused',
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
