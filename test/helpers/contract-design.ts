import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  servicePublishesSigningDesign,
  type DebtLedger,
} from './from-blank-debts.js';

const id = (suffix: string) => 'northstar.app:' + suffix;

/**
 * SIGN-HOSTED-PROOF-1. A record type with a customer, a printed document, a
 * signature slot on that document and the link that asks for the signature,
 * all ordinary Customize changes. The names are the test's own.
 */
export const CONTRACT = Object.freeze({
  type: 'Service Agreement',
  local: 'custom_service_agreement',
  recipient: 'Customer',
  template: 'Agreement sheet',
  slot: 'Customer signature',
  link: 'Sign service agreement',
  consent: {
    title: 'Agreement to these terms',
    text: 'By typing my name and pressing Sign I agree to the attached service agreement.',
  },
});
const field = (name: string) => id(`field.${CONTRACT.local}_${name}`);

/** What the owner's seat holds once this design is live (DOC-GRANTS-1). */
export const CONTRACT_PERMISSIONS: readonly (readonly [string, string])[] = [
  ...['view', 'download', 'upload'].map(
    (action) =>
      [
        'northstar.documents:permission.' + action,
        'northstar.documents:resource.attachments',
      ] as const,
  ),
  [
    id('permission.document_attach_' + CONTRACT.local),
    id('entity.' + CONTRACT.local),
  ],
  ...['issue', 'enroll'].map(
    (action) =>
      [
        'northstar.contacts:permission.' + action,
        'northstar.contacts:resource.links',
      ] as const,
  ),
  ...[field('name'), field('terms'), id('field.legal_entity_name')].map(
    (disclosed) =>
      [
        disclosed.replace(':field.', ':permission.customer_disclose_'),
        disclosed,
      ] as const,
  ),
];

/** Publish the design through the installer's Customize service. */
export const publishContractDesign = (
  debts: DebtLedger,
  installed: {
    compiled: unknown;
    databaseUrl: (user: string) => string;
  },
) =>
  servicePublishesSigningDesign(debts, async () => {
    // As the staff fixture's installer-owned writer opens it: no demo identity,
    // so the staff realm can still be bootstrapped afterwards.
    const authoredPath = 'apps/web/release/app.authored.json';
    const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as Record<
      string,
      unknown
    > & { package: { packageId: string } };
    const customize = await openCustomizationService({
      acknowledgement: readUnboundPermissionAcknowledgementFor(
        authoredPath,
        authored.package.packageId,
      ),
      firstPartyAuthored: authored,
      compiledApplication: installed.compiled,
      databaseUrl: installed.databaseUrl('postgres'),
      tenantSlug: 'staff-browser',
      migrationsDirectory: 'db/migrations',
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    });
    try {
      const live = async (change: unknown) => {
        const draft = await customize.service.draft(change, 'visualBuilder');
        assert.equal(draft.status, 'drafted', JSON.stringify(draft));
        await customize.service.approve(draft.patchId);
        await customize.service.activate(draft.patchId);
      };
      const entity = id('entity.' + CONTRACT.local);
      const relation = id(`relation.${CONTRACT.local}_customer`);
      const templateId = id(`template.${CONTRACT.local}_sheet`);
      const revisionId = id(`revision.${CONTRACT.local}_sheet_1`);
      const slotId = field('customer_signature');
      await live({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: CONTRACT.type,
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Terms', type: 'text', required: true },
            ],
          },
          {
            kind: 'addLink',
            entity,
            target: id('entity.party'),
            label: CONTRACT.recipient,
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
            label: CONTRACT.template,
            documentKind: 'contract',
            headerQueryId: id(`query.${CONTRACT.local}_get`),
            identityFieldId: field('name'),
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
              { kind: 'heading', text: CONTRACT.type },
              { kind: 'field', label: 'Agreement', fieldId: field('name') },
              { kind: 'field', label: 'Terms', fieldId: field('terms') },
            ],
            pageNumbers: true,
          },
          {
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            type: 'signature',
            entityId: entity,
            fieldId: slotId,
            label: CONTRACT.slot,
            source: { kind: 'template', templateId },
            consent: {
              consentId: id('consent.' + CONTRACT.local),
              revision: 1,
              locale: 'en-CA',
              ...CONTRACT.consent,
            },
            order: 'sequential',
            signers: [
              {
                position: 1,
                roleId: id('signer.customer'),
                label: CONTRACT.recipient,
                party: { kind: 'contact', relationId: relation },
                capacityLabel: 'Authorized representative',
              },
            ],
            completion: { kind: 'none' },
          },
        ],
      });
      await live(
        draftCustomerLink(
          (await customize.service.targets()).customerLinkTargets ?? [],
          {
            kind: 'declareCustomerLink',
            revisionId,
            label: CONTRACT.link,
            contactRelationId: relation,
            maximumLifetimeHours: 2,
            signatureFieldId: slotId,
          },
        ),
      );
    } finally {
      await customize.close();
    }
  });
