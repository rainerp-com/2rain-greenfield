import { JOURNAL_INQUIRY_BINDING, JOURNAL_INQUIRY_CAPABILITY, } from '../../../canonical-model/src/ledger-report.js';
export function journalInquiryQueries(namespace, owner, periodBoundaryQuery) {
    const id = (kind, local) => `${namespace}:${kind}.${local}`;
    const ref = (kind, targetId) => ({
        kind,
        targetId,
        schemaVersion: 'v6',
    });
    const permissionId = reportPermissionId(namespace);
    // JOB-PROFITABILITY-2: the income statement and balance sheet, each beside
    // the period before it, are two more outputs of the same read model.
    return [
        ['trialBalance', 'bookkeeping_trial_balance'],
        ['generalLedger', 'bookkeeping_gl_detail'],
        ['incomeStatement', 'bookkeeping_income_statement'],
        ['balanceSheet', 'bookkeeping_balance_sheet'],
    ].map(([output, local]) => {
        const parameterId = id('parameter', local + '_legal_entity_scope');
        return {
            ...owner,
            queryId: id('query', local),
            tier: 'q0',
            permission: ref('permissionReference', permissionId),
            selections: owner.selections
                .slice(0, 1)
                .map((s) => ({ ...s, selectionId: id('selection', local + '_owner') })),
            parameters: [
                {
                    kind: 'queryParameterDefinition',
                    schemaVersion: 'v6',
                    parameterId,
                    orderKey: 10,
                },
            ],
            legalEntityScope: {
                kind: 'queryLegalEntityScope',
                schemaVersion: 'v6',
                cardinality: 'exactlyOne',
                operand: {
                    kind: 'queryParameterReference',
                    schemaVersion: 'v6',
                    parameterId,
                },
            },
            readModel: {
                capability: ref('capabilityReference', JOURNAL_INQUIRY_CAPABILITY),
                binding: JOURNAL_INQUIRY_BINDING,
                queries: {
                    inquiryOwner: ref('queryReference', String(owner.queryId)),
                    periodBoundary: {
                        ...ref('queryReference', periodBoundaryQuery),
                        required: false,
                    },
                },
                resultFields: { [output]: id('metric', local) },
            },
        };
    });
}
function reportPermissionId(namespace) {
    return `${namespace}:permission.bookkeeping_report_read`;
}
export function journalInquiryAccess(namespace, entityId) {
    return {
        permission: {
            action: 'read',
            kind: 'permissionDefinition',
            label: 'Read posted books',
            permissionId: reportPermissionId(namespace),
            resource: {
                kind: 'entityReference',
                targetId: entityId,
                schemaVersion: 'v6',
            },
            schemaVersion: 'v6',
        },
        capability: {
            capabilityId: JOURNAL_INQUIRY_CAPABILITY,
            capabilityVersion: 1,
            declaredEffects: ['read'],
            kind: 'capabilityRequirement',
            requiredProjections: ['query', 'surface', 'agent', 'reporting'],
            schemaVersion: 'v6',
            supportStatus: 'supported',
        },
    };
}
