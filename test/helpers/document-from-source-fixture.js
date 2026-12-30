"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FROM_SOURCE = void 0;
exports.fromSourceTypes = fromSourceTypes;
exports.raiseShortParts = raiseShortParts;
exports.raiseContractOrder = raiseContractOrder;
exports.fromSourceChoice = fromSourceChoice;
/**
 * DOCUMENT-FROM-SOURCE-1 fixtures: two owner-built record types raise the
 * standard documents through the shared Raise path.
 *
 * - A job-like record whose required-parts lines say what each line needs
 *   and what it has raises a draft purchase order for only the lines it
 *   lacks, each ordered for the difference.
 * - A contract-like record raises a draft sales order with its lines.
 *
 * "Service job" and "Service contract" are test names only (rule 17).
 */
const NS = 'northstar.app:';
const custom = (local) => `${NS}field.custom_${local}`;
const app = (local) => `${NS}field.${local}`;
exports.FROM_SOURCE = {
    job: `${NS}entity.custom_service_job`,
    jobLines: `${NS}entity.custom_service_job_lines`,
    jobLinesParent: `${NS}relation.custom_service_job_lines_parent`,
    contract: `${NS}entity.custom_service_contract`,
    contractLines: `${NS}entity.custom_service_contract_lines`,
    contractLinesParent: `${NS}relation.custom_service_contract_lines_parent`,
    purchaseOrder: `${NS}entity.purchase_order`,
    purchaseOrderLines: `${NS}entity.purchase_order_line`,
    purchaseOrderLinesParent: `${NS}relation.purchase_order_line_order`,
    salesOrder: `${NS}entity.sales_order`,
    salesOrderLines: `${NS}entity.sales_order_line`,
    salesOrderLinesParent: `${NS}relation.sales_order_line_order`,
    poOperation: `${NS}operation.custom_service_job_purchase_order_generate`,
    soOperation: `${NS}operation.custom_service_contract_sales_order_generate`,
    poCreatePermission: `${NS}permission.purchase_order_create`,
    soCreatePermission: `${NS}permission.sales_order_create`,
    soLineCreatePermission: `${NS}permission.sales_order_line_create`,
    custom,
    app,
};
/** The two owner-built record types, in one change. */
function fromSourceTypes() {
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Service job',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Supplier id', type: 'text', required: true },
                    { label: 'Currency code', type: 'text', required: true },
                ],
            },
            {
                kind: 'addLineTable',
                entity: exports.FROM_SOURCE.job,
                label: 'Parts',
                fields: [
                    { label: 'Item', type: 'text' },
                    { label: 'Needed', type: 'decimal', scale: 2 },
                    { label: 'On hand', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addRecordType',
                label: 'Service contract',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Customer id', type: 'text', required: true },
                    { label: 'Currency code', type: 'text', required: true },
                ],
            },
            {
                kind: 'addLineTable',
                entity: exports.FROM_SOURCE.contract,
                label: 'Terms',
                fields: [
                    { label: 'Item', type: 'text' },
                    { label: 'Unit', type: 'text' },
                    { label: 'Quantity', type: 'decimal', scale: 2 },
                    { label: 'Rate', type: 'decimal', scale: 2 },
                ],
            },
        ],
    };
}
/** "Order missing parts": a draft purchase order for the short lines only. */
function raiseShortParts() {
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Order missing parts',
        source: exports.FROM_SOURCE.job,
        target: {
            kind: 'create',
            entity: exports.FROM_SOURCE.purchaseOrder,
            header: [
                {
                    from: custom('service_job_supplier_id'),
                    to: app('purchase_order_supplier_party_id'),
                },
                {
                    from: custom('service_job_currency_code'),
                    to: app('purchase_order_currency'),
                },
                { from: custom('service_job_name'), to: app('purchase_order_notes') },
            ],
            lines: {
                from: exports.FROM_SOURCE.jobLinesParent,
                to: exports.FROM_SOURCE.purchaseOrderLinesParent,
                map: [
                    {
                        from: custom('service_job_lines_item'),
                        to: app('purchase_order_line_item_id'),
                    },
                ],
                short: {
                    needed: custom('service_job_lines_needed'),
                    have: custom('service_job_lines_on_hand'),
                    into: app('purchase_order_line_ordered_quantity'),
                },
            },
            repeat: 'once',
        },
    };
}
/** "Create sales order": a draft sales order with the contract's terms. */
function raiseContractOrder() {
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Create sales order',
        source: exports.FROM_SOURCE.contract,
        target: {
            kind: 'create',
            entity: exports.FROM_SOURCE.salesOrder,
            header: [
                {
                    from: custom('service_contract_customer_id'),
                    to: app('sales_order_customer_party_id'),
                },
                {
                    from: custom('service_contract_currency_code'),
                    to: app('sales_order_currency'),
                },
                {
                    from: custom('service_contract_name'),
                    to: app('sales_order_notes'),
                },
            ],
            lines: {
                from: exports.FROM_SOURCE.contractLinesParent,
                to: exports.FROM_SOURCE.salesOrderLinesParent,
                map: [
                    {
                        from: custom('service_contract_lines_item'),
                        to: app('sales_order_line_item_id'),
                    },
                    {
                        from: custom('service_contract_lines_unit'),
                        to: app('sales_order_line_unit_id'),
                    },
                    {
                        from: custom('service_contract_lines_quantity'),
                        to: app('sales_order_line_ordered_quantity'),
                    },
                    {
                        from: custom('service_contract_lines_rate'),
                        to: app('sales_order_line_unit_price'),
                    },
                ],
            },
            repeat: 'once',
        },
    };
}
/** The flat choice the form and the AI drafter submit for a fixture member. */
function fromSourceChoice(member) {
    const target = member.target;
    const lines = target.lines;
    return {
        kind: 'declareDocumentGeneration',
        label: member.label,
        raiseFrom: member.source,
        creates: target.entity,
        backLink: '',
        copy: target.header,
        ...(lines && {
            copyLines: {
                from: lines.from,
                to: lines.to,
                copy: lines.map,
                ...(lines.short !== undefined && { onlyShort: lines.short }),
            },
        }),
        repeat: target.repeat,
    };
}
