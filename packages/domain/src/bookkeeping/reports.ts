import {
  COMPANY_HOME_CURRENCY_BINDING,
  JOURNAL_INQUIRY_BINDING,
  JOURNAL_INQUIRY_CAPABILITY,
} from '../../../canonical-model/src/ledger-report.js';

/** The company page's read of its stored home currency (ME-1a), by result. */
export const COMPANY_HOME_CURRENCY_OUTPUTS = Object.freeze({
  homeCurrency: 'bookkeeping_company_home_currency',
  homeCurrencyState: 'bookkeeping_company_home_currency_state',
});

/**
 * The company's get read with its stored home currency (ME-1a confirm2 ruling
 * 1): the same record under the same permission, plus the stored currency and
 * its state -- `required` (none stored: a new or owed company), `open` (stored,
 * no entry yet), `frozen` (stored, the company has an entry) or `unavailable`
 * (the reader may not read the books). It is not a record inquiry: its owner is
 * named `companyRecord`, never `inquiryOwner`.
 */
export function companyHomeCurrencyQuery(
  namespace: string,
  owner: Record<string, unknown>,
) {
  const source = String(owner.queryId);
  const local = 'bookkeeping_company_get';
  const target = `${namespace}:query.${local}`;
  const original = source.slice(source.indexOf(':query.') + ':query.'.length);
  const clone = JSON.parse(
    JSON.stringify(owner)
      .replaceAll(source, target)
      .replaceAll(`selection.${original}_`, `selection.${local}_`)
      .replaceAll(`parameter.${original}_`, `parameter.${local}_`),
  ) as Record<string, unknown>;
  const ref = (kind: string, targetId: string) => ({
    kind,
    targetId,
    schemaVersion: 'v6',
  });
  return {
    ...clone,
    readModel: {
      capability: ref('capabilityReference', JOURNAL_INQUIRY_CAPABILITY),
      binding: COMPANY_HOME_CURRENCY_BINDING,
      queries: { companyRecord: ref('queryReference', source) },
      resultFields: Object.fromEntries(
        Object.entries(COMPANY_HOME_CURRENCY_OUTPUTS).map(([key, metric]) => [
          key,
          `${namespace}:metric.${metric}`,
        ]),
      ),
    },
  };
}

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
  return ['trialBalance', 'generalLedger'].map((output, i) => {
    const local =
      i === 0 ? 'bookkeeping_trial_balance' : 'bookkeeping_gl_detail';
    const parameterId = id('parameter', local + '_legal_entity_scope');
    return {
      ...owner,
      queryId: id('query', local),
      tier: 'q0',
      permission: ref('permissionReference', permissionId),
      selections: (owner.selections as Record<string, unknown>[])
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
