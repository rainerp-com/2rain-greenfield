const version = 'v6';
const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

/** The composed purchase order's reviewed placement value and receiving writer. */
export function withPurchaseOrderApprovals(
  definition: Record<string, unknown>,
  namespace: string,
): Record<string, unknown> {
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  const collection = (key: string) =>
    definition[key] as Record<string, unknown>[];
  const order = id('entity', 'purchase_order');
  const supplierReference = id('field', 'purchase_order_supplier_reference');
  const amendment = ref(
    'operationReference',
    id('operation', 'purchase_order_line_apply_amendment'),
  );
  return {
    ...definition,
    fields: [
      ...collection('fields'),
      {
        kind: 'fieldDefinition',
        schemaVersion: version,
        entity: ref('entityReference', order),
        fieldId: supplierReference,
        label: 'Supplier reference',
        orderKey: 160,
        fieldType: {
          kind: 'textFieldType',
          schemaVersion: version,
          maximumLength: 80,
        },
        presence: 'optional',
        defaultSemantics: 'nullable',
        classification: 'internal',
        collation: 'binary',
        reportable: true,
        searchable: false,
      },
    ],
    operations: [
      ...collection('operations').map((operation) =>
        operation.operationId === id('operation', 'purchase_order_line_update')
          ? { ...operation, stagedChangeWriter: amendment }
          : operation.operationId === id('operation', 'purchase_order_release')
            ? {
                ...operation,
                label: 'Place order',
                confirmation: 'humanRequired',
              }
            : operation,
      ),
      {
        kind: 'operationDefinition',
        schemaVersion: version,
        module: ref('moduleReference', id('module', 'purchasing')),
        operationId: amendment.targetId,
        label: 'Amend ordered quantity',
        tier: 'o1',
        confirmation: 'humanRequired',
        effect: {
          kind: 'registeredCapabilityEffect',
          schemaVersion: version,
          capability: ref(
            'capabilityReference',
            'northstar.purchasing:capability.receiving',
          ),
          gatedWrites: [
            {
              bound: 'approvedValue',
              field: ref(
                'fieldReference',
                id('field', 'purchase_order_line_ordered_quantity'),
              ),
              kind: 'gatedWrite',
              schemaVersion: version,
            },
          ],
        },
        permission: ref(
          'permissionReference',
          id('permission', 'purchase_order_line_amend'),
        ),
        readBack: ref('queryReference', id('query', 'purchase_order_line_get')),
      },
    ],
    permissions: [
      ...collection('permissions'),
      ...['line_changes', 'release_order'].map((action) => ({
        kind: 'permissionDefinition',
        schemaVersion: version,
        action: 'transition',
        label: `purchase order approve ${action.replaceAll('_', ' ')}`,
        permissionId: id('permission', `purchase_order_approve_${action}`),
        lifecycle: 'retired',
        resource: ref('entityReference', order),
      })),
    ],
    stateMachines: collection('stateMachines').map((machine) => ({
      ...machine,
      transitions: (machine.transitions as Record<string, unknown>[]).map(
        (transition) =>
          transition.transitionId === id('transition', 'purchase_order_release')
            ? {
                ...transition,
                argumentFields: [ref('fieldReference', supplierReference)],
              }
            : transition,
      ),
    })),
    queries: collection('queries').map((query) =>
      (query.sourceEntity as { targetId: string }).targetId === order
        ? {
            ...query,
            selections: [
              ...(query.selections as unknown[]),
              {
                kind: 'querySelection',
                schemaVersion: version,
                orderKey: 180,
                selectionId: `${String(query.queryId).replace(':query.', ':selection.')}_supplier_reference`,
                field: ref('fieldReference', supplierReference),
              },
            ],
          }
        : query,
    ),
  };
}
