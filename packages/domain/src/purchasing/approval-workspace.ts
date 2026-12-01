/** Approval content inside the shared Record, Task and List grammar. */
const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});

function action(
  namespace: string,
  name: string,
  label: string,
  target: 'record' | 'selected',
  operation: string,
  inputs: Record<string, unknown>[] = [],
  extra: unknown[] = [],
) {
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  return {
    actionId: id('action', name),
    label,
    description: label,
    orderKey: name === 'submit_approval' ? 1 : 5,
    conditions: [],
    inputs,
    steps: [
      {
        stepId: id('step', name),
        operation: ref('operationReference', id('operation', operation)),
        bindings: [
          { path: ['recordId'], value: { source: target, field: 'recordId' } },
          {
            path: ['expectedRevision'],
            value: { source: target, field: 'revision' },
          },
          ...extra,
        ],
      },
    ],
  };
}

export function withApprovalWorkspace(
  namespace: string,
  composition: Record<string, unknown>,
): Record<string, unknown> {
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  const record = (field: string) => ({ source: 'record', field });
  const inDraft = {
    value: record(
      id('derived_state_field', 'machine.purchase_order_lifecycle'),
    ),
    operator: 'equals',
    compare: id('state', 'purchase_order_draft'),
  };
  const place = {
    ...action(
      namespace,
      'place_order',
      'Place order',
      'record',
      'purchase_order_release',
      [
        {
          inputId: id('input', 'place_supplier_reference'),
          label: 'Supplier reference',
          orderKey: 10,
          type: 'text',
          required: false,
        },
      ],
      [
        {
          path: ['arguments', id('field', 'purchase_order_supplier_reference')],
          value: {
            source: 'input',
            inputId: id('input', 'place_supplier_reference'),
          },
        },
      ],
    ),
    description:
      'Place this order with its optional supplier reference. Receiving opens once the order is Released.',
    conditions: [inDraft],
  };
  const requestAmendment = {
    ...action(
      namespace,
      'request_quantity_amendment',
      'Request quantity amendment',
      'selected',
      'purchase_order_line_apply_amendment',
      [
        {
          inputId: id('input', 'amend_quantity'),
          label: 'New ordered quantity',
          orderKey: 10,
          type: 'quantity',
          required: true,
        },
      ],
      [
        {
          path: [
            'arguments',
            id('field', 'purchase_order_line_ordered_quantity'),
          ],
          value: { source: 'input', inputId: id('input', 'amend_quantity') },
        },
      ],
    ),
    datasetId: id('dataset', 'purchasing_lines'),
    presentation: { placement: 'selection' },
    orderKey: 24,
    description:
      'Stage a new ordered quantity. Receiving continues on the current quantity while approval is pending.',
    conditions: [
      {
        value: record(
          id('derived_state_field', 'machine.purchase_order_lifecycle'),
        ),
        operator: 'equals',
        compare: id('state', 'purchase_order_released'),
      },
    ],
  };
  const presentation = composition.presentation as Record<string, unknown>;
  const progression = presentation.progression as Record<string, unknown>;
  return {
    ...composition,
    presentation: {
      ...presentation,
      context: {
        label: 'Purchasing',
        description:
          'Submit for approval, place the current approved revision, then receive against the released quantities.',
      },
      progression: {
        ...progression,
        next: [
          { action: place.actionId },
          ...(progression.next as Record<string, unknown>[]).filter(
            (entry) =>
              !('operation' in entry) ||
              (entry.operation as { targetId: string }).targetId !==
                id('operation', 'purchase_order_release'),
          ),
        ],
      },
    },
    fields: [
      ...(composition.fields as unknown[]),
      {
        columnId: id('column', 'purchasing_supplier_reference'),
        label: 'Supplier reference',
        orderKey: 190,
        field: id('field', 'purchase_order_supplier_reference'),
      },
    ],
    actions: [
      place,
      requestAmendment,
      ...(composition.actions as Record<string, unknown>[]),
    ],
  };
}
