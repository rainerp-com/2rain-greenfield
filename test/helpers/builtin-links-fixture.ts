/**
 * BUILTIN-LINKS-1 fixtures, all owner-built through Customize:
 *
 * - A "Visit" record with a lifecycle (Scheduled -> Done) and an optional
 *   link to itself ("Return of"); "Book return visit" on a Done visit raises
 *   a new Scheduled visit that points back to it.
 * - An "Agreement" record; the built-in sales order gains an optional link
 *   to it ("Agreement"), and a button on the agreement raises a draft sales
 *   order that links back through that link.
 *
 * "Visit" and "Agreement" are test names only (rule 17).
 */
const NS = 'northstar.app:';
const custom = (local: string) => `${NS}field.custom_${local}`;
const app = (local: string) => `${NS}field.${local}`;

export const LINKS = {
  visit: `${NS}entity.custom_visit`,
  visitReturnOf: `${NS}relation.custom_visit_return_of`,
  visitScheduled: `${NS}state.custom_visit_scheduled`,
  visitDone: `${NS}state.custom_visit_done`,
  visitOperation: `${NS}operation.custom_visit_visit_generate`,
  agreement: `${NS}entity.custom_agreement`,
  salesOrder: `${NS}entity.sales_order`,
  purchaseOrder: `${NS}entity.purchase_order`,
  /** The tenant relation on the built-in sales order (custom_ prefixed). */
  salesOrderAgreement: `${NS}relation.custom_sales_order_agreement`,
  purchaseOrderAgreement: `${NS}relation.custom_purchase_order_agreement`,
  agreementOperation: `${NS}operation.custom_agreement_sales_order_generate`,
  custom,
  app,
} as const;

/** The two owner-built record types and the visit's lifecycle, in one change. */
export function linkTypes() {
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Address', type: 'text' },
        ],
      },
      {
        kind: 'addLink',
        entity: LINKS.visit,
        label: 'Return of',
        target: LINKS.visit,
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: LINKS.visit,
        initial: 'Scheduled',
        states: [{ label: 'Scheduled' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Scheduled', to: 'Done' }],
      },
      {
        kind: 'addRecordType',
        label: 'Agreement',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Customer id', type: 'text', required: true },
          { label: 'Currency code', type: 'text', required: true },
        ],
      },
    ],
  };
}

/** The optional link on the built-in sales order to the agreement. */
export function salesOrderAgreementLink() {
  return {
    kind: 'addLink',
    entity: LINKS.salesOrder,
    label: 'Agreement',
    target: LINKS.agreement,
    required: false,
  };
}

/** "Book return visit": a Done visit raises a new visit pointing back. */
export function bookReturnVisit(): Record<string, unknown> {
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Book return visit',
    source: LINKS.visit,
    gate: { states: [LINKS.visitDone] },
    target: {
      kind: 'create',
      entity: LINKS.visit,
      backLink: LINKS.visitReturnOf,
      header: [
        { from: custom('visit_name'), to: custom('visit_name') },
        { from: custom('visit_address'), to: custom('visit_address') },
      ],
      repeat: 'once',
    },
  };
}

/** "Release order": the agreement raises a draft sales order linked back. */
export function releaseOrder(): Record<string, unknown> {
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Release order',
    source: LINKS.agreement,
    target: {
      kind: 'create',
      entity: LINKS.salesOrder,
      backLink: LINKS.salesOrderAgreement,
      header: [
        {
          from: custom('agreement_customer_id'),
          to: app('sales_order_customer_party_id'),
        },
        {
          from: custom('agreement_currency_code'),
          to: app('sales_order_currency'),
        },
        { from: custom('agreement_name'), to: app('sales_order_notes') },
      ],
      repeat: 'once',
    },
  };
}

/** The flat choice the form and the AI drafter submit for a fixture member. */
export function linkChoice(
  member: Record<string, unknown>,
): Record<string, unknown> {
  const target = member.target as Record<string, unknown>;
  const gate = member.gate as { states: string[] } | undefined;
  return {
    kind: 'declareDocumentGeneration',
    label: member.label,
    raiseFrom: member.source,
    creates: target.entity,
    backLink: target.backLink ?? '',
    copy: target.header,
    ...(gate && { whenStates: gate.states }),
    repeat: target.repeat,
  };
}

/**
 * BUILTIN-LINKS-2: drop ship. The owner adds a "Drop ship supplier" field to
 * the built-in sales order; "Order from supplier" on a sales order raises one
 * draft purchase order through the purchase order's own create, its lines
 * copied (item and quantity; no price crosses).
 */
export const DROP = {
  supplierField: `${NS}field.custom_sales_order_drop_ship_supplier`,
  salesLines: `${NS}relation.sales_order_line_order`,
  purchaseLines: `${NS}relation.purchase_order_line_order`,
  operation: `${NS}operation.custom_sales_order_purchase_order_generate`,
  /** The party rule on the sales order (an existing addValidation). */
  partyRule: `${NS}rule.custom_sales_order_customer_party_id_equal_custom_sales_order_agreement_custom_agreement_customer_id`,
} as const;

/**
 * The supplier is chosen with the ordinary record picker (search by name),
 * as the purchase order's own supplier is; the field stores the party's ID
 * (owner ruling 4).
 */
export function dropShipField() {
  return {
    kind: 'addField',
    entity: LINKS.salesOrder,
    field: { label: 'Drop ship supplier', type: 'text' },
    pickFrom: `${NS}entity.party`,
  };
}

/** The flat choice the form and the AI drafter submit for drop ship. */
export function dropShipChoice(): Record<string, unknown> {
  return {
    kind: 'declareDocumentGeneration',
    label: 'Order from supplier',
    raiseFrom: LINKS.salesOrder,
    creates: LINKS.purchaseOrder,
    backLink: '',
    copy: [
      { from: DROP.supplierField, to: app('purchase_order_supplier_party_id') },
      { from: app('sales_order_currency'), to: app('purchase_order_currency') },
      { from: app('sales_order_notes'), to: app('purchase_order_notes') },
    ],
    copyLines: {
      from: DROP.salesLines,
      to: DROP.purchaseLines,
      copy: [
        {
          from: app('sales_order_line_item_id'),
          to: app('purchase_order_line_item_id'),
        },
        {
          from: app('sales_order_line_ordered_quantity'),
          to: app('purchase_order_line_ordered_quantity'),
        },
      ],
    },
    repeat: 'once',
  };
}

/** The comparison the validation form submits for the party rule. */
export const PARTY_RULE_INPUT = {
  fieldId: app('sales_order_customer_party_id'),
  operator: 'equal',
  otherFieldId: custom('agreement_customer_id'),
  relationId: LINKS.salesOrderAgreement,
  message: 'This agreement belongs to another customer.',
} as const;
