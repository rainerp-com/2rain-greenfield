"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.signedDesign = signedDesign;
/**
 * SIGNED-MOVE-1: a record type with stages, a printed document, a signature
 * slot and an Accept that waits for it, as one Customize change. The names are
 * test data only.
 */
const id = (suffix) => 'northstar.app:' + suffix;
function signedDesign(local, label, lined) {
    const entity = id('entity.' + local);
    const lines = local + '_lines';
    const templateId = id(`template.${local}_sheet`);
    const slot = id(`field.${local}_customer_signature`);
    const name = id(`field.${local}_name`);
    return {
        slot,
        templateId,
        revisionId: id(`revision.${local}_sheet_1`),
        customer: id(`relation.${local}_customer`),
        printed: [name, ...(lined ? [id(`field.${lines}_description`)] : [])],
        patches: [
            {
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity,
                target: id('entity.party'),
                label: 'Customer',
                recipientScope: 'tenantShared',
                required: false,
            },
            {
                kind: 'declareLifecycle',
                entity,
                initial: 'Quote',
                states: [
                    { label: 'Quote' },
                    { label: 'Offered' },
                    { label: 'Accepted' },
                    { label: 'Closed' },
                ],
                transitions: [
                    { label: 'Offer', from: 'Quote', to: 'Offered' },
                    { label: 'Revise', from: 'Offered', to: 'Quote' },
                    { label: 'Accept', from: 'Offered', to: 'Accepted' },
                    { label: 'Accept at once', from: 'Quote', to: 'Accepted' },
                    { label: 'Close', from: 'Accepted', to: 'Closed' },
                ],
            },
            ...(lined
                ? [
                    {
                        kind: 'addLineTable',
                        entity,
                        label: 'Lines',
                        fields: [{ label: 'Description', type: 'text', required: true }],
                    },
                ]
                : []),
            {
                kind: 'addDocumentTemplateRevision',
                schemaVersion: 'northstar.document-template-revision/v1',
                templateId,
                revisionId: id(`revision.${local}_sheet_1`),
                previousRevisionId: null,
                entityId: entity,
                label,
                documentKind: 'quote',
                headerQueryId: id(`query.${local}_get`),
                identityFieldId: name,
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
                    { kind: 'heading', text: label },
                    { kind: 'field', label: 'Name', fieldId: name },
                    ...(lined
                        ? [
                            {
                                kind: 'table',
                                label: 'Lines',
                                queryId: id(`query.${lines}_list`),
                                parentRelationId: id(`relation.${lines}_parent`),
                                currencyFieldId: null,
                                columns: [
                                    {
                                        fieldId: id(`field.${lines}_description`),
                                        label: 'Description',
                                    },
                                ],
                            },
                        ]
                        : []),
                ],
                pageNumbers: true,
            },
            {
                kind: 'addDocumentField',
                schemaVersion: 'northstar.document-field/v1',
                type: 'signature',
                entityId: entity,
                fieldId: slot,
                label: 'Customer signature',
                source: { kind: 'template', templateId },
                consent: {
                    consentId: id(`consent.${local}`),
                    revision: 1,
                    locale: 'en-CA',
                    title: `${label} consent`,
                    text: 'By typing my name and pressing Sign I agree to the attached document.',
                },
                order: 'sequential',
                signers: [
                    {
                        position: 1,
                        roleId: id(`signer.${local}_customer`),
                        label: 'Customer',
                        party: {
                            kind: 'contact',
                            relationId: id(`relation.${local}_customer`),
                        },
                        capacityLabel: 'Authorized representative',
                    },
                ],
                completion: { kind: 'none' },
            },
            {
                kind: 'guardMove',
                entity,
                action: 'Accept',
                requires: { kind: 'signed', field: slot },
            },
        ],
    };
}
