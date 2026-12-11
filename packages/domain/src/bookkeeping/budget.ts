/**
 * BUDGET-1 (record half; design note GL-CLOSE-FX §4 M-BUDGET, design read
 * amendment 21): a company's budget is a declared Books record, so storage,
 * list, search, Customize and the assistant's create come from the generic
 * blocks. A header -- name, fiscal year (one of 2000-2099), scenario -- and
 * its lines -- account code, optional cost object, period 1-12 of the fiscal
 * year, amount -- with the machine Draft -> Approved -> Superseded.
 *
 * Budgets never post: no operation here has a registered capability effect
 * or a document-posting block, so nothing in this file reaches the ledger
 * writer (invariant I13). A budget has no currency of its own: its amounts
 * are in its company's home currency (design §4 M-BUDGET, D10), so no stored
 * currency can disagree with the books it is compared with. Amounts are exact
 * decimals of scale 2, refused, never rounded, when finer than the cent.
 *
 * Approved and Superseded budgets are frozen: every header create, update,
 * archive and restore is guarded not(Approved) and not(Superseded), the form
 * the journal draft uses (draft.ts), and the lines inherit the guard through
 * the declared parent-scoped relation. A revision is a new Draft budget.
 *
 * Who may see a budget, who may edit it and who may approve it are separate
 * permissions: read, create/update/archive/restore per record, and one
 * transition permission per move (Approve, Supersede).
 */
const version = 'v6' as const;

const reference = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

const STATES = [
  ['draft', 'Draft', false],
  ['approved', 'Approved', false],
  ['superseded', 'Superseded', true],
] as const;
type StateLocal = (typeof STATES)[number][0];

const TRANSITIONS = [
  ['approve', 'Approve', 10, 'draft', 'approved'],
  ['supersede', 'Supersede', 20, 'approved', 'superseded'],
] as const;

/** Periods 1-12 of the budget's fiscal year (D10: account x month). */
export const BUDGET_PERIODS = Object.freeze(
  Array.from({ length: 12 }, (_, index) => index + 1),
);

/**
 * The fiscal years a budget may name: the calendar year in which the fiscal
 * year starts, 2000-2099. A closed choice, as the period is, so a year such
 * as 0, -5 or 20260 is refused by the field contract.
 */
export const BUDGET_FIRST_FISCAL_YEAR = 2000;
export const BUDGET_FISCAL_YEARS = Object.freeze(
  Array.from({ length: 100 }, (_, index) => BUDGET_FIRST_FISCAL_YEAR + index),
);

export function bookkeepingBudgetIds(namespace: string) {
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  const machineId = id('machine', 'bookkeeping_budget_lifecycle');
  const separator = machineId.indexOf(':');
  return {
    entityIds: {
      budget: id('entity', 'bookkeeping_budget'),
      line: id('entity', 'bookkeeping_budget_line'),
    },
    fieldIds: {
      name: id('field', 'bookkeeping_budget_name'),
      fiscalYear: id('field', 'bookkeeping_budget_fiscal_year'),
      scenario: id('field', 'bookkeeping_budget_scenario'),
      lineAccountCode: id('field', 'bookkeeping_budget_line_account_code'),
      lineCostObject: id('field', 'bookkeeping_budget_line_cost_object'),
      linePeriod: id('field', 'bookkeeping_budget_line_period'),
      lineAmount: id('field', 'bookkeeping_budget_line_amount'),
    },
    fiscalYearOptionIds: BUDGET_FISCAL_YEARS.map((year) =>
      id('option', `bookkeeping_budget_fiscal_year_${String(year)}`),
    ),
    periodOptionIds: BUDGET_PERIODS.map((period) =>
      id('option', `bookkeeping_budget_line_period_${String(period)}`),
    ),
    machineId,
    // Minted by normalization from the machine identity (ADR-0050).
    stateFieldId: `${machineId.slice(0, separator)}:derived_state_field.${machineId.slice(separator + 1)}`,
    stateIds: Object.fromEntries(
      STATES.map(([local]) => [
        local,
        id('state', `bookkeeping_budget_state_${local}`),
      ]),
    ) as Record<StateLocal, string>,
    relationId: id('relation', 'bookkeeping_budget_line_budget'),
  } as const;
}

type Ids = ReturnType<typeof bookkeepingBudgetIds>;

const textType = (maximumLength: number) => ({
  kind: 'textFieldType',
  maximumLength,
  schemaVersion: version,
});

function field(
  entityId: string,
  fieldId: string,
  label: string,
  orderKey: number,
  fieldType: Record<string, unknown>,
  optional = false,
  searchable = false,
): Record<string, unknown> {
  return {
    classification: 'internal',
    collation: searchable ? 'unicodeCaseInsensitive' : 'binary',
    defaultSemantics: optional ? 'nullable' : 'none',
    entity: reference('entityReference', entityId),
    fieldId,
    fieldType,
    kind: 'fieldDefinition',
    label,
    orderKey,
    presence: optional ? 'optional' : 'required',
    reportable: true,
    schemaVersion: version,
    searchable,
  };
}

const stateEquals = (ids: Ids, state: StateLocal) => ({
  field: reference('fieldReference', ids.stateFieldId),
  kind: 'fieldComparisonPredicate',
  operator: 'equals',
  schemaVersion: version,
  value: {
    kind: 'textValue',
    schemaVersion: version,
    value: ids.stateIds[state],
  },
});

/** Editable only while Draft: not(Approved) and not(Superseded). */
const editableWhileDraft = (ids: Ids) => ({
  kind: 'allPredicate',
  schemaVersion: version,
  terms: (['approved', 'superseded'] as const).map((state) => ({
    kind: 'notPredicate',
    schemaVersion: version,
    term: stateEquals(ids, state),
  })),
});

/**
 * The budget's declarations, merged into the Books module. `moduleId` and
 * `contentCapabilityId` are the module's own.
 */
export function bookkeepingBudgetDeclarations(
  namespace: string,
  moduleId: string,
  contentCapabilityId: string,
) {
  const ids = bookkeepingBudgetIds(namespace);
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  const { budget, line } = ids.entityIds;
  const entity = (
    local: string,
    label: string,
    entityId: string,
    orderKey: number,
  ) => ({
    entityId,
    kind: 'entityDefinition',
    label,
    module: reference('moduleReference', moduleId),
    orderKey,
    schemaVersion: version,
    storage: reference('storageMappingReference', id('storage', local)),
  });
  const storageMapping = (local: string, entityId: string) => ({
    entity: reference('entityReference', entityId),
    kind: 'storageMappingDefinition',
    schemaVersion: version,
    storageClass: 'dedicatedTable',
    storageMappingId: id('storage', local),
  });
  const permission = (
    permissionLocal: string,
    action: string,
    entityId: string,
  ) => ({
    action,
    kind: 'permissionDefinition',
    label: permissionLocal.replaceAll('_', ' '),
    permissionId: id('permission', permissionLocal),
    resource: reference('entityReference', entityId),
    schemaVersion: version,
  });
  const queries = (
    local: string,
    entityId: string,
    selected: readonly string[],
    resolveFieldId: string,
  ) =>
    (['get', 'list', 'search', 'resolve'] as const).map((queryType) => {
      const scope = id('parameter', `${local}_${queryType}_legal_entity_scope`);
      return {
        kind: 'queryDefinition',
        legalEntityScope: {
          cardinality: 'exactlyOne',
          kind: 'queryLegalEntityScope',
          operand: {
            kind: 'queryParameterReference',
            parameterId: scope,
            schemaVersion: version,
          },
          schemaVersion: version,
        },
        parameters: [
          {
            kind: 'queryParameterDefinition',
            orderKey: 10,
            parameterId: scope,
            schemaVersion: version,
          },
        ],
        maximumResultCount: queryType === 'get' ? 1 : 100,
        module: reference('moduleReference', moduleId),
        permission: reference(
          'permissionReference',
          id('permission', `${local}_read`),
        ),
        queryId: id('query', `${local}_${queryType}`),
        queryType,
        ...(queryType === 'resolve'
          ? {
              resolveMatchKeys: [
                {
                  authority: 'advisory',
                  field: reference('fieldReference', resolveFieldId),
                  kind: 'resolveMatchKey',
                  matchKeyId: id('resolve-key', local),
                  orderKey: 10,
                  schemaVersion: version,
                },
              ],
            }
          : {}),
        schemaVersion: version,
        selections: selected.map((fieldId, index) => ({
          field: reference('fieldReference', fieldId),
          kind: 'querySelection',
          orderKey: (index + 1) * 10,
          schemaVersion: version,
          selectionId: id(
            'selection',
            `${local}_${queryType}_${String(index + 1)}`,
          ),
        })),
        sourceEntity: reference('entityReference', entityId),
        tier: 'q0',
      };
    });
  const recordOperations = (
    local: string,
    entityId: string,
    precondition?: Record<string, unknown>,
  ) =>
    (
      [
        ['create', 'createRecordEffect'],
        ['update', 'updateRecordEffect'],
        ['archive', 'archiveRecordEffect'],
        ['restore', 'restoreRecordEffect'],
      ] as const
    ).map(([action, kind]) => ({
      confirmation: action === 'archive' ? 'humanRequired' : 'none',
      effect: {
        entity: reference('entityReference', entityId),
        kind,
        schemaVersion: version,
      },
      kind: 'operationDefinition',
      module: reference('moduleReference', moduleId),
      operationId: id('operation', `${local}_${action}`),
      permission: reference(
        'permissionReference',
        id('permission', `${local}_${action}`),
      ),
      ...(precondition ? { precondition } : {}),
      readBack: reference('queryReference', id('query', `${local}_get`)),
      schemaVersion: version,
      tier: 'o0',
    }));
  const surfaces = (local: string, label: string) =>
    (
      [
        ['list', 'list', ['title', 'dataGrid', 'bulkActions'], 'list'],
        [
          'detail',
          'record',
          ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
          'record',
        ],
        [
          'form',
          'record',
          ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
          'form',
        ],
      ] as const
    ).map(([suffix, archetype, slots, surfaceRole]) => ({
      archetype,
      dataSource: reference(
        'queryReference',
        id('query', `${local}_${surfaceRole === 'list' ? 'list' : 'get'}`),
      ),
      kind: 'surfaceDefinition',
      label: `${label} ${suffix}`,
      module: reference('moduleReference', moduleId),
      schemaVersion: version,
      slots: slots.map((slot, index) => ({
        content: reference(
          'opaqueSurfaceContentReference',
          contentCapabilityId,
        ),
        kind: 'surfaceSlot',
        orderKey: (index + 1) * 10,
        schemaVersion: version,
        slot,
        slotId: id(
          'slot',
          `${local}_${suffix}_${slot.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`,
        ),
      })),
      statusRoles: [],
      surfaceId: id('surface', `${local}_${suffix}`),
      surfaceRole,
    }));
  const guard = editableWhileDraft(ids);
  const headerFields = [
    ids.stateFieldId,
    ids.fieldIds.name,
    ids.fieldIds.fiscalYear,
    ids.fieldIds.scenario,
  ];
  const lineFields = [
    ids.fieldIds.lineAccountCode,
    ids.fieldIds.lineCostObject,
    ids.fieldIds.linePeriod,
    ids.fieldIds.lineAmount,
  ];
  const transitionPermission = (local: string) =>
    id('permission', `bookkeeping_budget_${local}`);
  const walkingSlice = (local: string) => ({
    assertionId: id('assertion', `${local}_walking_slice`),
    evidenceKinds: [
      'structure',
      'provider',
      'userInterface',
      'agent',
      'migration',
      'recovery',
    ],
    expectedDiagnosticCode: null,
    expectedOutcome: 'succeeds',
    invocation: {
      kind: 'queryInvocation',
      query: reference('queryReference', id('query', `${local}_get`)),
      schemaVersion: version,
    },
    kind: 'assertionDefinition',
    schemaVersion: version,
  });
  return {
    assertions: [
      walkingSlice('bookkeeping_budget'),
      walkingSlice('bookkeeping_budget_line'),
    ],
    entities: [
      entity('bookkeeping_budget', 'Budget', budget, 30),
      entity('bookkeeping_budget_line', 'Budget line', line, 40),
    ],
    fields: [
      field(budget, ids.fieldIds.name, 'Name', 10, textType(120), false, true),
      // The calendar year in which the fiscal year starts; the company's
      // fiscal_year_start_month places period 1.
      field(budget, ids.fieldIds.fiscalYear, 'Fiscal year', 20, {
        kind: 'enumFieldType',
        options: BUDGET_FISCAL_YEARS.map((year, index) => ({
          kind: 'enumOption',
          label: String(year),
          optionId: ids.fiscalYearOptionIds[index],
          orderKey: (index + 1) * 10,
          schemaVersion: version,
        })),
        schemaVersion: version,
      }),
      field(
        budget,
        ids.fieldIds.scenario,
        'Scenario',
        30,
        textType(60),
        true,
        true,
      ),
      field(
        line,
        ids.fieldIds.lineAccountCode,
        'Account code',
        10,
        textType(32),
        false,
        true,
      ),
      field(
        line,
        ids.fieldIds.lineCostObject,
        'Cost object',
        20,
        textType(64),
        true,
        true,
      ),
      field(line, ids.fieldIds.linePeriod, 'Period', 30, {
        kind: 'enumFieldType',
        options: BUDGET_PERIODS.map((period, index) => ({
          kind: 'enumOption',
          label: `Period ${String(period)}`,
          optionId: ids.periodOptionIds[index],
          orderKey: (index + 1) * 10,
          schemaVersion: version,
        })),
        schemaVersion: version,
      }),
      field(line, ids.fieldIds.lineAmount, 'Amount', 40, {
        kind: 'exactDecimalFieldType',
        precision: 18,
        representation: 'canonicalString',
        scale: 2,
        schemaVersion: version,
      }),
    ],
    relations: [
      {
        archiveBehavior: 'restrict',
        cardinality: 'manyToOne',
        foreignKeyActions: {
          onDelete: 'restrict',
          onUpdate: 'restrict',
          schemaVersion: version,
        },
        joinEligibility: 'query',
        kind: 'relationDefinition',
        orderKey: 20,
        ownership: 'parentScopedChild',
        relationId: ids.relationId,
        required: true,
        schemaVersion: version,
        sourceEntity: reference('entityReference', line),
        targetEntity: reference('entityReference', budget),
      },
    ],
    stateMachines: [
      {
        entity: reference('entityReference', budget),
        initialState: reference('stateReference', ids.stateIds.draft),
        kind: 'stateMachineDefinition',
        machineId: ids.machineId,
        schemaVersion: version,
        states: STATES.map(([local, label, terminal], index) => ({
          kind: 'stateDefinition',
          label,
          orderKey: (index + 1) * 10,
          schemaVersion: version,
          stateId: ids.stateIds[local],
          terminal,
        })),
        transitions: TRANSITIONS.map(([local, label, orderKey, from, to]) => ({
          fromState: reference('stateReference', ids.stateIds[from]),
          kind: 'transitionDefinition',
          label,
          orderKey,
          permission: reference(
            'permissionReference',
            transitionPermission(local),
          ),
          schemaVersion: version,
          toState: reference('stateReference', ids.stateIds[to]),
          transitionId: id('transition', `bookkeeping_budget_${local}`),
        })),
      },
    ],
    operations: [
      ...recordOperations('bookkeeping_budget', budget, guard),
      ...recordOperations('bookkeeping_budget_line', line),
      ...TRANSITIONS.map(([local, label, , from]) => ({
        confirmation: 'none',
        effect: {
          kind: 'transitionStateEffect',
          schemaVersion: version,
          transition: reference(
            'transitionReference',
            id('transition', `bookkeeping_budget_${local}`),
          ),
        },
        kind: 'operationDefinition',
        label,
        module: reference('moduleReference', moduleId),
        operationId: id('operation', `bookkeeping_budget_${local}`),
        permission: reference(
          'permissionReference',
          transitionPermission(local),
        ),
        precondition: stateEquals(ids, from),
        readBack: reference(
          'queryReference',
          id('query', 'bookkeeping_budget_get'),
        ),
        schemaVersion: version,
        tier: 'o0',
      })),
    ],
    permissions: [
      ...['create', 'read', 'update', 'archive', 'restore'].flatMap(
        (action) => [
          permission(`bookkeeping_budget_${action}`, action, budget),
          permission(`bookkeeping_budget_line_${action}`, action, line),
        ],
      ),
      ...TRANSITIONS.map(([local]) =>
        permission(`bookkeeping_budget_${local}`, 'transition', budget),
      ),
    ],
    queries: [
      ...queries('bookkeeping_budget', budget, headerFields, ids.fieldIds.name),
      ...queries(
        'bookkeeping_budget_line',
        line,
        lineFields,
        ids.fieldIds.lineAccountCode,
      ),
    ],
    storageMappings: [
      storageMapping('bookkeeping_budget', budget),
      storageMapping('bookkeeping_budget_line', line),
    ],
    surfaces: [
      ...surfaces('bookkeeping_budget', 'Budget'),
      ...surfaces('bookkeeping_budget_line', 'Budget line'),
    ],
  };
}
