import {
  JOURNAL_INQUIRY_BINDING,
  JOURNAL_INQUIRY_CAPABILITY,
} from '../../../canonical-model/src/ledger-report.js';

export function journalInquiryQueries(
  namespace: string,
  owner: Record<string, unknown>,
  periodBoundaryQuery: string,
) {
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  const ref = (kind: string, targetId: string) => ({
    kind,
    targetId,
    schemaVersion: 'v6',
  });
  const permissionId = reportPermissionId(namespace);
  // CLOSE-2: the close checklist is the third inquiry on the company record,
  // read under the same grant as the trial balance (a person or the assistant).
  return ['trialBalance', 'generalLedger', 'closeChecklist'].map(
    (output, i) => {
      const local = [
        'bookkeeping_trial_balance',
        'bookkeeping_gl_detail',
        'bookkeeping_close_checklist',
      ][i]!;
      const parameterId = id('parameter', local + '_legal_entity_scope');
      return {
        ...owner,
        queryId: id('query', local),
        tier: 'q0',
        permission: ref('permissionReference', permissionId),
        selections: (owner.selections as Record<string, unknown>[])
          .slice(0, 1)
          .map((s) => ({
            ...s,
            selectionId: id('selection', local + '_owner'),
          })),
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
    },
  );
}

function reportPermissionId(namespace: string) {
  return `${namespace}:permission.bookkeeping_report_read`;
}

export function journalInquiryAccess(namespace: string, entityId: string) {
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
