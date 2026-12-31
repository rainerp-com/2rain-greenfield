/**
 * SIGN-SLOT-CUSTOMIZE-S1: one change with a record type, its contact link, a document
 * template and something to sign, for tests of what a step back never takes away.
 */
export const id = (suffix: string) => 'northstar.app:' + suffix;
export const local = 'custom_hire_docket';
export const entity = id('entity.' + local);
export const relation = id('relation.' + local + '_guarantor');
export const fieldId = id('field.' + local + '_guarantor_signature');
export const templateId = id('template.' + local + '_sheet');
export const revisionId = id('revision.' + local + '_sheet_1');
export const words =
  'By typing my name and pressing Sign I agree to the attached hire docket.';
export const title = 'Hire docket consent';

export const signedDocket = {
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
};
